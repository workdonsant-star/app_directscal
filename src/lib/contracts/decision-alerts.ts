import { z } from "zod";

const instant = z.iso.datetime({ offset: true });
const binding = z.strictObject({
  id: z.uuid(), org: z.uuid(), owner: z.uuid(), membership: z.uuid(),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  consentAt: instant, verifiedAt: instant, until: instant,
}).refine(value => Math.max(Date.parse(value.verifiedAt), Date.parse(value.consentAt)) < Date.parse(value.until));

export const alertConfig = z.strictObject({
  senderId: z.string().regex(/^[1-9]\d{4,29}$/), template: z.string().regex(/^[a-z][a-z0-9_]{0,127}$/),
  bindings: z.array(binding).max(20).refine(list =>
    new Set(list.map(row => row.id)).size === list.length &&
    new Set(list.map(row => row.org + "/" + row.owner)).size === list.length),
});
export const alertReference = z.string().regex(/^[a-f0-9]{12}$/);
export const alertAttempt = z.strictObject({ attempt: z.uuid(), reference: alertReference });
export const alertStatus = z.enum(["accepted", "failed", "uncertain", "waiting", "cancelled"]);
export const alertAcceptance = z.object({
  messaging_product: z.literal("whatsapp"),
  contacts: z.tuple([z.object({ input: z.string(), wa_id: z.string().regex(/^[1-9]\d{7,14}$/) })]),
  messages: z.tuple([z.object({ id: z.string().regex(/^wamid\.[a-zA-Z0-9+/_=-]{1,512}$/) })]),
});
export type AlertConfig = z.infer<typeof alertConfig>;
export type AlertAttempt = z.infer<typeof alertAttempt>;
