import { z } from "zod";

const item = z.strictObject({
  id: z.uuid(), title: z.string(), offer: z.string().nullable(), code: z.string().nullable(),
  batch: z.int().nullable(), ad: z.int().nullable(), version: z.int().positive(), boardVersion: z.int().positive(),
});
export type ProgressCandidate = z.infer<typeof item>;
export const progressContext = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("match"), actor: z.uuid(), items: z.array(item), pending: z.uuid().nullable() }),
  z.strictObject({ state: z.enum(["skip", "ignored", "recorded", "ask"]) }),
]);

// Só a declaração do autor. Perguntas, citações e hipóteses isoladas não são relatos.
export function progressStatement(raw: string) {
  const text = raw.trim();
  if (!text || text.length > 1900 || !/^(?:eu\s+)?(?:terminei|concluí|finalizei|avancei|comecei|iniciei|editei|gravei|entreguei|enviei|ajustei|revisei|escrevi|publiquei|estou (?:editando|revisando|gravando|escrevendo|finalizando|trabalhando))\s+/iu.test(text)) return null;
  const report = text.split(/(?<=[.!])\s+/u);
  const question = report.findIndex(part => part.includes("?"));
  const statement = (question < 0 ? text : text.slice(0, text.indexOf(report[question]))).trim();
  if (!statement || /(?:^|\s)(?:se|talvez|não|acho|será|poderia)(?:\s|$)|[“”"`<>]/iu.test(statement)) return null;
  return statement;
}

function words(value: string): string[] {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

export function progressMatches(statement: string, items: ProgressCandidate[], clarification: boolean) {
  const tokens = words(statement);
  if (clarification && (statement.includes("?") || tokens.some(word => ["nao", "nem", "talvez", "ou", "acho", "exceto"].includes(word)))) return [];
  const line = " " + tokens.join(" ") + " ";
  const contains = (value: string | null) => {
    const text = words(value ?? "").join(" ");
    return text.length >= 3 && line.includes(" " + text + " ");
  };
  const named = items.filter(row => contains(row.title) || contains(row.code));
  const byOffer = items.filter(row => contains(row.offer));
  const pool = named.length ? named.filter(row => !byOffer.length || byOffer.includes(row)) : byOffer.length ? byOffer : items;
  if ((line.match(/ leva (?=\d)/g)?.length ?? 0) > 1) return [];
  if ((line.match(/ (?:criativo|ad|peca) (?=\d)/g)?.length ?? 0) > 1) return [];
  const batch = line.match(/ leva (\d+) /)?.[1];
  const ad = line.match(/ (?:criativo|ad|peca) (\d+) /)?.[1];
  const selected = pool.filter(row => (!batch || row.batch === Number(batch)) && (!ad || row.ad === Number(ad)));
  if (named.length || batch || ad) return selected;
  if (clarification || !byOffer.length) return [];
  const keywords = tokens.filter(word => word.length >= 3 &&
    !/^(?:da[so]?|do[so]?|uma|para|parte|com|agora|vou|tarefa|hoje|ontem|que|por|primeira|segunda|terminei|entreguei|conclui|finalizei|avancei|estou)$/.test(word));
  const related = selected.filter(row => keywords.some(word => words(row.title).includes(word) && !words(row.offer ?? "").includes(word)));
  if (related.length) return related;
  return selected;
}
