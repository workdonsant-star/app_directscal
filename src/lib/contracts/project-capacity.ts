import { z } from "zod";

export const capacityReceipt = z.strictObject({ state: z.enum(["recorded", "ignored"]) });
export const capacityReference = z.string().regex(/^[0-9a-f]{32}$/u);
const count = z.int().nonnegative();
const base = { id: z.uuid(), person: z.string().min(1), pipeline: z.string().min(1), at: z.iso.datetime({ offset: true }) };
const facts = z.strictObject({
  start: z.iso.date(), end: z.iso.date(), total: count, today: count, late: count, concurrent: count,
  blocked: count, completed: count, sample: count, onTime: count,
}).refine(row => row.onTime <= row.sample && row.sample <= row.completed && row.today + row.late <= row.total &&
  row.concurrent <= row.total && row.blocked <= row.total && Date.parse(row.end) - Date.parse(row.start) === 13 * 86_400_000);

export const capacityEntry = z.discriminatedUnion("category", [
  z.strictObject({ ...base, category: z.literal("free"), reference: capacityReference, offer: z.strictObject({
    itemId: z.uuid(), title: z.string().min(1), deadline: z.iso.date(), version: z.int().positive(),
    boardVersion: z.int().positive(), matching: z.int().positive(),
  }) }),
  z.strictObject({ ...base, category: z.literal("overload"), facts }),
]);

// A fila recebe só a categoria. Uma declaração ambígua não segue para o assistente.
export function capacitySignal(raw: string) {
  const text = raw.toLowerCase().trim().replace(/\s+/gu, " ");
  if (/^(?:eu )?(?:estou|tô|to|me sinto) (?:muito )?(?:sobrecarregad[ao]|com sobrecarga)(?=$|[\s.,!;:])/u.test(text))
    return text.includes("?") ? "" : "Relato de sobrecarga";
  if (/^(?:(?:terminei|concluí) (?:a |minha )?(?:última )?(?:edição|tarefa)[.,] )?(?:eu )?(?:estou|tô|to|fiquei) (?:livre|disponível|sem tarefas)(?=$|[\s.,!;:])/u.test(text))
    return /(?:livre|disponível|sem tarefas)(?: agora| para (?:outra|nova) (?:edição|tarefa))?[.!]*$/u.test(text) ? "Fila livre" : "";
  return null;
}
