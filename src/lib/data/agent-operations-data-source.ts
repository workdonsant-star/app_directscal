import "server-only";
import { z } from "zod";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { projectReceipt, type projectInquiry } from "@/lib/contracts/agent-operations";
import { projectSettings, type ProjectCommand } from "@/lib/contracts/project-contacts";
import { blockerQuestion, defaults } from "@/lib/contracts/local-agents";
import { checkWorkError, WorkError } from "@/lib/data/work-pipelines";
import { agentGapInputSchema, agentOperationsSchema, pilotChange, projectPilot, type AgentOperations } from "@/lib/contracts/agent-operations";
import { routineOrganizationId } from "@/lib/data/admin-adherence-data-source";
import { AssetAdherenceError } from "@/lib/data/asset-adherence-data-source";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export async function executeProjectRequest(
  context: { p_org: string; p_actor: string },
  requestId: string,
  command: ProjectCommand | Omit<z.infer<typeof projectInquiry>, "requestId"> | { action: "receipt" },
) {
  const input = command.action === "repeat" ? { ...command, defaultRoutine: defaults(true), blockerQuestion } : command;
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_execution", {
    ...context, p_request: requestId, p_input: input,
  });
  checkWorkError(error);
  const result = z.strictObject({ receipt: projectReceipt, workspace: projectSettings.nullable() }).parse(data);
  if (result.receipt.companyId !== context.p_org || result.receipt.actorId !== context.p_actor ||
      result.receipt.requestId !== requestId || (command.action !== "receipt" && result.receipt.intent !== command.action))
    throw new WorkError(503, "Recibo de execução indisponível.");
  return result;
}

export async function requireAgentOperator() {
  const session = await getCurrentAuthSession();
  if (!session || session.user.role !== "superadmin" || session.acquisition || session.leadershipInvitation) throw new AssetAdherenceError("Acesso restrito à operação DirectScal.", session ? 403 : 401);
  return session;
}

export async function manageProjectPilot(
  actor: { companyId: string } | { p_org: string; p_actor: string },
  change?: z.infer<typeof pilotChange>,
) {
  let args;
  if ("companyId" in actor) {
    const session = await requireAgentOperator();
    if (session.token !== "authjs:" + session.user.id) throw new AssetAdherenceError("Sessão indisponível.", 403);
    args = { p_org: routineOrganizationId(actor.companyId), p_actor: z.uuid().parse(session.user.id),
      p_input: { mode: "admin", ...change } };
  } else {
    args = { ...actor, p_input: { mode: "owner", ...change } };
  }
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_pilot", args);
  if (error) {
    if (error.code === "PT403") throw new AssetAdherenceError("Acesso ao piloto indisponível.", 403);
    if (error.code === "PT404") throw new AssetAdherenceError("Empresa não encontrada.", 404);
    if (error.code === "PT409") throw new AssetAdherenceError("As permissões mudaram. Recarregue antes de salvar.", 409);
    throw new AssetAdherenceError("Não foi possível consultar o piloto.", 503);
  }
  return projectPilot.parse(data);
}
function check(error: { code?: string } | null) {
  if (!error) return;
  const status = error.code === "42501" ? 403 : error.code === "PT404" ? 404 : ["PT409", "23505", "55P03"].includes(error.code ?? "") ? 409 : ["PT400", "22P02", "23514"].includes(error.code ?? "") ? 400 : 500;
  throw new AssetAdherenceError(status === 409 ? "A revisão mudou. Preserve seu texto e atualize os dados antes de tentar novamente." : "Não foi possível concluir o acompanhamento da lacuna.", status);
}
export async function getAgentOperations(companyId: string, auditIds: string[]) {
  const session = await requireAgentOperator();
  let result: AgentOperations | undefined;
  for (let offset = 0; offset < Math.max(auditIds.length, 1); offset += 200) {
    const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("get_agent_operations", { p_organization_id: routineOrganizationId(companyId), p_actor_user_id: z.uuid().parse(session.user.id), p_audit_ids: auditIds.slice(offset, offset + 200) });
    check(error); const batch = agentOperationsSchema.parse(data);
    if (!result) result = batch; else result.reviews.push(...batch.reviews);
  }
  return result!;
}
export async function saveAgentGap(companyId: string, rawInput: unknown) {
  const session = await requireAgentOperator(); const input = agentGapInputSchema.parse(rawInput);
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("save_agent_gap_review", { p_organization_id: routineOrganizationId(companyId), p_actor_user_id: z.uuid().parse(session.user.id), p_input: input as Json });
  check(error); return data;
}
