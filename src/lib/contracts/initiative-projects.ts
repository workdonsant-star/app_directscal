import { z } from "zod";

const id = z.uuid();
const text = z.string().trim().min(3).max(1200);
const date = z.union([z.literal(""), z.iso.date()]);
const version = z.int().positive();
export const projectFields = z.strictObject({
  title: z.string().trim().min(3).max(120),
  kind: z.enum(["website", "oferta", "aplicativo", "teste"]),
  objective: z.string().max(1200),
  owner: z.string().max(120),
  deadline: date,
  status: z.enum(["planejada", "em_andamento", "concluida", "pausada"]),
});
const change = { id, version, requestId: id };
const transition = { ...change, taskId: id };
export const projectCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), requestId: id, fields: projectFields }),
  z.strictObject({
    action: z.literal("import"),
    requestId: id,
    localId: z.string().min(1).max(200),
    confirmed: z.literal(true),
    fields: projectFields,
  }),
  z.strictObject({ action: z.literal("edit"), ...change, fields: projectFields }),
  z.strictObject({ action: z.literal("access"), ...change, participant: id, enabled: z.boolean() }),
  z.strictObject({
    action: z.literal("add"),
    ...change,
    title: z.string().trim().min(3).max(200),
    assignee: id,
    deadline: date,
    criteria: z
      .array(text)
      .min(1)
      .max(20)
      .refine((list) => new Set(list).size === list.length),
  }),
  z.strictObject({ action: z.literal("link"), ...change, item: id }),
  z.strictObject({ action: z.literal("unlink"), ...change, item: id }),
  z.strictObject({ action: z.literal("block"), ...transition, reason: text }),
  z.strictObject({ action: z.literal("resolve"), ...transition, resolution: text }),
  z.strictObject({
    action: z.literal("approve"),
    ...transition,
    checked: z.array(text).min(1).max(20),
    evidence: text,
  }),
]);
export type ProjectCommand = z.infer<typeof projectCommand>;
export const projectQuery = z.strictObject({ id: id.optional() });
export const projectSessionConflict = z.object({
  code: z.literal("session_changed"),
  message: z.string(),
});
const person = z.object({ id, name: z.string(), included: z.boolean() });
const item = z.object({
  id,
  title: z.string(),
  pipeline: z.string(),
  pipelineId: id,
  stage: z.string(),
  done: z.boolean(),
  deadline: date,
  assignee: z.string(),
  linked: z.boolean(),
});
const task = z.object({
  id,
  title: z.string(),
  assignee: id,
  deadline: date,
  criteria: z.array(text),
  blocker: text.nullable(),
  done: z.boolean(),
});
const event = z.object({
  version,
  action: z.string(),
  author: z.string(),
  at: z.iso.datetime({ offset: true }),
  taskId: id.nullable(),
  note: z.string(),
});
export const sharedProject = projectFields.extend({
  id,
  version,
  manager: z.boolean(),
  localId: z.string().nullable(),
  tasks: task.array(),
  items: item.array(),
  events: event.array(),
  people: person.array(),
});
export type SharedProject = z.infer<typeof sharedProject>;
export const projectResponse = z.object({ projects: sharedProject.array(), actor: id });
