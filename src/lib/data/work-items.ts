import "server-only";
import type { Json } from "@/lib/supabase/database.types";
import { workConversation, type WorkCommentInput } from "@/lib/contracts/work-comments";
import { mapWorkItem } from "@/lib/contracts/mappers";
import { batchPositions, dbWorkItemsSchema, workReceiptsSchema, type WorkCommands } from "@/lib/contracts/work-items";
import { pipelineWorkspaceSchema } from "@/lib/contracts/work-pipelines";
import { composeWork } from "@/lib/contracts/work-generation";
import { checkWorkError, readPipelines, WorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

type Context = Awaited<ReturnType<typeof getWorkContext>>;

export async function readWorkItems(context: Context, pipelineId: string, id?: string) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("read_work_items", { ...context, p_pipeline: pipelineId, p_item: id ?? null });
  checkWorkError(error);
  return dbWorkItemsSchema.parse(data).map(mapWorkItem);
}

const creationData = pipelineWorkspaceSchema.extend({ rows: dbWorkItemsSchema });

async function creationWorkspace(context: Context) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("read_editing_workspace", { ...context, p_items: true, p_ids: null });
  checkWorkError(error);
  const workspace = creationData.parse(data);
  return { ...workspace, rows: workspace.rows.map(mapWorkItem) };
}

export async function writeWorkItems(context: Context, commands: WorkCommands, reservation?: {
  requestId: string; position: number;
}) {
  let payload: Json[] = commands;
  if (commands[0].action === "create") {
    const linked = commands.some(cmd => cmd.action === "create" && (
      (cmd.kind === "offer" && cmd.productId) ||
      (cmd.kind === "task" && (cmd.offerId || cmd.parentId || cmd.brief || cmd.newOffer))
    ));
    const workspace = linked ? await creationWorkspace(context) : { ...await readPipelines(context, []), rows: [] };
    try {
      payload = commands.map(cmd => cmd.action === "create" ? composeWork(cmd, workspace, workspace.rows) : cmd);
    } catch (error) {
      throw new WorkError(400, error instanceof Error ? error.message : "Revise a nomenclatura.");
    }
  }
  const db = createSupabaseAdminClient().schema("app_private");
  const { data, error } = reservation
    ? await db.rpc("project_batches", { ...context, p_input: {
      action: "commit", ...reservation, command: payload[0],
    } })
    : await db.rpc("write_editing_items", { ...context, p_commands: payload });
  if (error?.code === "PT422") {
    const messages: Record<string, string> = {
      handoff: "Confira a liberação da versão aprovada em Sua vez. A edição precisa de prazo e editor elegível.",
      copy_review: "Esta peça foi enviada para aprovação em Hoje. Confira a versão em Sua vez.",
      copy_material: "Envie o material em Hoje pelo botão Entregar para iniciar a revisão.",
      video: "Configure uma única esteira Vídeo com uma etapa aberta antes de concluir.",
      people: "Confira o acesso das pessoas dos campos personalizados à esteira Vídeo.",
      fields: "Revise os campos e as opções da esteira Vídeo para receber os dados da tarefa.",
      returned: "Há peças devolvidas para Copywriting. Conclua as correções antes de finalizar a edição.",
    };
    throw new WorkError(422, messages[error.message] ?? "Não foi possível enviar para edição.");
  }
  checkWorkError(error);
  return workReceiptsSchema.parse(data);
}

export async function writeProjectBatches(context: Context, requestId: string, commands: WorkCommands, automatic = false) {
  const db = createSupabaseAdminClient().schema("app_private");
  async function positions(input: Json) {
    const { data, error } = await db.rpc("project_batches", { ...context, p_input: input });
    checkWorkError(error);
    return batchPositions.parse(data);
  }
  const reserved = await positions({ action: "reserve", requestId, commands, automatic });
  let failure: WorkError | undefined;
  for (const { position, batch, firstAd, items } of reserved) {
    if (items) continue;
    const draft = commands[position - 1];
    if (!draft || !("brief" in draft) || !draft.brief) throw new WorkError(400, "Revise a composição das levas.");
    try {
      const title = draft.title + " · Leva " + batch;
      if (title.length > 200) throw new WorkError(400, "Reduza o título da leva.");
      await writeWorkItems(context, [{ ...draft, title, brief: { ...draft.brief, batch, firstAd } }], { requestId, position });
    } catch (error) {
      failure = error instanceof WorkError ? error : new WorkError(503, "Não foi possível confirmar a leva.");
      break;
    }
  }
  // A conexão pode cair depois da gravação. Confira o estado antes de informar uma falha parcial.
  const batches = reserved.every(item => item.items) ? reserved : await positions({ action: "read", requestId });
  const next = batches.find(item => !item.items)?.position;
  if (next && failure && (next === 1 || failure.status === 403)) throw failure;
  return next ? { state: "partial" as const, requestId, batches, next, message: failure?.message }
    : { state: "completed" as const, requestId, batches };
}

export async function getConversation(context: Context, itemId: string, input: WorkCommentInput | null) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("work_collaboration", { ...context, p_item: itemId, p_input: input });
  checkWorkError(error);
  return workConversation.parse(data);
}
