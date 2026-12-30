import "server-only";
import {
  appliedGuidance, guidanceHistory, guidanceStyle, type GuidanceInput, type GuidanceScope, type LanguageStyle,
} from "@/lib/contracts/project-guidance";
import { checkWorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

type Context = Awaited<ReturnType<typeof getWorkContext>>;
type Input = GuidanceInput | { action: "list"; pipelineId: string } | (GuidanceScope & { action: "resolve" | "style" });

async function guidance(context: Context, p_input: Input) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_guidance", { ...context, p_input });
  checkWorkError(error);
  return data;
}

export async function manageGuidance(context: Context, input: GuidanceInput | { action: "list"; pipelineId: string }) {
  return guidanceHistory.parse(await guidance(context, input));
}

export async function assignmentGuidance(context: Context, scope: GuidanceScope) {
  const result = appliedGuidance.parse(await guidance(context, { ...scope, action: "resolve" }));
  return { ...result, preferred: result.preferred.filter(id => !result.excluded.includes(id)) };
}

export function languageMessage(style: LanguageStyle | null, message: string, batch = false) {
  if (style === "formal") return "Conforme solicitado, " + message[0].toLowerCase() + message.slice(1);
  if (style === "rodada") return (batch ? "Bora conferir a rodada? " : "Bora conferir? ") + message;
  if (style === "lote") return (batch ? "Vamos dar uma olhada no lote? " : "Vamos dar uma olhada? ") + message;
  return message;
}

export async function projectLanguage(context: Context, scope: GuidanceScope) {
  return guidanceStyle.parse(await guidance(context, { ...scope, action: "style" })).style;
}
