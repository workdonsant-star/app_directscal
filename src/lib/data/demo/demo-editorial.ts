import { editorialCommand, editorialRows, type EditorialCommand } from "@/lib/contracts/editorial-generation";
import { processCommand, type ProcessCommand } from "@/lib/contracts/process-workspace";
import { richTextDocumentSchema } from "@/lib/contracts/rich-text";
import { applyDemoAdminAssetRequest, DEMO_ADMIN_ORGANIZATION_ID } from "./demo-admin-assets";
import { DEMO_COMPANY, DEMO_DATE } from "./demo-data";
import type { DemoState } from "./demo-state";

export function authorizeDemoIntervention(state: DemoState, input: ProcessCommand): DemoState {
  const command = processCommand.parse(input);
  if (command.action !== "release" || command.revision !== state.processDiagnoses?.length ||
      !state.processDiagnoses.some(item => item.id === command.diagnosisId))
    throw new Error("Confira a referência antes de autorizar.");
  const rows = state.demoInterventions ?? [];
  const { diagnosisId, proposal, reference } = command;
  const existing = rows.find(item => item.diagnosisId === diagnosisId && item.proposal === proposal);
  if (existing) {
    if (reference !== existing.reference) throw new Error("Esta proposta já possui outra referência.");
    return state;
  }
  return { ...state, demoInterventions: [...rows, { id: crypto.randomUUID(), diagnosisId, proposal, reference }] };
}

// Na demo, cada edição do ativo avança 1 ms. Some as revisões da fila sem alterar o documento.
function editorialRevision(updatedAt: string, reviewRevision = 0) {
  return reviewRevision ? new Date(Date.parse(updatedAt) + reviewRevision).toISOString() : updatedAt;
}

export function demoEditorialRows(state: DemoState) {
  return editorialRows.parse((state.demoInterventions ?? []).map(({ id, diagnosisId, proposal, reference, generation }) => {
    const asset = generation && state.adminAssets?.find(item => item.id === generation.id);
    return { id, diagnosisId, proposal, reference, company: DEMO_COMPANY, organizationId: DEMO_ADMIN_ORGANIZATION_ID,
      asset: generation ? {
        id: generation.id, initial: generation.initial, version: generation.version, frameworkId: generation.frameworkId,
        ms: generation.ms, minutes: generation.minutes, corrections: generation.corrections, status: asset?.status ?? "arquivado", owner: asset?.ownerLabel ?? null,
        updatedAt: editorialRevision(asset?.updatedAt ?? DEMO_DATE, generation.reviewRevision),
        current: asset?.draft?.content ?? asset?.published?.content ?? null } : null };
  }));
}

const assetPath = "/api/admin/management-assets";

export function applyDemoEditorial(state: DemoState, input: EditorialCommand): DemoState {
  const command = editorialCommand.parse(input);
  const rows = state.demoInterventions ?? [];
  const row = rows.find(item => item.id === command.id);
  if (!row || command.organizationId !== DEMO_ADMIN_ORGANIZATION_ID)
    throw new Error("Intervenção indisponível nesta empresa.");
  const prior = row.generation;
  if (command.action === "generate") {
    if (prior) {
      if (prior.frameworkId !== command.frameworkId || prior.version !== command.version)
        throw new Error("A intervenção já usa outra versão. Atualize a lista.");
      return state;
    }
    const start = performance.now();
    const model = state.adminMethods?.items.find(item => item.id === command.frameworkId)
      ?.versions.find(item => item.version === command.version)?.document;
    if (!model) throw new Error("Escolha uma versão publicada.");
    if (model.category.length < 2 || model.category.length > 80)
      throw new Error("Use uma categoria de 2 a 80 caracteres no modelo.");
    if ((state.adminAssets?.length ?? 0) >= 100) throw new Error("A biblioteca da demo atingiu o limite.");
    const initial = richTextDocumentSchema.parse({ type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: row.proposal }] }, ...model.content.content,
    ] });
    const created = applyDemoAdminAssetRequest(state, assetPath, "POST", {
      organizationId: command.organizationId, type: model.type, category: model.category,
    });
    const asset = created?.state.adminAssets?.at(-1);
    if (!asset || !created || created.status) throw new Error("Não foi possível abrir o rascunho.");
    const saved = applyDemoAdminAssetRequest(created.state, assetPath + "/" + asset.id, "PATCH", {
      expectedRevision: asset.revision, title: (model.title + " · " + row.proposal).slice(0, 240),
      summary: row.proposal, category: model.category, ownerLabel: "Definir responsável",
      specialistId: null, changeNote: null, content: initial,
    });
    if (!saved || saved.status) throw new Error("Não foi possível preencher o rascunho.");
    const generation = { id: asset.id, generatedAt: new Date().toISOString(), initial, frameworkId: command.frameworkId, version: command.version,
      ms: Math.ceil(performance.now() - start), minutes: null, corrections: null };
    return { ...saved.state, demoInterventions: rows.map(item => item === row ? { ...item, generation } : item) };
  }
  const asset = state.adminAssets?.find(item => item.id === command.assetId);
  if (!prior || !asset || asset.id !== prior.id || asset.status === "arquivado" ||
      editorialRevision(asset.updatedAt, prior.reviewRevision) !== command.updatedAt)
    throw new Error("O documento ou a revisão mudou. Atualize as intervenções.");
  if (command.action === "review" && prior.minutes === command.minutes && prior.corrections === command.corrections)
    return state;
  let next = state;
  if (command.action === "reject") {
    if (asset.published) throw new Error("Um ativo publicado não pode ser rejeitado.");
    const archived = applyDemoAdminAssetRequest(state, assetPath + "/" + asset.id + "/transition", "POST", { action: "arquivar" });
    if (!archived || archived.status) throw new Error("Não foi possível arquivar o rascunho.");
    next = archived.state;
  }
  const generation = { ...prior, reviewRevision: (prior.reviewRevision ?? 0) + 1,
    minutes: command.minutes, corrections: command.corrections };
  return { ...next, demoInterventions: rows.map(item => item === row ? { ...item, generation } : item) };
}
