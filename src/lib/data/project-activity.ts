import "server-only";
import { activityPage, activityQuery, type ActivityQuery } from "@/lib/contracts/project-activity";
import { checkWorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function readActivity(context: Awaited<ReturnType<typeof getWorkContext>>, query: ActivityQuery) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_activity", { ...context, p_input: activityQuery.parse(query) });
  checkWorkError(error);
  return activityPage.parse(data);
}
