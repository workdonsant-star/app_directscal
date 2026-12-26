import { z } from "zod";

const id = z.uuid();
const body = z.string().trim().min(1).max(5000);
const version = z.int().positive();
const timestamp = z.iso.datetime({ offset: true });
const title = z.string().trim().min(1).max(300);
const emoji = z
  .string()
  .max(100)
  .regex(/^[0-9a-f]{1,6}(-[0-9a-f]{1,6})*$/)
  .refine((value) => {
    const points = value.split("-").map((code) => parseInt(code, 16));
    return (
      points.every((n) => n <= 0x10ffff) &&
      /^([\p{Emoji}\p{Emoji_Component}\u200d\ufe0f])+$/u.test(String.fromCodePoint(...points))
    );
  });
export const workCommentInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("add"), title }),
  z.strictObject({ action: z.enum(["finish", "reopen", "remove"]), id, version }),
  z.strictObject({ action: z.literal("react"), id, emoji, active: z.boolean() }),
  z.strictObject({ action: z.literal("create"), parentId: id.optional(), body }),
  z.strictObject({ action: z.literal("edit"), id, version, body }),
  z.strictObject({ action: z.literal("delete"), id, version }),
]);
export const workConversation = z.strictObject({
  checks: z.array(z.strictObject({ id, title, version, done: z.boolean() })),
  checkEvents: z.array(
    z.strictObject({
      id,
      title,
      version,
      actorId: id,
      action: z.enum(["add", "finish", "reopen", "remove"]),
      recordedAt: timestamp,
    }),
  ),
  reactions: z.array(z.strictObject({ id, emoji, actorId: id })),
  comments: z.array(
    z.strictObject({
      id,
      authorId: id,
      parentId: id.nullable(),
      body: body.nullable(),
      version,
      createdAt: timestamp,
      editedAt: timestamp.nullable(),
      deletedAt: timestamp.nullable(),
    }),
  ),
  activity: z.array(
    z.strictObject({
      id,
      actorId: id,
      action: z.enum(["create", "reply", "edit", "delete"]),
      recordedAt: timestamp,
      version,
    }),
  ),
});
export type WorkConversation = z.infer<typeof workConversation>;
export type WorkCommentInput = z.infer<typeof workCommentInput>;
