import {
  grades,
  metrics,
  type Evolution,
  type Reference,
  type Plan,
  type Evidence,
} from "@/lib/contracts/demo-evolution";

export function newPlan(): Plan {
  return {
    offer: "Horizonte Pro",
    recipient: "Marina · Copy",
    step: 0,
    status: "Ativo",
    budget: 5,
    spent: 0,
    attempts: 0,
    receipt: undefined,
    access: true,
    grant: null,
    history: [],
  };
}
export const initialEvolution: Evolution = {
  references: [],
  decisions: [],
  published: false,
  access: true,
  reports: [],
  plan: newPlan(),
};
export const units = [
  "peças",
  "%",
  "%",
  "h trabalhadas",
  "h corridas",
  "h estimadas",
];
export const format = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
export const sampleMonths = ["2026-09", "2026-10", "2026-11"];
export function monthTitle(month: string) {
  const name = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" })
    .format(new Date(month + "-01T00:00:00Z"));
  return name[0].toUpperCase() + name.slice(1);
}
function measurements(process: Reference["process"], month: string) {
  const copy = process === "Copy";
  switch (month) {
    case "2026-09": return copy ? [32, 75, 25, 80, 52] : [16, 75, 25, 64, 66];
    case "2026-10": return copy ? [40, 80, 20, 100, 48] : [20, 75, 30, 80, 60];
    case "2026-11": return copy ? [50, 90, 16, 150, 42] : [25, 80, 24, 120, 54];
    default: throw new Error("Mês fora da amostra da demo.");
  }
}
export function baseline(
  process: Reference["process"],
  references: Reference[],
  month: string,
) {
  const values = measurements(process, month);
  return metrics.map((metric, i): Reference => {
    const value = values[i] ?? null;
    return (
      references.findLast(
        (r) => r.process === process && r.metric === metric && (r.month ?? "2026-10") === month,
      ) ?? {
        month,
        process,
        metric,
        value,
        sample: value === null ? 0 : i === 3 ? 2 : values[0],
        grade: month === "2026-11" && value !== null ? grades[0] : grades[[0, 1, 2, 3, 0, 4][i]],
        source: month === "2026-11" && i === 3 ? "Apontamentos de horas" : [
          "Esteira · conclusões",
          "Histórico de prazos",
          "Entrevista e devoluções",
          "Entrevista · equipe",
          "Esteira · início e fim",
          "",
        ][i],
        limit: month === "2026-11" && i === 3 ? "Somente horas apontadas" : [
          "Somente peças concluídas",
          "Datas recuperadas",
          "Divergências revisadas",
          "Horas sem cronômetro",
          "Inclui esperas",
          "Sem evidência",
        ][i],
        at: new Date(Date.UTC(2026, Number(month.slice(5)), 1, 12)).toISOString(),
      }
    );
  });
}
export const scenarios = [
  "Períodos completos",
  "Dados ausentes",
  "Base zero",
  "Amostra diferente",
  "Mudança de equipe",
  "Outro instrumento",
  "Outros grupos",
];
export function compare(
  process: Reference["process"],
  references: Reference[],
  scenario: string,
  start: string,
  end: string,
) {
  const base = baseline(process, references, start);
  const current = measurements(process, end);
  const [volume, , , hours] = current;
  current.push(volume / hours);
  const previous = base.slice(0, 5).map((r) => r.value);
  if (scenario === "Base zero" && previous[2] != null) previous[2] = 0;
  if (scenario === "Dados ausentes") current[3] = current[5] = NaN;
  previous.push(
    previous[0] != null && previous[3] ? previous[0] / previous[3] : null,
  );
  return current.map((now, i) => {
    const before = previous[i];
    const warning =
      !Number.isFinite(before) ||
      !Number.isFinite(now) ||
      ((i === 1 || i === 2) && !previous[0])
        ? "Dados ausentes"
        : before === 0
          ? "Base zero"
          : scenario === "Mudança de equipe" || scenario === "Amostra diferente"
            ? scenario
            : "";
    const relative = warning || !before ? null : ((now - before) / before) * 100;
    const delta = Number.isFinite(relative) ? relative : null;
    const denominator = (old: boolean) => {
      const n = old ? base[i].sample : volume;
      const v = old ? before : now;
      if (i === 5)
        return (
          (old ? previous[0] : volume) +
          " peças / " +
          (old ? previous[3] : hours) +
          " h"
        );
      if (i === 1 || i === 2)
        return n && v != null
          ? format((n * v) / 100) + " de " + n + " peças"
          : "Sem volume";
      return ["mês", "", "", "mês", "média por peça"][i];
    };
    return {
      name: i === 5 ? "Produtividade" : metrics[i],
      unit: i === 5 ? "peças/h" : units[i],
      before,
      now,
      delta,
      warning: delta === null ? warning || "Indisponível" : "",
      denominator,
    };
  });
}
const events: Evidence[] = [
  {
    id: "CP-18",
    at: "2026-11-01T01:00:00Z",
    status: "Confirmado",
    note: "Copy confirmou o lote da virada.",
    units: 3,
  },
  {
    id: "RT-21",
    at: "2026-11-09T12:00:00Z",
    status: "Ausência",
    note: "Check-in sem resposta. Execução desconhecida.",
    units: 0,
  },
  {
    id: "CP-22",
    at: "2026-11-09T14:00:00Z",
    status: "Parcial",
    note: "Roteiros em revisão, sem total validado.",
    units: 0,
  },
  {
    id: "VD-23",
    at: "2026-11-09T18:00:00Z",
    status: "Bloqueio",
    note: "Vídeo relata falta de referência visual.",
    units: 0,
  },
  {
    id: "CP-24",
    at: "2026-11-10T13:00:00Z",
    status: "Confirmado",
    note: "Copy confirmou a entrega de roteiros.",
    units: 8,
  },
  {
    id: "VD-25",
    at: "2026-11-12T17:00:00Z",
    status: "Bloqueio",
    note: "Vídeo relata nova falta de referência visual.",
    units: 0,
  },
  {
    id: "VD-26",
    at: "2026-11-13T15:00:00Z",
    status: "Confirmado",
    note: "Vídeo confirmou o lote editado.",
    units: 6,
  },
];
export function periodEvidence(period: string, zone: string) {
  const local = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
  return events.filter((e) => local.format(new Date(e.at)).startsWith(period));
}
export function reportAgenda(period: string, zone: string) {
  // As datas são do calendário selecionado, sem conversão para o fuso do navegador.
  const [year, month, day] = period.split("-").map(Number);
  const calendar = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
  const date = (n: number) => calendar.format(Date.UTC(year, month - 1, n));
  const end = day ?? new Date(Date.UTC(year, month, 0)).getUTCDate();
  const window = day ? "Diária · " + date(day) : "Mensal · " + date(1) + " a " + date(end);
  return "Agenda aprovada · " + window + " · Entrega simulada em " + date(end + 1) +
    " às 9h (" + (zone === "UTC" ? "UTC" : "Brasília") + ")";
}
function confirmedVolume(rows: Evidence[]) {
  const confirmed = rows.filter((r) => r.status === "Confirmado");
  if (!confirmed.length) return "Volume indisponível. Nenhum relato confirmado.";
  const units = confirmed.reduce((sum, r) => sum + r.units, 0);
  return (
    units +
    (units === 1 ? " peça em " : " peças em ") +
    (confirmed.length === 1 ? "1 relato confirmado." : confirmed.length + " relatos confirmados.")
  );
}

export function summarize(rows: Evidence[]) {
  if (!rows.length) return "Sem registros no período. A execução permanece desconhecida.";
  const count = (status: Evidence["status"]) => rows.filter((r) => r.status === status).length;
  const blocks = count("Bloqueio");
  const facts = confirmedVolume(rows);
  const partial = count("Parcial");
  const reports =
    (partial === 1 ? "1 parcial" : partial + " parciais") +
    " · " +
    count("Ausência") +
    " sem resposta · " +
    (blocks === 1 ? "1 bloqueio." : blocks + " bloqueios.");
  const recommendation =
    blocks > 1
      ? "Hipótese de recorrência (" + rows.filter(r => r.status === "Bloqueio").map(r => r.id).join(", ") +
        "). Verifique as referências com Vídeo antes da próxima passagem."
      : blocks
        ? "Confirme o relato de bloqueio com Vídeo."
        : "";
  return [facts, reports, recommendation].filter(Boolean).join(" ");
}

export function answerReport(rows: Evidence[], input: string) {
  const question = input
    .trim()
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[?!.]+$/, "")
    .trim()
    .replace(/\s+/g, " ");
  const blocks =
    /^(?:(?:quais (?:foram|sao) (?:os )?|houve )?(?:bloqueios?|impedimentos?)|quantos (?:bloqueios|impedimentos) houve)(?: no periodo)?$/.test(question);
  const unanswered = /^(?:(?:quais |quantas )?rotinas (?:ficaram )?sem resposta|houve rotinas sem resposta)(?: no periodo)?$/.test(question);
  const partial = /^(?:(?:houve |quais foram (?:as |os )?)?(?:relatos|entregas) parciais|parciais)(?: no periodo)?$/.test(question);
  const recurrence = /^(?:(?:houve |ha )?recorrencia(?: de bloqueios?)?|(?:os )?bloqueios se repetiram)(?: no periodo)?$/.test(question);
  const volume =
    /^(?:(?:qual (?:foi )?o )?volume(?: confirmado)?|quantas pecas(?: foram (?:confirmadas|entregues))?)(?: no periodo)?$/.test(
      question,
    );
  const status = blocks || recurrence ? "Bloqueio"
    : volume ? "Confirmado"
    : unanswered ? "Ausência"
    : partial ? "Parcial"
    : null;
  const matches = rows.filter((r) => status ? r.status === status : question === r.id.toLowerCase());
  if (!matches.length) return "Sem evidência autorizada para responder neste período.";
  const citations = matches
    .map(
      (r) =>
        r.id +
        " · " +
        r.note +
        (r.status === "Confirmado" ? " " + r.units + (r.units === 1 ? " peça." : " peças.") : ""),
    )
    .join(" ");
  if (recurrence) {
    const conclusion = matches.length > 1
      ? "Hipótese de recorrência. Os relatos não comprovam a causa."
      : "Um único relato não permite avaliar recorrência.";
    return conclusion + " " + citations;
  }
  const total = matches.length;
  if (unanswered)
    return (total === 1 ? "1 rotina sem resposta." : total + " rotinas sem resposta.") +
      " Confirme a execução com a equipe. " + citations;
  if (partial)
    return (total === 1 ? "1 relato parcial." : total + " relatos parciais.") +
      " O volume confirmado exclui relatos parciais. " + citations;
  if (blocks) return total + (total === 1 ? " bloqueio relatado. " : " bloqueios relatados. ") + citations;
  return volume ? confirmedVolume(matches) + " " + citations : citations;
}
export const steps = [
  "Consultar memória",
  "Preparar briefing",
  "Enviar briefing",
];
export function proposal(p: Plan) {
  const cost = [1, 1, 2][p.step] ?? 0;
  const action = [
    `Consultar a ata de ${p.offer}`,
    `Preparar briefing de ${p.offer}`,
    `Enviar briefing de ${p.offer} para ${p.recipient}`,
  ][p.step];
  return {
    cost,
    action,
    key: JSON.stringify([p.step, p.offer, p.recipient, cost]),
  };
}
export function blockReason(p: Plan, now: number) {
  if (p.receipt && !p.receipt.confirmed) return "Aguardando confirmação do envio";
  if (p.status !== "Ativo") return "Objetivo fora de execução";
  if (!p.access) return "Acesso revogado";
  const { cost, key } = proposal(p);
  if (p.spent + cost > p.budget) return "Orçamento insuficiente";
  if (p.grant?.action !== key) return "Aguardando autorização";
  if (Date.parse(p.grant.until) <= now) return "Autorização expirada";
  return "";
}
export function logPlan(
  p: Plan,
  event: string,
  change: Partial<Plan>,
  now: number,
): Plan {
  return {
    ...p,
    grant: null,
    ...change,
    revision: crypto.randomUUID(),
    history: [{ event, at: new Date(now).toISOString() }, ...p.history],
  };
}
export function confirmDelivery(p: Plan, id: string, now: number): Plan {
  const receipt = p.receipt;
  const { cost, key } = proposal(p);
  if (!receipt || receipt.id !== id || receipt.confirmed || p.step !== 2 ||
      !p.access || p.status !== "Ativo" || receipt.attempt !== p.attempts ||
      receipt.action !== key || receipt.cost !== cost) return p;
  return logPlan(p, "Recebimento simulado confirmado · " + id, {
    receipt: { ...receipt, confirmed: true },
    step: 3,
    status: "Concluído",
  }, now);
}

export function execute(p: Plan, now: number, uncertain = false) {
  if (p.receipt || (uncertain && p.step !== 2)) return p;
  const reason = blockReason(p, now);
  const attempts = p.attempts + 1;
  if (reason) return logPlan(p, reason, { attempts }, now);
  const { action, cost } = proposal(p);
  const receipt = p.step === 2 ? {
    id: crypto.randomUUID(),
    action: proposal(p).key,
    attempt: attempts,
    cost,
    at: new Date(now).toISOString(),
    confirmed: !uncertain,
  } : undefined;
  const step = uncertain ? p.step : p.step + 1;
  return logPlan(
    p,
    action + (uncertain ? " · entrega incerta" : " · execução simulada"),
    {
      attempts,
      receipt,
      spent: p.spent + cost,
      step,
      status: step === 3 ? "Concluído" : "Ativo",
    },
    now,
  );
}
