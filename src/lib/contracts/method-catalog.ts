import { isRichTextEmpty } from "@/lib/data/rich-text";
import { z } from "zod";
import { managementAssetTypeSchema } from "@/lib/contracts/management-assets";
import { richTextDocumentSchema } from "@/lib/contracts/rich-text";

const version = z.int().positive().max(2147483647);
const id = z.uuid();
const date = z.iso.datetime({ offset: true });
export const methodDocument = z.strictObject({
  title: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(100),
  type: managementAssetTypeSchema,
  content: richTextDocumentSchema.refine(doc => JSON.stringify(doc).length <= 500000 &&
    !isRichTextEmpty(doc)),
});
export const methodCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), document: methodDocument }),
  z.strictObject({ action: z.literal("save"), id, revision: version, document: methodDocument }),
  z.strictObject({ action: z.literal("publish"), id, revision: version }),
]);
export const methodCatalog = z.strictObject({
  selected: id.nullable(),
  items: z.array(z.strictObject({
    id, revision: version, editedAt: date, editedBy: id, draft: methodDocument.nullable(),
    versions: z.array(z.strictObject({ version, document: methodDocument, publishedBy: id, publishedAt: date })),
  }).refine(item => !!item.draft || !!item.versions.length)),
});
export type MethodCatalog = z.infer<typeof methodCatalog>;
export type MethodCommand = z.infer<typeof methodCommand>;
export type MethodDocument = z.infer<typeof methodDocument>;
