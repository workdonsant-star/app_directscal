import { processImpact, type ProcessStage } from "@/lib/contracts/process-map";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export function hours(minutes: number) {
  const value = Math.abs(minutes);
  return (minutes < 0 ? "−" : "") + [
    value >= 60 || !value ? Math.floor(value / 60) + " h" : "",
    value % 60 ? value % 60 + " min" : "",
  ].filter(Boolean).join(" ");
}

export function ProcessDiagnosis({ stages, onEdit }: {
  stages: ProcessStage[];
  onEdit: (stage: ProcessStage) => void;
}) {
  const { current, saved, count, rows, partial } = processImpact(stages);
  const best = rows.filter(row => (row.saved ?? 0) > 0).sort((a, b) => (b.saved ?? 0) - (a.saved ?? 0))[0];
  return (
    <div className="grid min-w-0 gap-5 pt-2">
      <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4">
        {[
          ["Ganho mensal estimado", count ? hours(saved) : "—"],
          ["Trabalho atual por mês", count ? hours(current) : "—"],
          ["Com automação por mês", count ? hours(current - saved) : "—"],
          ["Redução estimada", count ? (100 * saved / current).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%" : "—"],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-heading text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {partial && (
        <p className="text-muted-foreground">Estimativa parcial · {count} de {rows.length} etapas com cálculo. Abra as demais para revisar os critérios, o volume e os tempos.</p>
      )}
      {best && (
        <div className="border-l-2 border-primary pl-4">
          <p className="font-medium">Maior ganho potencial · {best.stage.name}</p>
          <p className="mt-1 text-muted-foreground">
            {best.stage.monthlyRuns} execuções por mês × {best.stage.currentMinutes! - best.projected!} min poupados = {hours(best.saved!)} por mês.
            {best.label === "IA com revisão" ? " O tempo projetado inclui revisão humana." : " A entrega pode ser verificada automaticamente."}
          </p>
        </div>
      )}
      <Table variant="operational" aria-label="Diagnóstico por etapa" className="tabular-nums">
        <TableHeader>
          <TableRow>
            <TableHead>Etapa</TableHead>
            <TableHead>Diagnóstico</TableHead>
            <TableHead className="text-right">Execuções/mês</TableHead>
            <TableHead className="text-right">Hoje</TableHead>
            <TableHead className="text-right">Com IA</TableHead>
            <TableHead className="text-right">Ganho/mês</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ stage, label, projected, saved, reason }) => (
            <TableRow key={stage.id} className="cursor-pointer" onClick={() => onEdit(stage)}>
              <TableCell className="max-w-64 whitespace-normal wrap-anywhere">
                <button className="cursor-pointer rounded-sm text-left font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{stage.name}</button>
                <p className="text-xs text-muted-foreground">{stage.owner}</p>
              </TableCell>
              <TableCell className="max-w-80 whitespace-normal">
                <span className={cn("font-medium", label === "Automatizável com IA" && "text-document-info-foreground bg-document-info rounded px-1.5 py-0.5")}>{label}</span>
                <p className="mt-1 text-xs text-muted-foreground">
                  {stage.proposal && (label === "Automatizável com IA" || label === "IA com revisão")
                    ? stage.proposal[0].toUpperCase() + stage.proposal.slice(1) + "."
                    : reason}
                </p>
              </TableCell>
              <TableCell className="text-right">{stage.monthlyRuns ?? "—"}</TableCell>
              <TableCell className="text-right">{stage.currentMinutes ? stage.currentMinutes + " min" : "—"}</TableCell>
              <TableCell className="text-right">{projected === undefined ? "—" : projected + " min"}</TableCell>
              <TableCell className="text-right font-medium">{saved === null ? "Pendente" : hours(saved)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-xs text-muted-foreground">Tempos por execução. O ganho mensal considera o tempo da equipe antes e depois da automação, incluindo a revisão. Clique na etapa para conferir a origem e ajustar as premissas.</p>
    </div>
  );
}
