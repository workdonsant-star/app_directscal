import "server-only";
import { teamWork, teamReceipt, type TeamUpdate } from "@/lib/contracts/project-team";
import { projectToday, todayRecorded, todaySources, type TodayVisit } from "@/lib/contracts/project-today";
import { resolveProjectPortfolio } from "@/lib/data/project-work";
import { checkWorkError, WorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

type Context = Awaited<ReturnType<typeof getWorkContext>>;

export async function readProjectToday(context: Context) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_today", { ...context, p_input: { action: "read" } });
  checkWorkError(error);
  const { portfolio, boards, owner, actions, seen, differences, timeZone } = todaySources.parse(data);
  const { offers, readAt } = resolveProjectPortfolio(portfolio);
  const rows = offers.filter(row => owner || boards.includes(row.offer.pipelineId)
    || row.tasks.some(task => task.inOffer && boards.includes(task.pipelineId)));
  const ids = new Set(rows.flatMap(row => [row.offer.id, ...row.tasks.map(t => t.id), ...row.commitments.map(c => c.id)]));
  return projectToday.parse({ readAt, timeZone, offers: rows, actions: actions.filter(a => ids.has(a.id)),
    differences: Object.fromEntries(Object.entries(differences).filter(([id]) => ids.has(id))),
    seen: Object.fromEntries(Object.entries(seen).filter(([id]) => ids.has(id))) });
}

export async function readTeamWork(context: Context) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_team", { ...context, p_input: { action: "read" } });
  checkWorkError(error);
  return teamWork.parse(data);
}

export async function recordTeamUpdate(context: Context, input: TeamUpdate) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc(input.action === "review" ? "project_copy_review" :
      input.action === "returnEdit" || input.action === "finishEdit" ? "project_handoff" : "project_team", { ...context, p_input: input });
  if (error?.code === "PT422" && (input.action === "returnEdit" || input.action === "finishEdit"))
    throw new WorkError(422, "Confira se há dependências em aberto e se as etapas de ajuste e conclusão estão disponíveis.");
  if (error?.code === "PT422") throw new WorkError(422, error.message === "copy_reviewer"
    ? "Confira se há um revisor disponível e uma única etapa de revisão aberta."
    : "Use um novo anexo seu, disponível nesta tarefa.");
  checkWorkError(error);
  return teamReceipt.parse(data);
}

export async function acknowledgeToday(context: Context, input: TodayVisit) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_today", { ...context, p_input: input });
  checkWorkError(error);
  return todayRecorded.parse(data);
}
