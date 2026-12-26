import { evolutionMonth } from "./evolution-months";
import type { DiagnosticReport } from "@/lib/contracts";

function instrumentSignature(report: DiagnosticReport) {
  return JSON.stringify({
    template: report.diagnostic.templateId,
    questions: report.dimensions.flatMap(dimension =>
      dimension.questions.map(question => `${dimension.id}:${question.text.trim()}`),
    ).sort(),
  });
}

export function haveCompatibleCollectionInstruments(left: DiagnosticReport, right: DiagnosticReport) {
  return left.diagnostic.organizationId === right.diagnostic.organizationId
    && instrumentSignature(left) === instrumentSignature(right);
}

export function selectCollectionForOverview(reports: DiagnosticReport[], requested?: string) {
  const ordered = [...reports].sort((left, right) =>
    (right.diagnostic.closedAt ?? right.diagnostic.createdAt)
      .localeCompare(left.diagnostic.closedAt ?? left.diagnostic.createdAt)
    || left.diagnostic.id.localeCompare(right.diagnostic.id),
  );
  return ordered.find(report => report.diagnostic.id === requested) ?? ordered[0];
}

export function evolutionCollections(reports: DiagnosticReport[], organizationId: string) {
  const instruments = new Map<string, number>();
  const seen = new Set<string>();
  const eligible = reports.filter(({ diagnostic }) => diagnostic.organizationId === organizationId &&
    diagnostic.status === "encerrado" && diagnostic.closedAt);
  eligible.sort((a, b) => Date.parse(b.diagnostic.closedAt!) - Date.parse(a.diagnostic.closedAt!) ||
    a.diagnostic.id.localeCompare(b.diagnostic.id));
  return eligible.flatMap(report => {
    const month = evolutionMonth(report.diagnostic.closedAt!);
    if (seen.has(month)) return [];
    seen.add(month);
    const key = instrumentSignature(report);
    const instrument = instruments.get(key) ?? instruments.size;
    instruments.set(key, instrument);
    const groups: ("Fundador" | "Liderança" | "Operação")[] = [];
    if (report.responses.fundador) groups.push("Fundador");
    if (report.responses.lideranca) groups.push("Liderança");
    if (report.responses.operacao) groups.push("Operação");
    return [{ month, id: report.diagnostic.id, score: report.generalScore, instrument, groups }];
  });
}
