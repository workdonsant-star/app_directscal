import { z } from "zod";
import { managementAssetStatusSchema } from "./management-assets";
import { richTextDocumentSchema } from "./rich-text";

const id = z.uuid();
const date = z.iso.datetime({ offset: true });
const target = { id, organizationId: id };
const model = { frameworkId: id, version: z.int().positive() };
export const editorialCommand = z.union([
  z.strictObject({ action: z.literal("generate"), ...target, ...model }),
  z.strictObject({ action: z.enum(["review", "reject"]), ...target, assetId: id, updatedAt: date,
    minutes: z.int().nonnegative(), corrections: z.int().nonnegative() }),
]);
export const editorialRows = z.array(z.strictObject({
  ...target, company: z.string(), diagnosisId: id, proposal: z.string(), reference: z.string(),
  asset: z.strictObject({
    id, updatedAt: date, ...model, status: managementAssetStatusSchema, owner: z.string().nullable(),
    ms: z.int(), minutes: z.int().nullable(), corrections: z.int().nullable(),
    initial: richTextDocumentSchema, current: richTextDocumentSchema.nullable(),
  }).nullable(),
}));
export type EditorialRow = z.infer<typeof editorialRows>[number];
export type EditorialCommand = z.infer<typeof editorialCommand>;
