import { fieldFiles } from "./work-attachments";
import { lucideIconNames } from "@/lib/asset-navigation-icons";
import { rulesSchema } from "@/lib/contracts/nomenclature";
import { z } from "zod";
import { pipelineMemberRoleSchema } from "@/lib/contracts/pipeline-membership";

const title = z.string().trim().min(1).max(100);
const id = z.uuid().lowercase();
const version = z.int().positive().max(2147483647);
const stageColor = z.enum(["gray", "blue", "purple", "teal", "orange", "red"]);
export type StageColor = z.infer<typeof stageColor>;
export const coverImageSchema = z.string().max(1_000_000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/);
export const coverQuerySchema = z.strictObject({
  cover:id, version:z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(version),
});
const appearance = z.strictObject({
  version, description:z.string().max(280).optional(),
  background:z.union([stageColor,z.literal("image")]).nullable().optional(),
});
const appearanceChange = z.union([
  z.strictObject({description:z.string().trim().max(280).regex(/^[^\r\n]*$/)}),
  z.strictObject({background:z.union([stageColor,coverImageSchema]).nullable()}),
]);
const sidebarIcon = z.strictObject({
  icon: z.string().max(80).refine(name => lucideIconNames.includes(name)),
  color: stageColor,
});
const stage = z.strictObject({ id, title, completed: z.boolean().optional() });
const property = z.strictObject({
  id, title, type: z.enum(["tags", "person", "category", "url", "file"]),
  colors: z.array(z.strictObject({option:title,color:stageColor})).max(50).optional(),
  options: z.array(title).max(50).refine(values => new Set(values).size === values.length),
}).refine(field => field.type === "category" || field.type === "tags" || !field.options.length)
  .refine(field=>!field.colors || (new Set(field.colors.map(c=>c.option)).size===field.colors.length &&
    field.colors.every(c=>field.options.includes(c.option))));
const properties = z.array(property).max(30).refine(fields =>
  new Set(fields.map(field => field.id)).size === fields.length &&
  new Set(fields.map(field => field.title.toLowerCase())).size === fields.length);
const sharing = z.record(id,z.array(id).max(100).refine(ids=>new Set(ids).size===ids.length))
  .refine(entries=>Object.keys(entries).length<=30);
const configuration = {
  sharing: sharing.optional(),
  editingMode: z.enum(["batch", "individual"]).optional(),
  properties: properties.optional(),
  title,
  stages: z.array(stage).min(1).max(100).refine(items => new Set(items.map(item => item.id)).size === items.length),
  participants: z.record(z.uuid().regex(/^[a-f0-9-]+$/), pipelineMemberRoleSchema),
};
const filters = z.strictObject({
  favorite: z.enum(["list", "kanban"]).optional(),
  search: z.string().max(200).optional(),
  stages: z.array(id).max(100).optional(),
  assignee: id.nullable().optional(),
  colorColumns: z.boolean().optional(),
  stageColors: z.record(id, stageColor).refine(colors => Object.keys(colors).length <= 100).optional(),
  stageOrder: z.array(id).max(100).refine(ids => new Set(ids).size === ids.length).optional(),
  collapsedGroups: z.array(z.string().min(1).max(150)).max(500)
    .refine(keys=>new Set(keys).size===keys.length).optional(),
  collapsedStages: z.array(id).max(100).optional(),
  offer: id.nullable().optional(),
  priority: z.enum(["Baixa","Normal","Alta","Urgente"]).nullable().optional(),
  groupBy: z.union([z.enum(["offer", "stage", "assignee", "priority", "none"]), id]).optional(),
  sort: z.union([z.enum(["title", "startOn", "deadline", "priority", "createdAt", "kind", "assignee", "stage", "offer", "url", "arrival", "adSpend", "adRevenue", "adRoas", "adRoi"]), id]).optional(),
  direction: z.enum(["asc", "desc"]).optional(),
  columnOrder: z.array(z.string().min(1).max(100)).max(100).refine(keys=>new Set(keys).size===keys.length).optional(),
  hiddenColumns: z.array(z.string().min(1).max(100)).max(100).optional(),
});

const tabId = z.union([z.literal("todas"), id]);
const viewTab = z.strictObject({
  id: tabId, name: z.string().trim().min(1).max(60),
  layout: z.enum(["lista", "kanban"]), filters: filters.optional(),
});
const preferences = filters.extend({
  description: z.string().max(280).optional(),
  cover: z.enum(["gray", "blue", "purple", "teal", "orange", "red"]).optional(),
  coverImage: coverImageSchema.optional(),
  tabs: z.array(viewTab).min(1).max(50).optional(),
  preferredTab: tabId.optional(),
  archivedPreferences: filters.optional(),
}).refine(({ tabs, preferredTab }) => {
  if (!tabs) return !preferredTab;
  const names = tabs.map(tab => tab.name.toLocaleLowerCase("pt-BR"));
  return tabs[0].id === "todas" && tabs[0].name === "Todas" &&
    !names.includes("arquivadas") && !names.includes("ads prontos") &&
    new Set(names).size === tabs.length && new Set(tabs.map(tab => tab.id)).size === tabs.length &&
    (!preferredTab || tabs.some(tab => tab.id === preferredTab));
});
export type ViewFilters = z.infer<typeof filters>;
export type WorkTab = z.infer<typeof viewTab>;

export const pipelineQuerySchema = z.array(id).max(100).refine(ids => new Set(ids).size === ids.length);
export const pipelineCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({action:z.literal("appearance"),id,version:z.int().nonnegative().max(2147483646),change:appearanceChange}),
  z.strictObject({ action: z.literal("create"), ...configuration }),
  z.strictObject({ action: z.literal("update"), id, version, ...configuration }),
  z.strictObject({ action:z.literal("editOption"), id, version, fieldId:id, option:title,
    label:title.regex(/^[^,]+$/).nullable(),color:stageColor.nullable() }).refine(c=>(c.label===null)===(c.color===null)),
  z.strictObject({ action: z.literal("removeStage"), id, version, stageId:id }),
  z.strictObject({ action: z.literal("icon"), id, previous: sidebarIcon.nullable(), value: sidebarIcon.nullable() }),
  z.strictObject({ action: z.literal("preferences"), id, preferences }).refine(({preferences:p}) =>
    ![p,p.archivedPreferences,...(p.tabs ?? []).map(tab=>tab.filters)].some(v=>["url","arrival","adSpend","adRevenue","adRoas","adRoi"].includes(v?.sort??""))),
  z.strictObject({ action: z.literal("adPreferences"), version: z.int().nonnegative().max(2147483646), preferences }),
  z.strictObject({ action: z.enum(["duplicate", "delete"]), id, version }),
]);
export const workNaming = z.strictObject({ version: z.int().nonnegative().max(2147483646), rules: rulesSchema });
export const pipelineWorkspaceSchema = z.strictObject({
  adView: z.strictObject({version, preferences}).optional(),
  fieldFiles:fieldFiles.optional(),
  creativeOverrides: z.record(id, z.array(z.union([id, z.literal("owner")]))).optional(),
  naming: workNaming,
  actorId: id,
  owner: z.boolean(),
  people: z.array(z.strictObject({ id, name: z.string(), owner: z.boolean() })),
  pipelines: z.array(z.strictObject({
    retiredStages: z.array(stage).max(100).optional(),
    taskOrders: z.partialRecord(tabId, z.array(id)).optional(),
    ...configuration, properties, id, version, preferences, appearance:appearance.optional(), sidebarIcon: sidebarIcon.optional(),
    role: z.enum(["owner", "leader", "member"]),
  })),
});
export type PipelineCommand = z.infer<typeof pipelineCommandSchema>;
export type PipelineWorkspace = z.infer<typeof pipelineWorkspaceSchema>;
