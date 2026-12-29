import { costWorkspace } from "@/lib/contracts/monthly-costs";
import { editorialRows } from "@/lib/contracts/editorial-generation";
import { methodCatalog } from "@/lib/contracts/method-catalog";
import { engineSchema, assignmentsSchema } from "@/lib/contracts/ai-catalog";
import { demoMetaSchema } from "@/lib/contracts/demo-meta";
import { demoAgentThreads } from "@/lib/contracts/local-agents";
import { administrativeCostsSchema, costMonthSchema } from "@/lib/contracts/administrative-cost";
import { evolutionSchema } from "@/lib/contracts/demo-evolution";
import { processWorkspace } from "@/lib/contracts/process-workspace";
import { processMapsSchema } from "@/lib/contracts/process-map";
import { squadBoardSchema } from "@/lib/contracts/squads";
import { activeRule, evaluateName, example, linkedOffer, requiredFields, rulesSchema, taskNamingRequirements, valuesSchema } from "@/lib/contracts/nomenclature";
import { z } from "zod";

import { demoReports } from "@/lib/data/demo/demo-data";
import { demoDrPropertySharesSchema, manualTaskCount, creativeBriefSchema, demoDrCreatedOffersSchema, demoDrTaskTypeSchema, demoDrOwners, demoDrStatusIdSchema, resolveDemoDrOffers, demoDrAllTasks, demoDrTaskSeeds, demoDrTasks, demoDrChecklist, demoDrSubtasks, demoDrTaskDescriptions, demoDrBoardIdentity, demoDrBoardDescriptions, demoDrPipelineIds, demoDrBoardNameLimit, demoDrDefaultBoardView, type DemoDrBoardView, type DemoDrBoardScope, type DemoDrWorkItem, type DemoDrTask, type DemoDrTaskFields, demoDrPipelineIdSchema, demoDrCustomPipelineIdSchema, type DemoDrPipelineId, demoDrBoardViewsSchema, demoDrBoardViewSchema, demoDrDefaultTagProperties, demoDrTaskDefaults, demoDrStatusEditsSchema, demoDrCustomStatusesSchema, demoDrCreatedTasksSchema, demoDrStatusOrderSchema, demoDrOfferEditsSchema, demoDrTagPropertiesSchema, demoDrTaskDetailsSchema, demoDrTaskStatusesSchema } from "@/lib/data/demo/demo-dr-operations";
import { assetQuestionCitationSchema, managementAssetDocumentSchema } from "@/lib/contracts/management-assets";
import { organizationSectorSchema, profileSettingsDataSchema } from "@/lib/contracts";
import { assetNavigationPreferencesSchema } from "@/lib/contracts/asset-navigation";
import { adminRoutineWriteSchema } from "@/lib/contracts/admin-adherence";
import { routineContactPolicyInputSchema } from "@/lib/contracts/routine-contacts";
import { resultBaselineSchema } from "@/lib/contracts/routine-results";
import { adminManagementAssetDetailSchema } from "@/lib/contracts/management-assets";
import { adminDeliveryPublicationSchema } from "@/lib/contracts/admin-operations";
import { agentGapReviewSchema } from "@/lib/contracts/agent-operations";
import { adminSpecialistSchema } from "@/lib/contracts/admin-operations";
import { acquisitionCampaignSchema, leadSchema } from "@/lib/contracts/admin";
import { customerDocumentSchema } from "@/lib/contracts/customer-documents";

import { pipelineMembershipSchema, type PipelineMembership } from "@/lib/contracts/pipeline-membership";
import { demoUser } from "./demo-workspaces";

export const demoDrPipelinePeople = [
  { id: demoUser.id, name: demoUser.name },
  { id: "demo-camila", name: "Camila Rocha" },
  { id: "demo-diego", name: "Diego Martins" },
  { id: "demo-rafael", name: "Rafael Nunes" },
];

const demoDrPipelineMembershipSchema = pipelineMembershipSchema.refine((members) =>
  Object.keys(members).every((id) => demoDrPipelinePeople.some((person) => person.id === id)));

const demoDrPipelineSettingsSchema = z.object({
  membership: demoDrPipelineMembershipSchema.optional(),
  editingMode: z.enum(["batch", "individual"]).optional(),
  taskDefaultsApplied: z.boolean().optional(),
  drTagProperties: demoDrTagPropertiesSchema.optional(),
  drStatusEdits: demoDrStatusEditsSchema.optional(),
  drCustomStatuses: demoDrCustomStatusesSchema.optional(),
  drStatusOrder: demoDrStatusOrderSchema.optional(),
});
export type DemoDrPipelineSettings = z.infer<typeof demoDrPipelineSettingsSchema>;

export const DEMO_STORAGE_KEY = "directscal:presentation:v1";
export const demoActionPointSchema = z.object({
  updatedAt: z.iso.datetime().optional(),
  lastTest: z.object({ id: z.uuid(), createdAt: z.iso.datetime() }).optional(),
  id: z.string().max(100),
  title: z.string().trim().min(1).max(200),
  assetId: z.string().max(100),
  leaderUserId: z.string().max(100),
  deadline: z.iso.date().nullable().default(null),
  frequency: z.enum(["diaria", "semanal", "quinzenal", "mensal"]).nullable().default(null),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  sendTime: z.string().regex(/^([01]\d|2[0-3]):[0-5][05]$/).nullable().default(null),
  scheduleStartsOn: z.iso.date().nullable().default(null),
  reason: z.string().max(2000),
  action: z.string().max(2000),
  continuity: z.string().max(2000),
});
export type DemoActionPoint = z.infer<typeof demoActionPointSchema>;
export const demoFollowUpCriterionSchema = z.object({
  id: z.string().max(100),
  fact: z.string().trim().min(1).max(300),
  source: z.string().trim().min(1).max(500),
  requiredFields: z.string().trim().min(1).max(300),
  question: z.string().trim().min(1).max(500),
  clarification: z.string().trim().min(1).max(500),
  evidence: z.enum(["relato", "registro"]),
});
export const demoFollowUpCycleSchema = z.object({
  number: z.number().int().min(1).max(3),
  period: z.string().max(100),
  response: z.string().max(1000).nullable(),
  results: z.array(z.object({ criterionId: z.string(), status: z.enum(["atendido", "parcial", "nao_atendido", "inconclusivo", "sem_resposta"]), explanation: z.string().max(500), evidence: z.enum(["relato", "registro_apresentado", "nenhuma"]) })).max(5),
});
export const demoFollowUpPlanSchema = z.object({
  actionPointId: z.string().max(100),
  version: z.number().int().min(1).max(20),
  status: z.enum(["rascunho", "ativo"]),
  assetId: z.string().max(100),
  assetVersionId: z.string().max(100),
  diagnosticId: z.string().max(100),
  diagnosticQuestion: z.string().trim().min(1).max(500),
  actionFrequency: demoActionPointSchema.shape.frequency,
  orientation: z.string().max(500),
  criteria: demoFollowUpCriterionSchema.array().min(1).max(5),
  cycles: demoFollowUpCycleSchema.array().max(3),
});
export type DemoFollowUpPlan = z.infer<typeof demoFollowUpPlanSchema>;
export type DemoFollowUpCriterion = z.infer<typeof demoFollowUpCriterionSchema>;
export type DemoFollowUpCycle = z.infer<typeof demoFollowUpCycleSchema>;
export const demoAiEngineSchema = engineSchema;
export const demoAiAssignmentsSchema = assignmentsSchema;
export type DemoAiEngine = z.infer<typeof demoAiEngineSchema>;
export type DemoAiAssignments = z.infer<typeof demoAiAssignmentsSchema>;
const surveySchema = z.object({ id: z.string().max(100), name: z.string().min(1).max(120), status: z.enum(["rascunho", "ativo", "encerrado"]), responses: z.number().int().min(0).max(10000), description: z.string().nullable().optional(), deadline: z.string().nullable().optional(), leaderIds: z.string().array().optional() });
export const testCapacitySchema = z.strictObject({
  offers: z.int().positive().optional(),
  creatives: z.int().positive().optional(),
});

const demoStateV1Schema = z.object({
  version: z.literal(1),
  surveys: z.array(surveySchema).max(50),
  records: z.array(z.object({ id: z.string(), actionId: z.string(), note: z.string().max(2000), status: z.enum(["aguardando", "validado", "devolvido"]) })).max(100),
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]), text: z.string().max(5000), assetId: z.string().nullable(),
    audit: z.object({
      id: z.uuid(), userId: z.string(), createdAt: z.iso.datetime({ offset: true }),
      citation: assetQuestionCitationSchema.omit({ href: true }).nullable(),
      feedback: z.enum(["util", "nao_util"]).optional(),
    }).optional(),
  })).max(100),
  sectors: organizationSectorSchema.array().optional(),
  profile: profileSettingsDataSchema.optional(),
  adminProfile: z.object({ name: z.string().trim().min(1).max(160), avatarUrl: z.string().max(2000000).nullable() }).optional(),
  metaAds: demoMetaSchema.optional(),
  slackConnected: z.boolean().default(true),
  assets: managementAssetDocumentSchema.array().optional(),
  navigation: assetNavigationPreferencesSchema.default({ order: [], icons: {} }),
  responseTokens: z.string().array().default([]),
  adminAssets: adminManagementAssetDetailSchema.array().max(100).optional(),
  adminMethods: methodCatalog.optional(),
  adminCampaigns: acquisitionCampaignSchema.array().max(50).optional(),
  adminLeads: leadSchema.array().max(200).optional(),
  adminDeletedAssetIds: z.string().array().max(100).optional(),
  adminRoutineChanges: adminRoutineWriteSchema.array().max(100).optional(),
  adminContactPolicies: routineContactPolicyInputSchema.array().max(100).optional(),
  adminBaselines: resultBaselineSchema.array().max(100).optional(),
  adminActionPoints: demoActionPointSchema.array().max(100).optional(),
  adminTestedActionPoints: z.string().array().max(100).optional(),
  adminFollowUpPlans: demoFollowUpPlanSchema.array().max(100).optional(),
  adminAiEngines: demoAiEngineSchema.array().max(30).optional(),
  adminAiAssignments: demoAiAssignmentsSchema.optional(),
  drPropertyShares: demoDrPropertySharesSchema.optional(),
  drPipelineSettings: z.partialRecord(demoDrPipelineIdSchema, demoDrPipelineSettingsSchema).optional(),
  drReadyAdsView: demoDrBoardViewSchema.pick({
    tabs: true, preferredTab: true, archivedPreferences: true, taskOrder: true, statusOrder: true,
    sort: true, columnOrder: true, hideAdUrl: true, visible: true, customVisible: true,
    owner: true, offerId: true, listGroup: true, collapsedGroups: true,
  }).partial().optional(),
  drTaskStatuses: demoDrTaskStatusesSchema.optional(),
  drTaskOrder: z.array(z.string()).optional(),
  drDeletedPipelineIds: z.array(demoDrPipelineIdSchema).optional(),
  drArchivedTaskIds: z.array(z.string()).optional(),
  drDeletedTaskIds: z.array(z.string()).optional(),
  drTaskDetails: demoDrTaskDetailsSchema.optional(),
  drTagProperties: demoDrTagPropertiesSchema.optional(),
  drOfferEdits: demoDrOfferEditsSchema.optional(),
  drCreatedOffers: demoDrCreatedOffersSchema.optional(),
  drBoardView: demoDrBoardViewSchema.optional(),
  drBoardViews: demoDrBoardViewsSchema.optional(),
  drCosts: administrativeCostsSchema.optional(),
  costMonths: z.record(costMonthSchema, costWorkspace.shape.versions).optional(),
  costLinks: z.record(z.string(), z.uuid()).optional(),
  testCapacity: z.record(costMonthSchema, testCapacitySchema).optional(),
  drStatusEdits: demoDrStatusEditsSchema.optional(),
  drCustomStatuses: demoDrCustomStatusesSchema.optional(),
  squadBoard: squadBoardSchema.refine(board => board.assignments.every(a => demoDrPipelinePeople.some(p => p.id === a.personId))).optional(),
  evolution: evolutionSchema.optional(),
  processMaps: processMapsSchema.optional(),
  processDiagnoses: processWorkspace.shape.diagnoses.optional(),
  demoInterventions: processWorkspace.shape.interventions.element.extend({
    id: z.uuid(),
    generation: editorialRows.element.shape.asset.unwrap().omit({
      updatedAt: true, status: true, owner: true, current: true,
    }).extend({
      generatedAt: z.iso.datetime().optional(),
      reviewRevision: z.int().nonnegative().max(2147483647).optional(),
    }).optional(),
  }).array().optional(),
  namingRules: rulesSchema.optional(),
  drCreatedTasks: demoDrCreatedTasksSchema.optional(),
  drLastAdByOffer: z.record(z.string(), z.int().nonnegative().max(999999999)).optional(),
  drStatusOrder: demoDrStatusOrderSchema.optional(),
  // Marca a conversão única das tags salvas para cinza (o padrão passou a ser cinza).
  drTagColorsGray: z.boolean().optional(),
  drLinkFileProps: z.boolean().optional(),
  adminPublications: adminDeliveryPublicationSchema.array().max(10).optional(),
  adminGapReviews: agentGapReviewSchema.array().max(100).optional(),
  adminSpecialists: adminSpecialistSchema.extend({ archived: z.boolean() }).array().max(30).optional(),
  deletedCompanyIds: z.string().array().max(10).optional(),
  adminAssignmentUpdatedAt: z.iso.datetime({ offset: true }).optional(),
  adminAssignedSpecialistId: z.string().nullable().optional(),
  uploadedDocuments: customerDocumentSchema.array().max(100).optional(),
});
export const DEMO_STATE_VERSION = 2;
export const demoStateSchema = demoStateV1Schema.extend({
  version: z.literal(DEMO_STATE_VERSION),
  agentThreads: demoAgentThreads.optional(),
  simulatedConnections: z.strictObject({
    notion: z.boolean().optional(),
    clickup: z.boolean().optional(),
    drive: z.boolean().optional(),
    meet: z.boolean().optional(),
  }).optional(),
});
export type DemoState = z.infer<typeof demoStateSchema> & { previewPersonId?: string };

export function demoDrPreviewRole(state: DemoState, pipeline: DemoDrPipelineId) {
  if (!state.previewPersonId) return "owner";
  if (!demoDrPipelinePeople.some(person => person.id === state.previewPersonId)) return "external";
  const members = demoDrPipelineMembership(state, pipeline);
  return Object.hasOwn(members, state.previewPersonId) ? members[state.previewPersonId] : "excluded";
}

function defaultVslRule() {
  return { ...example("vsl"), active: true };
}

export function createDemoState(): DemoState {
  return {
    version: DEMO_STATE_VERSION,
    namingRules: { vsl: defaultVslRule() },
    drTagColorsGray: true,
    drLinkFileProps: true,
    surveys: [
      ...demoReports.map(report => ({ id: report.diagnostic.id, name: report.diagnostic.name, status: "encerrado" as const, responses: report.responses.total })),
      { id: "demo-survey-active", name: "Pulso de acompanhamento", status: "ativo", responses: 12 },
    ],
    records: [{ id: "demo-record-1", actionId: "ap-001", note: "Daily realizada às 9h. Prioridades registradas e um impedimento encaminhado à liderança.", status: "aguardando" }],
    messages: [],
    navigation: { order: [], icons: {} },
    responseTokens: [],
    slackConnected: true,
  };
}

export function orderDemoDrTasks<T extends { id: string }>(tasks: T[], order: string[] = []): T[] {
  const positions = new Map(order.map((id, index) => [id, index]));
  return [...tasks].sort((a, b) => (positions.get(a.id) ?? order.length) - (positions.get(b.id) ?? order.length));
}

export function reorderDemoDrTask(state: DemoState, id: string, targetId: string, side: "before" | "after"): DemoState {
  if (id === targetId) return state;
  const tasks = orderDemoDrTasks(demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds), state.drTaskOrder);
  if (!tasks.some((task) => task.id === id) || !tasks.some((task) => task.id === targetId)) return state;
  const order = tasks.map((task) => task.id).filter((taskId) => taskId !== id);
  order.splice(order.indexOf(targetId) + (side === "after" ? 1 : 0), 0, id);
  return { ...state, drTaskOrder: order };
}

// A esteira de origem continua identificando o catálogo e o histórico de produção.
export function isDemoVideoAd(state: DemoState, task: DemoDrTask) {
  if (task.pipeline !== "video" || task.taskType === "vsl" || task.taskType === "creative_batch") return false;
  const tags = state.drTaskDetails?.[task.id]?.tags ?? demoDrTaskSeeds[task.id]?.tags ?? [];
  return !!task.creative || tags.includes("ads-video") || tags.includes("ads-imagem");
}

export function inDemoEditingSubtasks(state: DemoState, parent: DemoDrTask, item: DemoDrWorkItem) {
  if (parent.pipeline !== "video" || parent.taskType === "vsl" || !item.creative) return true;
  const id = parent.id + "~" + item.id;
  if (state.drArchivedTaskIds?.includes(id)) return true;
  const status = state.drTaskStatuses?.[id] ?? (item.done ? "Concluída" : "A fazer");
  return !state.drTaskDetails?.[id]?.readyAdMovedAt && status !== "Concluída";
}

export function inDemoEditingQueue(state: DemoState, task: DemoDrTask) {
  if (task.pipeline !== "video" || state.drArchivedTaskIds?.includes(task.id)) return true;
  const details = state.drTaskDetails?.[task.id];
  if (details?.readyAdMovedAt) return false;
  const items = details?.subtasks ?? demoDrSubtasks[task.id] ?? [];
  if (!items.some(item => item.creative)) return task.status !== "Concluída" || !isDemoVideoAd(state, task);
  return items.some(item => inDemoEditingSubtasks(state, task, item));
}

export function changeDemoDrSubtaskLifecycle(state: DemoState, parentId: string, ids: string[], action: "archive" | "restore" | "delete"): DemoState {
  const parent = state.drTaskDetails?.[parentId];
  const items = parent?.subtasks ?? demoDrSubtasks[parentId] ?? [];
  const selected = new Set(ids);
  const remaining = items.filter(item => !selected.has(`${parentId}~${item.id}`));
  if (!selected.size || items.length - remaining.length !== selected.size) return state;

  const archived = new Set(state.drArchivedTaskIds);
  for (const id of selected) {
    if (action === "archive") archived.add(id);
    else archived.delete(id);
  }
  const next = { ...state, drArchivedTaskIds: [...archived] };
  if (action !== "delete") return next;

  const drTaskDetails = { ...state.drTaskDetails, [parentId]: { ...parent, subtasks: remaining } };
  const drTaskStatuses = { ...state.drTaskStatuses };
  for (const id of selected) {
    delete drTaskDetails[id];
    delete drTaskStatuses[id];
  }
  return { ...next, drTaskDetails, drTaskStatuses };
}

export function changeDemoDrTaskLifecycle(state: DemoState, id: string, action: "archive" | "restore" | "delete"): DemoState {
  const tasks = demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds);
  if (!tasks.some((task) => task.id === id)) return state;
  const archived = state.drArchivedTaskIds ?? [];
  if (action === "archive") {
    return archived.includes(id) ? state : { ...state, drArchivedTaskIds: [...archived, id] };
  }
  const drArchivedTaskIds = archived.filter((entry) => entry !== id);
  if (action === "restore") return { ...state, drArchivedTaskIds };
  // Excluir a leva de edição não pode apagar peças que já mudaram de destino.
  const children = state.drTaskDetails?.[id]?.subtasks ?? demoDrSubtasks[id] ?? [];
  const pending = children.filter(item => !state.drTaskDetails?.[id + "~" + item.id]?.readyAdMovedAt);
  if (pending.length < children.length) {
    const kept = changeDemoDrSubtaskLifecycle(state, id, pending.map(item => id + "~" + item.id), "delete");
    return {
      ...kept, drArchivedTaskIds: kept.drArchivedTaskIds?.filter(key => key !== id),
      drTaskStatuses: { ...kept.drTaskStatuses, [id]: "Concluída" },
    };
  }
  // A semente é imutável; somente seus IDs precisam de registro de exclusão.
  const belongsToTask = (key: string) => key === id || key.startsWith(id + "~");
  const drTaskDetails = Object.fromEntries(Object.entries(state.drTaskDetails ?? {}).filter(([key]) => !belongsToTask(key)));
  for (const key of new Set([...Object.keys(demoDrTaskSeeds), ...Object.keys(drTaskDetails)])) {
    if (belongsToTask(key) || state.drDeletedTaskIds?.includes(key)) continue;
    const related = drTaskDetails[key]?.relatedTaskIds ?? demoDrTaskSeeds[key]?.relatedTaskIds;
    if (related?.includes(id)) {
      drTaskDetails[key] = { ...drTaskDetails[key], relatedTaskIds: related.filter((entry) => entry !== id) };
    }
  }
  return {
    ...state,
    drArchivedTaskIds: drArchivedTaskIds.filter(key => !belongsToTask(key)),
    drTaskOrder: state.drTaskOrder?.filter((taskId) => taskId !== id),
    drDeletedTaskIds: demoDrTasks.some((task) => task.id === id) ? [...(state.drDeletedTaskIds ?? []), id] : state.drDeletedTaskIds,
    drCreatedTasks: state.drCreatedTasks?.filter((task) => task.id !== id),
    drTaskDetails,
    drTaskStatuses: Object.fromEntries(Object.entries(state.drTaskStatuses ?? {}).filter(([key]) => !belongsToTask(key))),
  };
}

export function demoDrPipelineSettings(state: DemoState, pipeline: DemoDrPipelineId): DemoDrPipelineSettings {
  const { drTagProperties, drStatusEdits, drCustomStatuses, drStatusOrder } = state;
  if (pipeline === "kickoff") {
    return state.drPipelineSettings?.[pipeline] ?? {
      drStatusEdits: {
        "A fazer": { name: "Não iniciada" },
        "Em revisão": { name: "Em teste" },
        Ajuste: { name: "Pausada" },
        Concluída: { name: "Escalada" },
      },
      drStatusOrder: ["A fazer", "Em produção", "Backlog", "Em revisão", "Concluída", "Ajuste"],
    };
  }
  // Tráfego: cada cartão é um criativo; os status padrão viram as fases do teste.
  if (pipeline === "trafego" && !state.drPipelineSettings?.[pipeline]) {
    return {
      drTagProperties,
      drStatusEdits: {
        "A fazer": { name: "Aguardando teste" },
        "Em produção": { name: "Em teste" },
        "Em revisão": { name: "Em análise" },
        Concluída: { name: "Validado" },
        Ajuste: { name: "Rejeitado", color: "red" },
        Backlog: { name: "Backlog", color: "gray" },
      },
      drStatusOrder: ["A fazer", "Em produção", "Em revisão", "Concluída", "Ajuste", "Backlog"],
    };
  }
  return state.drPipelineSettings?.[pipeline] ?? (demoDrCustomPipelineIdSchema.safeParse(pipeline).success ? {} : { drTagProperties, drStatusEdits, drCustomStatuses, drStatusOrder });
}

export function demoDrPipelineMembership(state: DemoState, pipeline: DemoDrPipelineId): PipelineMembership {
  return state.drPipelineSettings?.[pipeline]?.membership ?? Object.fromEntries(
    demoDrPipelinePeople.map(({ id }) => [id, id === demoUser.id ? "leader" : "member"]),
  );
}

export function setDemoDrPipelineMembership(state: DemoState, pipeline: DemoDrPipelineId, membership: PipelineMembership, editingMode?: DemoDrPipelineSettings["editingMode"]): DemoState {
  const parsed = demoDrPipelineMembershipSchema.safeParse(membership);
  if (!parsed.success || !demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).includes(pipeline)) return state;
  return {
    ...state,
    drPipelineSettings: {
      ...state.drPipelineSettings,
      [pipeline]: {
        ...demoDrPipelineSettings(state, pipeline), membership: parsed.data,
        ...(pipeline === "copywriting" && editingMode && { editingMode }),
      },
    },
  };
}

export function getDemoDrBoardView(state: DemoState, scope: DemoDrBoardScope): DemoDrBoardView {
  if (scope === "copywriting") {
    return state.drBoardViews?.[scope] ?? state.drBoardView ?? demoDrDefaultBoardView;
  }
  return state.drBoardViews?.[scope] ?? demoDrDefaultBoardView;
}

// A tabela da demo renderiza todas as linhas de uma leva no navegador.
export const maxBatchCreatives = 500;

export function creativeSources(state: DemoState) {
  const offers = resolveDemoDrOffers(state.drOfferEdits, state.drCreatedOffers);
  const options: { value: string; label: string }[] = [];
  for (const task of demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds)) {
    if (state.drArchivedTaskIds?.includes(task.id)) continue;
    const details = state.drTaskDetails?.[task.id];
    const offerId = details?.offerId === undefined ? task.offerId : details.offerId;
    function add(value: string, title: string) {
      const fields = state.drTaskDetails?.[value];
      const sourceOfferId = fields?.offerId === undefined ? offerId : fields.offerId;
      const offer = offers.find(item => item.id === sourceOfferId);
      const name = fields?.title ?? title;
      options.push({ value, label: offer ? `${name} · ${offer.name}` : name });
    }
    if (task.editingSourceId) continue;
    if (task.creative || (task.pipeline === "trafego" && task.taskType === "operational")) add(task.id, task.title);
    for (const item of details?.subtasks ?? demoDrSubtasks[task.id] ?? []) {
      if (item.creative && !state.drArchivedTaskIds?.includes(`${task.id}~${item.id}`)) add(`${task.id}~${item.id}`, item.title);
    }
  }
  return options;
}

const taskCreationSchema = z.object({
  creativeBrief: creativeBriefSchema.optional(),
  title: z.string().trim().max(160), pipeline: demoDrPipelineIdSchema,
  status: demoDrStatusIdSchema, taskType: demoDrTaskTypeSchema,
  owner: z.string().trim().min(1).max(120), offerId: z.string().max(60).nullable(),
  useDefaultVsl: z.boolean().optional(),
  namingValues: valuesSchema.refine(values => Object.values(values).every(value => value.length <= 60)).optional(),
  newOfferName: z.string().trim().max(60).optional(),
});
export type DemoDrTaskCreation = z.infer<typeof taskCreationSchema>;

// Reaproveita campos configurados antes da inclusão dos seis padrões, inclusive IDs e opções.
export function demoDrTaskProperties(state: DemoState, pipeline: DemoDrPipelineId) {
  const { drTagProperties: saved, taskDefaultsApplied } = demoDrPipelineSettings(state, pipeline);
  if (!saved) return demoDrDefaultTagProperties;
  if (taskDefaultsApplied) return saved;
  const key = (name: string) => name.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const remaining = new Set(saved);
  const defaults = demoDrTaskDefaults.map(field => {
    const match = saved.find(item => item.id === field.id)
      ?? saved.find(item => remaining.has(item) && !demoDrTaskDefaults.some(other => other.id === item.id) && key(item.name) === key(field.name));
    if (match) remaining.delete(match);
    return match ?? field;
  });
  return [...defaults, ...remaining];
}

type TaskDetails = NonNullable<DemoState["drTaskDetails"]>[string];

const batchFieldNames = new Set(["canal", "editor", "pais", "produto", "kpi", "categoria", "link-copy", "link copy", "link da copy"]);

function creativeContext(state: DemoState, id: string) {
  const [parentId, itemId] = id.split("~");
  if (!itemId) return;
  const batch = state.drCreatedTasks?.find(task => task.id === parentId && task.taskType === "creative_batch");
  const parent = state.drTaskDetails?.[parentId];
  if (!batch || !parent?.subtasks?.some(item => item.id === itemId && item.creative)) return;
  const catalog = demoDrTaskProperties(state, batch.pipeline);
  const properties = catalog.filter(field => {
    const name = field.name.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return field.id !== "link-video" && (batchFieldNames.has(field.id) || batchFieldNames.has(name));
  });
  return { parent, properties, catalog, owner: parent.owner ?? batch.owner };
}

// A peça guarda só as exceções. Uma edição de País não congela Canal nem os demais campos.
export function creativeFields(state: DemoState, id: string, mode: "edit" | "delivery" = "edit"): TaskDetails | undefined {
  const context = creativeContext(state, id);
  if (!context) return;
  const own = state.drTaskDetails?.[id];
  const { parent, properties, owner } = context;
  const tags = [...(own?.tags ?? [])];
  const people = { ...own?.people };
  const urls = { ...own?.urls };
  for (const field of properties) {
    const key = field.id;
    if (field.type === "person" && parent.people?.[key]) people[key] ??= parent.people[key];
    if (field.type === "url" && parent.urls?.[key]) urls[key] ??= parent.urls[key];
    if (field.type !== "tags" && field.type !== "category") continue;
    if (own?.clearedBatchFields?.includes(key) || field.options.some(option => tags.includes(option.id))) continue;
    tags.push(...(parent.tags ?? []).filter(tag => field.options.some(option => option.id === tag)));
  }
  const fields = { ...own, owner: own?.owner ?? owner, tags, people, urls };
  if (mode === "edit") return fields;

  // O envio mantém também os materiais comuns, exceto o vídeo individual.
  const materials = { ...parent.urls };
  delete materials["link-video"];
  for (const field of context.catalog) {
    if (/^link (do )?v[ií]deo$/i.test(field.name)) delete materials[field.id];
  }
  if (!own?.tags) {
    const shared = new Set(properties.flatMap(field => field.options.map(option => option.id)));
    tags.push(...(parent.tags ?? []).filter(tag => !shared.has(tag)));
  }
  return {
    ...fields, people: { ...parent.people, ...people }, urls: { ...materials, ...urls },
    files: { ...parent.files, ...own?.files },
  };
}

export function creativeOverrides(state: DemoState, id: string, patch: Partial<DemoDrTaskFields>): TaskDetails {
  if (!patch.tags && !patch.people && !patch.urls) return patch;
  const context = creativeContext(state, id);
  if (!context) return patch;
  const { properties, parent } = context;
  const own = state.drTaskDetails?.[id];
  const result: TaskDetails = { ...patch };
  if (patch.people) result.people = { ...patch.people };
  if (patch.urls) result.urls = { ...patch.urls };
  const cleared = new Set(own?.clearedBatchFields);
  for (const field of properties) {
    const key = field.id;
    for (const group of ["people", "urls"] as const) {
      const values = result[group];
      if (values?.[key] && !own?.[group]?.[key] && JSON.stringify(values[key]) === JSON.stringify(parent[group]?.[key])) {
        delete values[key];
      }
    }
    if (!result.tags || (field.type !== "tags" && field.type !== "category")) continue;
    const matches = (tag: string) => field.options.some(option => option.id === tag);
    const inherited = (parent.tags ?? []).filter(matches);
    const selected = result.tags.filter(matches);
    if (!selected.length && (inherited.length || own?.tags?.some(matches))) cleared.add(key);
    if (selected.length) cleared.delete(key);
    if (selected.length === inherited.length && selected.every(tag => inherited.includes(tag)) && !own?.tags?.some(matches)) {
      result.tags = result.tags.filter(tag => !matches(tag));
    }
  }
  if (patch.tags) result.clearedBatchFields = [...cleared];
  return result;
}

function inheritedOfferTags(state: DemoState, pipeline: DemoDrPipelineId, offerId: string): string[] {
  const matching = demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds).filter(task => {
    const details = state.drTaskDetails?.[task.id];
    const effectiveOffer = details?.offerId !== undefined ? details.offerId : task.offerId;
    return task.pipeline === pipeline && effectiveOffer === offerId && !state.drArchivedTaskIds?.includes(task.id);
  }).sort((a, b) => Number(b.taskType === "mother") - Number(a.taskType === "mother"));
  const tags = matching.flatMap(task => state.drTaskDetails?.[task.id]?.tags ?? demoDrTaskSeeds[task.id]?.tags ?? []);
  const properties = demoDrTaskProperties(state, pipeline);
  const inherited = properties.flatMap(property => {
    if (property.type !== "tags" && property.type !== "category") return [];
    const valid = [...new Set(tags.filter(tag => property.options.some(option => option.id === tag)))];
    return property.type === "category" ? valid.slice(0, 1) : valid;
  });
  return [...new Set(inherited)].slice(0, 40);
}

export function demoNamingRules(state: DemoState) {
  return {
    vsl: defaultVslRule(),
    creative_batch: { ...example("creative_batch"), active: true },
    ...state.namingRules,
  };
}

export function previewTaskNames(state: DemoState, input: DemoDrTaskCreation) {
  const { taskType, namingValues, owner, title, newOfferName } = input;
  const rules = demoNamingRules(state);
  const taskRule = taskType === "vsl" && input.useDefaultVsl
    ? defaultVslRule()
    : activeRule(rules, taskType);
  const creativeRule = taskType === "creative_batch" ? activeRule(state.namingRules, "creative") : undefined;
  const creatingOffer = (taskType === "creative_batch" || taskType === "mother") && newOfferName !== undefined;
  const offerRule = creatingOffer ? activeRule(state.namingRules, "offer") : undefined;
  const offerResult = offerRule ? evaluateName(offerRule, { ...namingValues, custom: newOfferName ?? "" }) : null;
  const offerName = (offerResult && "name" in offerResult ? offerResult.name : newOfferName?.trim())?.replace(/\s+/g, " ");
  const offers = resolveDemoDrOffers(state.drOfferEdits, state.drCreatedOffers);
  const existing = creatingOffer
    ? offers.find(item => item.name.toLocaleLowerCase("pt-BR") === offerName?.toLocaleLowerCase("pt-BR"))
    : offers.find(item => item.id === input.offerId);
  const linked = { ...(offerName && { offer: offerName }), ...linkedOffer(existing), owner };
  const needsBatch = [taskRule, creativeRule].some(rule => requiredFields(rule).includes("batch"));
  const batch = needsBatch ? namingValues?.batch ?? String(1 + Math.max(0,
    ...(state.drCreatedTasks ?? []).filter(task => task.taskType === "creative_batch" && task.offerId === existing?.id)
      .map(task => Number(task.batch ?? 0)))) : undefined;
  const taskResult = taskRule ? evaluateName(taskRule, { ...namingValues, ...linked, ...(needsBatch && { batch }), custom: title }) : null;
  return {
    batch, taskRule, offerRule, creativeRule, linked, existing, offerName, creatingOffer,
    name: taskResult && "name" in taskResult ? taskResult.name : title.trim(),
    error: offerResult && "error" in offerResult ? offerResult.error : taskResult && "error" in taskResult ? taskResult.error : "",
  };
}

export function suggestedVslTitle(state: DemoState, task: DemoDrTask) {
  if (task.taskType !== "vsl" || !task.offerId) return;
  const input = { ...task, taskType: task.taskType, useDefaultVsl: true };
  const preview = previewTaskNames(state, input);
  if (preview.error || !preview.existing) return;
  const prefix = preview.name.slice(0, -task.title.trim().length);
  if (prefix && !task.title.startsWith(prefix)) return preview.name;
}

export function createDemoDrTask(state: DemoState, input: DemoDrTaskCreation) {
  const parsed = taskCreationSchema.safeParse(input);
  if (!parsed.success) throw new Error("Confira o título e os dados da tarefa.");
  const { pipeline, status, taskType, owner } = parsed.data;
  const { name: title, error, existing, offerName, batch, creativeRule, linked, creatingOffer } = previewTaskNames(state, parsed.data);
  const requirements = taskNamingRequirements(demoNamingRules(state), taskType);
  if (requirements.offer && !existing && !creatingOffer) throw new Error("Selecione uma oferta.");
  if (error) throw new Error(error);
  if (!title) throw new Error("Informe o título da tarefa.");
  if (requirements.owner && !demoDrOwners.includes(owner)) throw new Error("Selecione uma pessoa responsável.");
  if (!demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).includes(pipeline)) throw new Error("A esteira não está disponível.");

  const requestedName = offerName;
  if (creatingOffer && !requestedName) throw new Error("Informe o nome da nova oferta.");
  const newOffer = !existing && creatingOffer && requestedName
    ? { id: `of-${crypto.randomUUID().replaceAll("-", "")}`, name: requestedName,
        offerCode: parsed.data.namingValues?.offerCode, productCode: parsed.data.namingValues?.productCode,
        product: parsed.data.namingValues?.product } : null;
  const offerId = existing?.id ?? newOffer?.id ?? null;
  const creativeBrief = taskType === "creative_batch" ? parsed.data.creativeBrief : undefined;
  if (taskType === "creative_batch" && !creativeBrief) throw new Error("Informe as quantidades de hooks e bodies.");
  if (creativeBrief?.sourceId && !creativeSources(state).some(item => item.value === creativeBrief.sourceId)) {
    throw new Error("Selecione um criativo disponível.");
  }
  const created = state.drCreatedTasks ?? [];
  const createOfferRow = !!newOffer && pipeline !== "kickoff";
  if (manualTaskCount(created) + 1 + Number(createOfferRow) > 300 || (newOffer && (state.drCreatedOffers?.length ?? 0) >= 150)) {
    throw new Error("O limite de tarefas ou ofertas desta demonstração foi atingido.");
  }
  const id = `nt-${crypto.randomUUID().replaceAll("-", "")}`;
  const subtasks = [];
  let drLastAdByOffer = state.drLastAdByOffer;
  if (creativeBrief && offerId) {
    const { hooks, bodies } = creativeBrief;
    if (hooks * bodies > maxBatchCreatives) throw new Error(`A demo permite até ${maxBatchCreatives} criativos por leva.`);
    const lastAd = drLastAdByOffer?.[offerId] ?? 0;
    if (lastAd + bodies > 999999999) throw new Error("A numeração do anúncio excede nove dígitos.");
    const rule = creativeRule ?? example("creative");
    const names = new Set<string>();
    for (let ad = lastAd + 1; ad <= lastAd + bodies; ad++) {
      for (let hook = 1; hook <= hooks; hook++) {
        const values = {
          ...parsed.data.namingValues, ...linked, ...(batch !== undefined && { batch }), parent: title, custom: parsed.data.title,
          ad: String(ad), hook: String(hook),
        };
        const result = !creativeRule && !values.offerCode
          ? { name: `Anúncio ${ad} · Hook ${hook}` }
          : evaluateName(rule, values);
        if ("error" in result) throw new Error(result.error);
        if (names.has(result.name)) throw new Error("A regra de subtarefa gera nomes repetidos. Confira os blocos de anúncio e hook.");
        names.add(result.name);
        subtasks.push({ id: crypto.randomUUID(), title: result.name, done: false, creative: true, combination: { ad, hook } });
      }
    }
    drLastAdByOffer = { ...drLastAdByOffer, [offerId]: lastAd + bodies };
  }
  const createdAt = new Date().toISOString();
  const task = { id, pipeline, offerId, owner, title, taskType, batch, creativeBrief, createdAt };
  const offerRow = createOfferRow && newOffer ? { createdAt, id: `nt-${crypto.randomUUID().replaceAll("-", "")}`, pipeline: "kickoff" as const, offerId: newOffer.id, owner, title: newOffer.name } : null;
  const tags = taskType === "mother" && existing ? inheritedOfferTags(state, pipeline, existing.id) : [];
  const nextState: DemoState = {
    ...state,
    drCreatedTasks: [...created, task, ...(offerRow ? [offerRow] : [])],
    drCreatedOffers: newOffer ? [...(state.drCreatedOffers ?? []), newOffer] : state.drCreatedOffers,
    drTaskStatuses: { ...state.drTaskStatuses, [id]: status, ...(offerRow ? { [offerRow.id]: "A fazer" as const } : {}) },
    drLastAdByOffer,
    drTaskDetails: { ...state.drTaskDetails, [id]: { tags, ...(subtasks.length && { subtasks }) } },
  };
  return { state: nextState, taskId: id, offerId, offerTaskId: offerRow?.id };
}

export function copyDemoDrTask(state: DemoState, task: DemoDrTask, id: string, pipeline: DemoDrPipelineId, title: string, taskIds = new Map<string, string>()): DemoState {
  const source = state.drTaskDetails?.[task.id];
  const subtasks = source?.subtasks ?? demoDrSubtasks[task.id] ?? [];
  function copyDetails(sourceId: string) {
    const details = {
      ...demoDrTaskSeeds[sourceId],
      description: demoDrTaskDescriptions[sourceId] ?? "",
      checklist: demoDrChecklist[sourceId] ?? [],
      ...state.drTaskDetails?.[sourceId],
      readyAdMovedAt: undefined,
      readyAdStatus: undefined,
      comments: undefined,
      activity: undefined,
    };
    return { ...details, relatedTaskIds: details.relatedTaskIds?.map((related) => taskIds.get(related) ?? related) };
  }
  const drTaskStatuses = { ...state.drTaskStatuses, [id]: state.drTaskStatuses?.[task.id] ?? task.status };
  const drTaskDetails = { ...state.drTaskDetails, [id]: { ...copyDetails(task.id), title, subtasks } };
  for (const item of subtasks) {
    const sourceId = `${task.id}~${item.id}`;
    const subtaskId = `${id}~${item.id}`;
    drTaskDetails[subtaskId] = copyDetails(sourceId);
    drTaskStatuses[subtaskId] = state.drTaskStatuses?.[sourceId] ?? (item.done ? "Concluída" : "A fazer");
  }
  return {
    ...state, drTaskDetails, drTaskStatuses,
    drCreatedTasks: [...(state.drCreatedTasks ?? []), {
      id, title, pipeline, createdAt: new Date().toISOString(), owner: source?.owner ?? task.owner,
      offerId: source?.offerId !== undefined ? source.offerId : task.offerId,
      taskType: task.taskType, creative: task.creative, creativeBrief: task.creativeBrief, batch: task.batch,
    }],
  };
}

export function duplicateDemoDrPipeline(state: DemoState, sourceId: DemoDrPipelineId, targetId: DemoDrPipelineId): DemoState {
  if (!demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).includes(sourceId)) return state;
  if (demoDrPipelineIds(state.drBoardViews).includes(targetId)) return state;
  const tasks = orderDemoDrTasks(demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds), state.drTaskOrder).filter((task) => task.pipeline === sourceId);
  if (manualTaskCount(state.drCreatedTasks) + tasks.length > 300) return state;
  const ids = new Map(tasks.map((task) => [task.id, `nt-${crypto.randomUUID().replaceAll("-", "")}`]));
  const identity = demoDrBoardIdentity(sourceId, state.drBoardViews);
  let next: DemoState = {
    ...state,
    drBoardViews: { ...state.drBoardViews, [targetId]: {
      ...getDemoDrBoardView(state, sourceId),
      name: `${identity.name.slice(0, demoDrBoardNameLimit - 8).trimEnd()} (cópia)`,
      icon: identity.icon, iconColor: identity.color,
      description: getDemoDrBoardView(state, sourceId).description ?? demoDrBoardDescriptions[sourceId],
    } },
    drPipelineSettings: { ...state.drPipelineSettings, [targetId]: demoDrPipelineSettings(state, sourceId) },
  };
  for (const task of tasks) {
    const id = ids.get(task.id)!;
    next = copyDemoDrTask(next, task, id, targetId, state.drTaskDetails?.[task.id]?.title ?? task.title, ids);
    if (state.drArchivedTaskIds?.includes(task.id)) next = changeDemoDrTaskLifecycle(next, id, "archive");
  }
  return next;
}

export function deleteDemoDrPipeline(state: DemoState, pipeline: DemoDrPipelineId): DemoState {
  if (!demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).includes(pipeline)) return state;
  let next = state;
  for (const task of demoDrAllTasks(state.drCreatedTasks, state.drDeletedTaskIds).filter((task) => task.pipeline === pipeline)) {
    if (!state.drTaskDetails?.[task.id]?.readyAdMovedAt) next = changeDemoDrTaskLifecycle(next, task.id, "delete");
  }
  const drBoardViews = { ...next.drBoardViews };
  const drPipelineSettings = { ...next.drPipelineSettings };
  delete drBoardViews[pipeline];
  delete drPipelineSettings[pipeline];
  const drPropertyShares = next.drPropertyShares?.filter(share => share.source !== pipeline && share.target !== pipeline);
  return { ...next, drBoardViews, drPipelineSettings, drPropertyShares, drDeletedPipelineIds: [...(state.drDeletedPipelineIds ?? []), pipeline] };
}

// A v1 salvava o exemplo "VSL - Nome da oferta" sem indicar se era um padrão.
function migrateV1ToV2(previous: z.infer<typeof demoStateV1Schema>): DemoState {
  const state = withLinkFileProps(withGrayTagColors({ ...previous, version: 2 }));
  const rule = state.namingRules?.vsl;
  const blocks = rule?.blocks;
  const legacyTemplate = blocks?.length === 2 &&
    blocks[0].kind === "literal" && blocks[0].text === "VSL - " &&
    blocks[1].kind === "field" && blocks[1].field === "offer" &&
    blocks[1].format === "original" && blocks[1].width === 1;
  if (rule && !legacyTemplate) return state;
  return { ...state, namingRules: { ...state.namingRules, vsl: defaultVslRule() } };
}

export function loadDemoState(serialized: string | null) {
  if (serialized === null) return { state: createDemoState(), status: "empty" } as const;
  try {
    const raw: unknown = JSON.parse(serialized);
    const { version } = z.object({ version: z.number().int() }).parse(raw);
    if (version === 1) {
      const migrated = migrateV1ToV2(demoStateV1Schema.parse(raw));
      return { state: demoStateSchema.parse(migrated), status: "migrated" } as const;
    }
    return { state: demoStateSchema.parse(raw), status: "current" } as const;
  } catch {
    // O consumidor pode trabalhar em memória, mas não deve sobrescrever a origem.
    return { state: createDemoState(), status: "unreadable" } as const;
  }
}

export function restoreDemoState(serialized: string | null): DemoState {
  return loadDemoState(serialized).state;
}

// Tags criadas antes do padrão cinza viram cinza uma única vez; cores escolhidas depois são preservadas.
function withGrayTagColors(state: DemoState): DemoState {
  if (state.drTagColorsGray) return state;
  return {
    ...state,
    drTagColorsGray: true,
    drTagProperties: state.drTagProperties?.map((property) => ({
      ...property,
      color: "gray",
      options: property.options.map((option) => ({ ...option, color: option.color && "gray" })),
    })),
  };
}

// Anexos e links saíram da seção própria e viraram propriedades (URL e Arquivo). Uma única vez:
// garante as propriedades Links e Arquivos e move para elas o que cada tarefa já tinha.
function withLinkFileProps(state: DemoState): DemoState {
  if (state.drLinkFileProps) return state;
  const defaults = demoDrDefaultTagProperties.filter(({ id }) => id === "links" || id === "arquivos");
  const current = state.drTagProperties;
  const properties = current
    ? [...current, ...defaults.filter(({ id }) => !current.some((entry) => entry.id === id))].slice(0, 12)
    : undefined;
  const details = state.drTaskDetails && Object.fromEntries(Object.entries(state.drTaskDetails).map(([id, entry]) => {
    const { links, attachments, ...rest } = entry;
    return [id, {
      ...rest,
      ...(links?.length ? { urls: { ...rest.urls, links: [...(rest.urls?.links ?? []), ...links].slice(0, 20) } } : {}),
      ...(attachments?.length ? { files: { ...rest.files, arquivos: [...(rest.files?.arquivos ?? []), ...attachments].slice(0, 30) } } : {}),
    }];
  }));
  return { ...state, drLinkFileProps: true, drTagProperties: properties, drTaskDetails: details };
}

export function submitDemoResponse(state: DemoState, surveyId?: string): DemoState {
  const active = state.surveys.find(survey => survey.status === "ativo" && (!surveyId || survey.id === surveyId));
  if (!active) return state;
  return { ...state, surveys: state.surveys.map(survey => survey.id === active.id ? { ...survey, responses: survey.responses + 1 } : survey) };
}

export function reviewDemoRecord(state: DemoState, id: string, status: "validado" | "devolvido"): DemoState {
  return { ...state, records: state.records.map(record => record.id === id && record.status === "aguardando" ? { ...record, status } : record) };
}
