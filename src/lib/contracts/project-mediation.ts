import { z } from "zod";
import type { SlackQuestion } from "@/lib/contracts/slack-delivery";

const alternative = z.enum(["A", "B"]);
const reference = z.string().regex(/^[0-9a-f]{8}$/u);
export const mediationResult = z.discriminatedUnion("state", [
  z.strictObject({ state: z.enum(["ignored", "handled", "unconfigured"]) }),
  z.strictObject({ state: z.literal("topic"), first: reference, second: reference,
    when: z.string().regex(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/), suggestion: alternative }),
  z.strictObject({ state: z.literal("result"), agreed: z.boolean(), winner: z.enum(["A", "B", "keep"]) }),
]);

// Uma posição no tópico só vale para a própria conversa. Nunca repassar o restante da mensagem privada.
export function mediationCommand(q: SlackQuestion, bot?: string | null) {
  const prefix = "<@" + bot + ">";
  if (q.kind === "ambient" || (q.kind === "mention" && (!bot || !q.text.trimStart().startsWith(prefix)))) return null;
  const text = (q.kind === "mention" ? q.text.trimStart().slice(prefix.length) : q.text).trim();
  if (q.threadTs && q.threadTs !== q.ts && q.kind !== "direct") {
    const vote = /^(?:(?:concordo com|prefiro|escolho) )?(?:a opção |opção )?([AB])\.?$/iu.exec(text);
    if (vote) return { action: "vote", vote: vote[1].toUpperCase() } as const;
    if (/^(?:impasse|sem acordo|não chegamos a um acordo)\.?$/iu.test(text)) return { action: "vote", vote: "impasse" } as const;
    return null;
  }
  if ((q.kind !== "direct" && q.kind !== "mention") || (q.kind === "direct" && q.threadTs)) return null;
  const order = /^(?:priorize|priorizar|dê prioridade (?:a|à)) (?:a tarefa )?([^.!?\n]{2,180}?)(?: (?:em|dia) (\d{2})\/(\d{2})\/(\d{4}) (?:às|as) ([01]\d|2[0-3]):([0-5]\d)(?: (?:na|no) (ilha de edição|estúdio|revisão))?)?\.?$/iu.exec(text);
  if (!order) return null;
  const target = order[1].trim();
  if (target.length < 2 || /\d{2}\/\d{2}\/\d{4}/u.test(target)) return null;
  const date = order[2] && z.iso.date().safeParse([order[4], order[3], order[2]].join("-")).data;
  if (order[2] && !date) return null;
  const room = order[7]?.toLowerCase();
  return { action: "order", reference: target, slot: date ? date + "T" + order[5] + ":" + order[6] : null,
    resource: !room ? null : room === "estúdio" ? "studio" : room === "revisão" ? "review" : "editing" } as const;
}
