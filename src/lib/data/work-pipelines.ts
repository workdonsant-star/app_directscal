import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { withAccessScope } from "@/lib/auth/access-scope";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { getUserAccessSnapshot } from "@/lib/auth/access-snapshot";
import { coverImageSchema, pipelineWorkspaceSchema, type PipelineCommand, type PipelineWorkspace } from "@/lib/contracts/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export class WorkError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function getWorkContext() {
  return withAccessScope(resolveWorkContext);
}

async function resolveWorkContext() {
  const session = await getCurrentAuthSession();
  if (!session) throw new WorkError(401, "Entre para continuar.");
  const actor = session.user.id;
  if (session.acquisition || session.leadershipInvitation || session.user.role === "superadmin" ||
      session.token !== `authjs:${actor}` || !z.uuid().safeParse(actor).success) {
    throw new WorkError(403, "Acesso indisponível para esta sessão.");
  }
  const snapshot = await getUserAccessSnapshot(actor);
  const organization = snapshot?.organization;
  if (!organization || snapshot.user?.id !== actor ||
      !snapshot.memberships.some(member => member.organization_id === organization.id && member.role === session.user.role)) {
    throw new WorkError(403, "Vínculo indisponível.");
  }
  return { p_org: organization.id, p_actor: actor };
}

type Context = Awaited<ReturnType<typeof getWorkContext>>;

export function checkWorkError(error: { code: string } | null) {
  if (!error) return;
  if (error.code === "PT403") throw new WorkError(403, "Você não tem acesso a esta operação.");
  if (error.code === "PT400") throw new WorkError(400, "Revise os dados enviados.");
  if (["PT409", "23503", "23505"].includes(error.code)) {
    throw new WorkError(409, "Os dados mudaram. Recarregue antes de salvar.");
  }
  throw new WorkError(503, "Não foi possível acessar as esteiras.");
}

export async function readPipelines(context: Context, ids: string[]) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("read_editing_workspace", { ...context, p_items:false, p_ids: ids.length ? ids : null });
  checkWorkError(error);
  return pipelineWorkspaceSchema.parse(data);
}

function jpegBytes(input:string) {
  const encoded=input.slice("data:image/jpeg;base64,".length);
  const bytes=Buffer.from(encoded,"base64");
  if (bytes.length<32 || bytes.toString("base64")!==encoded || bytes.readUInt16BE(bytes.length-2)!==0xffd9)
    throw new WorkError(400,"Imagem de capa inválida.");
  return bytes;
}

export async function readWorkCover(context:Context,cover:string,version:number) {
  const {data,error}=await createSupabaseAdminClient().schema("app_private")
    .rpc("read_work_cover",{...context,p_pipeline:cover,p_version:version});
  checkWorkError(error);
  return jpegBytes(coverImageSchema.parse(data));
}

export async function writePipeline(context: Context, input: PipelineCommand) {
  if (input.action==="appearance" && "background" in input.change && input.change.background?.startsWith("data:"))
    jpegBytes(input.change.background);
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("configure_work_pipeline", { ...context, p_input: input });
  checkWorkError(error);
  return { id: z.uuid().parse(data) };
}

export async function saveNaming(context: Context, input: PipelineWorkspace["naming"]) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("save_work_naming", { ...context, p_input: input });
  checkWorkError(error);
  return { version: z.int().positive().parse(data) };
}

export function squadScope(organization: string, actor: string) {
  return createHash("sha256").update(organization + "/" + actor).digest("hex");
}
