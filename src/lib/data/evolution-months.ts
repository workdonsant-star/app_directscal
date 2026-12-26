import { grades, metrics } from "@/lib/contracts/demo-evolution";
import type { EvolutionData, EvolutionSources, Measurement } from "@/lib/contracts/company-evolution";

export const units = ["peças", "%", "%", "h trabalhadas", "h corridas", "h estimadas"];
export const contexts = ["Períodos comparáveis", "Amostra diferente", "Mudança de equipe", "Outro instrumento", "Outros grupos", "Base zero", "Dados ausentes"] as const;
export type ComparisonContext = (typeof contexts)[number];
const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" });
export function evolutionMonth(at: string) {
  return calendar.format(new Date(at));
}

export function format(v: number | null) {
  return v === null || !Number.isFinite(v) ? "Indisponível" : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

export function measurements(data: EvolutionData, process: Measurement["process"], month: string) {
  const period = data.periods.find((p) => p.process === process && p.month === month);
  const values = period
    ? [
        period.volume,
        period.dated ? (100 * period.ontime) / period.dated : null,
        (100 * period.reworked) / period.volume,
        null,
        period.hours,
        null,
      ]
    : [];
  return metrics.map((metric, i): Measurement => {
    const manual = data.history.findLast(
      ({ entry: e }) =>
        e.action === "reference" && e.metric === metric && e.process === process && e.month === month,
    )?.entry;
    if (manual?.action === "reference") return manual;
    const value = values[i] ?? null;
    return {
      action: "reference",
      process,
      month,
      metric,
      value,
      grade: value === null ? grades[4] : grades[0],
      sample: value === null || !period ? 0 : i === 1 ? period.dated : period.volume,
      source: value === null ? "" : "Histórico da esteira",
      limit: i === 1 ? "Somente tarefas com prazo" : i === 2 ? "Passagem por Ajuste até a conclusão" : "",
    };
  });
}

function measures(rows: Measurement[]) {
  const [volume, , , effort] = rows;
  const result = rows.slice(0, 5).map((m, i): {
    name: string; grade: string; source: string; limit: string; value: number | null; denominator: string; unit: string;
  } => {
    const quantity = m.value === null ? null : m.sample * m.value / 100;
    const denominator = i === 1 || i === 2
      ? quantity !== null && Number.isInteger(Number(quantity.toFixed(8)))
        ? format(quantity) + " de " + m.sample + " peças"
        : "Amostra de " + m.sample
      : i === 4 ? "média por peça" : "mês";
    return { name: m.metric, value: m.value, grade: m.grade, source: m.source,
      limit: m.limit, denominator, unit: units[i] };
  });
  const rate = volume.value !== null && effort.value ? volume.value / effort.value : null;
  result.push({
    name: "Produtividade", unit: "peças/h", value: rate !== null && Number.isFinite(rate) ? rate : null,
    denominator: format(volume.value) + " peças / " + format(effort.value) + " h",
    grade: "Volume / esforço", source: "", limit: "",
  });
  return result;
}

export function compareMonths(data: EvolutionData, process: Measurement["process"], base: string, end: string, context: ComparisonContext) {
  const initial = measurements(data, process, base);
  const final = measurements(data, process, end);
  if (context === "Base zero" && initial[2].value !== null) {
    initial[2] = { ...initial[2], value: 0, source: "Simulação", limit: "Sem alteração da referência" };
  }
  if (context === "Dados ausentes") final[3] = { ...final[3], value: null, source: "" };
  const before = measures(initial);
  const after = measures(final);
  return before.map((old, index) => {
    const current = after[index];
    const missingVolume = (index === 1 || index === 2) && (!before[0].value || !after[0].value);
    const missing = old.value === null || current.value === null || missingVolume;
    const warning = missing ? "Dados ausentes" : old.value === 0 ? "Base zero"
      : context === "Amostra diferente" || context === "Mudança de equipe" ? context : "";
    const relative = !warning && old.value && current.value !== null
      ? ((current.value - old.value) / old.value) * 100 : null;
    const delta = relative !== null && Number.isFinite(relative) ? relative : null;
    const change = delta === null ? warning || "Indisponível" : (delta > 0 ? "+" : "") + format(delta) + "%";
    return { old, current, delta, change };
  });
}

export function monthlyDecisions(data: EvolutionData, month: string) {
  return data.history.flatMap(({ at, entry, revision }) =>
    entry.action === "decision" && evolutionMonth(at) === month ? [{ ...entry, at, revision }] : [],
  ).reverse();
}

export function reassessment(collections: EvolutionSources["collections"], base: string, end: string, context: ComparisonContext) {
  if (collections === "disabled") return { warning: "Maturidade desativada para esta empresa." };
  if (!collections) return { warning: "Não foi possível consultar as coletas." };
  const before = collections.find(c => c.month === base);
  const after = collections.find(c => c.month === end);
  if (!before || !after) return { warning: "Sem coleta encerrada nos dois meses selecionados." };
  if (before.instrument !== after.instrument) return { warning: "Outro instrumento" };
  if (!before.groups.length || before.groups.join() !== after.groups.join()) return { warning: "Outros grupos" };
  if (["Outro instrumento", "Outros grupos", "Mudança de equipe"].includes(context)) return { warning: context };
  return { before, after };
}
