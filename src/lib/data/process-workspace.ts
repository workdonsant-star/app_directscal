import "server-only";
import { processText, processWorkspace, type ProcessCommand } from "@/lib/contracts/process-workspace";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { checkWorkError, WorkError, type getWorkContext } from "./work-pipelines";

export async function accessProcesses(context: Awaited<ReturnType<typeof getWorkContext>>,
  input: ProcessCommand | { action: "list" } | { action: "source"; source: string }) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("process_workspace", { ...context, p_input: input });
  checkWorkError(error);
  if (input.action !== "source") return processWorkspace.parse(data);
  const text = processText.safeParse(data);
  if (!text.success) throw new WorkError(400, "Selecione uma transcrição com até 60 mil caracteres.");
  return text.data;
}
