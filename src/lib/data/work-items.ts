import "server-only";
import type { Json } from "@/lib/supabase/database.types";
import { workConversation, type WorkCommentInput } from "@/lib/contracts/work-comments";
import { mapWorkItem } from "@/lib/contracts/mappers";
import { dbWorkItemsSchema, workReceiptsSchema, type WorkCommands } from "@/lib/contracts/work-items";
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

export async function writeWorkItems(context: Context, commands: WorkCommands) {
  let payload: Json = commands;
  if (commands[0].action === "create") {
    const workspace = await readPipelines(context, []);
    const needRows = commands.some(cmd => "brief" in cmd && (cmd.brief || cmd.newOffer)) ||
      Object.values(workspace.naming.rules).some(rule => rule.active);
    const mothers = new Set(commands.flatMap(cmd => cmd.action === "create" && cmd.kind === "task" &&
      cmd.taskType === "mother" && !cmd.parentId && cmd.offerId && !cmd.properties ? [cmd.pipelineId] : []));
    const sources = workspace.pipelines.filter(p => needRows || mothers.has(p.id));
    const rows = (await Promise.all(sources.map(p => readWorkItems(context, p.id)))).flat();
    try {
      payload = commands.map(cmd => cmd.action === "create" ? composeWork(cmd, workspace, rows) : cmd);
    } catch (error) {
      throw new WorkError(400, error instanceof Error ? error.message : "Revise a nomenclatura.");
    }
  }
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("write_editing_items", { ...context, p_commands: payload });
  if (error?.code === "PT422") {
    const messages: Record<string, string> = {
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

export async function getConversation(context: Context, itemId: string, input: WorkCommentInput | null) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("work_collaboration", { ...context, p_item: itemId, p_input: input });
  checkWorkError(error);
  return workConversation.parse(data);
}
