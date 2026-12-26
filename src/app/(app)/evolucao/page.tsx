import { processes } from "@/lib/contracts/demo-evolution";
import { costMonthSchema } from "@/lib/contracts/administrative-cost";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { evolutionGuides, evolutionSources } from "@/lib/contracts/company-evolution";
import { getUserAccessSnapshot } from "@/lib/auth/access-snapshot";
import { getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { getEvolutionCollections } from "@/lib/data/omdx-data-source";
import { getPublishedManagementAssets } from "@/lib/data/management-assets-data-source";
import { evolutionMonth } from "@/lib/data/evolution-months";
import { redirect } from "next/navigation";
import { AppPage } from "@/components/app-page";
import { CompanyEvolution } from "@/components/operations/company-evolution";
import { getCurrentAppAccessContext } from "@/lib/auth/authorization";

export const metadata = { title: "Evolução empresarial" };

export default async function EvolutionPage({ searchParams }: { searchParams: Promise<{ secao?: string; processo?: string; base?: string; ate?: string }> }) {
  const context = await getCurrentAppAccessContext();
  if (!context) redirect("/entrar");
  if (context.session.user.role !== "cliente") redirect("/inicio");
  const work = await getWorkContext().catch(error => {
    if (error instanceof WorkError && (error.status === 401 || error.status === 403)) return null;
    throw error;
  });
  if (!work) redirect("/inicio");
  const snapshot = await getUserAccessSnapshot(work.p_actor);
  const maturity = snapshot && !snapshot.moduleAccess?.some(row => row.organization_id === work.p_org &&
    row.module_id === "module_omdx" && !row.enabled);
  const [guides, collections, publications] = await Promise.all([
    Promise.resolve(createSupabaseAdminClient().schema("app_private").rpc("evolution_guides", work))
      .then(({ data, error }) => error ? null : evolutionGuides.parse(data)).catch(() => null),
    maturity ? getEvolutionCollections(work.p_org)
      .then(data => evolutionSources.shape.collections.parse(data)).catch(() => null) : "disabled" as const,
    getPublishedManagementAssets().then(assets => assets.filter(asset => asset.organizationId === work.p_org)
      .sort((a,b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
      .map(asset => ({ id: asset.id, title: asset.title, month: evolutionMonth(asset.publishedAt), version: asset.versionNumber })))
      .then(data => evolutionSources.shape.publications.parse(data)).catch(() => null),
  ]);
  const sources = evolutionSources.parse({ collections, publications });
  const { secao, processo, base, ate } = await searchParams;
  const month = evolutionMonth(new Date().toISOString());
  return (
    <AppPage>
      <CompanyEvolution guides={guides} scope={squadScope(work.p_org, work.p_actor)} actor={work.p_actor} key={work.p_org + work.p_actor} initialTab={secao} month={month} sources={sources}
        initialProcess={processes.find(value => value === processo)}
        initialBase={costMonthSchema.safeParse(base).data} initialEnd={costMonthSchema.safeParse(ate).data} />
    </AppPage>
  );
}
