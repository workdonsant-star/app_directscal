import { z } from "zod";

const id = z.uuid().toLowerCase();
const version = z.int().min(0).max(1073741823);
const instant = z.iso.datetime({ offset: true });
const local = z.iso.datetime({ local: true, precision: -1 }).refine(value => value.length === 16);

export const delegationChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("grant"), director: id, startsAt: local.nullable(), endsAt: local, version })
    .refine(input => !input.startsAt || input.startsAt < input.endsAt),
  z.strictObject({ action: z.literal("revoke"), id, version: version.positive() }),
]);
export const projectDelegation = z.strictObject({
  version, canGrant: z.boolean(),
  timeZone: z.enum(["America/Sao_Paulo", "America/Manaus", "America/Fortaleza", "America/Rio_Branco"]),
  candidates: z.array(z.strictObject({ id, name: z.string().min(1) })),
  latest: z.strictObject({
    id, director: z.string().min(1), state: z.enum(["active", "scheduled", "revoked", "ended", "invalid"]),
    startsAt: instant, endsAt: instant, revokedAt: instant.nullable(),
  }).refine(value => (value.state === "revoked") === !!value.revokedAt && Date.parse(value.startsAt) < Date.parse(value.endsAt)).nullable(),
}).refine(value => (value.version === 0) === !value.latest);

export type Delegation = z.infer<typeof projectDelegation>;
export type DelegationChange = z.infer<typeof delegationChange>;
