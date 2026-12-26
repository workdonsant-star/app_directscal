import { applyDemoAdminAssetRequest, getDemoAdminAssets } from "./demo-admin-assets";
import { applyDemoRoutineRequest } from "./demo-admin-routines";
import { demoAdminPublication } from "./demo-admin-data";
import { adminDeliveryMutationSchema, companySpecialistInputSchema } from "@/lib/contracts/admin-operations";
import { agentGapInputSchema } from "@/lib/contracts/agent-operations";
import { adminActionPointTemplates } from "@/lib/data/admin-delivery-domain";
import { z } from "zod";
import { managementAssetDocumentSchema, personalProfileInputSchema, updateProfileCommercialInputSchema } from "@/lib/contracts";
import { answerDemoQuestion, demoAssets, demoReports, DEMO_DATE } from "./demo-data";
import { demoUser, demoFolders, demoProfile, demoResponseWorkspace, demoSectors, demoShareLinks } from "./demo-workspaces";
import { submitDemoResponse, type DemoState } from "./demo-state";
import { assetCategoryInputSchema, deleteAssetCategoryInputSchema, assetNavigationPreferencesSchema } from "@/lib/contracts/asset-navigation";
import { managementAssetDefaultCategories, normalizeManagementAssetCategory } from "@/lib/data/management-asset-categories";
import { getManagementAssetCitationHref } from "@/lib/data/management-asset-routes";
import { demoHref } from "./demo-routes";
import { demoCampaigns, demoAdminSnapshot, demoAdminSnapshotForState, demoAdminSpecialists } from "./demo-admin-data";
import { adminSpecialistSchema } from "@/lib/contracts/admin-operations";
import { askAssetQuestionInputSchema, assetAnswerFeedbackInputSchema } from "@/lib/contracts/management-assets";
import { assistantHistoryPageSchema } from "@/lib/contracts/assistant-history";
import { campaignWriteSchema } from "@/lib/contracts/admin";

const surveyInput = z.object({ name: z.string().trim().min(1).max(120), description: z.string().nullable(), deadline: z.string().nullable() });
type Result = { state: DemoState; body: unknown; status?: number };

/** Lista fechada: uma chamada desconhecida nunca é encaminhada para o backend. */
export function applyDemoRequest(state: DemoState, address: string, init: RequestInit = {}): Result {
 const url = new URL(address, "https://demo.invalid");
 const method = init.method ?? "GET";
 const result = (body: unknown, next = state): Result => ({ body, state: next });
 const fail = (message: string, status = 400): Result => ({ body: { message }, state, status });
 if (url.origin !== "https://demo.invalid" || !url.pathname.startsWith("/api/")) return fail("Endereço fora do ambiente de demonstração.", 404);
 try {
  const body = JSON.parse(typeof init.body === "string" ? init.body : "{}");
  const assets = state.assets ?? demoAssets;
  const folders = demoFolders(state);
  if (url.pathname === "/api/acquisition/company-by-cnpj" && method === "POST") {
   const digits = String(body.cnpj ?? "").replace(/\D/g, "");
   if (/^(\d)\1{13}$/.test(digits)) return fail("Informe um CNPJ válido.");
   if (digits.length !== 14) return fail("Informe um CNPJ com 14 dígitos.");
   return result({ values: { razao_social: "Empresa de demonstração Ltda", nome_fantasia: "Empresa Demo", situacao_cadastral: "Ativa", cnpj: body.cnpj } });
  }
  if (url.pathname.startsWith("/api/admin/") && state.deletedCompanyIds?.includes("demo-vertex") && !["/api/admin/acquisition", "/api/admin/specialists", "/api/admin/companies"].includes(url.pathname)) return fail("Empresa não encontrada.", 404);
  const adminAsset = applyDemoAdminAssetRequest(state, url.pathname, method, body);
  if (adminAsset) return adminAsset;
  const routine = applyDemoRoutineRequest(state, url, method, body);
  if (routine) return routine;
  const deliveryMatch = url.pathname.match(/^\/api\/admin\/deliveries\/([^/]+)$/);
  if (deliveryMatch && method === "PATCH") {
   const report = demoReports.find(report => report.diagnostic.id === deliveryMatch[1]);
   if (!report) return fail("Entrega não encontrada.", 404);
   const input = adminDeliveryMutationSchema.parse(body);
   if (input.specialistId && !(state.adminSpecialists ?? demoAdminSpecialists).some(item => item.id === input.specialistId && item.status === "ativo" && !item.archived)) return fail("Selecione um especialista ativo.");
   if (input.selectedActionPointIds.some(id => !adminActionPointTemplates.some(item => item.id === id))) return fail("Rotina indisponível.");
   if (input.intent === "publish" && (!input.specialistId || !input.selectedActionPointIds.length || Object.values(input.report).some(text => text.trim().length < 20))) return fail("Complete os requisitos antes de publicar.");
   const previous = demoAdminPublication(state, report.diagnostic.id);
   const publication = { ...previous, ...input, status: input.intent === "publish" ? "publicada" as const : "em_analise" as const, publishedAt: input.intent === "publish" ? DEMO_DATE : previous.publishedAt };
   return result({ publication }, { ...state, adminPublications: [...(state.adminPublications ?? []).filter(item => item.diagnosticId !== report.diagnostic.id), publication] });
  }
  if (url.pathname === "/api/admin/companies/demo-vertex/agent-operations" && method === "POST") {
   const input = agentGapInputSchema.parse(body);
   const latest = state.adminGapReviews?.filter(item => item.auditId === input.auditId).at(-1);
   if ((latest?.id ?? null) !== input.expectedEventId) return fail("O registro mudou. Atualize a página.", 409);
   return result({}, { ...state, adminGapReviews: [...(state.adminGapReviews ?? []), { ...input, sequence: (latest?.sequence ?? 0) + 1, actorName: "Admin Directscal", recordedAt: DEMO_DATE }] });
  }

  if (url.pathname === "/api/admin/acquisition" && method === "GET") return result(demoAdminSnapshotForState(state));
  if (url.pathname === "/api/admin/campaigns" && (method === "POST" || method === "PUT")) {
   const campaign = campaignWriteSchema.parse(body);
   const campaigns = demoCampaigns(state);
   if (!demoAdminSnapshot.modules.some(module => module.id === campaign.moduleId)) return fail("Módulo indisponível.");
   if (campaigns.some(item => item.slug === campaign.slug && item.id !== campaign.id)) return fail("Este link já está em uso.", 409);
   if (method === "POST" && campaigns.some(item => item.id === campaign.id)) return fail("Campanha já cadastrada.", 409);
   if (method === "PUT" && !campaigns.some(item => item.id === campaign.id)) return fail("Campanha não encontrada.", 404);
   const current = campaigns.find(item => item.id === campaign.id);
   if (current && current.updatedAt !== campaign.updatedAt) return fail("A campanha mudou. Copie seus ajustes e reabra a campanha.", 409);
   const updatedAt = new Date(Math.max(Date.now(), current ? Date.parse(current.updatedAt) + 1 : 0)).toISOString();
   const fields = [...campaign.fields].sort((a, b) => a.order - b.order).map((field, order) => ({ ...field, order }));
   const updated = { ...campaign, fields, updatedAt, createdAt: current?.createdAt ?? updatedAt, visits: current?.visits ?? 0 };
   return result({ campaign: updated }, { ...state, adminCampaigns: method === "POST" ? [...campaigns, updated] : campaigns.map(item => item.id === campaign.id ? updated : item) });
  }
  if (url.pathname === "/api/admin/companies" && method === "DELETE") {
   const parsed = z.object({ companyIds: z.string().array().min(1), confirmation: z.literal("EXCLUIR") }).parse(body);
   if (parsed.companyIds.some(id => !demoAdminSnapshot.companies.some(company => company.id === id))) return fail("Empresa não encontrada.", 404);
   return result({ deletedCompanyIds: parsed.companyIds, deletedUsers: 0, retainedUsers: 0 }, { ...state, deletedCompanyIds: [...new Set([...(state.deletedCompanyIds ?? []), ...parsed.companyIds])] });
  }
  if (url.pathname === "/api/admin/companies/demo-vertex" && method === "PATCH") {
   const parsed = companySpecialistInputSchema.parse(body);
   const specialists = state.adminSpecialists ?? demoAdminSpecialists;
   const previous = state.adminAssignmentUpdatedAt ?? DEMO_DATE;
   if (parsed.expectedUpdatedAt !== previous) return fail("A atribuição mudou em outra sessão. Atualize a página e revise a seleção.", 409);
   if (parsed.specialistId && !specialists.some(item => item.id === parsed.specialistId && item.status === "ativo" && !item.archived)) return fail("Selecione um especialista ativo.");
   const updatedAt = new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString();
   return result({ assignment: { specialistId: parsed.specialistId, updatedAt } },
     { ...state, adminAssignedSpecialistId: parsed.specialistId, adminAssignmentUpdatedAt: updatedAt });
  }
  if (url.pathname === "/api/admin/companies/demo-vertex/slack-deliveries" && method === "GET") return result({ items: [], nextCursor: null });
  if (url.pathname === "/api/admin/specialists") {
   const specialists = state.adminSpecialists ?? demoAdminSpecialists;
   if (method === "GET") return result({ specialists });
   if (method === "POST") {
    const parsed = adminSpecialistSchema.pick({ name: true, email: true, title: true, location: true }).parse(body);
    if (specialists.some(item => item.email.toLowerCase() === parsed.email.toLowerCase())) return fail("Já existe um especialista com este e-mail.");
    const specialist = adminSpecialistSchema.parse({ ...parsed, id: `demo-specialist-${crypto.randomUUID()}`, status: "ativo", companyCount: 0, activeDeliveryCount: 0, createdAt: new Date().toISOString() });
    return result({ specialist }, { ...state, adminSpecialists: [...specialists, { ...specialist, archived: false }] });
   }
   if (method === "PATCH") {
    const parsed = z.object({ id: z.string(), name: z.string().optional(), avatarUrl: z.string().nullable().optional(), status: z.enum(["ativo", "inativo"]).optional(), archived: z.boolean().optional(), deleted: z.boolean().optional() }).parse(body);
    if (!specialists.some(item => item.id === parsed.id)) return fail("Especialista não encontrado.", 404);
    const updated = specialists.filter(item => item.id !== parsed.id || !parsed.deleted).map(item => item.id === parsed.id ? { ...item, ...(parsed.name ? { name: parsed.name } : {}), ...(parsed.avatarUrl !== undefined ? { avatarUrl: parsed.avatarUrl ?? undefined } : {}), ...(parsed.status ? { status: parsed.status } : {}), ...(parsed.archived !== undefined ? { archived: parsed.archived } : {}) } : item);
    return result({}, { ...state, adminSpecialists: updated });
   }
  }
  if (url.pathname === "/api/settings/asset-navigation" && method === "PUT") {
   const preferences = z.object({ order: z.string().array(), icons: z.record(z.string(), z.string()) }).parse(body);
   return result({}, { ...state, navigation: { ...state.navigation, ...preferences } });
  }
  if (url.pathname === "/api/settings/asset-categories") {
   const normalize = normalizeManagementAssetCategory;
   const categories = state.navigation.categories ?? [];
   const matches = (title: string, category: string | null) => normalize(title) === normalize(category);
   const fileKey = (key: string | null) => folders.find(folder => folder.key === key)?.key ?? "sem categoria";
   const count = (folder: typeof folders[number]) =>
    getDemoAdminAssets(state).filter(asset => matches(folder.title, asset.category)).length +
    (state.uploadedDocuments ?? []).filter(file => file.kind === "asset" && fileKey(file.categoryKey) === folder.key).length;
   const move = <T extends { category: string | null }>(rows: T[], source: string, target: string | null) =>
    rows.map(row => matches(source, row.category) ? { ...row, category: target } : row);
   if (method === "GET") {
    const folder = folders.find(f => f.key === url.searchParams.get("key"));
    return folder ? result({ count: count(folder) }) : fail("Categoria não encontrada.", 404);
   }
   if (method === "POST" || method === "PATCH") {
    const parsed = assetCategoryInputSchema.parse(body);
    if (Boolean(parsed.key) !== (method === "PATCH") || normalize(parsed.title) === "sem categoria") return fail("Revise a categoria.");
    const key = parsed.key ?? `demo-${crypto.randomUUID()}`;
    const previous = folders.find(f => f.key === key);
    if (method === "PATCH" && !previous) return fail("Categoria não encontrada.", 404);
    if (folders.some(f => f.key !== key && matches(f.title, parsed.title))) return fail("Já existe uma categoria com esse nome.",409);
    const category = { key, title: parsed.title };
    return result(category, { ...state,
     assets: previous ? move(assets,previous.title,parsed.title) : assets,
     adminAssets: previous && state.adminAssets ? move(state.adminAssets,previous.title,parsed.title) : state.adminAssets,
     navigation: assetNavigationPreferencesSchema.parse({ ...state.navigation, categories: [...categories.filter(c => c.key !== key), category] }),
    });
   }
   if (method === "DELETE") {
    const parsed = deleteAssetCategoryInputSchema.parse(body);
    const source = folders.find(f => f.key === parsed.key);
    if (!source) return fail("Categoria não encontrada.", 404);
    if (parsed.newTitle && (normalize(parsed.newTitle) === "sem categoria" || folders.some(f => matches(f.title,parsed.newTitle!))))
     return fail("Já existe uma categoria com esse nome.",409);
    const destination = parsed.newTitle ? { key: `demo-${crypto.randomUUID()}`, title: parsed.newTitle } : folders.find(f => f.key === parsed.destinationKey && f.key !== parsed.key);
    const movedCount = count(source);
    if ((movedCount || parsed.destinationKey) && !destination) return fail("Selecione a categoria de destino.");
    const next = categories.filter(c => c.key !== parsed.key);
    const predefined = (key: string) => managementAssetDefaultCategories.some(item => item.key === key);
    if (predefined(source.key)) next.push({key:source.key,title:source.title,deleted:true});
    if (destination && destination.key !== "sem categoria" && !predefined(destination.key) && !next.some(c => c.key === destination.key))
     next.push({key:destination.key,title:destination.title});
    const icons = { ...state.navigation.icons };
    delete icons[source.key];
    const title = destination?.key === "sem categoria" ? null : destination?.title ?? null;
    return result({ destinationKey: destination?.key ?? null, movedCount }, { ...state,
     assets: move(assets,source.title,title),
     adminAssets: state.adminAssets && move(state.adminAssets,source.title,title),
     uploadedDocuments: state.uploadedDocuments?.map(file => destination && file.kind === "asset" && fileKey(file.categoryKey) === source.key
      ? { ...file, categoryKey: destination.key } : file),
     navigation: assetNavigationPreferencesSchema.parse({ order: state.navigation.order.filter(key => key !== source.key), icons, categories: next }),
    });
   }
  }
  if (url.pathname === "/api/management-assets/bulk" && method === "PATCH") {
   const parsed = z.object({ assetIds: z.string().array().min(1), changes: z.object({ type: managementAssetDocumentSchema.shape.type.optional(), categoryKey: z.string().optional() }) }).parse(body);
   const folder = folders.find(f => f.key === parsed.changes.categoryKey);
   if (parsed.assetIds.some(id => !assets.some(a => a.id === id)) || (parsed.changes.categoryKey && !folder)) return fail("Ativo ou categoria não encontrado.", 404);
   return result({}, { ...state, assets: assets.map(a => parsed.assetIds.includes(a.id) ? { ...a, type: parsed.changes.type ?? a.type, category: folder?.title ?? a.category } : a) });
  }
  const assetMatch = url.pathname.match(/^\/api\/management-assets\/([^/]+)$/);
  if (assetMatch && method === "PATCH") {
   const asset = assets.find(a => a.id === assetMatch[1]);
   if (!asset) return fail("Ativo não encontrado.", 404);
   const parsed = managementAssetDocumentSchema.pick({ title: true, summary: true, content: true }).extend({ expectedVersionId: z.string() }).parse(body);
   if (parsed.expectedVersionId !== asset.versionId) return fail("O ativo foi atualizado. Reabra a versão vigente.", 409);
   const updated = managementAssetDocumentSchema.parse({ ...asset, ...parsed, versionNumber: String(Number(asset.versionNumber) + 1), versionId: `demo-${crypto.randomUUID()}`, updatedAt: DEMO_DATE });
   return result({ asset: updated }, { ...state, assets: assets.map(a => a.id === asset.id ? updated : a) });
  }
  const surveyMatch = url.pathname.match(/^\/api\/omdx\/diagnostics(?:\/([^/]+))?(?:\/(activate|close))?$/);
  if (surveyMatch) {
   const [, id, action] = surveyMatch;
   const survey = state.surveys.find(s => s.id === id);
   if (id && !survey) return fail("Diagnóstico não encontrado.", 404);
   if (method === "DELETE" && survey) return result({}, { ...state, surveys: state.surveys.filter(s => s.id !== id) });
   if (action && method === "POST" && survey) return result({}, { ...state, surveys: state.surveys.map(s => s.id === id ? { ...s, status: action === "activate" ? "ativo" : "encerrado" } : s) });
   if ((!id && method === "POST") || (id && method === "PATCH")) {
    if (state.surveys.length >= 50 && !id) return fail("Reinicie a demo para começar uma nova apresentação.");
    const parsed = surveyInput.parse(body);
    const savedId = id ?? `demo-survey-${crypto.randomUUID()}`;
    const saved = { id: savedId, ...parsed, leaderIds: (state.sectors ?? demoSectors).filter(sector => sector.active && sector.inviteStatus === "ativo").map(sector => sector.leader.id), status: survey?.status ?? "rascunho" as const, responses: survey?.responses ?? 0 };
    const next = { ...state, surveys: id ? state.surveys.map(s => s.id === id ? saved : s) : [...state.surveys, saved] };
    return result({ diagnosticId: savedId, links: demoShareLinks(next)[savedId] }, next);
   }
  }
  const responseMatch = url.pathname === "/api/omdx/responses";
  if (responseMatch && method === "POST") {
   const { token } = z.object({ token: z.string() }).parse(body);
   const workspace = demoResponseWorkspace(state, token);
   if (!workspace || workspace.diagnostic.status !== "ativo") return fail("Coleta indisponível.", 409);
   if (state.responseTokens.includes(token)) return fail("Este navegador já registrou uma resposta para este link.", 409);
   const parsed = z.object({ answers: z.object({ questionId: z.string(), value: z.number().int().min(1).max(5) }).array() }).parse(body);
   const ids = workspace.dimensions.flatMap(d => d.questions.map(q => q.id));
   if (parsed.answers.length !== ids.length || new Set(parsed.answers.map(a => a.questionId)).size !== ids.length || parsed.answers.some(a => !ids.includes(a.questionId))) return fail("Responda todas as afirmações.");
   return result({}, { ...submitDemoResponse(state, workspace.diagnostic.id), responseTokens: [...state.responseTokens, token] });
  }
  const userId = state.previewPersonId ?? demoUser.id;
  if (url.pathname === "/api/assistant/ask" && method === "POST") {
   const { question } = askAssetQuestionInputSchema.parse(body);
   const answer = answerDemoQuestion(question, assets);
   const asset = assets.find(a => a.id === answer.assetId);
   const citation = asset && answer.section ? {
    assetId: asset.id, assetType: asset.type, chunkId: `${asset.versionId}-${answer.index}`,
    title: asset.title, section: answer.section, versionId: asset.versionId,
    versionNumber: asset.versionNumber, publishedAt: asset.publishedAt,
   } : null;
   const citations = citation ? [{ ...citation, href: demoHref(getManagementAssetCitationHref(citation.assetType, citation.assetId, citation.title, citation.section)) }] : [];
   const audit = { id: crypto.randomUUID(), userId, createdAt: new Date().toISOString(), citation };
   return result({ answer: {
    status: citation ? "answered" : "insufficient_evidence", answer: answer.text,
    confidence: citation ? "alta" : "insuficiente", citations, auditId: audit.id,
   } }, { ...state, messages: [...state.messages.slice(-98),
    { role: "user", text: question, assetId: null },
    { role: "assistant", text: answer.text, assetId: answer.assetId, audit },
   ] });
  }
  if (url.pathname === "/api/assistant/feedback" && method === "POST") {
   const input = assetAnswerFeedbackInputSchema.parse(body);
   const target = state.messages.find(m => m.role === "assistant" && m.audit?.id === input.auditId && m.audit.userId === userId);
   if (!target?.audit) return fail("Resposta não encontrada.", 404);
   const audit = { ...target.audit, feedback: input.value };
   return result({ ok: true }, { ...state, messages: state.messages.map(m => m === target ? { ...m, audit } : m) });
  }
  if (url.pathname === "/api/assistant/history" && method === "GET") {
   const cursor = url.searchParams.get("cursor");
   const items = state.messages.flatMap((m, i) => {
    if (m.role !== "assistant" || (m.audit?.userId ?? demoUser.id) !== userId) return [];
    const citation = m.audit?.citation;
    const current = citation && assets.find(a => a.id === citation.assetId);
    return [{
     id: m.audit?.id ?? `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
     question: state.messages[i - 1]?.text ?? "Consulta", answer: m.text,
     status: m.assetId ? "respondida" : "insuficiente", createdAt: m.audit?.createdAt ?? DEMO_DATE,
     citations: current && citation ? [{ ...citation, href: demoHref(getManagementAssetCitationHref(current.type, current.id, citation.title, citation.section)) }] : [],
    }];
   }).reverse();
   const start = cursor === null ? 0 : items.findIndex(item => item.id === cursor) + 1;
   if ((cursor !== null && !start) || [...url.searchParams.keys()].some(k => k !== "cursor") || url.searchParams.getAll("cursor").length > 1)
    return fail("Página de histórico inválida.");
   const page = items.slice(start, start + 25);
   return result(assistantHistoryPageSchema.parse({ items: page, nextCursor: start + 25 < items.length ? page.at(-1)?.id : null }));
  }
  if (url.pathname === "/api/settings/slack-users" && method === "GET") return result({ users: demoSectors.map(s => ({ userId: s.leader.slackUserId, name: s.leader.name, position: s.leader.position, avatarUrl: s.leader.avatarUrl })) });
  if (url.pathname === "/api/settings/sectors" && method === "POST") {
   const parsed = z.object({ name: z.string().trim().min(2), slackUserId: z.string(), position: z.string().optional() }).parse(body);
   const source = demoSectors.find(s => s.leader.slackUserId === parsed.slackUserId);
   if (!source) return fail("Pessoa não encontrada.");
   return result({}, { ...state, sectors: [...state.sectors ?? demoSectors, { ...source, id: `demo-sector-${crypto.randomUUID()}`, name: parsed.name, leader: { ...source.leader, position: parsed.position ?? source.leader.position } }] });
  }
  if (url.pathname === "/api/profile") {
   const profile = state.profile ?? demoProfile;
   if (method === "PUT") return result({}, { ...state, profile: { ...profile, ...personalProfileInputSchema.parse(body) } });
   if (method === "PATCH") return result({}, { ...state, profile: { ...profile, companyDetails: { ...profile.companyDetails, ...updateProfileCommercialInputSchema.partial().parse(body) } } });
  }
  if (url.pathname === "/api/integrations/slack/installation" && method === "DELETE") return result({}, { ...state, slackConnected: false });
  return fail("Esta ação não está disponível neste ambiente de demonstração.", 404);
 } catch { return fail("Confira os campos informados."); }
}
