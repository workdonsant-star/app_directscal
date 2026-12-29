"use client";
import { demoDrOwnerAvatars } from "@/lib/data/demo/demo-dr-operations";
import { useState } from "react";
import { ProcessReference } from "@/components/management-assets/process-reference";
import { authorizeDemoIntervention } from "@/lib/data/demo/demo-editorial";
import { interviewSources, readProcessInterview, recordDemoDiagnosis } from "@/lib/data/demo/demo-processes";
import { ProcessMapper } from "@/components/management-assets/process-map";
import { interviewStages, processMapsSchema } from "@/lib/contracts/process-map";
import { SquadBoard } from "@/components/management-assets/squad-board";
import { demoDrPipelinePeople, demoNamingRules } from "@/lib/data/demo/demo-state";
import { squadBoardSchema } from "@/lib/contracts/squads";

import { NomenclatureEditor } from "@/components/management-assets/nomenclature-editor";
import { updateDemo, updateDemoPublication, useDemo } from "./demo-store";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { ManagementAssetsLibrary } from "@/components/management-assets/management-assets-library";
import { ManagementAssetCategoryTabs } from "@/components/management-assets/management-asset-navigation";
import { ManagementAssetEditableReader } from "@/components/management-assets/management-asset-editable-reader";
import { buildManagementAssetMarkdown } from "@/lib/data/management-asset-markdown";
import type { ManagementAssetDocument } from "@/lib/contracts";
import { demoAssets } from "@/lib/data/demo/demo-data";
import { demoFolders, demoUser, demoSectors } from "@/lib/data/demo/demo-workspaces";
import { getManagementAssetsInCategory, normalizeManagementAssetCategory } from "@/lib/data/management-asset-categories";
import { AdminCompanyTabs } from "@/components/admin/admin-company-tabs";
import { DEMO_COMPANY } from "@/lib/data/demo/demo-data";

const transcript = `Entrevistadora: Como vocês produzem os criativos e quanto tempo gastam por entrega?
Planejamento: Minha etapa é organizar o briefing. Recebo o formulário da campanha. Entrego o briefing padronizado. Faço 60 vezes por mês. Hoje levo 20 minutos. Proponho validar os campos da campanha e gerar o briefing no modelo padrão. Com IA estimo 5 minutos. Posso usar IA. É tudo digital. Sigo um padrão. A validação é automática. Dispensa aprovação.
Copywriting: Minha etapa é escrever o roteiro. Recebo o briefing padronizado. Entrego o roteiro aprovado. Faço 60 vezes por mês. Hoje levo 50 minutos. Proponho gerar um primeiro roteiro para o redator conferir argumentos e tom. Com IA estimo 30 minutos. Posso usar IA. É tudo digital. Varia a cada entrega. A validação é manual. Exige aprovação.
Produção: Minha etapa é gravar a apresentação. Recebo o roteiro aprovado. Entrego o vídeo bruto. Faço 60 vezes por mês. Hoje levo 30 minutos. Exige presença física. Exige aprovação.
Edição: Minha etapa é editar o vídeo. Recebo o vídeo bruto. Entrego o anúncio final. Faço 60 vezes por mês. Hoje levo 80 minutos. Proponho remover pausas e gerar legendas para o editor revisar os cortes. Com IA estimo 45 minutos. Posso usar IA. É tudo digital. Sigo um padrão. A validação é manual. Exige aprovação.`;

const exampleProcesses = processMapsSchema.parse([{
  id: "creative", name: "Produção de criativos", transcript, stages: interviewStages(transcript),
  description: "Do briefing da campanha ao anúncio final, a equipe escreve o roteiro, grava a apresentação e edita o vídeo.",
}]);

function DemoProcesses() {
 const { state, persistent } = useDemo();
 const [error, setError] = useState("");
 const diagnoses = state.processDiagnoses ?? [];
 const maps = state.processMaps ?? exampleProcesses;
 return <>
  {error && <p role="alert" className="px-6 py-3 text-sm">{error}</p>}
  <ProcessMapper exampleTranscript={readProcessInterview(interviewSources[0].source)}
    maps={maps} persistent={persistent}
    onSave={processMaps => updateDemo(current => ({ ...current, processMaps }))}
    memory={{
      meetings: interviewSources,
      read: async source => readProcessInterview(source),
      guidance: "Use apenas dados fictícios. Cada fala gera uma proposta. Confira o responsável antes de confirmar. Os dados ficam neste navegador.",
      analysis: map => <ProcessReference key={diagnoses.length} map={map} local
        data={{ revision: diagnoses.length, diagnoses, interventions: state.demoInterventions ?? [] }}
        save={async command => {
          setError("");
          try {
            await updateDemoPublication(current => {
              if (command.action === "release") return authorizeDemoIntervention(current, command);
              const latest = (current.processMaps ?? exampleProcesses).find(item => item.id === map.id);
              if (!latest || JSON.stringify(latest) !== JSON.stringify(map))
                throw new Error("O mapa mudou. Confira as etapas antes de registrar a referência.");
              return { ...current, processDiagnoses: recordDemoDiagnosis(current.processDiagnoses ?? [], latest, command) };
            });
          } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível registrar a referência."); }
        }} />,
    }} />
 </>;
}

function downloadDemoAsset(asset: ManagementAssetDocument) {
 const file = new Blob([buildManagementAssetMarkdown(asset)], { type: "text/markdown;charset=utf-8" });
 const link = document.createElement("a");
 link.href = URL.createObjectURL(file);
 link.download = `${asset.id}-demo.md`;
 link.click();
 window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function DemoAssets({ categoryHref, assetId, adminContext = false }: { categoryHref?: string; assetId?: string; adminContext?: boolean }) {
 const { state, persistent } = useDemo();
 if (categoryHref === "/ativos-de-gestao/processos") {
  return <DemoProcesses />;
 }
 if (categoryHref === "/ativos-de-gestao/squads") {
  const people = demoDrPipelinePeople.map(p => p.id === demoUser.id
   ? { ...p, name: state.profile?.name ?? p.name, avatar: state.profile?.avatarUrl ?? demoUser.avatarUrl }
   : { ...p, avatar: demoDrOwnerAvatars[p.name] });
  return <SquadBoard people={people} board={state.squadBoard ?? initialSquads} persistent={persistent}
   onSave={squadBoard => updateDemo(current => ({ ...current, squadBoard }))} />;
 }
 const assets = state.assets ?? demoAssets;
 const folders = demoFolders(state);
 const selectedAsset = assets.find(a => a.id === assetId);
 const ownerMatches = selectedAsset ? (state.sectors ?? demoSectors).filter(sector => sector.leader.name === selectedAsset.operationalOwner) : [];
 const asset = selectedAsset ? { ...selectedAsset, operationalOwnerAvatarUrl: ownerMatches.length === 1 ? ownerMatches[0].leader.avatarUrl ?? undefined : undefined } : undefined;
 const isPlaybooks = categoryHref === "/ativos-de-gestao/playbooks";
 const isNomenclaturas = categoryHref === "/ativos-de-gestao/nomenclaturas";
 const standalone = isPlaybooks || isNomenclaturas;
 const folder = folders.find(f => isNomenclaturas ? normalizeManagementAssetCategory(f.title) === "nomenclaturas" : f.href === categoryHref);
 if (assetId && !asset) return <AppPage><AppPageHeader variant="cover" title="Ativo não encontrado" /></AppPage>;
 const adminBase = "/demo/admin/empresas/demo-vertex";
 const breadcrumb = adminContext && asset ? [{ label: "Empresas", href: "/demo/admin/empresas" }, { label: DEMO_COMPANY, href: adminBase }, { label: "Arquivos", href: `${adminBase}/criacao-dos-ativos` }, { label: asset.title }] : asset ? [{ label: asset.category ?? "Ativos de gestão", href: folders.find(f => f.title === asset.category)?.href ?? "/ativos-de-gestao" }, { label: asset.title }] : [];
 const uploaded = isPlaybooks || (isNomenclaturas && !folder) ? [] : (state.uploadedDocuments ?? []).filter(document => document.kind === "asset" && (!folder || (folders.find(entry => entry.key === document.categoryKey)?.key ?? "sem categoria") === folder.key));
 const authored = isPlaybooks ? assets.filter(asset => asset.type === "playbook") : folder ? getManagementAssetsInCategory(assets, folder.key, folders) : isNomenclaturas ? [] : assets;
 const library = <ManagementAssetsLibrary key={folder?.key ?? categoryHref ?? "all"} assets={authored} files={uploaded} categoryFilter={isPlaybooks} showCategory={!folder && !standalone} folders={folders} canEdit />;
 return (
  <>
   <AppPage className={asset ? "min-w-0" : undefined}>
    {adminContext && asset && (
     <div className="mb-8 space-y-6">
      <AppPageHeader title={DEMO_COMPANY} breadcrumb={breadcrumb} />
      <AdminCompanyTabs companyId="demo-vertex" active="assets" hasOrganization showActionPoints showReport />
     </div>
    )}
    {asset ? <ManagementAssetEditableReader key={asset.id} asset={asset} onDownload={downloadDemoAsset} canEdit chatUser={adminContext ? undefined : { id: demoUser.id, name: state.profile?.name ?? demoUser.name, avatar: state.profile ? state.profile.avatarUrl ?? undefined : demoUser.avatarUrl }} cover={adminContext ? undefined : { breadcrumb }} /> : (
     <section className="space-y-6">
      <AppPageHeader
       variant="cover"

       title={isPlaybooks ? "Playbooks" : isNomenclaturas ? "Nomenclaturas" : "Ativos de gestão"}
       description={isPlaybooks ? "Consulte orientações práticas para decisões e situações recorrentes da operação." : isNomenclaturas ? "Consulte os padrões de nomenclatura da empresa." : "Consulte os ativos da empresa organizados por categoria."}
      />
      {isNomenclaturas && <NomenclatureEditor demo rules={demoNamingRules(state)} onSave={rule =>
        updateDemo(current => ({ ...current, namingRules: { ...current.namingRules, [rule.target]: rule } }))
      } />}
      {standalone ? (!isNomenclaturas || authored.length > 0 || uploaded.length > 0) && library : <ManagementAssetCategoryTabs key={JSON.stringify(state.navigation)} folders={folders} initialPreferences={state.navigation} activeCategoryKey={folder?.key} canManage>
       {library}
      </ManagementAssetCategoryTabs>}
     </section>
    )}
   </AppPage>
  </>
 );
}

const initialSquads = squadBoardSchema.parse({
 tribes: [{ id: "growth", name: "Crescimento" }],
 squads: [
  { id: "acquisition", tribeId: "growth", name: "Aquisição", charter: "Atrair novos clientes e medir o custo de aquisição." },
  { id: "retention", tribeId: "growth", name: "Retenção", charter: "Aumentar a recompra e acompanhar a retenção." },
 ],
 chapters: [{ id: "strategy", tribeId: "growth", name: "Estratégia" }, { id: "content", tribeId: "growth", name: "Conteúdo" }],
 guilds: [{ id: "research", name: "Pesquisa", people: [demoDrPipelinePeople[0].id, demoDrPipelinePeople[3].id] }],
 assignments: demoDrPipelinePeople.map(({id}, i) => ({ personId: id, squadId: i % 2 ? "retention" : "acquisition", chapterId: i < 2 ? "strategy" : "content" })),
});
