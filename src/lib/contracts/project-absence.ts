import { z } from "zod";

export const absenceReceipt = z.strictObject({ state: z.enum(["recorded", "ignored"]) });
const date = z.iso.date();
const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" });

function day(value: string, today: string) {
  if (value === "hoje") return today;
  if (value === "amanhã" || value === "amanha")
    return new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  const parts = value.split("/");
  const iso = parts.length === 1 ? value : [parts[2] || today.slice(0, 4), parts[1].padStart(2, "0"), parts[0].padStart(2, "0")].join("-");
  return date.safeParse(iso).data;
}

// null deixa outras mensagens seguirem. Um aviso reconhecido sem período claro não entra na fila.
export function absenceNotice(raw: string, ts: string) {
  const text = raw.trim().toLowerCase().replace(/\s+/gu, " ");
  const lead = /^(?:eu )?(?:vou faltar|faltarei|vou (?:ficar|estar) ausente|estarei ausente|estou ausente|não (?:vou trabalhar|poderei trabalhar)|ausência)(?=$|[\s:,.])/u.exec(text);
  if (!lead) return null;
  if (!/^\d{1,10}\.\d{1,6}$/u.test(ts) || text.includes("?")) return "";
  const period = text.slice(lead[0].length).replace(/^:?\s*(?:(?:no dia|nos dias|de|do dia|em|dia)\s+)?/u, "");
  const token = "(hoje|amanhã|amanha|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}(?:/\\d{4})?)";
  const match = new RegExp("^" + token + "(?: (?:até|ate|a|ao|-) (?:o dia |dia )?" + token +
    ")?(?=$|[.,!;]| (?:porque|por|pois|para|devido|motivo|em razão|a trabalho)\\b)", "u").exec(period);
  if (!match) return "";
  const today = calendar.format(new Date(Number(ts) * 1000));
  const start = day(match[1], today);
  const end = match[2] ? day(match[2], today) : start;
  if (!start || !end || end < start || Date.parse(end) - Date.parse(start) > 365 * 86_400_000) return "";
  return "Ausência " + start + " " + end;
}
