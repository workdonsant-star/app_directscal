import "server-only";
import { correctionState, qualityList } from "@/lib/contracts/project-quality";
import { checkWorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export async function projectQuality(context: Awaited<ReturnType<typeof getWorkContext>>, p_input: Json) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_quality", { ...context, p_input });
  checkWorkError(error);
  return qualityList.parse(data);
}

export async function projectCorrection(context: Awaited<ReturnType<typeof getWorkContext>>, p_input: Json) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_correction", { ...context, p_input });
  checkWorkError(error);
  return correctionState.parse(data);
}
