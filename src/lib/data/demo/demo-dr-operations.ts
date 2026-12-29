import { adColumns } from "@/lib/ad-performance";
import { copywritingIcon } from "@/lib/asset-navigation-icons";
import { demoSpecialist } from "@/lib/contracts/local-agents";
import { z } from "zod";
import { specialistNames } from "./demo-specialists";

export const demoDrAreas = [
  { id: "conversa", label: "Conversa" },
  { id: "comercial", label: "Ofertas" },
  { id: "esteiras", label: "Esteiras" },
  { id: "ativos", label: "Ativos operacionais" },
  { id: "acompanhamento", label: "Acompanhamento" },
  { id: "setup", label: "Setup" },
] as const;

export type DemoDrArea = (typeof demoDrAreas)[number]["id"];

export const demoDrOffers = [
  {
    id: "atlas", offerCode: "ATL", productCode: "MAT", name: "Atlas Essencial", product: "Método Atlas", producer: "Estúdio Nexo", status: "Em produção",
    description: "Oferta de entrada do Método Atlas para profissionais liberais que querem organizar a rotina financeira em 30 dias. VSL longa com advertorial de apoio; meta de validar dois ângulos no Tráfego antes de escalar.",
  },
  {
    id: "horizonte", offerCode: "HOR", productCode: "FHO", name: "Horizonte Pro", product: "Formação Horizonte", producer: "Casa Horizonte", status: "Em teste",
    description: "Formação avançada da Casa Horizonte para quem já vende online e quer estruturar uma equipe comercial. Funil com webinar e aplicação; em teste com criativos de prova social.",
  },
];

const createdOfferIdSchema = z.string().regex(/^of-[a-f0-9]{32}$/);
const offerIdSchema = z.union([z.literal(demoDrOffers.map(({ id }) => id)), createdOfferIdSchema]);
export const demoDrCreatedOffersSchema = z.array(z.object({
  id: createdOfferIdSchema,
  offerCode: z.string().max(60).optional(),
  productCode: z.string().max(60).optional(),
  product: z.string().max(60).optional(),
  name: z.string().trim().min(1).max(60),
})).max(150);
export type DemoDrCreatedOffer = z.infer<typeof demoDrCreatedOffersSchema>[number];

export const demoDrPipelines = [
  { id: "kickoff", label: "Ofertas", icon: "rocket" },
  { id: "copywriting", label: "Copywriting", icon: copywritingIcon },
  { id: "video", label: "Vídeo", icon: "clapperboard" },
  { id: "devops", label: "DevOps", icon: "code-xml" },
  { id: "contingencia", label: "Contingência", icon: "life-buoy" },
  { id: "trafego", label: "Tráfego", icon: "megaphone" },
] as const;

type CustomPipelineId = `est-${string}`;
export const demoDrCustomPipelineIdSchema = z.custom<CustomPipelineId>(
  (value) => typeof value === "string" && /^est-[a-f0-9]{32}$/.test(value),
);
export const demoDrPipelineIdSchema = z.union([
  z.literal(demoDrPipelines.map(({ id }) => id)),
  demoDrCustomPipelineIdSchema,
]);
export type DemoDrPipelineId = z.infer<typeof demoDrPipelineIdSchema>;
export const demoDrStatuses = ["A fazer", "Em produção", "Em revisão", "Ajuste", "Backlog", "Concluída"] as const;
export type DemoDrBaseStatus = (typeof demoDrStatuses)[number];
// Status criados no quadro de Copywriting usam IDs "st-…"; os fixos continuam pelo nome original.
export type DemoDrCustomStatusId = `st-${string}`;
export type DemoDrStatus = DemoDrBaseStatus | DemoDrCustomStatusId;
export const demoDrCustomStatusIdSchema = z.custom<DemoDrCustomStatusId>(
  (value) => typeof value === "string" && /^st-[a-z0-9-]{4,40}$/.test(value),
);
export const demoDrStatusIdSchema = z.union([z.enum(demoDrStatuses), demoDrCustomStatusIdSchema]);

export const demoDrTaskTypeSchema = z.enum(["mother", "creative_batch", "vsl", "operational"]);
export type DemoDrTaskType = z.infer<typeof demoDrTaskTypeSchema>;
export const demoDrTaskTypeLabels: Record<DemoDrTaskType, string> = {
  vsl: "Tarefa de VSL", mother: "Tarefa mãe", creative_batch: "Leva de criativos", operational: "Operacional",
};

export const creativeBriefSchema = z.object({
  hooks: z.int().positive(),
  bodies: z.int().positive(),
  sourceId: z.string().min(1).max(180).nullable(),
});

export type DemoDrTask = {
  editingSourceId?: string;
  creativeBrief?: z.infer<typeof creativeBriefSchema>;
  creative?: boolean;
  createdAt?: string;
  id: string;
  offerId: string | null;
  title: string;
  pipeline: DemoDrPipelineId;
  owner: string;
  status: DemoDrStatus;
  taskType?: DemoDrTaskType;
  batch?: string;
};

export const demoDrTasks: DemoDrTask[] = [
  { id: "t19", offerId: "atlas", title: "Atlas Essencial", pipeline: "kickoff", owner: "Camila Rocha", status: "Em produção" },
  { id: "t20", offerId: "horizonte", title: "Horizonte Pro", pipeline: "kickoff", owner: "Diego Martins", status: "Em revisão" },
  { id: "t1", taskType: "vsl", offerId: "atlas", title: "VSL - Atlas Essencial", pipeline: "copywriting", owner: "Camila Rocha", status: "Em revisão" },
  { id: "t2", offerId: "atlas", title: "Editar primeira leva de anúncios", pipeline: "video", owner: "Rafael Nunes", status: "Em produção" },
  { id: "t3", offerId: "horizonte", title: "Conferir criativos do teste", pipeline: "trafego", owner: "Diego Martins", status: "A fazer" },
  { id: "t4", offerId: null, title: "Revisar checklist de publicação", pipeline: "devops", owner: "Rafael Nunes", status: "A fazer" },
  { id: "t5", offerId: "atlas", title: "Escrever hooks da próxima leva", pipeline: "copywriting", owner: "Camila Rocha", status: "Em produção" },
  { id: "t6", taskType: "vsl", offerId: "horizonte", title: "VSL - Horizonte Pro", pipeline: "copywriting", owner: "Diego Martins", status: "A fazer" },
  { id: "t7", taskType: "vsl", offerId: "atlas", title: "VSL - Atlas Essencial - Headlines", pipeline: "copywriting", owner: "Rafael Nunes", status: "A fazer" },
  { id: "t8", offerId: "horizonte", title: "Revisar o briefing do advertorial", pipeline: "copywriting", owner: "Camila Rocha", status: "A fazer" },
  { id: "t9", offerId: "horizonte", title: "Montar o roteiro dos anúncios de teste", pipeline: "copywriting", owner: "Diego Martins", status: "Em produção" },
  { id: "t10", offerId: "atlas", title: "Redigir a abertura do advertorial", pipeline: "copywriting", owner: "Rafael Nunes", status: "Em produção" },
  { id: "t11", offerId: "horizonte", title: "Revisar as chamadas dos anúncios estáticos", pipeline: "copywriting", owner: "Rafael Nunes", status: "Em revisão" },
  { id: "t12", offerId: "atlas", title: "Validar as promessas da página de vendas", pipeline: "copywriting", owner: "Diego Martins", status: "Em revisão" },
  { id: "t13", offerId: "atlas", title: "Ajustar os hooks após a revisão", pipeline: "copywriting", owner: "Camila Rocha", status: "Ajuste" },
  { id: "t14", taskType: "vsl", offerId: "horizonte", title: "VSL - Horizonte Pro - Microlead", pipeline: "copywriting", owner: "Rafael Nunes", status: "Ajuste" },
  { id: "t15", offerId: "atlas", title: "Mapear novos ângulos para a próxima leva", pipeline: "copywriting", owner: "Diego Martins", status: "Backlog" },
  { id: "t16", offerId: "horizonte", title: "Levantar referências para o mercado francês", pipeline: "copywriting", owner: "Camila Rocha", status: "Backlog" },
  { id: "t17", offerId: "atlas", title: "Finalizar a copy da primeira leva", pipeline: "copywriting", owner: "Diego Martins", status: "Concluída" },
  { id: "t18", taskType: "vsl", offerId: "horizonte", title: "VSL - Horizonte Pro - Versão curta", pipeline: "copywriting", owner: "Rafael Nunes", status: "Concluída" },
  { id: "t21", taskType: "vsl", offerId: "atlas", title: "Editar VSL - Atlas Essencial", pipeline: "video", owner: "Diego Martins", status: "Em revisão" },
  { id: "t22", offerId: "horizonte", title: "Gravar depoimentos da Horizonte Pro", pipeline: "video", owner: "Camila Rocha", status: "Em produção" },
  { id: "t23", offerId: "horizonte", title: "Editar anúncios de teste da Horizonte Pro", pipeline: "video", owner: "Rafael Nunes", status: "Concluída" },
  // Criativos no Tráfego: cada cartão é um criativo. Na esteira, A fazer = Aguardando teste, Em produção = Em teste,
  // Em revisão = Em análise, Concluída = Validado e Ajuste = Rejeitado (demoDrPipelineSettings).
  { id: "t24", creative: true, offerId: "atlas", title: "Criativo 01 · Hook de problema", pipeline: "trafego", owner: "Diego Martins", status: "Concluída" },
  { id: "t25", creative: true, offerId: "atlas", title: "Criativo 02 · Hook de prova", pipeline: "trafego", owner: "Diego Martins", status: "Ajuste" },
  { id: "t26", creative: true, offerId: "atlas", title: "Criativo 03 · Hook de objeção", pipeline: "trafego", owner: "Rafael Nunes", status: "Em revisão" },
  { id: "t27", creative: true, offerId: "atlas", title: "Criativo 04 · Depoimento curto", pipeline: "trafego", owner: "Rafael Nunes", status: "Em produção" },
  { id: "t28", creative: true, offerId: "atlas", title: "Criativo 05 · Estático de oferta", pipeline: "trafego", owner: "Diego Martins", status: "A fazer" },
  { id: "t29", creative: true, offerId: "atlas", title: "Criativo 06 · Carrossel de provas", pipeline: "trafego", owner: "Rafael Nunes", status: "Ajuste" },
  { id: "t30", creative: true, offerId: "horizonte", title: "Criativo 01 · Demonstração do método", pipeline: "trafego", owner: "Diego Martins", status: "Concluída" },
  { id: "t31", creative: true, offerId: "horizonte", title: "Criativo 02 · Hook de curiosidade", pipeline: "trafego", owner: "Diego Martins", status: "Concluída" },
  { id: "t32", creative: true, offerId: "horizonte", title: "Criativo 03 · Estático de bônus", pipeline: "trafego", owner: "Rafael Nunes", status: "Ajuste" },
  { id: "t33", creative: true, offerId: "horizonte", title: "Criativo 04 · Antes e depois", pipeline: "trafego", owner: "Diego Martins", status: "Em produção" },
];

// Histórico fictício de fases das tarefas da semente: cada entrada é a entrada da tarefa num status, em horário
// de Brasília. O último status coincide com o status inicial da tarefa. Movimentações feitas na demo somam-se a
// este histórico pelas linhas de Atividade com `move`.
type DemoDrHistorySeed = [DemoDrBaseStatus, string][];
const historySeeds: Record<string, DemoDrHistorySeed> = {
  t1: [["A fazer", "12-12 10:00"], ["Em produção", "12-14 09:00"], ["Em revisão", "12-17 15:00"]],
  t2: [["A fazer", "12-13 11:00"], ["Em produção", "12-15 09:00"]],
  t3: [["A fazer", "12-17 09:00"]],
  t5: [["A fazer", "12-15 14:00"], ["Em produção", "12-16 09:00"]],
  t6: [["A fazer", "12-15 11:00"]],
  t7: [["A fazer", "12-16 10:00"]],
  t8: [["Backlog", "12-12 10:00"], ["A fazer", "12-16 09:00"]],
  t9: [["A fazer", "12-14 10:00"], ["Em produção", "12-16 09:00"]],
  t10: [["A fazer", "12-15 16:00"], ["Em produção", "12-17 09:00"]],
  t11: [["A fazer", "12-11 10:00"], ["Em produção", "12-14 09:00"], ["Em revisão", "12-16 16:00"]],
  t12: [["A fazer", "12-12 09:30"], ["Em produção", "12-15 09:00"], ["Em revisão", "12-17 11:00"]],
  t13: [["A fazer", "12-13 10:00"], ["Em produção", "12-15 09:00"], ["Em revisão", "12-16 14:00"], ["Ajuste", "12-17 10:00"]],
  t14: [["A fazer", "12-13 09:00"], ["Em produção", "12-16 09:00"], ["Em revisão", "12-17 10:00"], ["Ajuste", "12-18 09:00"]],
  t15: [["Backlog", "12-11 15:00"]],
  t16: [["Backlog", "12-10 11:00"]],
  t17: [["A fazer", "12-08 10:00"], ["Em produção", "12-10 09:00"], ["Em revisão", "12-12 14:00"], ["Ajuste", "12-14 10:00"], ["Em revisão", "12-14 17:00"], ["Concluída", "12-15 16:00"]],
  t18: [["A fazer", "12-09 10:00"], ["Em produção", "12-11 09:00"], ["Em revisão", "12-14 15:00"], ["Concluída", "12-16 12:00"]],
  t21: [["A fazer", "12-14 10:00"], ["Em produção", "12-15 09:00"], ["Em revisão", "12-18 16:00"]],
  t22: [["A fazer", "12-15 09:00"], ["Em produção", "12-17 10:00"]],
  t23: [["A fazer", "12-10 09:00"], ["Em produção", "12-11 10:00"], ["Em revisão", "12-13 14:00"], ["Concluída", "12-15 11:00"]],
  t24: [["A fazer", "12-09 10:00"], ["Em produção", "12-10 09:00"], ["Em revisão", "12-13 09:00"], ["Concluída", "12-14 11:00"]],
  t25: [["A fazer", "12-09 10:00"], ["Em produção", "12-10 09:00"], ["Ajuste", "12-12 18:00"]],
  t26: [["A fazer", "12-12 10:00"], ["Em produção", "12-15 09:00"], ["Em revisão", "12-18 10:00"]],
  t27: [["A fazer", "12-15 10:00"], ["Em produção", "12-17 09:00"]],
  t28: [["A fazer", "12-18 14:00"]],
  t29: [["A fazer", "12-10 10:00"], ["Em produção", "12-11 09:00"], ["Ajuste", "12-14 18:00"]],
  t30: [["A fazer", "12-11 10:00"], ["Em produção", "12-12 09:00"], ["Em revisão", "12-15 10:00"], ["Concluída", "12-16 15:00"]],
  t31: [["A fazer", "12-11 10:00"], ["Em produção", "12-12 09:00"], ["Concluída", "12-15 17:00"]],
  t32: [["A fazer", "12-12 11:00"], ["Em produção", "12-13 09:00"], ["Ajuste", "12-16 18:00"]],
  t33: [["A fazer", "12-16 10:00"], ["Em produção", "12-18 09:00"]],
};
export const demoDrStatusHistorySeeds: Record<string, { to: DemoDrStatus; at: string }[]> = Object.fromEntries(
  Object.entries(historySeeds).map(([id, entries]) => [id, entries.map(([to, when]) => {
    const [day, time] = when.split(" ");
    return { to, at: new Date(`2026-${day}T${time}:00-03:00`).toISOString() };
  })]),
);

// Tarefas criadas no quadro (botão Nova tarefa da coluna). O status fica em drTaskStatuses e os demais
// campos editados em drTaskDetails, como nas tarefas da semente.
const demoDrCreatedTaskIdSchema = z.string().regex(/^nt-[a-z0-9]{4,40}$/);
// Os cartões gerados pela passagem para edição não consomem as vagas de criação manual.
export function manualTaskCount(tasks: { editingSourceId?: string }[] = []) {
  return tasks.filter(task => !task.editingSourceId).length;
}

export const demoDrCreatedTasksSchema = z.array(z.object({
  editingSourceId: z.union([demoDrCreatedTaskIdSchema, z.string().regex(/^t\d+$/), z.string().regex(/^[^~]+~[^~]+$/).max(180)]).optional(),
  id: demoDrCreatedTaskIdSchema,
  createdAt: z.iso.datetime().optional(),
  pipeline: demoDrPipelineIdSchema,
  offerId: z.string().max(60).nullable(),
  owner: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(160),
  taskType: demoDrTaskTypeSchema.optional(),
  creativeBrief: creativeBriefSchema.optional(),
  creative: z.boolean().optional(),
  batch: z.string().regex(/^\d{1,9}$/).optional(),
})).refine(tasks => manualTaskCount(tasks) <= 300);
export type DemoDrCreatedTask = z.infer<typeof demoDrCreatedTasksSchema>[number];

// Semente e tarefas criadas, na forma da semente (status inicial A fazer; o salvo vem de drTaskStatuses).
export function demoDrAllTasks(created?: DemoDrCreatedTask[], deletedIds: string[] = []): DemoDrTask[] {
  return [...demoDrTasks, ...(created ?? []).map((task) => ({ ...task, status: "A fazer" as DemoDrStatus }))].filter(({ id }) => !deletedIds.includes(id));
}

export const demoDrTaskStatusesSchema = z.record(z.string(), demoDrStatusIdSchema);
export const demoDrOwners = Array.from(new Set(demoDrTasks.map(({ owner }) => owner))).sort((a, b) => a.localeCompare(b, "pt-BR"));
// Os responsáveis usam as pessoas da demo que têm retrato em public/demo/avatars.
export const demoDrOwnerAvatars: Record<string, string> = {
  "Camila Rocha": "/demo/avatars/camila-rocha.png",
  "Diego Martins": "/demo/avatars/diego-martins.png",
  "Rafael Nunes": "/demo/avatars/rafael-nunes.png",
};
// Nomes usados antes dos retratos. Converter mantém válido o estado salvo no navegador,
// que seria descartado por inteiro se o nome antigo falhasse na validação.
const legacyOwners: Record<string, string> = {
  "Marina Costa": "Camila Rocha", "Lívia Rocha": "Diego Martins", "Rafael Lima": "Rafael Nunes",
};
export const demoDrPriorities = ["Baixa", "Normal", "Alta", "Urgente"] as const;
// Etiquetas em propriedades, como colunas multisseleção do Notion: cada propriedade tem nome, cor e opções.
// A oferta e o tipo de tarefa são campos estruturados. As etiquetas continuam nas propriedades personalizadas.
export const demoDrTagColors = ["gray", "blue", "purple", "teal", "orange", "red"] as const;
export type DemoDrTagColor = (typeof demoDrTagColors)[number];
// Configuração da visão do quadro: propriedades visíveis nos cartões e filtros.
export const demoDrBoardFields = ["owner", "offer", "priority", "dates", "tags"] as const;
export type DemoDrBoardField = (typeof demoDrBoardFields)[number];
export const demoDrBoardNameLimit = 60;
export const demoDrSortLabels = {
  createdAt: "Data de criação", title: "Nome", offer: "Oferta", owner: "Responsável",
  priority: "Prioridade", startOn: "Data de início", dueOn: "Prazo", status: "Status", pipeline: "Esteira",
};
const sortField = z.union([z.enum([...Object.keys(demoDrSortLabels), ...adColumns.map(c => c.id)]), z.string().regex(/^prop:[a-z0-9-]{1,80}$/)]);
const taskCollator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

export function sortDemoDrTasks(rows: DemoDrTask[], direction: "asc" | "desc",
  value: (task: DemoDrTask, index: number) => string | number | undefined) {
  return rows.map((task, index) => ({ task, key: value(task, index) })).sort(({ key: a }, { key: b }) => {
    if (a === undefined || a === "") return b === undefined || b === "" ? 0 : 1;
    if (b === undefined || b === "") return -1;
    const order = typeof a === "number" && typeof b === "number" ? a - b : taskCollator.compare(String(a), String(b));
    return direction === "asc" ? order : -order;
  }).map(({ task }) => task);
}

// Descartar apenas a preferência removida mantém as abas e tarefas salvas na demo.
function withoutLegacyCost(value: unknown) {
  return Array.isArray(value) ? value.filter(field => field !== "cost") : value;
}

const boardPreferences = z.object({
  taskOrder: z.array(z.string()).optional(),
  collapsedGroups: z.array(z.string()).optional(),
  statusOrder: z.array(demoDrStatusIdSchema).optional(),
  statusDisplay: z.partialRecord(demoDrStatusIdSchema, z.object({
    hidden: z.boolean().optional(),
    color: z.enum(demoDrTagColors).optional(),
  })).optional(),
  hideAdUrl: z.boolean().optional(),
  columnOrder: z.preprocess(withoutLegacyCost, z.array(z.string().regex(/^(?:pipeline|status|owner|offer|priority|dates|createdAt|actions|adSpend|adRevenue|adRoas|adRoi|adUrl|prop:(?:[a-z0-9-]{1,80}:)?[a-z0-9-]{1,80})$/))
    .refine((ids) => new Set(ids).size === ids.length)).optional(),
  visible: z.preprocess(withoutLegacyCost, z.array(z.enum(demoDrBoardFields)).max(demoDrBoardFields.length)),
  // IDs das propriedades personalizadas visíveis nos cartões. Ausente: segue o antigo interruptor "tags" (todas ou nenhuma).
  customVisible: z.array(z.string().max(100)).optional(),
  offerId: z.string().max(60),
  owner: z.string().max(120),
  // Pinta cada coluna com um tom leve da cor do status.
  colorColumns: z.boolean().optional(),
  // Agrupamento da Lista: por status, por oferta ou por uma propriedade Tags/Categoria (`prop:<id>`). Ausente, sem grupos.
  sort: z.preprocess(value =>
    value && typeof value === "object" && "field" in value && value.field === "cost" ? undefined : value,
    z.object({ field: sortField, direction: z.enum(["asc", "desc"]) }).optional()),
  listGroup: z.string().regex(/^(status|offer|prop:[a-z0-9:-]{1,140})$/).optional(),
});
export type DemoDrBoardPreferences = z.infer<typeof boardPreferences>;

const boardTabId = z.union([z.literal("todas"), z.uuid()]);
const boardTabs = z.array(z.object({
  id: boardTabId,
  preferences: boardPreferences.optional(),
  name: z.string().trim().min(1).max(demoDrBoardNameLimit),
  layout: z.enum(["kanban", "lista"]),
})).refine((tabs) => {
  const names = tabs.map(({ name }) => name.toLocaleLowerCase("pt-BR"));
  return tabs[0]?.id === "todas" && tabs[0].name === "Todas" && !names.includes("arquivadas")
    && new Set(names).size === tabs.length && new Set(tabs.map(({ id }) => id)).size === tabs.length;
});
export type DemoDrBoardTab = z.infer<typeof boardTabs>[number];

export const demoDrBoardViewSchema = boardPreferences.extend({
  // Capa do cabeçalho da esteira; ausente, sem capa.
  cover: z.enum(demoDrTagColors).optional(),
  // Descrição livre da esteira, abaixo do título na capa.
  description: z.string().max(280).optional(),
  // Imagem da capa, já reduzida no navegador (JPEG em data URL). Tem prioridade sobre a cor.
  coverImage: z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).max(1_200_000).optional(),
  archivedPreferences: boardPreferences.optional(),
  tabs: boardTabs.optional(),
  preferredTab: z.union([boardTabId, z.enum(["kanban", "lista"])]).optional(),
  name: z.string().trim().min(1).max(demoDrBoardNameLimit).optional(),
  icon: z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
  iconColor: z.enum(demoDrTagColors).optional(),
});
export type DemoDrBoardView = z.infer<typeof demoDrBoardViewSchema>;
export type DemoDrBoardScope = DemoDrPipelineId | "all";
export const demoDrBoardViewsSchema = z.partialRecord(z.union([z.literal("all"), demoDrPipelineIdSchema]), demoDrBoardViewSchema);
export const demoDrDefaultBoardView: DemoDrBoardView = { visible: [...demoDrBoardFields], offerId: "", owner: "" };

// Edições locais das ofertas: nome, ícone Lucide (nome canônico) e cor do ícone.
export const demoDrOfferEditsSchema = z.record(z.string(), z.object({
  name: z.string().trim().min(1).max(60).optional(),
  icon: z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
  color: z.enum(demoDrTagColors).optional(),
  // Texto livre da página da oferta; vazio significa descrição apagada.
  description: z.string().trim().max(400).optional(),
}));
export type DemoDrOfferEdits = z.infer<typeof demoDrOfferEditsSchema>;
export type DemoDrOfferView = Omit<(typeof demoDrOffers)[number], "offerCode" | "productCode"> & { offerCode?: string; productCode?: string } & { icon: string; color: DemoDrTagColor };
export function resolveDemoDrOffers(edits?: DemoDrOfferEdits, created?: DemoDrCreatedOffer[]): DemoDrOfferView[] {
  const newOffers = (created ?? []).map(offer => ({ ...offer, product: offer.product ?? "", producer: "", status: "Não iniciada", description: "" }));
  return [...demoDrOffers, ...newOffers].map((offer) => ({ ...offer, icon: "target", color: "gray", ...edits?.[offer.id] }));
}
export const demoDrPropertyTypes = ["tags", "category", "person", "url", "file"] as const;
export type DemoDrPropertyType = (typeof demoDrPropertyTypes)[number];
const tagId = z.string().regex(/^[a-z0-9-]{1,80}$/);
export const demoDrPropertySharesSchema = z.array(z.object({
  source: demoDrPipelineIdSchema,
  target: demoDrPipelineIdSchema,
  propertyId: tagId,
  linked: z.boolean(),
})).refine(shares => {
  const keys = new Set<string>();
  const receivers = new Set<string>();
  const owners = new Set<string>();
  for (const { source, target, propertyId, linked } of shares) {
    const key = `${source}:${target}:${propertyId}`;
    if (source === target || source === "kickoff" || target === "kickoff" || keys.has(key)) return false;
    keys.add(key);
    owners.add(`${source}:${propertyId}`);
    if (!linked) continue;
    const receiver = `${target}:${propertyId}`;
    if (receivers.has(receiver)) return false;
    receivers.add(receiver);
  }
  return [...receivers].every(key => !owners.has(key));
});
export type DemoDrPropertyShare = z.infer<typeof demoDrPropertySharesSchema>[number];

export const demoDrTagPropertySchema = z.object({
  importedFromVsl: z.literal(true).optional(),
  id: tagId,
  name: z.string().trim().min(1).max(40),
  // Tags aceitam várias opções; Categoria, uma só; Pessoa guarda nomes em `people` da tarefa;
  // URL guarda endereços em `urls` e Arquivo, metadados em `files` (sem os bytes).
  // Propriedades salvas antes dos tipos eram todas multisseleção.
  type: z.enum(demoDrPropertyTypes).default("tags"),
  // Cor padrão das opções novas e das opções sem cor própria.
  color: z.enum(demoDrTagColors),
  options: z.array(z.object({
    importedFromVsl: z.literal(true).optional(),
    id: tagId,
    label: z.string().trim().min(1).max(40),
    color: z.enum(demoDrTagColors).optional(),
  })).refine(options => options.filter(option => !option.importedFromVsl).length <= 50),
});
export type DemoDrTagProperty = z.infer<typeof demoDrTagPropertySchema>;
export const demoDrPropertyLimit = 18;
export function manualPropertyCount(fields: DemoDrTagProperty[]) {
  return fields.filter(field => !field.importedFromVsl).length;
}
export const demoDrTagPropertiesSchema = z.array(demoDrTagPropertySchema)
  .refine(fields => manualPropertyCount(fields) <= demoDrPropertyLimit);

export const demoDrTaskDefaults: DemoDrTagProperty[] = [
  { id: "canal", name: "Canal", type: "tags", color: "gray", options: [
    { id: "meta-ads", label: "Meta Ads" }, { id: "google-ads", label: "Google Ads" }, { id: "native-ads", label: "Native Ads" },
  ] },
  { id: "editor", name: "Editor", type: "person", color: "gray", options: [] },
  { id: "produto", name: "Produto", type: "category", color: "gray", options: [] },
  { id: "link-copy", name: "Link Copy", type: "url", color: "gray", options: [] },
  { id: "link-video", name: "Link Vídeo", type: "url", color: "gray", options: [] },
  { id: "pais", name: "País", type: "category", color: "gray", options: [
    { id: "pais-br", label: "Brasil" }, { id: "pais-us", label: "EUA" }, { id: "pais-fr", label: "França" },
  ] },
];

// Campos dos exemplos anteriores continuam disponíveis para leitura e edição.
export const demoDrLegacyProperties: DemoDrTagProperty[] = [
  { id: "formato", name: "Formato", type: "tags", color: "gray", options: [
    { id: "vsl", label: "VSL" }, { id: "advertorial", label: "Advertorial" },
    { id: "ads-imagem", label: "Ads imagem" }, { id: "ads-video", label: "Ads vídeo" },
  ] },
  { id: "mercado", name: "Mercado", type: "tags", color: "gray", options: [
    { id: "brasil", label: "Brasil" }, { id: "eua", label: "EUA" }, { id: "franca", label: "França" },
  ] },
  { id: "modelo", name: "Modelo", type: "category", color: "gray", options: [{ id: "produtor", label: "Produtor" }, { id: "afiliado", label: "Afiliado" }] },
  { id: "nicho", name: "Nicho", type: "category", color: "gray", options: [{ id: "financas", label: "Finanças" }, { id: "educacao", label: "Educação" }] },
  { id: "natureza", name: "Natureza", type: "category", color: "gray", options: [{ id: "tatica", label: "Tática" }, { id: "semanal", label: "Semanal" }] },
  { id: "revisao", name: "Revisão", type: "person", color: "gray", options: [] },
  { id: "links", name: "Links", type: "url", color: "gray", options: [] },
  { id: "arquivos", name: "Arquivos", type: "file", color: "gray", options: [] },
];

export const demoDrDefaultTagProperties = [...demoDrTaskDefaults, ...demoDrLegacyProperties];

const propertyGroupOrder: DemoDrPropertyType[] = ["tags", "person", "category", "url", "file"];

export function orderTaskProperties(catalog: DemoDrTagProperty[]) {
  return propertyGroupOrder.flatMap(type => catalog.filter(field => field.type === type));
}

export const demoDrTaskFieldsSchema = z.object({
  title: z.string().trim().min(1).max(160),
  // Texto simples (snapshots antigos) ou HTML do editor de descrição.
  description: z.string().trim().max(20000),
  owner: z.preprocess((value) => typeof value === "string" ? legacyOwners[value] ?? value : value,
    z.string().refine((value) => demoDrOwners.includes(value))),
  priority: z.enum(demoDrPriorities),
  startOn: z.iso.date().nullable(),
  dueOn: z.iso.date().nullable(),
  // Horário local (HH:MM) do início e do fim; null quando a data vale o dia inteiro.
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  offerId: offerIdSchema.nullable(),
  tags: z.array(tagId).max(40),
  // Valores das propriedades do tipo Pessoa, por ID da propriedade.
  people: z.record(tagId, z.array(z.string().trim().min(1).max(120)).max(20)),
  relatedTaskIds: z.array(z.string().refine((value) =>
    demoDrTasks.some(({ id }) => id === value) || demoDrCreatedTaskIdSchema.safeParse(value).success,
  )).max(20),
  // Valores das propriedades URL (endereços HTTP(S)) e Arquivo (só metadados; a demo não guarda os bytes).
  urls: z.record(tagId, z.array(z.object({ id: z.uuid(), url: z.url({ protocol: /^https?$/ }).max(2048) })).max(20)),
  files: z.record(tagId, z.array(z.object({
    id: z.uuid(), name: z.string().trim().min(1).max(200), size: z.number().int().nonnegative(),
  })).max(30)),
});
export type DemoDrTaskFields = z.infer<typeof demoDrTaskFieldsSchema>;
const taskEntrySchema = z.object({
  id: z.uuid(),
  author: z.string().min(1).max(120),
  text: z.string().trim().min(1).max(1000),
  createdAt: z.iso.datetime(),
});
// Comentário: resposta aponta para o comentário raiz (um nível de conversa). Editar marca editedAt;
// apagar esvazia o texto e marca deletedAt, para o registro continuar visível como apagado.
const taskCommentSchema = taskEntrySchema.extend({
  text: z.string().trim().max(1000),
  // Reações por emoji (código unified, como "1f44d"): nomes de quem reagiu; a demo identifica pessoas pelo nome.
  reactions: z.record(z.string().regex(/^[0-9a-f]{2,6}(?:-[0-9a-f]{2,6}){0,9}$/), z.array(z.string().min(1).max(120)).min(1).max(50)).optional(),
  parentId: z.uuid().optional(),
  // Comentário de decisão de um líder: a oferta fica fixada no registro, mesmo que a tarefa troque de oferta depois.
  decision: z.object({ offerId: z.string().min(1).max(60) }).optional(),
  // A autoria identifica o especialista. Na leitura, z.object descarta o antigo campo kind.
  agent: z.object({ id: demoSpecialist }).optional(),
  editedAt: z.iso.datetime().optional(),
  deletedAt: z.iso.datetime().optional(),
}).refine((comment) => !comment.decision || (!comment.agent && !comment.parentId))
  .refine((comment) => comment.deletedAt ? comment.text === "" : comment.text.length > 0);
export type DemoDrTaskComment = z.infer<typeof taskCommentSchema>;
// Linha de Atividade; `move` registra a mudança de status (de/para, pelos IDs) para o histórico de fases.
const activityEntrySchema = taskEntrySchema.extend({
  previousOwner: demoDrTaskFieldsSchema.shape.owner.optional(),
  move: z.object({ from: demoDrStatusIdSchema.nullable(), to: demoDrStatusIdSchema }).optional(),
});
export type DemoDrStatusMove = NonNullable<z.infer<typeof activityEntrySchema>["move"]>;
const workItemSchema = z.object({
  combination: z.object({ ad: z.int().positive(), hook: z.int().positive() }).optional(),
  creative: z.boolean().optional(),
  id: z.string().min(1).max(80),
  title: z.string().trim().min(1).max(160),
  done: z.boolean(),
});
export const demoDrTaskLinkSchema = z.url({ protocol: /^https?$/ }).max(2048);
export const demoDrTaskDetailsSchema = z.record(z.string(), demoDrTaskFieldsSchema.partial().extend({
  videoProductResolved: z.literal(true).optional(),
  clearedBatchFields: z.array(tagId).optional(),
  copyRevision: taskEntrySchema.extend({ text: z.string().trim().min(1).max(500) }).optional(),
  readyAdMovedAt: z.iso.datetime().optional(),
  readyAdStatus: demoDrStatusIdSchema.optional(),
  comments: z.array(taskCommentSchema).optional(),
  activity: z.array(activityEntrySchema).optional(),
  checklist: z.array(workItemSchema).optional(),
  subtasks: z.array(workItemSchema).optional(),
  links: z.array(z.object({
    id: z.uuid(),
    url: demoDrTaskLinkSchema,
  })).optional(),
  // Somente metadados: a demo simula o anexo sem guardar os bytes do arquivo.
  attachments: z.array(z.object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(200),
    size: z.number().int().nonnegative(),
  })).max(30).optional(),
}));

// A demo começa após o acordo. A conversa e a atividade conservam o prazo negociado
// mesmo quando alguém altera as datas da tarefa depois.
const hooksReschedule = {
  commentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a33",
  from: { dueOn: "2026-12-17", dueTime: "18:00" },
  to: { dueOn: "2026-12-18", dueTime: "10:00" },
};

export const demoDrTaskSeeds: Record<string, Partial<DemoDrTaskFields>> = {
  t1: { priority: "Alta", startOn: "2026-12-14", startTime: "09:00", dueOn: "2026-12-18", dueTime: "18:00", tags: ["vsl", "meta-ads", "brasil", "produtor", "financas"], relatedTaskIds: ["t2", "t5"] },
  t2: { priority: "Normal", startOn: "2026-12-15", dueOn: "2026-12-22", tags: ["ads-video", "meta-ads", "brasil"], relatedTaskIds: ["t5"] },
  t3: { priority: "Normal", dueOn: "2026-12-19", tags: ["meta-ads", "ads-imagem", "eua", "afiliado"] },
  t4: { priority: "Baixa", tags: ["semanal"] },
  t5: { priority: "Urgente", startOn: "2026-12-16", ...hooksReschedule.to, tags: ["ads-video", "meta-ads", "brasil", "produtor", "financas", "tatica"], relatedTaskIds: ["t1", "t2"] },
  t6: { priority: "Normal", dueOn: "2026-12-23", tags: ["vsl", "eua", "afiliado", "educacao"] },
  t7: { priority: "Alta", dueOn: "2026-12-18", tags: ["meta-ads", "vsl", "brasil", "produtor", "financas"] },
  t8: { priority: "Normal", dueOn: "2026-12-21", tags: ["native-ads", "advertorial", "eua", "afiliado", "educacao"] },
  t9: { priority: "Alta", startOn: "2026-12-16", dueOn: "2026-12-18", tags: ["meta-ads", "ads-video", "eua", "afiliado", "educacao"] },
  t10: { priority: "Normal", startOn: "2026-12-17", dueOn: "2026-12-22", tags: ["native-ads", "advertorial", "brasil", "produtor"] },
  t11: { priority: "Normal", startOn: "2026-12-14", dueOn: "2026-12-17", tags: ["meta-ads", "ads-imagem", "eua", "afiliado", "educacao"] },
  t12: { priority: "Alta", startOn: "2026-12-15", dueOn: "2026-12-18", tags: ["google-ads", "brasil", "produtor", "financas"] },
  t13: { priority: "Urgente", startOn: "2026-12-15", dueOn: "2026-12-17", dueTime: "13:00", tags: ["meta-ads", "ads-video", "brasil", "produtor", "tatica"] },
  t14: { priority: "Alta", startOn: "2026-12-16", dueOn: "2026-12-18", tags: ["meta-ads", "vsl", "eua", "afiliado"] },
  t15: { priority: "Baixa", dueOn: "2026-12-28", tags: ["native-ads", "advertorial", "brasil", "financas"] },
  t16: { priority: "Baixa", dueOn: "2026-12-29", tags: ["meta-ads", "ads-video", "franca", "educacao"] },
  t17: { priority: "Normal", startOn: "2026-12-10", dueOn: "2026-12-15", tags: ["meta-ads", "ads-imagem", "brasil", "produtor", "financas"] },
  t18: { priority: "Alta", startOn: "2026-12-11", dueOn: "2026-12-16", tags: ["meta-ads", "vsl", "eua", "afiliado", "educacao"] },
  t21: { priority: "Alta", startOn: "2026-12-15", dueOn: "2026-12-19", tags: ["vsl", "meta-ads", "brasil", "produtor", "financas"] },
  t22: { priority: "Normal", startOn: "2026-12-17", dueOn: "2026-12-22", tags: ["ads-video", "eua", "afiliado", "educacao"] },
  t23: { priority: "Normal", startOn: "2026-12-11", dueOn: "2026-12-15", tags: ["ads-video", "meta-ads", "eua", "afiliado"] },
  t24: { priority: "Normal", startOn: "2026-12-10", dueOn: "2026-12-14", tags: ["meta-ads", "ads-video", "brasil", "produtor"] },
  t25: { priority: "Normal", startOn: "2026-12-10", dueOn: "2026-12-13", tags: ["meta-ads", "ads-video", "brasil", "produtor"] },
  t26: { priority: "Alta", startOn: "2026-12-15", dueOn: "2026-12-19", tags: ["meta-ads", "ads-video", "brasil", "produtor"] },
  t27: { priority: "Normal", startOn: "2026-12-17", dueOn: "2026-12-21", tags: ["meta-ads", "ads-video", "brasil", "produtor"] },
  t28: { priority: "Normal", dueOn: "2026-12-23", tags: ["meta-ads", "ads-imagem", "brasil", "produtor"] },
  t29: { priority: "Baixa", startOn: "2026-12-11", dueOn: "2026-12-14", tags: ["meta-ads", "ads-imagem", "brasil", "produtor"] },
  t30: { priority: "Alta", startOn: "2026-12-12", dueOn: "2026-12-16", tags: ["meta-ads", "ads-video", "eua", "afiliado"] },
  t31: { priority: "Normal", startOn: "2026-12-12", dueOn: "2026-12-15", tags: ["meta-ads", "ads-video", "eua", "afiliado"] },
  t32: { priority: "Normal", startOn: "2026-12-13", dueOn: "2026-12-16", tags: ["meta-ads", "ads-imagem", "eua", "afiliado"] },
  t33: { priority: "Normal", startOn: "2026-12-18", dueOn: "2026-12-22", tags: ["meta-ads", "ads-video", "eua", "afiliado"] },
};

const pipelineCodes: Partial<Record<DemoDrPipelineId, string>> = {
  kickoff: "KOF", copywriting: "CPY", video: "VID", devops: "DEV", contingencia: "CTG", trafego: "TRF",
};
export function demoDrTaskCode(task: Pick<DemoDrTask, "id" | "pipeline">) {
  return `${pipelineCodes[task.pipeline] ?? "EST"}-${task.id.replace(/\D/g, "").padStart(3, "0")}`;
}

export type DemoDrWorkItem = z.infer<typeof workItemSchema>;
export const demoDrChecklist: Record<string, DemoDrWorkItem[]> = {
  t1: [
    { id: "vsl-briefing", title: "Conferir o briefing da oferta", done: true },
    { id: "vsl-provas", title: "Validar as provas usadas no roteiro", done: false },
    { id: "vsl-revisao", title: "Registrar os ajustes da revisão", done: false },
  ],
};
// O primeiro comentário salvo parte da conversa fictícia da tarefa (`demoDrTaskComments`).
const decision = (offerId: string) => ({ decision: { offerId } });
const projectManager = { author: specialistNames.projetos, agent: { id: "projetos" } } as const;
export const demoDrCommentSeeds: Record<string, DemoDrTaskComment[]> = {
  t1: [
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a51", author: "Camila Rocha", createdAt: "2026-12-17T18:05:00.000Z",
      text: "Aqui o prazo da VSL é amanhã às 18h, mas o Diego pediu a abertura antes. Até que horas preciso mandar?" },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a52", ...projectManager,
      createdAt: "2026-12-17T18:08:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a51",
      text: "A abertura, hoje até as 17h. O Diego começa o primeiro corte amanhã às 9h. Para o restante do roteiro, mantive o prazo de amanhã às 18h." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a53", author: "Camila Rocha",
      createdAt: "2026-12-17T18:10:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a51",
      text: "Beleza. @Diego Martins, te mando a abertura até as 16h30." },
  ],
  t13: [
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a61", ...projectManager, createdAt: "2026-12-17T13:02:00.000Z",
      text: "@Camila Rocha, o estúdio precisa das duas aberturas corrigidas até as 13h para gravar às 15h. Consegue entregar a tempo?" },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a62", author: "Camila Rocha",
      createdAt: "2026-12-17T13:05:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a61",
      text: "Consigo, mas aí não termino os três hooks da próxima leva hoje." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a63", ...projectManager,
      createdAt: "2026-12-17T13:07:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a61",
      text: "Fechamos as duas correções para as 13h. Vou alinhar com o Rafael o horário da próxima leva." },
  ],
  t24: [
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a01", author: "Marina Alves", createdAt: "2026-12-18T14:10:00.000Z", ...decision("atlas"),
      text: "Escalar o Criativo 01 para R$ 300 por dia a partir de segunda. Os próximos hooks de problema entram como variações dele." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a02", author: "Diego Martins", createdAt: "2026-12-18T14:32:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a01",
      text: "Ajusto o orçamento na segunda às 9h e acompanho o CPA nas primeiras 48 horas." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a03", author: "Rafael Nunes", createdAt: "2026-12-18T15:05:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a01",
      text: "Separo três variações de abertura até quarta." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a04", author: "Marina Alves", createdAt: "2026-12-18T15:20:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a01",
      text: "Combinado. Se o CPA passar de R$ 90, pausamos e retomamos aqui." },
  ],
  t25: [
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a11", author: "Marina Alves", createdAt: "2026-12-16T18:25:00.000Z", ...decision("atlas"),
      text: "Pausar o Criativo 02. A prova social está fraca para público frio; refazer com depoimento em vídeo." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a12", author: "Camila Rocha", createdAt: "2026-12-16T18:47:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a11",
      text: "Tenho dois depoimentos gravados da turma de novembro. Envio hoje." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a13", author: "Rafael Nunes", createdAt: "2026-12-16T19:02:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a11",
      text: "Edito a versão nova até sexta." },
  ],
  t12: [
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a21", author: "Marina Alves", createdAt: "2026-12-12T15:00:00.000Z", ...decision("atlas"),
      text: "Tirar o prazo de 30 dias da headline. A promessa fica só no corpo da página, com as condições." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a22", author: "Camila Rocha", createdAt: "2026-12-12T15:40:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a21",
      text: "Atualizo a página e a VSL na mesma revisão." },
  ],
  t5: [
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a31", author: "Marina Alves", createdAt: "2026-12-10T12:30:00.000Z", ...decision("atlas"),
      text: "Priorizar hooks de problema na próxima leva. Curiosidade fica para depois do teste." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a32", author: "Camila Rocha", createdAt: "2026-12-17T13:12:00.000Z",
      text: "Vou passar a manhã nos ajustes da gravação das 15h. Posso entregar os três hooks amanhã às 10h em vez de hoje às 18h?" },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a34", author: "Rafael Nunes",
      createdAt: "2026-12-17T13:14:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a32",
      text: "Começo a editar essa leva amanhã às 14h. Só preciso que a copy já esteja revisada até lá." },
    { id: hooksReschedule.commentId, ...projectManager,
      createdAt: "2026-12-17T13:16:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a32",
      text: "Pode, @Camila Rocha. Mudei a entrega para amanhã às 10h e reservei das 10h às 12h para a revisão da Marina. A edição continua às 14h." },
  ],
  t30: [
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a41", author: "Marina Alves", createdAt: "2026-12-17T13:00:00.000Z", ...decision("horizonte"),
      text: "Manter a demonstração do método como criativo principal e testar uma versão de 30 segundos." },
    { id: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a42", author: "Rafael Nunes", createdAt: "2026-12-17T13:25:00.000Z", parentId: "6f1d2a40-1c0a-4c55-9a11-0d2b7e4f1a41",
      text: "Corto a versão de 30 segundos até amanhã." },
  ],
};

/** Comentários da tarefa: os salvos no estado local ou, sem eles, a conversa inicial. */
export function demoDrTaskComments(details: { comments?: DemoDrTaskComment[] } | undefined, taskId: string): DemoDrTaskComment[] {
  const seeds = demoDrCommentSeeds[taskId] ?? [];
  if (!details?.comments) return seeds;
  if (!seeds.some(seed => seed.agent)) return details.comments;
  // Uma resposta ou reação salva cópias da conversa. Reconcilie apenas exemplos conhecidos.
  const saved = new Map(details.comments.map(comment => [comment.id, comment]));
  if (!seeds.some(seed => seed.agent && saved.has(seed.id))) return details.comments;
  const examples = seeds.map(seed => {
    const comment = saved.get(seed.id);
    saved.delete(seed.id);
    if (comment?.decision) return comment;
    if (comment?.editedAt || comment?.deletedAt) return { ...comment, parentId: seed.parentId };
    return comment?.reactions ? { ...seed, reactions: comment.reactions } : seed;
  });
  return [...examples, ...saved.values()];
}

export function demoDrDeadlineChange(taskId: string, comments: DemoDrTaskComment[]) {
  if (taskId !== "t5") return;
  const comment = comments.find(item => item.id === hooksReschedule.commentId && item.agent?.id === "projetos");
  if (!comment || comment.deletedAt) return;
  const label = ({ dueOn, dueTime }: typeof hooksReschedule.to) =>
    `${dueOn.slice(8)}/${dueOn.slice(5, 7)} às ${dueTime}`;
  const from = label(hooksReschedule.from);
  const to = label(hooksReschedule.to);
  return {
    id: comment.id, author: comment.author, createdAt: comment.createdAt, from, to,
    text: `Alterou o prazo de ${from} para ${to}. A edição foi mantida às 14h.`,
  };
}

export const demoDrSubtasks: Record<string, DemoDrWorkItem[]> = {
  t5: [
    { id: "ad-01", creative: true, title: "Anúncio 01 · Hook de problema", done: false },
    { id: "ad-02", creative: true, title: "Anúncio 02 · Hook de prova", done: false },
    { id: "ad-03", creative: true, title: "Anúncio 03 · Hook de objeção", done: false },
  ],
};

export const demoDrTaskDescriptions: Record<string, string> = {
  t1: "Conferir a promessa da VSL, as provas e a transição para a oferta Atlas Essencial. Registre os pontos que precisam de ajuste antes da gravação.",
  t5: "Preparar variações de abertura para a próxima leva de anúncios da Atlas Essencial. Cada hook deve explorar um ângulo diferente da oferta.",
  t6: "Desenvolver a primeira versão do roteiro da Horizonte Pro, cobrindo o problema, a promessa e a apresentação da oferta.",
};

export function demoDrPipelineIds(views?: z.infer<typeof demoDrBoardViewsSchema>, deleted: DemoDrPipelineId[] = []): DemoDrPipelineId[] {
  const custom = Object.keys(views ?? {}).flatMap((key) => {
    const id = demoDrCustomPipelineIdSchema.safeParse(key);
    return id.success ? [id.data] : [];
  });
  return [...demoDrPipelines.map(({ id }) => id), ...custom].filter((id) => !deleted.includes(id));
}

export const demoDrBoardDescriptions: Partial<Record<DemoDrBoardScope, string>> = {
  all: "Acompanhe as tarefas de todas as esteiras, da produção à entrega.",
  kickoff: "Acompanhe o portfólio de ofertas, da preparação aos testes e à escala.",
  copywriting: "Escreva e revise textos de anúncios, roteiros e páginas de venda.",
  video: "Acompanhe a gravação, a edição e a revisão dos vídeos.",
  devops: "Organize a configuração técnica e a publicação das ofertas.",
  contingencia: "Prepare alternativas para manter as campanhas ativas em caso de interrupção.",
  trafego: "Acompanhe a publicação, os testes e os ajustes das campanhas.",
};

export function demoDrBoardIdentity(scope: DemoDrBoardScope, views?: z.infer<typeof demoDrBoardViewsSchema>) {
  const defaults = demoDrPipelines.find(({ id }) => id === scope);
  const view = views?.[scope];
  const defaultName = defaults?.label ?? (scope === "all" ? "Todas as esteiras" : "Nova esteira");
  return {
    name: scope === "kickoff" ? defaultName : view?.name ?? defaultName,
    icon: view?.icon ?? defaults?.icon ?? "workflow",
    color: view?.iconColor ?? "gray",
  };
}

export function resolveDemoDrArea(path: string[]): DemoDrArea | undefined {
  if (path.length === 0) return "conversa";
  if (path.length !== 1 || path[0] === "conversa") return undefined;
  return demoDrAreas.find((area) => area.id === path[0])?.id;
}

export function demoDrHref(area: DemoDrArea, offerId?: string, question?: "revisao" | "andamento", pipeline?: DemoDrPipelineId) {
  const search = new URLSearchParams();
  if (offerId) search.set("oferta", offerId);
  if (question) search.set("pergunta", question);
  const suffix = search.size ? `?${search}` : "";
  const pathname = area === "conversa" ? "" : `/${area}`;
  return `/demo/operacoes${pathname}${pipeline ? `/${pipeline}` : ""}${suffix}`;
}

// Página da oferta, aberta pelo portfólio de ofertas.
export function demoDrOfferHref(offerId: string) {
  return `/demo/operacoes/ofertas/${encodeURIComponent(offerId)}`;
}

// Edição das colunas de status do quadro de Copywriting: nome, cor do grupo, coluna oculta e status
// excluído. Os IDs continuam os status fixos, para tarefas e snapshots antigos seguirem válidos.
export const demoDrStatusEditsSchema = z.partialRecord(z.enum(demoDrStatuses), z.object({
  name: z.string().trim().min(1).max(30).optional(),
  color: z.enum(demoDrTagColors).optional(),
  hidden: z.boolean().optional(),
  deleted: z.boolean().optional(),
}));
export type DemoDrStatusEdits = z.infer<typeof demoDrStatusEditsSchema>;

// Cor padrão de cada status fixo; a cor editada sobrepõe. A coluna usa a mesma cor quando a
// coloração de colunas está ligada em Configurações.
export const demoDrStatusDefaultColors: Record<DemoDrBaseStatus, DemoDrTagColor> = {
  "A fazer": "gray", "Em produção": "blue", "Em revisão": "purple", Ajuste: "orange", Backlog: "red", Concluída: "teal",
};

// Status criados no quadro: entram antes de Concluída, na ordem de criação.
export const demoDrCustomStatusesSchema = z.array(z.object({
  id: demoDrCustomStatusIdSchema,
  name: z.string().trim().min(1).max(30),
  color: z.enum(demoDrTagColors),
  hidden: z.boolean().optional(),
})).max(12);
export type DemoDrCustomStatus = z.infer<typeof demoDrCustomStatusesSchema>[number];
// Ordem das colunas do quadro de Copywriting; status fora da lista entram na posição padrão.
export const demoDrStatusOrderSchema = z.array(demoDrStatusIdSchema).max(30);
