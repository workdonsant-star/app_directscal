import "server-only";
import { z } from "zod";
import { personalReports } from "@/lib/contracts/project-reports";
import { checkWorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function schedulePersonalReports() {
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("schedule_project_reports");
  if (error) throw new Error("Apuração indisponível.");
  return z.int().min(0).max(50).parse(data);
}

export async function readPersonalReports(context: Awaited<ReturnType<typeof getWorkContext>>, id?: string) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_reports", { ...context, p_input: id ? { id } : {} });
  checkWorkError(error);
  const result = personalReports.parse(data);
  if (id && result.selected !== id) throw new Error("Relatório indisponível.");
  return result;
}
