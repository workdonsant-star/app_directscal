import "server-only";
import { z } from "zod";
import { requireAgentOperator } from "@/lib/data/agent-operations-data-source";
import { AssetAdherenceError } from "@/lib/data/asset-adherence-data-source";
import { checkWorkError, squadScope } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export async function supportOperator() {
  const session = await requireAgentOperator();
  const actor = z.uuid().safeParse(session.user.id);
  if (!actor.success || session.token !== "authjs:" + actor.data)
    throw new AssetAdherenceError("Sessão de suporte indisponível.", 403);
  return { actor: actor.data, scope: squadScope("quality", actor.data) };
}

export async function supportOperation(actor: string, organizationId: string | null, command: Json) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_support", { p_org: organizationId, p_actor: actor, p_input: command });
  checkWorkError(error);
  return data;
}
