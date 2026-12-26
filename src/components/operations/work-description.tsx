import { getSchema, type JSONContent } from "@tiptap/react";
import { useState } from "react";
import { z } from "zod";
import { descriptionExtensions, descriptionLink, TaskDescriptionEditor } from "@/components/demo/demo-dr-rich-description";

const prefix = "symbach:description:v1:";
const schema = getSchema(descriptionExtensions);
const link = z.object({ href: descriptionLink });
const mark = z.discriminatedUnion("type", [
  z.object({ type: z.literal("link"), attrs: link }),
  z.object({ type: z.enum(["bold", "italic", "strike", "underline", "code"]) }),
]);
const node: z.ZodType<JSONContent> = z.lazy(() => z.object({
  type: z.enum(["doc", "paragraph", "text", "hardBreak", "heading", "bulletList", "orderedList", "listItem"]),
  text: z.string().optional(),
  marks: z.array(mark).optional(),
  attrs: z.object({ level: z.literal(3).optional(), start: z.int().optional() }).optional(),
  content: z.array(node).optional(),
}));

function readDescription(value: string): JSONContent {
  if (value.startsWith(prefix)) {
    try {
      const document = schema.nodeFromJSON(node.parse(JSON.parse(value.slice(prefix.length))));
      document.check();
      if (document.type === schema.topNodeType) return document.toJSON();
    } catch {
      // Um marcador antigo ou incompleto continua disponível como texto literal.
    }
  }
  return { type: "doc", content: value.split(/\r?\n/).map(text => ({
    type: "paragraph", content: text ? [{ type: "text", text }] : [],
  })) };
}

function writeDescription(document: JSONContent) {
  const blocks = document.content ?? [];
  if (blocks.every(block => block.type === "paragraph" &&
    block.content?.every(child => child.type === "text" && !child.marks?.length) !== false)) {
    const plain = blocks.map(block => block.content?.map(child => child.text).join("") ?? "").join("\n");
    if (!plain.startsWith(prefix)) return plain;
  }
  return prefix + JSON.stringify(document);
}

export function WorkDescription({ value, disabled, change }: {
  value: string; disabled: boolean; change: (value: string) => void;
}) {
  const [content] = useState(() => readDescription(value));
  return <TaskDescriptionEditor content={content} disabled={disabled}
    onUpdate={editor => change(editor.isEmpty ? "" : writeDescription(editor.getJSON()))} />;
}
