import { z } from "zod";

export const attachmentLimit = 4 * 1024 * 1024;
export const attachmentFormat = z.enum(["application/pdf", "image/png", "image/jpeg", "image/webp", "text/plain"]);
export const attachmentName = z.string().trim().min(1).max(180)
  .refine(value => !/[\p{Cc}\p{Cf}/\\]/u.test(value) && !value.startsWith("."));
export const attachmentQuery = z.strictObject({ itemId: z.uuid().lowercase(), fieldId:z.uuid().lowercase().optional(), id: z.uuid().optional() });
const metadata = z.strictObject({
  id: z.uuid(), filename: attachmentName, mediaType: attachmentFormat,
  authorId: z.uuid(), size: z.int().positive().max(attachmentLimit), createdAt: z.iso.datetime({ offset: true }),
});
export const attachmentList = z.array(metadata);
export const fieldFiles = z.array(metadata.extend({itemId:z.uuid(),fieldId:z.uuid()}));
export type FieldFile = z.infer<typeof fieldFiles>[number];
const fileIds=z.array(z.uuid().lowercase()).max(30).refine(ids=>new Set(ids).size===ids.length);
export const fieldWrite = z.strictObject({
  mode:z.enum(["append","replace"]),
  targets:z.array(z.strictObject({id:z.uuid().lowercase(),expected:fileIds})).min(1).max(100)
    .refine(rows=>new Set(rows.map(row=>row.id)).size===rows.length),
});
export type FieldWrite = z.infer<typeof fieldWrite>;
export const attachmentDownload = z.strictObject({
  filename: attachmentName, mediaType: attachmentFormat, bytes: z.string().min(1),
});
export type WorkAttachment = z.infer<typeof attachmentList>[number];
