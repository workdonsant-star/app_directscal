import { authorizeDemoIntervention, applyDemoEditorial, demoEditorialRows } from "@/lib/data/demo/demo-editorial";
import { demoMonthlyCosts } from "@/lib/data/demo/demo-monthly-costs";
import { demoDrStructure } from "@/lib/data/demo/demo-dr-costs";
import { monthlyCosts } from "@/lib/data/monthly-costs";
import { costWorkspace } from "@/lib/contracts/monthly-costs";
import { interviewSources, readProcessInterview, recordDemoDiagnosis } from "@/lib/data/demo/demo-processes";
import { reviewInterview, reviewQuestions } from "@/lib/contracts/process-workspace";
import { changeDemoMethods } from "@/lib/data/demo/demo-methods";
import { demoDrBoardViewSchema, demoDrDefaultBoardView, demoDrAllTasks, demoDrPipelineIds } from "@/lib/data/demo/demo-dr-operations";
import { describe, expect, it } from "vitest";
import { answerDemoQuestion, demoAssets, demoBoard, demoReport } from "@/lib/data/demo/demo-data";
import { getDemoDrBoardView, changeDemoDrTaskLifecycle, createDemoState, deleteDemoDrPipeline, demoDrPipelineMembership, duplicateDemoDrPipeline, setDemoDrPipelineMembership, orderDemoDrTasks, reorderDemoDrTask, restoreDemoState, reviewDemoRecord, submitDemoResponse } from "@/lib/data/demo/demo-state";
import { proposeDemoFollowUpPlan, simulateDemoFollowUpCycle, summarizeDemoFollowUp } from "@/lib/data/demo/demo-action-point-follow-up";
import { assignDemoAiEngine, removeDemoAiEngine, saveDemoAiEngine } from "@/lib/data/demo/demo-ai-engines";

describe("cenário público de demonstração", () => {
  it("restaura a preferência por esteira e exclui Arquivadas das visualizações padrão", () => {
    const drBoardViews = {
      copywriting: { ...demoDrDefaultBoardView, preferredTab: "lista" },
      all: { ...demoDrDefaultBoardView, preferredTab: "kanban" },
    };
    const restored = restoreDemoState(JSON.stringify({ ...createDemoState(), drBoardViews }));
    expect(getDemoDrBoardView(restored, "copywriting").preferredTab).toBe("lista");
    expect(getDemoDrBoardView(restored, "all").preferredTab).toBe("kanban");
    expect(getDemoDrBoardView(createDemoState(), "copywriting").preferredTab).toBeUndefined();
    expect(demoDrBoardViewSchema.safeParse({ ...demoDrDefaultBoardView, preferredTab: "arquivadas" }).success).toBe(false);
  });

  it("liga cada rotina a um ativo legível, com dono coerente e os quatro tipos", () => {
    expect(new Set(demoAssets.map(asset => asset.type)).size).toBe(4);
    for (const category of demoBoard.categories) {
      const asset = demoAssets.find(asset => asset.id === category.id)!;
      expect(asset).toBeDefined();
      if (category.leader) expect(asset.operationalOwner).toBe(category.leader.name);
      expect(JSON.stringify(asset.content)).toContain(category.actionPoints[0].name);
    }
    expect(demoReport.diagnostic.company).toBe(demoBoard.company);
  });

  it("recusa uma pergunta sem base e só cita documento do catálogo fictício", () => {
    expect(answerDemoQuestion("Qual é a senha do banco?").assetId).toBeNull();
    const response = answerDemoQuestion("Como funciona a comunicação?");
    expect(demoAssets.some(asset => asset.id === response.assetId)).toBe(true);
  });

  it("preserva revisões e respostas após reentrada sem alterar coletas encerradas", () => {
    const initial = createDemoState();
    const closed = initial.surveys.filter(survey => survey.status === "encerrado");
    const updated = reviewDemoRecord(submitDemoResponse(initial, "demo-survey-active"), "demo-record-1", "validado");
    const restored = restoreDemoState(JSON.stringify(updated));
    expect(restored.records[0].status).toBe("validado");
    expect(restored.surveys.find(survey => survey.id === "demo-survey-active")?.responses).toBe(13);
    expect(restored.surveys.filter(survey => survey.status === "encerrado")).toEqual(closed);
    expect(submitDemoResponse(initial, closed[0].id)).toBe(initial);
    expect(initial.records[0].status).toBe("aguardando");
  });

  it("restaura action points antigos e recorrentes sem perder as outras alterações locais", () => {
    const initial = createDemoState();
    const legacy = { id: "salvo", title: "Aplicar padrão", assetId: "ativo", leaderUserId: "lider", deadline: "2026-11-30", reason: "Motivo", action: "Executar", continuity: "Referência" };
    const points = [
      legacy,
      { ...legacy, id: "pontual-sem-prazo", deadline: null },
      { ...legacy, id: "recorrente-sem-fim", frequency: "semanal", deadline: null },
      { ...legacy, id: "recorrente-com-fim", frequency: "mensal" },
    ];
    const restored = restoreDemoState(JSON.stringify({ ...initial, slackConnected: false, adminActionPoints: points }));
    expect(restored.slackConnected).toBe(false);
    expect(restored.adminActionPoints).toEqual(points.map(point => ({ frequency: null, weekdays: [], sendTime: null, scheduleStartsOn: null, ...point })));
    expect(restored.surveys).toEqual(initial.surveys);
  });

  it("mantém o perfil fictício do superadmin separado do perfil do cliente", () => {
    const initial = createDemoState();
    const restored = restoreDemoState(JSON.stringify({ ...initial, adminProfile: { name: "Consultora Demo", avatarUrl: null } }));
    expect(restored.adminProfile?.name).toBe("Consultora Demo");
    expect(restored.profile).toBeUndefined();
    expect(createDemoState().adminProfile).toBeUndefined();
  });

  it("mantém plano aprovado no navegador e simula ciclos sem aprovação posterior", () => {
    const state = createDemoState();
    const asset = getDemoAdminAssets(state)[0];
    const point = { id: "teste-ap", title: "Registrar prioridades", assetId: asset.id, leaderUserId: "UDEMO0", deadline: null, frequency: "semanal" as const, weekdays: [1], sendTime: "09:00", scheduleStartsOn: "2026-11-02", reason: "Comunicação sem registro de prioridades", action: "Realizar o ritual", continuity: "Usar o ativo" };
    const proposal = proposeDemoFollowUpPlan(point, asset);
    expect(proposal.diagnosticId).toBe(demoReport.diagnostic.id);
    expect(proposal.assetVersionId).toBe(asset.published?.id);
    expect(proposal.criteria.every(criterion => criterion.source.includes("Registrar a data"))).toBe(true);
    expect(simulateDemoFollowUpCycle(proposal)).toBeNull();

    let active = { ...proposal, status: "ativo" as const };
    for (let index = 0; index < 3; index++) {
      const cycle = simulateDemoFollowUpCycle(active);
      expect(cycle?.number).toBe(index + 1);
      active = { ...active, cycles: [...active.cycles, cycle!] };
    }
    expect(simulateDemoFollowUpCycle(active)).toBeNull();
    expect(summarizeDemoFollowUp(active)).toMatchObject({ attended: 2, expected: 6, partial: 1, inconclusive: 1, unanswered: 2, answeredPeriods: 2 });
    expect(restoreDemoState(JSON.stringify({ ...state, adminFollowUpPlans: [active] })).adminFollowUpPlans?.[0]).toEqual(active);
  });

  it("cadastra vários motores fictícios e limpa roteamento ao pausar ou remover", () => {
    const anthropic = { id: "a1", provider: "anthropic" as const, name: "Planejador", model: "modelo-exemplo-a", enabled: true };
    const openai = { id: "o1", provider: "openai" as const, name: "Conversa", model: "modelo-exemplo-o", enabled: true };
    const google = { id: "g1", provider: "google" as const, name: "Classificação", model: "modelo-exemplo-g", enabled: true };
    let state = [anthropic, openai, google].reduce(saveDemoAiEngine, createDemoState());
    state = assignDemoAiEngine(assignDemoAiEngine(assignDemoAiEngine(state, "planner", "a1"), "conductor", "o1"), "classifier", "g1");
    expect(state.adminAiAssignments).toEqual({ planner: "a1", conductor: "o1", classifier: "g1" });
    state = saveDemoAiEngine(state, { ...openai, enabled: false });
    expect(state.adminAiAssignments?.conductor).toBeNull();
    expect(assignDemoAiEngine(state, "conductor", "o1")).toBe(state);
    state = removeDemoAiEngine(state, "g1");
    expect(state.adminAiAssignments).toEqual({ planner: "a1", conductor: null, classifier: null });
    expect(restoreDemoState(JSON.stringify(state)).adminAiEngines).toHaveLength(2);
  });

  it("reinicia estado inválido ou de outra versão e não revisa relato duas vezes", () => {
    expect(restoreDemoState('{"version":99}')).toEqual(createDemoState());
    expect(restoreDemoState("invalid")).toEqual(createDemoState());
    const state = reviewDemoRecord(createDemoState(), "demo-record-1", "validado");
    expect(reviewDemoRecord(state, "demo-record-1", "devolvido").records[0].status).toBe("validado");
  });
});

import { assistantHistoryPageSchema } from "@/lib/contracts/assistant-history";
import { applyDemoRequest } from "@/lib/data/demo/demo-request";
import { demoDiagnostics, demoDimension, demoResponseWorkspace, demoShareLinks } from "@/lib/data/demo/demo-workspaces";
import { demoHref, demoPathname } from "@/lib/data/demo/demo-routes";
import { demoAdminCompanyContext, demoAdminDeliveries, demoAdminSnapshot } from "@/lib/data/demo/demo-admin-data";
import { demoBetaIdentity, registerDemoLead, restartDemoBeta } from "@/lib/data/demo/demo-acquisition";
import { diagnosticResponseWorkspaceSchema, assetQuestionAnswerSchema } from "@/lib/contracts";

describe("componentes operacionais sobre fonte isolada", () => {
 it("cria pesquisa sem selecionar lideranças e mantém link geral de Time quando não há setores", () => {
  const state = { ...createDemoState(), sectors: [] };
  const created = applyDemoRequest(state, "/api/omdx/diagnostics", { method: "POST", body: JSON.stringify({ name: "Pesquisa sem setores", description: null, deadline: "2026-12-10" }) });
  expect(created.status).toBeUndefined();
  const id = (created.body as { diagnosticId: string }).diagnosticId;
  expect(created.state.surveys.find(survey => survey.id === id)?.leaderIds).toEqual([]);
  expect(demoShareLinks(created.state)[id].map(link => [link.group, link.sectorId])).toEqual([
   ["fundador", null], ["lideranca", null], ["operacao", null],
  ]);
 });
 it("mantém alterações administrativas na fonte fictícia e reinicia o cenário", () => {
  const initial = createDemoState();
  const directory = applyDemoRequest(initial, "/api/admin/specialists");
  expect((directory.body as { specialists: unknown[] }).specialists).toHaveLength(1);
  const added = applyDemoRequest(initial, "/api/admin/specialists", { method: "POST", body: JSON.stringify({ name: "Joana Silva", email: "joana@directscal.example", title: "Consultora", location: "São Paulo, SP" }) });
  expect(added.status).toBeUndefined();
  expect((applyDemoRequest(added.state, "/api/admin/specialists").body as { specialists: unknown[] }).specialists).toHaveLength(2);
  const deleted = applyDemoRequest(added.state, "/api/admin/companies", { method: "DELETE", body: JSON.stringify({ companyIds: ["demo-vertex"], confirmation: "EXCLUIR" }) });
  expect((applyDemoRequest(deleted.state, "/api/admin/acquisition").body as { companies: unknown[] }).companies).toHaveLength(0);
  expect((applyDemoRequest(createDemoState(), "/api/admin/acquisition").body as { companies: unknown[] }).companies).toHaveLength(1);
  expect(applyDemoRequest(initial, "/api/admin/companies", { method: "DELETE", body: JSON.stringify({ companyIds: ["empresa-real"], confirmation: "EXCLUIR" }) }).status).toBe(404);
  const assigned = applyDemoRequest(initial, "/api/admin/companies/demo-vertex", { method: "PATCH", body: JSON.stringify({ specialistId: "demo-specialist-clara", expectedUpdatedAt: "2026-10-21T12:00:00.000Z" }) });
  expect(assigned.state.adminAssignedSpecialistId).toBe("demo-specialist-clara");
  expect(applyDemoRequest(initial, "/api/admin/companies/demo-vertex/slack-deliveries").body).toEqual({ items: [], nextCursor: null });
 });
 it("versiona a atribuição sem reatribuir uma revisão salva ou aceitar uma aba antiga", () => {
  const initial = createDemoState();
  const original = demoAdminCompanyContext(initial).operations;
  const draft = demoAdminPublication(initial, original.deliveries[0].id);
  const saved = applyDemoRequest(initial, "/api/admin/deliveries/" + draft.diagnosticId, {
   method: "PATCH", body: JSON.stringify({ ...draft, intent: "save" }),
  });
  expect(saved.status).toBeUndefined();
  const change = (state: typeof initial, expectedUpdatedAt: string | null, specialistId: string | null) =>
   applyDemoRequest(state, "/api/admin/companies/demo-vertex", {
    method: "PATCH", body: JSON.stringify({ specialistId, expectedUpdatedAt }),
   });
  const cleared = change(saved.state, original.assignment.updatedAt, null);
  expect(cleared.status).toBeUndefined();
  const updated = demoAdminCompanyContext(cleared.state).operations;
  expect(updated.assignment.updatedAt).not.toBe(original.assignment.updatedAt);
  expect(updated.assignment.specialistId).toBeNull();
  expect(updated.deliveries[0]).toMatchObject({ specialistId: draft.specialistId, status: "em_analise" });
  expect(updated.deliveries[1].specialistId).toBeNull();
  expect(demoAdminDeliveries(cleared.state)[1].specialistId).toBeNull();
  expect(change(cleared.state, original.assignment.updatedAt, draft.specialistId).status).toBe(409);
  expect(change(cleared.state, updated.assignment.updatedAt, "ausente").status).toBe(400);
  expect(change(cleared.state, updated.assignment.updatedAt, draft.specialistId).status).toBeUndefined();
 });
 it("edita campanhas apenas no snapshot local da demo", () => {
  const state = createDemoState();
  const snapshot = applyDemoRequest(state, "/api/admin/acquisition").body as { campaigns: Array<{ id: string; name: string }> ; leads: unknown[] };
  expect(snapshot.campaigns).toHaveLength(3);
  expect(snapshot.campaigns[2].name).toBe("Beta do Symbach");
  expect(snapshot.leads).toHaveLength(2);
  const campaign = { ...demoAdminSnapshot.campaigns[0], name: "Maturidade — Evento" };
  const changed = applyDemoRequest(state, "/api/admin/campaigns", { method: "PUT", body: JSON.stringify(campaign) });
  expect(changed.status).toBeUndefined();
  expect(applyDemoRequest(changed.state, "/api/admin/campaigns", { method: "PUT", body: JSON.stringify(campaign) }).status).toBe(409);
  expect((applyDemoRequest(changed.state, "/api/admin/acquisition").body as { campaigns: Array<{ name: string }> }).campaigns[0].name).toBe("Maturidade — Evento");
  expect(demoAdminSnapshot.campaigns[0].name).toBe("Maturidade — Site");
 });
 it("registra lead fictício sem criar usuário ou empresa operacional", () => {
  const state = createDemoState();
  const values = { ...Object.fromEntries(demoAdminSnapshot.campaigns[0].fields.map(field => [field.id, field.id === "email" ? "teste@empresa.example" : field.id === "nome" ? "Pessoa Demo" : "Dado fictício"])), empresa: "Empresa Demo" };
  const updated = registerDemoLead(state, demoAdminSnapshot.campaigns[0].slug, values, "password");
  const lead = updated.adminLeads?.at(-1);
  expect(lead).toMatchObject({ email: "teste@empresa.example", companyName: "Empresa Demo", status: "lead", userId: null, organizationId: null });
  expect(demoAdminSnapshot.leads).toHaveLength(2);
  expect(() => registerDemoLead(updated, demoAdminSnapshot.campaigns[0].slug, values, "password")).toThrow();
 });
 it("o Beta limita os dados fictícios, não duplica e reinicia apenas a inscrição de teste", () => {
  const state = {...createDemoState(),adminCampaigns:demoAdminSnapshot.campaigns.slice(0,2)};
  const input = {...demoBetaIdentity, foco_beta:"Copy e Vídeo",periodo_preferido:"Tarde",password:"descartar",origem:"outra"};
  const submit = (values:Record<string,string>)=>registerDemoLead(state,"beta-teste",values,"password");
  for(const field of ["nome","email","cnpj","foco_beta","periodo_preferido"])
    expect(()=>submit({...input,[field]:"fora do cenário"})).toThrow();
  const saved = restoreDemoState(JSON.stringify(submit(input)));
  expect(saved.adminLeads?.at(-1)).toMatchObject({source:"Anúncio fictício",userId:null,organizationId:null});
  expect(saved.adminLeads?.at(-1)?.fieldValues).toEqual({...demoBetaIdentity,nome_fantasia:"Empresa Demo",
    foco_beta:"Copy e Vídeo",periodo_preferido:"Tarde"});
  expect(()=>registerDemoLead(saved,"beta-teste",input,"google")).toThrow(/já foi registrado/);
  expect(restartDemoBeta(saved).adminLeads).toEqual(demoAdminSnapshot.leads);
 });
 it("resolve CNPJ da apresentação sem consultar cadastro externo", () => {
  const state = createDemoState();
  const response = applyDemoRequest(state, "/api/acquisition/company-by-cnpj", { method: "POST", body: JSON.stringify({ cnpj: "12.345.678/0001-90" }) });
  expect(response.state).toBe(state);
  expect(response.body).toMatchObject({ values: { razao_social: "Empresa de demonstração Ltda", nome_fantasia: "Empresa Demo" } });
  expect(applyDemoRequest(state, "/api/acquisition/company-by-cnpj", { method: "POST", body: JSON.stringify({ cnpj: "123" }) }).status).toBe(400);
 });
 it("mantém navegação de ida e volta dentro da demo, incluindo downloads", () => {
  expect(demoHref("/admin/empresas/demo-vertex/criacao-dos-ativos")).toBe("/demo/admin/empresas/demo-vertex/criacao-dos-ativos");
  expect(demoHref("/admin/empresas/demo-vertex/rotinas")).toBe("/demo/admin/empresas/demo-vertex/rotinas");
  expect(demoHref("/admin/empresas/demo-vertex/criacao-dos-ativos/ativo-sops")).toBe("/demo/admin/empresas/demo-vertex/criacao-dos-ativos/ativo-sops");
  expect(demoHref("/inicio")).toBe("/demo");
  expect(demoHref("/omdx?dimensao=cultura")).toBe("/demo/pesquisas/resultados?dimensao=cultura");
  for (const path of ["/inicio", "/projetos", "/equipe", "/agentes", "/evolucao", "/omdx", "/omdx/diagnosticos", "/relatorios", "/insights/cultura", "/configuracoes", "/ativos-de-gestao/gestao-de-pessoas", "/admin/demo", "/admin/empresas", "/admin/especialistas", "/admin/operacao", "/admin/empresas/demo-vertex/criacao-dos-ativos", "/admin/empresas/demo-vertex/rotinas"]) {
   expect(demoHref(path)).toMatch(/^\/demo/);
   expect(demoPathname(demoHref(path))).toBe(path);
  }
  expect(demoHref("/configuracoes?secao=empresa")).toBe("/demo/configuracoes?secao=empresa");
  expect(demoHref("/omdx/analytics-example-0/relatorio")).toBe("/demo/relatorio/download?diagnostico=analytics-example-0");
  expect(demoHref("/ativos-de-gestao/download/sop/ativo-sops")).toBe("/demo/ativos/download/ativo-sops");
  expect(demoHref("/admin/demo")).toBe("/demo/admin");
  expect(demoHref("/admin/empresas")).toBe("/demo/admin/empresas");
  expect(demoHref("/admin/geradores/diagnosticos")).toBe("/demo/admin/geradores/diagnosticos");
  expect(demoHref("/admin/perfil")).toBe("/demo/admin/perfil");
  expect(demoHref("/admin/campanhas")).toBe("/demo/admin/campanhas");
  expect(demoHref("/admin/leads/lead_01")).toBe("/demo/admin/leads/lead_01");
  expect(demoHref("/a/omdx-site")).toBe("/demo/a/omdx-site");
 });
 it("recusa endereços externos, IDs desconhecidos e operações fora da lista", () => {
  const state = createDemoState();
  for (const url of ["https://app.directscal.com/api/profile", "//app.directscal.com/api/profile", "/api/admin/companies", "/api/omdx/diagnostics/real-id/activate"]) {
   const result = applyDemoRequest(state, url, { method: "POST", body: "{}" });
   expect(result.status).toBeGreaterThanOrEqual(400);
   expect(result.state).toBe(state);
  }
 });
 it("usa o formulário real, valida as 30 respostas e bloqueia envio duplicado ou coleta encerrada", () => {
  const state = createDemoState();
  const token = demoShareLinks(state)["demo-survey-active"][0].token;
  const workspace = diagnosticResponseWorkspaceSchema.parse(demoResponseWorkspace(state, token));
  const answers = workspace.dimensions.flatMap(d => d.questions.map(q => ({ questionId: q.id, value: 4 })));
  expect(answers).toHaveLength(30);
  const send = (source = state, responses = answers) => applyDemoRequest(source, "/api/omdx/responses", { method: "POST", body: JSON.stringify({ token, answers: responses }) });
  expect(send(state, answers.slice(1)).status).toBe(400);
  const submitted = send();
  expect(submitted.status).toBeUndefined();
  expect(submitted.state.surveys.find(s => s.id === workspace.diagnostic.id)?.responses).toBe(13);
  expect(send(submitted.state).status).toBe(409);
  const closed = applyDemoRequest(state, "/api/omdx/diagnostics/demo-survey-active/close", { method: "POST" });
  expect(send(closed.state).status).toBe(409);
 });
 it("move documentos atomicamente ao renomear e excluir categorias", () => {
  const initial = createDemoState();
  const renamed = applyDemoRequest(initial, "/api/settings/asset-categories", { method: "PATCH", body: JSON.stringify({ key: "comunicacao", title: "Alinhamento" }) });
  expect(renamed.state.assets?.some(a => a.category === "Comunicação")).toBe(false);
  const refused = applyDemoRequest(renamed.state, "/api/settings/asset-categories", { method: "DELETE", body: JSON.stringify({ key: "comunicacao" }) });
  expect(refused.status).toBe(400);
  const removed = applyDemoRequest(renamed.state, "/api/settings/asset-categories", { method: "DELETE", body: JSON.stringify({ key: "comunicacao", destinationKey: "governanca" }) });
  expect(removed.state.assets).toHaveLength(demoAssets.length);
  expect(removed.state.assets?.some(a => a.category === "Alinhamento")).toBe(false);
 });
 it("fornece contratos válidos para pesquisas, dimensões, agente e histórico", () => {
  const state = createDemoState();
  expect(demoDiagnostics(state)).toHaveLength(3);
  expect(demoDimension("cultura").questionResults).toHaveLength(5);
  const asked = applyDemoRequest(state, "/api/assistant/ask", { method: "POST", body: JSON.stringify({ question: "Como funciona a comunicação?" }) });
  const body = asked.body as { answer: unknown };
  expect(assetQuestionAnswerSchema.parse(body.answer).citations[0].href).toMatch(/^\/demo/);
  const history = applyDemoRequest(asked.state, "/api/assistant/history");
  expect(assistantHistoryPageSchema.parse(history.body).items).toHaveLength(1);
 });
});

import { adminManagementAssetDetailSchema } from "@/lib/contracts/management-assets";
import { applyDemoAdminAssetRequest, getDemoAdminAssets, DEMO_ADMIN_ORGANIZATION_ID } from "@/lib/data/demo/demo-admin-assets";
import { demoRoutineWorkspace } from "@/lib/data/demo/demo-admin-routines";
import { demoAdminPublication } from "@/lib/data/demo/demo-admin-data";

describe("superadmin da demo sem sair do contexto administrativo", () => {
 const send = (state: ReturnType<typeof createDemoState>, url: string, method: string, body: unknown = {}) => applyDemoRequest(state, url, { method, body: JSON.stringify(body) });
 it("preserva a publicação anterior ao editar, valida revisão e publica a nova versão local", () => {
  const initial = createDemoState();
  const asset = getDemoAdminAssets(initial)[0];
  const opened = send(initial, `/api/admin/management-assets/${asset.id}/transition`, "POST", { action: "abrir_rascunho" });
  const draft = adminManagementAssetDetailSchema.parse((opened.body as { asset: unknown }).asset);
  expect(draft.draft?.content).toEqual(asset.published?.content);
  expect(draft.published).toEqual(asset.published);
  const input = { expectedRevision: draft.revision, title: draft.title, summary: draft.summary, category: draft.category, ownerLabel: draft.ownerLabel, specialistId: draft.specialistId, changeNote: "Revisão da demo", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Conteúdo revisado para a apresentação." }] }] } };
  const saved = send(opened.state, `/api/admin/management-assets/${asset.id}`, "PATCH", input);
  expect(saved.status).toBeUndefined();
  expect(saved.state.assets?.find(item => item.id === demoAssets[0].id)?.content).toEqual(asset.published?.content);
  expect(send(saved.state, `/api/admin/management-assets/${asset.id}`, "PATCH", input).status).toBe(409);
  const published = send(saved.state, `/api/admin/management-assets/${asset.id}/transition`, "POST", { action: "publicar" });
  expect(published.status).toBeUndefined();
  const updated = getDemoAdminAssets(published.state).find(item => item.id === asset.id)!;
  expect(updated.draft).toBeNull();
  expect(updated.versions.some(item => item.status === "substituido")).toBe(true);
  expect(published.state.assets?.find(item => item.id === demoAssets[0].id)?.content).toEqual(input.content);
  expect(restoreDemoState(JSON.stringify(published.state)).adminAssets).toEqual(published.state.adminAssets);
  expect(initial.adminAssets).toBeUndefined();
 });
 it("cria os quatro tipos, edita metadados em lote e recusa IDs de outra empresa", () => {
  let state = createDemoState();
  for (const type of ["sop", "playbook", "governanca", "raci"]) {
   const created = send(state, "/api/admin/management-assets", "POST", { organizationId: DEMO_ADMIN_ORGANIZATION_ID, type, category: "Governança" });
   expect(created.status).toBeUndefined();
   state = created.state;
   const assetId = (created.body as { assetId: string }).assetId;
   const bulk = send(state, "/api/admin/management-assets/bulk", "PATCH", { organizationId: DEMO_ADMIN_ORGANIZATION_ID, assetIds: [assetId], changes: { ownerLabel: "Liderança da operação" } });
   expect(bulk.status).toBeUndefined();
   expect(getDemoAdminAssets(bulk.state).find(item => item.id === assetId)?.ownerLabel).toBe("Liderança da operação");
   state = bulk.state;
  }
  expect(getDemoAdminAssets(state)).toHaveLength(demoAssets.length + 4);
  expect(send(state, "/api/admin/management-assets", "POST", { organizationId: "outra-empresa", type: "sop", category: null }).status).toBe(404);
  expect(send(state, "/api/admin/management-assets/real-id/transition", "POST", { action: "publicar" }).status).toBe(404);
 });
 it("preserva ativos vinculados e mantém pausa, retomada e linha de base após reentrada", () => {
  const initial = createDemoState();
  const workspace = demoRoutineWorkspace(initial);
  const rule = workspace.rules[0];
  expect(send(initial, "/api/admin/management-assets/bulk", "DELETE", { organizationId: DEMO_ADMIN_ORGANIZATION_ID, assetIds: [rule.assetId] }).status).toBe(400);
  const paused = send(initial, "/api/admin/companies/demo-vertex/routines", "POST", { operation: "situacao", id: crypto.randomUUID(), routineId: rule.routineId, expectedEventId: null, action: "pausar", reason: "Revisar o acordo" });
  expect(paused.status).toBeUndefined();
  const event = demoRoutineWorkspace(paused.state).events[0];
  expect(event.action).toBe("pausar");
  expect(send(paused.state, "/api/admin/companies/demo-vertex/routines", "POST", { operation: "situacao", id: crypto.randomUUID(), routineId: rule.routineId, expectedEventId: null, action: "retomar", reason: "Acordo revisado" }).status).toBe(409);
  const resumed = send(paused.state, "/api/admin/companies/demo-vertex/routines", "POST", { operation: "situacao", id: crypto.randomUUID(), routineId: rule.routineId, expectedEventId: event.id, action: "retomar", reason: "Acordo revisado" });
  const captured = send(resumed.state, "/api/admin/companies/demo-vertex/result-baselines", "POST", { ruleId: rule.id });
  expect(captured.status).toBeUndefined();
  const restored = restoreDemoState(JSON.stringify(captured.state));
  expect(demoRoutineWorkspace(restored).events.map(item => item.action)).toEqual(["pausar", "retomar"]);
  expect(restored.adminBaselines?.[0].layers).toHaveLength(3);
  expect(demoRoutineWorkspace(createDemoState()).events).toHaveLength(0);
 });
 it("salva a entrega e mantém links administrativos e downloads na demo", () => {
  const initial = createDemoState();
  const publication = demoAdminPublication(initial, demoReport.diagnostic.id);
  expect(publication.status).toBe("em_analise");
  expect(publication.publishedAt).toBeNull();
  expect(Object.values(publication.report)).toEqual(["", "", "", "", "", ""]);
  const saved = send(initial, `/api/admin/deliveries/${publication.diagnosticId}`, "PATCH", { ...publication, intent: "save" });
  expect(saved.status).toBeUndefined();
  expect(saved.state.adminPublications?.[0].status).toBe("em_analise");
  for (const path of [`/admin/entregas/${publication.diagnosticId}`, `/admin/entregas/${publication.diagnosticId}/dados`, "/admin/empresas/demo-vertex/criacao-dos-ativos", "/admin/empresas/demo-vertex/rotinas", "/admin/guia"]) {
   expect(demoPathname(demoHref(path))).toBe(path);
   expect(demoHref(path)).toMatch(/^\/demo\/admin/);
  }
  expect(demoHref(`/admin/entregas/${publication.diagnosticId}/relatorio/pdf`)).toBe(`/demo/relatorio/download?diagnostico=${publication.diagnosticId}`);
 });
});

describe("ciclo de vida das tarefas DR", () => {
  it("arquiva e restaura sem perder status, dados ou vínculos", () => {
    const initial = { ...createDemoState(), drTaskDetails: { t5: { title: "Revisão" } }, drTaskStatuses: { t5: "Em revisão" as const } };
    const archived = changeDemoDrTaskLifecycle(initial, "t5", "archive");
    const reloaded = restoreDemoState(JSON.stringify(archived));
    expect(reloaded.drArchivedTaskIds).toEqual(["t5"]);
    expect(reloaded.drTaskDetails).toEqual(initial.drTaskDetails);
    expect(reloaded.drTaskStatuses).toEqual(initial.drTaskStatuses);
    expect(changeDemoDrTaskLifecycle(reloaded, "t5", "restore").drArchivedTaskIds).toEqual([]);
  });

  it("exclui fixtures e tarefas novas, limpa descendentes e vínculos e persiste a alteração", () => {
    const initial = { ...createDemoState(),
      drCreatedTasks: [{ id: "nt-test", pipeline: "copywriting" as const, title: "Nova", offerId: null, owner: "Camila Rocha" }],
      drTaskDetails: { t5: { title: "Revisão" }, "t5~sub": { title: "Subtarefa" }, "nt-test": { relatedTaskIds: ["t5"] } },
      drTaskStatuses: { "t5~sub": "Em revisão" as const },
      drArchivedTaskIds: ["t5"],
    };
    const deleted = restoreDemoState(JSON.stringify(changeDemoDrTaskLifecycle(initial, "t5", "delete")));
    expect(demoDrAllTasks(deleted.drCreatedTasks, deleted.drDeletedTaskIds).some(({ id }) => id === "t5")).toBe(false);
    expect(deleted.drArchivedTaskIds).toEqual([]);
    expect(deleted.drTaskDetails?.["t5~sub"]).toBeUndefined();
    expect(deleted.drTaskStatuses?.["t5~sub"]).toBeUndefined();
    expect(deleted.drTaskDetails?.t1.relatedTaskIds).not.toContain("t5");
    expect(deleted.drTaskDetails?.["nt-test"].relatedTaskIds).toEqual([]);
    expect(changeDemoDrTaskLifecycle(deleted, "nt-test", "delete").drCreatedTasks).toEqual([]);
    expect(demoDrAllTasks().some(({ id }) => id === "t5")).toBe(true);
  });
});


describe("ordenação vertical das tarefas", () => {
  it("preserva a posição após recarregar e mantém tarefas fora do filtro", () => {
    const initial = createDemoState();
    const reordered = reorderDemoDrTask(initial, "t8", "t6", "before");
    const reloaded = restoreDemoState(JSON.stringify(reordered));
    const tasks = orderDemoDrTasks(demoDrAllTasks(), reloaded.drTaskOrder);
    expect(tasks.filter(({ id }) => ["t6", "t7", "t8"].includes(id)).map(({ id }) => id)).toEqual(["t8", "t6", "t7"]);
    expect(tasks).toHaveLength(demoDrAllTasks().length);
    const movedDown = reorderDemoDrTask(reloaded, "t8", "t7", "after");
    expect(movedDown.drTaskOrder?.filter((id) => ["t6", "t7", "t8"].includes(id))).toEqual(["t6", "t7", "t8"]);
    expect(changeDemoDrTaskLifecycle(movedDown, "t8", "delete").drTaskOrder).not.toContain("t8");
  });
});


describe("ciclo de vida de esteiras", () => {
  it("preserva papéis de participantes por esteira e copia os papéis independentemente", () => {
    const initial = createDemoState();
    expect(demoDrPipelineMembership(initial, "copywriting")["demo-marina"]).toBe("leader");
    const members = { "demo-camila": "leader", "demo-diego": "member" } as const;
    const configured = setDemoDrPipelineMembership(initial, "copywriting", members);
    const restored = restoreDemoState(JSON.stringify(configured));
    expect(demoDrPipelineMembership(restored, "copywriting")).toEqual(members);
    expect(demoDrPipelineMembership(restored, "video")["demo-marina"]).toBe("leader");
    expect(setDemoDrPipelineMembership(restored, "copywriting", { unknown: "leader" })).toBe(restored);
    const id = "est-0123456789abcdef0123456789abcdef";
    const duplicated = duplicateDemoDrPipeline(restored, "copywriting", id);
    expect(demoDrPipelineMembership(duplicated, id)).toEqual(members);
    const cleared = setDemoDrPipelineMembership(duplicated, "copywriting", {});
    expect(demoDrPipelineMembership(restoreDemoState(JSON.stringify(cleared)), "copywriting")).toEqual({});
    expect(demoDrPipelineMembership(cleared, id)).toEqual(members);
    expect(deleteDemoDrPipeline(cleared, id).drPipelineSettings?.[id]).toBeUndefined();
  });

  it("duplica configurações, tarefas arquivadas, subtarefas e vínculos internos e exclui uma esteira sem afetar a cópia", () => {
    const id = "est-0123456789abcdef0123456789abcdef";
    const original = {
      ...createDemoState(),
      drArchivedTaskIds: ["t5"],
      drTaskDetails: { t1: { title: "Roteiro editado" } },
      drPipelineSettings: { copywriting: { drStatusOrder: ["A fazer", "Em produção", "Em revisão", "Ajuste", "Backlog", "Concluída"] as const } },
    };
    const state = restoreDemoState(JSON.stringify(original));
    const duplicated = restoreDemoState(JSON.stringify(duplicateDemoDrPipeline(state, "copywriting", id)));
    const tasks = demoDrAllTasks(duplicated.drCreatedTasks, duplicated.drDeletedTaskIds);
    const cloned = tasks.filter((task) => task.pipeline === id);
    expect(cloned).toHaveLength(tasks.filter((task) => task.pipeline === "copywriting").length);
    const first = cloned.find((task) => task.title === "Roteiro editado")!;
    const hooks = cloned.find((task) => task.title === "Escrever hooks da próxima leva")!;
    expect(duplicated.drTaskDetails?.[first.id]?.relatedTaskIds).toContain(hooks.id);
    expect(duplicated.drTaskDetails?.[hooks.id]?.subtasks).toHaveLength(3);
    expect(duplicated.drArchivedTaskIds).toContain(hooks.id);
    expect(duplicated.drPipelineSettings?.[id]).toEqual(state.drPipelineSettings?.copywriting);
    const deleted = restoreDemoState(JSON.stringify(deleteDemoDrPipeline(duplicated, "copywriting")));
    expect(demoDrPipelineIds(deleted.drBoardViews, deleted.drDeletedPipelineIds)).not.toContain("copywriting");
    expect(demoDrPipelineIds(deleted.drBoardViews, deleted.drDeletedPipelineIds)).toContain(id);
    expect(demoDrAllTasks(deleted.drCreatedTasks, deleted.drDeletedTaskIds).filter((task) => task.pipeline === "copywriting")).toEqual([]);
    expect(deleted.drTaskDetails?.[first.id]?.relatedTaskIds).toContain(hooks.id);
    const removedCopy = deleteDemoDrPipeline(deleted, id);
    expect(demoDrPipelineIds(removedCopy.drBoardViews, removedCopy.drDeletedPipelineIds)).not.toContain(id);
    expect(removedCopy.drCreatedTasks).toEqual([]);
  });
});

it("a demo transfere os arquivos sem copiar os bytes nem mover o relatório", () => {
 const initial = createDemoState();
 const file = {id:"guia",organizationId:"demo-vertex",kind:"asset" as const,categoryKey:"cultura",title:"Guia",fileName:"guia.pdf",mimeType:"application/pdf",byteSize:100,publishedAt:"2026-12-01T00:00:00Z"};
 const report = {...file,id:"relatorio",kind:"report" as const,categoryKey:null};
 initial.assets = [];
 initial.uploadedDocuments = [file,report];
 const api = "/api/settings/asset-categories";
 expect(applyDemoRequest(initial,api+"?key=cultura").body).toEqual({count:1});
 const remove = (newTitle:string) => applyDemoRequest(initial,api,{method:"DELETE",body:JSON.stringify({key:"cultura",newTitle})});
 expect(remove("Governanca").status).toBe(409);
 const result = remove("A");
 const destinationKey = result.state.navigation.categories?.find(c=>c.title==="A")?.key;
 expect(destinationKey).toBeTruthy();
 expect(result.body).toEqual({movedCount:1,destinationKey});
 expect(result.state.uploadedDocuments).toEqual([{...file,categoryKey:destinationKey},report]);
 expect(initial.uploadedDocuments).toEqual([file,report]);
});

describe("Consulta na demonstração", () => {
 const ask = (state: ReturnType<typeof createDemoState>, question = "Como funciona a comunicação?") =>
  applyDemoRequest(state, "/api/assistant/ask", { method: "POST", body: JSON.stringify({ question }) });
 const history = (state: ReturnType<typeof createDemoState>, cursor = "") =>
  assistantHistoryPageSchema.parse(applyDemoRequest(state, "/api/assistant/history" + cursor).body);

 it("preserva versão e avaliação, isola a pessoa e consulta somente a publicação atual", () => {
  const result = ask(createDemoState());
  const {answer} = result.body as {answer: { auditId: string }};
  const source = assetQuestionAnswerSchema.parse(answer).citations[0];
  const vote = {method:"POST",body:JSON.stringify({auditId:answer.auditId,value:"util"})};
  const saved = applyDemoRequest(result.state,"/api/assistant/feedback",vote);
  const restored = restoreDemoState(JSON.stringify(saved.state));
  expect(restored.messages.at(-1)?.audit?.feedback).toBe("util");
  expect(history(restored).items[0]).toMatchObject({id:answer.auditId,citations:[source]});
  const other = {...restored, previewPersonId:"outra-pessoa"};
  expect(history(other).items).toEqual([]);
  expect(applyDemoRequest(other,"/api/assistant/feedback",vote).status).toBe(404);
  const revised = {...restored, assets:demoAssets.filter(a=>a.id===source.assetId).map(a=>({
   ...a,versionId:"revisao-2",versionNumber:"2",type:"sop" as const,
   content:{type:"doc" as const,content:[{type:"paragraph" as const,content:[{type:"text" as const,text:"Conferir o protocolo especial."}]}]},
  }))};
  const newest = ask(revised,"Qual protocolo especial?");
  const items = history(newest.state).items;
  expect(items[0]).toMatchObject({answer:"Conferir o protocolo especial.",citations:[{versionId:"revisao-2"}]});
  expect(items[1].citations[0]).toEqual({...source,href:"/demo/ativos-de-gestao/sops/"+source.assetId+"#objetivo"});
  const removed = ask({...newest.state, assets:[]});
  expect(history(removed.state).items[0]).toMatchObject({status:"insuficiente",citations:[]});
  expect(history(removed.state).items[1].citations).toEqual([]);
 });

 it("pagina da mais recente para a mais antiga e preserva o cursor após novas perguntas", () => {
  let state = createDemoState();
  for (let i=0;i<27;i++) state=ask(state,"Como funciona a comunicação "+i+"?").state;
  const first = history(state);
  expect(first.items).toHaveLength(25);
  expect(first.items[0].question).toContain("26?");
  const last = history(ask(state).state,"?cursor="+first.nextCursor);
  expect(last.items.map(item=>item.question)).toEqual(["Como funciona a comunicação 1?","Como funciona a comunicação 0?"]);
  expect(last.nextCursor).toBeNull();
  expect(applyDemoRequest(state,"/api/assistant/history?cursor=invalido").status).toBe(400);
 });
});

it("preserva publicações da metodologia e recusa edições de outra revisão", () => {
  const document = {
    title: "Revisar roteiro", category: "Operação", type: "sop" as const,
    content: { type: "doc" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text: "Revisar o texto" }] }] },
  };
  const created = changeDemoMethods(undefined, { action: "create", document });
  const id = created.items[0].id;
  const first = changeDemoMethods(created, { action: "publish", id, revision: 1 });
  const edit = { action: "save" as const, id, revision: 2, document: { ...document, title: "Revisar a peça" } };
  const newer = changeDemoMethods(first, edit);
  expect(() => changeDemoMethods(newer, edit)).toThrow(/outra aba/);
  expect(() => changeDemoMethods(first, { action: "publish", id, revision: 2 })).toThrow(/rascunho/);
  const second = changeDemoMethods(newer, { action: "publish", id, revision: 3 });
  const restored = restoreDemoState(JSON.stringify({ ...createDemoState(), adminMethods: second }));
  expect(restored.adminMethods?.items[0].versions.map(row => row.document.title)).toEqual(["Revisar a peça", "Revisar roteiro"]);
  expect(first.items[0].versions).toHaveLength(1);
  expect(restored.assets).toEqual(createDemoState().assets);
  expect(createDemoState().adminMethods).toBeUndefined();
  for (const method of ["GET", "POST"]) {
    expect(applyDemoRequest(restored, "/api/admin/methods", { method }).status).toBe(404);
  }
});

it("separa fala, responsabilidade e medição nas entrevistas da demo", () => {
  const [copy, video] = interviewSources;
  expect(() => readProcessInterview("reuniao-fora-do-exemplo")).toThrow();
  const first = reviewInterview(readProcessInterview(copy.source));
  expect(first.map(stage => stage.currentMinutes)).toEqual([45, 60, undefined]);
  expect(first.every(stage => !stage.owner && !stage.reviewed)).toBe(true);
  expect(reviewQuestions({ id: "copy", name: "Copy", stages: first }).join(" ")).toContain("relatos divergentes");
  const transcript = readProcessInterview(video.source);
  const stages = reviewInterview(transcript);
  expect(stages.map(stage => stage.returns)).toEqual([0, 4]);
  expect(stages[1].currentMinutes).toBeUndefined();
  const map = { id: "video", name: "Vídeo", stages, transcript, meeting: video.source };
  const evidence = {
    indicator: "Tempo", start: "2026-11-01", end: "2026-11-30", unit: "min",
    quality: "incompleto" as const, intervention: null, value: null, maturity: "",
    observation: "", record: "Entrevista de Vídeo", gaps: "Duração não informada",
  };
  const initial = { action: "diagnose" as const, revision: 0, processId: map.id, evidence };
  const history = recordDemoDiagnosis([], map, initial);
  expect(() => recordDemoDiagnosis(history, map, initial)).toThrow(/referência mudou/);
  stages[1].name = "Editar anúncio";
  const revised = recordDemoDiagnosis(history, map, { ...initial, revision: 1,
    evidence: { ...evidence, value: 20, quality: "medido", record: "Amostra de cinco entregas", gaps: "" } });
  const restored = restoreDemoState(JSON.stringify({ ...createDemoState(), processMaps: [map], processDiagnoses: revised }));
  expect(restored.processDiagnoses?.map(row => [row.version, row.snapshot.stages[1].name, row.evidence.value]))
    .toEqual([[1, "Editar o vídeo", null], [2, "Editar anúncio", 20]]);
  expect(restored.processMaps?.[0].stages[1].excerpt).toBe(transcript.split("\n").at(-1));
  expect(createDemoState().processDiagnoses).toBeUndefined();
});

it("autoriza só a síntese, fixa a versão e reaproveita o rascunho em lotes repetidos", () => {
  const document = {
    title: "Conferência", category: "Vídeo", type: "sop" as const,
    content: { type: "doc" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text: "Usar a lista original" }] }] },
  };
  const draft = changeDemoMethods(undefined, { action: "create", document });
  const id = draft.items[0].id;
  const adminMethods = changeDemoMethods(draft, { action: "publish", id, revision: 1 });
  const transcript = readProcessInterview(interviewSources[0].source);
  const map = { id: "copy", name: "Copy", transcript, stages: reviewInterview(transcript) };
  const processDiagnoses = recordDemoDiagnosis([], map, {
    action: "diagnose", revision: 0, processId: map.id, evidence: {
      indicator: "Tempo", start: "2026-11-01", end: "2026-11-30", unit: "min",
      quality: "incompleto", intervention: null, value: null, maturity: "",
      observation: "", record: "Registro privado", gaps: "Duração desconhecida",
    },
  });
  const release = { action: "release" as const, revision: 1, diagnosisId: processDiagnoses[0].id,
    proposal: "Revisar legendagem", reference: "Amostra mensal" };
  const state = authorizeDemoIntervention({ ...createDemoState(), adminMethods, processDiagnoses }, release);
  expect(authorizeDemoIntervention(state, release)).toBe(state);
  expect(() => authorizeDemoIntervention(state, { ...release, reference: "Outra" })).toThrow(/outra referência/);
  const [row] = demoEditorialRows(state);
  expect(JSON.stringify(row)).not.toMatch(/Registro privado|Minha etapa é/);
  const generate = { action: "generate" as const, organizationId: row.organizationId, id: row.id, frameworkId: id, version: 1 };
  expect(() => applyDemoEditorial(state, { ...generate, organizationId: crypto.randomUUID() })).toThrow(/empresa/);
  expect(() => applyDemoEditorial(state, { ...generate, version: 2 })).toThrow(/publicada/);
  const generated = applyDemoEditorial(state, generate);
  expect(applyDemoEditorial(generated, generate)).toBe(generated);
  expect(() => applyDemoEditorial(generated, { ...generate, version: 2 })).toThrow(/outra versão/);
  expect(answerDemoQuestion("legendagem", generated.assets).assetId).toBeNull();
  const restored = restoreDemoState(JSON.stringify(generated));
  const asset = demoEditorialRows(restored)[0].asset!;
  expect(asset.initial.content).toHaveLength(2);
  expect(asset.initial.content[1]).toEqual(document.content.content[0]);
  expect(asset.current).toEqual(asset.initial);
  const review = { action: "review" as const, id: row.id, organizationId: row.organizationId,
    assetId: asset.id, updatedAt: asset.updatedAt, minutes: 5, corrections: 1 };
  expect(() => applyDemoEditorial(restored, { ...review, updatedAt: "2025-01-01T00:00:00Z" })).toThrow(/mudou/);
  const reviewed = applyDemoEditorial(restored, review);
  expect(demoEditorialRows(reviewed)[0].asset).toMatchObject({ status: "rascunho", minutes: 5, corrections: 1 });
  const generation = reviewed.demoInterventions![0].generation!;
  expect(generation.generatedAt).toBeTruthy();
  const dated = { ...reviewed, demoInterventions: [{ ...reviewed.demoInterventions![0],
    generation: { ...generation, generatedAt: "2026-12-01T02:00:00.000Z" } }] };
  const editorial = (month: string) => costWorkspace.parse(demoMonthlyCosts(dated, month).body).sources.editorial;
  expect(editorial("2026-11")).toEqual({ drafts: 1, reviews: 1, corrections: 1, reviewMinutes: 5, generationMs: asset.ms });
  expect(editorial("2026-12").drafts).toBe(0);
  const reopened = restoreDemoState(JSON.stringify(reviewed));
  const latest = demoEditorialRows(reopened)[0].asset!;
  expect(latest.updatedAt).not.toBe(asset.updatedAt);
  expect(reopened.adminAssets).toEqual(restored.adminAssets);
  expect(() => applyDemoEditorial(reopened, { ...review, minutes: 3, corrections: 0 })).toThrow(/mudou/);
  expect(() => applyDemoEditorial(reopened, { ...review, action: "reject" })).toThrow(/mudou/);
  const fresh = { ...review, updatedAt: latest.updatedAt };
  expect(applyDemoEditorial(reopened, fresh)).toBe(reopened);
  const original = reopened.adminAssets![0];
  const edited = applyDemoAdminAssetRequest(reopened, "/api/admin/management-assets/" + asset.id, "PATCH", {
    expectedRevision: original.revision, title: "Conferência final", summary: original.summary, category: original.category,
    ownerLabel: original.ownerLabel, specialistId: null, changeNote: null, content: asset.initial,
  })!;
  expect(edited.state.adminAssets![0].title).toBe("Conferência final");
  expect(() => applyDemoEditorial(edited.state, fresh)).toThrow(/mudou/);
  const rejected = applyDemoEditorial(reopened, { ...fresh, action: "reject" });
  expect(demoEditorialRows(rejected)[0].asset?.status).toBe("arquivado");
  expect(applyDemoEditorial(rejected, generate)).toBe(rejected);
  expect(rejected.adminAssets).toHaveLength(1);
  expect(answerDemoQuestion("legendagem", rejected.assets).assetId).toBeNull();
});

it("detalha a estimativa inicial de dezembro uma vez e respeita a remoção dos lançamentos", () => {
  const month = "2026-12";
  const initial = createDemoState();
  const preview = demoMonthlyCosts({ ...initial, previewPersonId: "demo-camila" }, month);
  expect(preview.status).toBe(403);
  expect(preview.state.costMonths).toBeUndefined();
  const start = demoMonthlyCosts(initial, month);
  const { versions, sources } = costWorkspace.parse(start.body);
  expect(versions).toHaveLength(1);
  const { sheet } = versions[0];
  expect(sheet.expenses).toHaveLength(17);
  expect(sheet.intervals).toEqual([]);
  expect({ totalCents: monthlyCosts(sheet, sources).total, capacityHours: sheet.capacityHours })
    .toEqual(demoDrStructure(initial, month));
  for (const { id } of sources.people) {
    expect(sheet.expenses.filter(row => row.person === id).map(row => row.type))
      .toEqual(["salario", "encargos", "beneficio"]);
  }
  const restored = restoreDemoState(JSON.stringify(start.state));
  expect(costWorkspace.parse(demoMonthlyCosts(restored, month).body).versions).toEqual(versions);
  const cleared = demoMonthlyCosts(restored, month, {
    sheet: { ...sheet, expenses: [] }, reason: "Remover exemplos", revision: 1,
  });
  const reopened = costWorkspace.parse(demoMonthlyCosts(cleared.state, month).body);
  expect(reopened.versions.map(v => v.sheet.expenses.length)).toEqual([0, 17]);
  expect(costWorkspace.parse(demoMonthlyCosts(cleared.state, "2027-01").body).versions).toEqual([]);
});

it("custos da demo isolam a prévia, rejeitam vínculos inválidos e congelam o mês por revisão", () => {
  const month = "2026-11";
  const start = demoMonthlyCosts(createDemoState(), month);
  const { sources } = costWorkspace.parse(start.body);
  expect(sources.offers.some(row => row.name === "Atlas Essencial")).toBe(true);
  const person = sources.people[0].id;
  const expense = { person, type: "salario", name: "Teste", amount: 123456, basisPoints: null };
  const sheet = { month, capacityHours: 80, intervals: [], options: [], productivity: null, expenses: [expense] };
  const write = { sheet, reason: "Teste", revision: 0 };
  const result = demoMonthlyCosts(start.state, month, write);
  expect(result.status).toBe(200);
  const restored = restoreDemoState(JSON.stringify(result.state));
  const preview = { ...restored, previewPersonId: "demo-camila" };
  for (const command of [undefined, { ...write, revision: 1 }]) {
    const blocked = demoMonthlyCosts(preview, month, command);
    expect(blocked.status).toBe(403);
    expect(JSON.stringify(blocked.body)).not.toContain("123456");
    expect(blocked.state).toBe(preview);
  }
  for (const revision of [0, 1]) {
    const retry = demoMonthlyCosts(restored, month, { ...write, reason: "Repetição", revision });
    expect(retry.status).toBe(200);
    expect(costWorkspace.parse(retry.body).versions).toEqual(costWorkspace.parse(result.body).versions);
  }
  expect(demoMonthlyCosts(restored, month, { ...write, sheet: { ...sheet, capacityHours: 81 } }).status).toBe(409);
  expect(demoMonthlyCosts(restored, month, { ...write, revision: 1, sheet: {
    ...sheet, expenses: [{ ...expense, person: crypto.randomUUID() }],
  } }).status).toBe(400);
  const edited = { ...restored, drOfferEdits: { atlas: { name: "Nova Atlas" } } };
  expect(demoMonthlyCosts(edited, month, write).status).toBe(409);
  const refreshed = demoMonthlyCosts(edited, month, { ...write, revision: 1 });
  expect(costWorkspace.parse(refreshed.body).versions).toHaveLength(2);
  const other = "2027-01";
  const january = demoMonthlyCosts(edited, other, { ...write, sheet: { ...sheet, month: other, capacityHours: 120 } });
  expect(january.status).toBe(200);
  const november = costWorkspace.parse(demoMonthlyCosts(january.state, month).body);
  expect(november.versions).toHaveLength(1);
  expect(november.versions[0].sheet).toEqual(sheet);
  expect(november.versions[0].sources.offers).toEqual(sources.offers);
  expect(november.sources.offers[0].name).toBe("Nova Atlas");
  expect(november.sources.people[0].id).toBe(person);
});

it("arquivar a tarefa mantém as horas na oferta da competência e permite corrigir o custo", () => {
  const month = "2026-11";
  const start = demoMonthlyCosts(createDemoState(), month);
  const { sources } = costWorkspace.parse(start.body);
  const task = sources.tasks.find(row => row.name === "VSL - Atlas Essencial")!;
  expect(task.offer).toBeTruthy();
  const key = Object.entries(start.state.costLinks!).find(([,value]) => value === task.id)![0].slice(5);
  const sheet = { month, capacityHours: 8, productivity: null, options: [],
    expenses: [{ type: "fixo", name: "Estrutura", person: null, amount: 80000, basisPoints: null }],
    intervals: [{ task: task.id, person: sources.people[0].id, start: month+"-10T09:00", end: month+"-10T13:00" }] };
  const saved = demoMonthlyCosts(start.state, month, { sheet, reason: "Inicial", revision: 0 });
  const archived = changeDemoDrTaskLifecycle(saved.state, key, "archive");
  expect(archived.drArchivedTaskIds).toContain(key);
  const current = costWorkspace.parse(demoMonthlyCosts(archived, month).body);
  const totals = monthlyCosts(current.versions[0].sheet, current.sources);
  expect([...totals.byOffer]).toEqual([[task.offer, 40000]]);
  const correction = demoMonthlyCosts(archived, month, { revision: 1, reason: "Capacidade", sheet: { ...sheet, capacityHours: 10 } });
  const { versions } = costWorkspace.parse(correction.body);
  expect(versions.map(v => monthlyCosts(v.sheet, v.sources).byOffer.get(task.offer))).toEqual([32000,40000]);
});
