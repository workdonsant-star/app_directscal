import "server-only";

import { cache } from "react";
import { getUserAccessSnapshot } from "@/lib/auth/access-snapshot";
import { getAccessibleOrganizationIdsForUser } from "@/lib/auth/authorization";
import type { AuthSession } from "@/lib/contracts";
import { getOrganizationStructure } from "@/lib/data/organization-structure-data-source";
import { getClientOnboardingProgress } from "@/lib/data/client-onboarding";
import { manageProjectPilot } from "@/lib/data/agent-operations-data-source";
import { getSlackInstallationForOrganization } from "@/lib/integrations/slack";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const getClientOnboardingForUser = cache(async (userId: string) => {
  const access = await getAccessibleOrganizationIdsForUser(userId);
  if (access.isSuperadmin || !access.primaryOrganizationId) return null;
  const organizationId = access.primaryOrganizationId;
  const { completed, slackConnected } = await getOnboardingState(userId, organizationId);
  // A autorização da empresa permite configurar o piloto mesmo com o Gestor pausado.
  const panelGranted = !completed && !slackConnected &&
    await manageProjectPilot({ p_org: organizationId, p_actor: userId })
      .then(policy => policy.granted.includes("panel"))
      .catch(() => false);
  return {
    organizationId,
    completed,
    requiresOnboarding: !completed && !slackConnected && !panelGranted,
  };
});

// Reaproveita o snapshot de acesso do request quando ele cobre a mesma empresa.
async function getOnboardingState(userId: string, organizationId: string) {
  const snapshot = await getUserAccessSnapshot(userId);
  if (snapshot && snapshot.memberships[0]?.organization_id === organizationId) {
    return {
      completed: snapshot.onboardingCompleted,
      slackConnected: snapshot.onboardingCompleted ? false : snapshot.slackConnected,
    };
  }
  const { data, error } = await createSupabaseAdminClient()
    .schema("app_private").from("client_onboarding_completions")
    .select("completed_at").eq("organization_id", organizationId).maybeSingle();
  if (error) throw new Error("Não foi possível consultar a configuração inicial da empresa.");
  const completed = Boolean(data);
  const slackConnected = completed ? false : Boolean(await getSlackInstallationForOrganization(organizationId));
  return { completed, slackConnected };
}

export async function getClientOnboardingWorkspace(organizationId: string) {
  const [connection, sectors, sectorCount] = await Promise.all([
    getSlackInstallationForOrganization(organizationId),
    getOrganizationStructure(organizationId),
    createSupabaseAdminClient().from("organization_sectors")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).eq("active", true),
  ]);
  if (sectorCount.error || sectorCount.count === null) throw new Error("Não foi possível consultar os setores da empresa.");
  return { connection, sectors, progress: getClientOnboardingProgress(connection, sectors, sectorCount.count) };
}

export async function completeClientOnboarding(session: AuthSession) {
  if (session.user.role !== "cliente" || session.acquisition || session.leadershipInvitation) {
    return { ok: false, message: "Apenas o dono da empresa pode concluir a configuração." };
  }
  const onboarding = await getClientOnboardingForUser(session.user.id);
  if (!onboarding) return { ok: false, message: "Empresa não encontrada para esta conta." };
  if (onboarding.completed) return { ok: true };
  const { progress } = await getClientOnboardingWorkspace(onboarding.organizationId);
  if (!progress.canComplete) {
    return { ok: false, message: "Conecte o Slack e selecione uma liderança ativa para cada setor antes de continuar." };
  }
  const { data, error } = await createSupabaseAdminClient()
    .schema("app_private").from("client_onboarding_completions")
    .upsert({ organization_id: onboarding.organizationId, completed_by: session.user.id }, { onConflict: "organization_id", ignoreDuplicates: true })
    .select("organization_id");
  if (error || !data) throw new Error("Não foi possível concluir a configuração inicial.");
  return { ok: true };
}
