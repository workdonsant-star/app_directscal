import "server-only";
import { z } from "zod";
import { decisionChange, decisionReceipt, personalDecisions, type DecisionChange } from "@/lib/contracts/project-decisions";
import { checkWorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

type Context = Awaited<ReturnType<typeof getWorkContext>>;
type Source = { channel: "panel" } | { channel: "slack"; leaseId: string };

async function invoke(context: Context, p_input: Json) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_decisions", { ...context, p_input });
  checkWorkError(error);
  return data;
}

export async function readDecisions(context: Context) {
  return personalDecisions.parse(await invoke(context, { action: "list" }));
}

export async function recordDecision(context: Context, input: DecisionChange, source: Source) {
  const command = decisionChange.parse(input);
  const origin = source.channel === "slack"
    ? { channel: "slack", leaseId: z.uuid().parse(source.leaseId) } : { channel: "panel" };
  return decisionReceipt.parse(await invoke(context, { ...command, ...origin }));
}
