import "server-only";
import { deadlineChange, deadlineResult, type DeadlineChange } from "@/lib/contracts/project-deadlines";
import { checkWorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function negotiateDeadline(context: Awaited<ReturnType<typeof getWorkContext>>, input: DeadlineChange) {
  const command = deadlineChange.parse(input);
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_deadlines", { ...context, p_input: command });
  checkWorkError(error);
  const result = deadlineResult.parse(data);
  if (result.submitted !== (command.action === "submit") || result.forecast !== command.forecast ||
    (command.action === "submit" && result.reference !== command.reference))
    throw new Error("Resposta de prazo divergente.");
  return result;
}
