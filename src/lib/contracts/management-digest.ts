import { z } from "zod";
import { costMonthSchema } from "./administrative-cost";

const schedule = { cadence: z.enum(["diario","semanal"]), cutoff: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), revision: z.int().nonnegative() };
export const digestSettings = z.strictObject(schedule);
export const digestQuery = z.strictObject({ day: z.iso.date().regex(/^20/).optional() });
const time = z.iso.datetime({ offset: true });
const source = { item: z.uuid(), title: z.string(), at: time };
const statement = { ...source, id: z.uuid(), status: z.string() };
export const digestSchema = z.strictObject({
  ...schedule, start: time, end: time, routinesAvailable: z.boolean(),
  production: z.array(z.strictObject({ ...source, stage: z.string(), version: z.int(), completed: z.boolean() })),
  routines: z.array(z.strictObject(statement)),
  projects: z.array(z.strictObject({ ...statement, reason: z.string().nullable() })),
});
export type Digest = z.infer<typeof digestSchema>;

export function digestInsights(data: Digest) {
  const statements = [...data.routines,...data.projects];
  const blocks = statements.filter(row => ["bloqueado","bloqueio"].includes(row.status));
  const repeated = blocks.filter((row,index) => blocks.findIndex(other => other.item === row.item) === index &&
    blocks.some(other => other.item === row.item && other.id !== row.id));
  return { blocks, repeated, completed: new Set(data.production.filter(e => e.completed).map(e => e.item)).size,
    empty: !data.production.length && !statements.length };
}

export const digestLabels: Record<string,string> = { executado_relato: "Execução relatada", parcial: "Parcial", nao_executado: "Não executada",
  bloqueado: "Bloqueio", bloqueio: "Bloqueio", revisao: "Pedido de revisão", andamento: "Em andamento", duvida: "Dúvida", inconclusivo: "Inconclusivo" };

export const digestZones = ["America/Sao_Paulo", "UTC"] as const;
const selection = {
  recipient: z.uuid(),
  period: z.union([costMonthSchema, z.iso.date().regex(/^20/)]),
  zone: z.enum(digestZones),
};
export const readerQuery = z.strictObject({ action: z.literal("access"), recipient: z.uuid() });
export const readerAccess = z.strictObject({ enabled: z.boolean() });
export const releaseCommand = z.union([
  z.strictObject({ ...selection, action: z.enum(["preview","queue","deliver","open","revoke","restore"]) }),
  z.strictObject({ ...selection, action: z.literal("ask"), question: z.string().trim().min(1).max(500) }),
]);
const evidence = z.strictObject({
  id: z.uuid(), title: z.string(), at: time, status: z.string(), source: z.enum(["Produção","Rotina","Projeto"]),
});
export const releaseState = z.discriminatedUnion("enabled", [
  z.strictObject({ enabled: z.literal(false) }),
  z.strictObject({
    enabled: z.literal(true), closed: z.boolean(), status: z.enum(["Na fila","Entregue","Lido"]).nullable(),
    created: time.nullable(), records: z.array(evidence),
  }),
]);
export const releaseResponse = z.strictObject({ state: releaseState, answer: z.string().optional() });
export type ReleaseCommand = z.infer<typeof releaseCommand>;
export type ReleaseResponse = z.infer<typeof releaseResponse>;
type Records = z.infer<typeof evidence>[];

const blocked = (r: Records[number]) => ["bloqueio","bloqueado"].includes(r.status);
export function releaseSummary(records: Records) {
  if (!records.length) return "Sem registros no período. A execução permanece desconhecida.";
  const volume = records.filter(r => r.source === "Produção").length;
  return [volume + " tarefas concluídas", (records.length - volume) + " relatos confirmados",
    records.filter(r => r.status === "parcial").length + " parciais",
    records.filter(blocked).length + " bloqueios"].join(" · ");
}

export function releaseAnswer(records: Records, question: string) {
  const q = question.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  const refused = "Sem evidência autorizada para responder neste período.";
  if (/causa|culpa|por\s*que|salario|remuneracao|motivo/.test(q)) return refused;
  const matches = records.filter(r => q.includes(r.id) || q.split(/[^a-f0-9]+/).includes(r.id.slice(0,8)) ||
    (/bloque|imped/.test(q) && blocked(r)) ||
    (/quantas (pecas|tarefas)|volume|concluid/.test(q) && r.source === "Produção"));
  return matches.length ? matches.map(r => r.id.slice(0,8) + " · " + r.title + " · " + (digestLabels[r.status] ?? r.status)).join("\n") : refused;
}
