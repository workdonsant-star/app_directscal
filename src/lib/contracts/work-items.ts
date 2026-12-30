import { z } from "zod";

export const adStatus = z.enum(["Aguardando teste", "Em teste", "Em análise", "Validado", "Rejeitado", "Backlog"]);
const id = z.uuid().lowercase();
const version = z.int().positive().max(2147483647);
const priority = z.enum(["Baixa", "Normal", "Alta", "Urgente"]);
const taskType = z.enum(["mother", "creative_batch", "vsl", "operational", "creative"]);
const properties = z.record(z.uuid().regex(/^[a-f0-9-]+$/),
  z.array(z.string().trim().min(1).max(2048)).min(1).max(50)
    .refine(values => new Set(values).size === values.length)
).refine(data => Object.keys(data).length <= 30 && JSON.stringify(data).length <= 32000);
const halfHour = z.string().regex(/^([01]\d|2[0-3]):(00|30)$/);
const schedule = z.strictObject({
  startOn: z.iso.date().nullable(),
  startTime: halfHour.nullable(),
  dueTime: halfHour.nullable(),
}).refine(s => !!s.startOn === !!s.startTime);
const base = {
  schedule: schedule.nullable().optional(),
  properties: properties.optional(),
  pipelineId: id, stageId: id,
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20000).default(""),
  assigneeId: id.nullable().default(null),
  priority: priority.nullable().default(null),
  deadline: z.iso.date().nullable().default(null),
};
const fields = z.discriminatedUnion("kind", [
  z.strictObject({ ...base, kind: z.literal("task"), taskType, offerId: id.nullable() }),
  z.strictObject({ ...base, kind: z.literal("offer"), productId: id.nullable() }),
  z.strictObject({ ...base, kind: z.literal("product") }),
]);
const [task, offer, product] = fields.options;
const create = { action: z.literal("create") };
const update = { action: z.literal("update"), id, version };
const code = z.string().trim().min(1).max(30).optional();
const number = z.int().positive().max(999999900);
const newOffer = z.strictObject({ title: z.string().trim().min(1).max(60), code, productId: id.nullable() }).optional();
const brief = z.strictObject({
  newOffer,
  sourceId: id.nullish(),
  batch: number, firstAd: number, bodies: number, hooks: number })
  .refine(value => value.bodies * value.hooks <= 500 && value.firstAd + value.bodies - 1 <= 999999900);
const namingInput = z.string().trim().min(1).max(60);
const namingValues = z.strictObject({
  batch: z.string().trim().regex(/^\d{1,9}$/).refine(value => Number(value) > 0).optional(),
  offerCode:namingInput.optional(), product:namingInput.optional(), productCode:namingInput.optional(),
});
const command = z.union([
  z.strictObject({ action: z.literal("position"), pipelineId: id, id, version, stageId: id,
    tabId: z.union([z.literal("todas"), id]), targetId: id, side: z.enum(["before","after"]) })
    .refine(value => value.id !== value.targetId),
  task.extend({ ...create, newOffer, manualTitle: z.literal(true).optional(), namingValues: namingValues.optional(), parentId: id.nullable().optional(), brief: brief.optional(), ad: number.optional(), hook: number.optional() }),
  offer.extend({ ...create, code }), product.extend({ ...create, code }),
  task.extend(update), offer.extend(update), product.extend(update),
  z.strictObject({ action: z.enum(["link", "unlink"]), pipelineId: id, id, version, targetId: id })
    .refine(value => value.id !== value.targetId),
  z.strictObject({ action: z.literal("adStatus"), pipelineId: id, id, version, status: adStatus }),
  z.strictObject({ action: z.literal("send"), pipelineId: id, id, version, destination: id }),
  z.strictObject({ action: z.literal("return"), pipelineId: id, id, version, reason: z.string().trim().min(1).max(1000) }),
  z.strictObject({ action: z.enum(["archive", "restore", "duplicate"]), pipelineId: id, id, version }),
  z.strictObject({ action: z.literal("delete"), pipelineId: id, id, version, confirmDecisions: z.literal(true).optional() }),
]).refine(value => {
  if (!("schedule" in value) || !value.schedule) return true;
  const { startOn, startTime, dueTime } = value.schedule;
  return !!value.deadline === !!dueTime && (!startOn || !value.deadline ||
    startOn < value.deadline || (startOn === value.deadline && startTime! < dueTime!));
}, "Revise o início e o fim do período.").refine(value => !("brief" in value && value.brief) ||
  (value.taskType === "creative_batch" && (!!value.offerId !== !!value.brief.newOffer) && !!value.assigneeId && !value.parentId))
  .refine(value => !(value.action === "create" && value.kind === "task" && value.taskType === "mother") ||
    (!value.parentId && !!value.assigneeId && (!!value.offerId !== !!value.newOffer)))
  .refine(value => !("newOffer" in value && value.newOffer) ||
    (value.taskType === "mother" && !value.parentId && !value.offerId && !value.brief))
  .refine(value => !("manualTitle" in value && value.manualTitle) ||
    (value.taskType === "creative" && !!value.parentId && !value.ad && !value.hook && !value.namingValues))
  .refine(value => !("namingValues" in value && value.namingValues) ||
    ((value.taskType === "creative" && !!value.parentId) ||
      (!value.namingValues.batch && (value.taskType === "vsl" || !!value.brief ||
        (!value.parentId && (!!value.offerId || !!value.newOffer) && (value.taskType === "operational" || value.taskType === "mother"))))))
  .refine(value => !("ad" in value || "hook" in value) ||
    (value.taskType === "creative" && !!value.offerId && !!value.ad && !!value.hook))
  .refine(value => !("taskType" in value) || value.taskType !== "vsl" || Boolean(value.offerId && value.assigneeId));

const series = task.extend({
  ...create, taskType: z.literal("creative_batch"), offerId: id, assigneeId: id,
  description: z.string().trim().min(1).max(20000),
  brief: z.strictObject({ bodies: number, hooks: number }),
}).transform(value => ({ ...value, brief: { ...value.brief, batch: 1, firstAd: 1 } }));

// Nas séries, os marcadores são substituídos pela reserva do servidor antes de compor os títulos.
const seriesInput = z.array(series).min(2).max(100);
export const workCommandsSchema = z.preprocess(input => {
  if (!Array.isArray(input) || input.length < 2 || input.length > 100 || !input[0]?.brief) return input;
  const result = seriesInput.safeParse(input);
  return result.success ? result.data : input;
}, z.array(command).min(1).max(100)).refine(commands => {
  if (commands.length > 1 && commands.some(item => item.action === "position" || item.action === "link" || item.action === "unlink" || item.action === "duplicate")) return false;
  if (commands.some(item => item.action === "delete" || item.action === "adStatus" || item.action === "send" || item.action === "return") &&
      commands.some(item => item.action !== commands[0].action)) return false;
  if (commands.length > 1 && commands.some(c => "brief" in c && c.brief)) {
    const first = commands[0];
    return "offerId" in first && !!first.offerId && commands.every(c =>
      "brief" in c && !!c.brief && !c.brief.newOffer &&
      c.offerId === first.offerId && c.pipelineId === first.pipelineId && !!c.description.trim() && !!c.assigneeId);
  }
  if (commands.length > 1 && commands.some(c => "newOffer" in c && c.newOffer)) return false;
  const edits = commands.filter(item => item.action !== "create");
  return new Set(edits.map(item => item.id)).size === edits.length;
});
export const workQuerySchema = z.strictObject({ pipelineId: id, id: id.optional() });
export const workReceiptsSchema = z.array(z.strictObject({ id, version }));
export const batchPositions = z.array(z.strictObject({
  position: z.int().positive().max(100), batch: number, firstAd: number,
  decisionId: id.nullable(), items: workReceiptsSchema.nullable(),
})).min(1).max(100);
export type BatchPosition = z.infer<typeof batchPositions>[number];
export type WorkCommands = z.infer<typeof workCommandsSchema>;

const dbItem = z.strictObject({
  schedule: schedule.nullish(),
  ad_status: adStatus.nullish(),
  code: z.string().nullable(), naming_version: z.int().nullable(),
  batch: z.int().nullable(), ad: z.int().nullable(), hook: z.int().nullable(),
  properties, id, pipeline_id: id, stage_id: id, kind: z.enum(["task", "offer", "product"]),
  title: z.string(), description: z.string(), offer_id: id.nullable(), product_id: id.nullable(),
  parent_id: id.nullable(), assignee_id: id.nullable(), task_type: taskType.nullable(),
  priority: priority.nullable(), deadline: z.iso.date().nullable(), archived: z.boolean(),
  version, created_at: z.iso.datetime({ offset: true }), created_by: id,
});
export const dbWorkItemsSchema = z.array(dbItem.extend({
  creative_brief: z.strictObject({
    bodies: z.int().positive(), hooks: z.int().positive(), modeled: z.boolean(), sourceId: id.nullable(),
  }).optional(),
  related_task_ids: z.array(id).optional(),
  link_history: z.array(z.strictObject({ version, linked: z.boolean(), targetId: id })).optional(),
  completed_at: z.iso.datetime({offset:true}).nullish(),
  transfer: z.strictObject({
    side: z.enum(["copy", "video"]), counterpart: id.nullable(), returned: z.boolean(),
    history: z.array(z.strictObject({
      action: z.enum(["send", "return"]), actorId: id, at: z.iso.datetime({ offset: true }), reason: z.string().nullable(),
    })),
  }).nullable(),
  events: z.array(z.strictObject({
    version, actor_id: id, recorded_at: z.iso.datetime({ offset: true }),
    previous_stage: id.nullable(), current_stage: id, stage_title: z.string(),
    completed: z.boolean(), snapshot: dbItem,
  })),
}));
export type DbWorkItem = z.infer<typeof dbWorkItemsSchema>[number];
