import { batchPlan, type ToolChoice } from "@/lib/contracts/project-intent";

const numbers: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, três: 3, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
};

function quantity(text: string, noun: RegExp) {
  const matches = Array.from(text.matchAll(noun));
  if (matches.length !== 1) return null;
  const prefix = text.slice(0, matches[0].index).trimEnd();
  const token = prefix.match(/(?:^|\s)([a-zê]+|[1-9]\d{0,8})$/u)?.[1];
  return token && !/(?:menos|mais de|ou|entre|cerca de|até)\s+\S+$/u.test(prefix)
    ? numbers[token] ?? Number(token) : null;
}

function deadline(text: string, now: Date) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(now);
  const dates = text.match(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{4})?|hoje|amanhã|segunda|terça|quarta|quinta|sexta|sábado|domingo)(?:-feira)?(?![\p{L}\d])/gu) ?? [];
  if (dates.length !== 1) return dates.length || /\b(?:prazo|dia|semana|mês)\b|até|\d{1,2}[:h]/u.test(text) ? "invalid" : null;
  const raw = dates[0].replace("-feira", "");
  const weekday = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"].indexOf(raw);
  if (weekday >= 0 || raw === "hoje" || raw === "amanhã") {
    const date = new Date(today + "T00:00:00Z");
    const offset = weekday >= 0 ? (weekday - date.getUTCDay() + 7) % 7 : Number(raw === "amanhã");
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  }
  const [day, month, year] = raw.split("/");
  const date = month ? [year ?? today.slice(0, 4), month.padStart(2, "0"), day.padStart(2, "0")].join("-") : raw;
  return date >= today ? date : "invalid";
}

export function parseProjectCommand(message: string, proposal: ToolChoice, now = new Date()) {
  const text = message.toLocaleLowerCase("pt-BR");
  const offer = proposal.offer;
  if (!offer) return null;
  const name = offer.toLocaleLowerCase("pt-BR");
  const start = text.indexOf(name);
  if (start < 0 || /[\p{L}\d]/u.test((text[start - 1] ?? "") + (text[start + name.length] ?? ""))) return null;
  if (proposal.intent === "question") {
    const batch = [...text.matchAll(/\bleva\s+(?:n[º°]\s*)?([1-9]\d{0,8})(?![\d/]|[.,]\d)/gu)];
    if (batch.length > 1 || (!batch.length && /\bleva\s+[-+\d]/.test(text))) return null;
    return { intent: "question" as const, offer, batch: batch.length ? Number(batch[0][1]) : null, plan: null };
  }
  const hypothesis = /\?|\b(se|simule|simula|simulação|hipótese|hipoteticamente|imagine|seria|poderia|faria|faríamos|fizéssemos|criássemos|cenário|exemplo)\b/u.test(text);
  const intent: "simulate" | "request" = hypothesis || proposal.intent === "simulate" ? "simulate" : "request";
  if (intent === "request" && (!/^(?:por favor[, ]+)?(?:crie|cria|gere|faça|monte|abra|quero criar)\s/u.test(text)
    || /\b(não|nunca|ignore|anexo|mensagem|disse|exceto|talvez|somente se|quando|caso)\b|["“”`\n;]/u.test(text))) return null;
  const batches = quantity(text, /\blevas?\b/gu);
  const hooks = quantity(text, /\bhooks?\b/gu);
  const bodies = quantity(text, /\b(?:body|bodies)\b/gu);
  if (!batches || !hooks || !bodies) return null;
  const plan = batchPlan.safeParse({ batches, hooks, bodies, pieces: batches * hooks * bodies, deadline: deadline(text, now) });
  if (!plan.success) return null;
  return { intent, offer, batch: null, plan: plan.data } as const;
}
