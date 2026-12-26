import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type {
  ProcessUsageAnalytics,
  ProcessUsageWeek,
} from "@/lib/data/process-usage-analytics";
import { cn } from "@/lib/utils";

const resolvedColor = "var(--overview-chart-usage-resolved)";
const gapColor = "var(--overview-chart-usage-gap)";
const queriesColor = "var(--overview-chart-usage-queries)";
const notUsefulColor = "var(--overview-chart-usage-not-useful)";

function DeltaPoints({ delta }: { delta: number | null }) {
  if (delta === null) return null;

  const DirectionIcon =
    delta === 0 ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;
  const color =
    delta === 0
      ? "var(--muted-foreground)"
      : delta > 0
        ? "var(--chart-positive)"
        : "var(--chart-negative)";

  return (
    <span
      className="flex items-center gap-0.5 text-xs font-medium tabular-nums"
      style={{ color }}
    >
      <DirectionIcon aria-hidden="true" className="size-3.5" />
      {Math.abs(delta)} p.p.
    </span>
  );
}

function SummaryRow({
  label,
  value,
  delta,
  hint,
}: {
  label: string;
  value: string;
  delta?: number | null;
  hint?: string;
}) {
  return (
    <div
      className="flex min-w-0 flex-col gap-1.5"
      title={hint}
    >
      <dt className="font-label text-ui-label text-muted-foreground">
        {label}
      </dt>
      <dd className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-ui-section font-medium text-foreground tabular-nums">
        {value}
        {delta !== undefined ? <DeltaPoints delta={delta} /> : null}
      </dd>
    </div>
  );
}

// Adoção em destaque e métricas complementares em grade, sem repetir os números nos charts.
export function ProcessUsageSummary({ analytics, compact = false }: { analytics: ProcessUsageAnalytics; compact?: boolean }) {
  const { adoption, coverage, usefulness, totals, periodDays } = analytics;

  if (compact) return (
    <section aria-label="Consultas aos ativos" className="flex h-full min-w-0 flex-col gap-5 rounded-xl bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-ui-title">Consultas aos ativos</h2>
        <span className="text-xs text-muted-foreground">Últimos {periodDays} dias</span>
      </div>
      <dl className="grid gap-4 sm:grid-cols-3">
        {[{ label: "Adoção", metric: adoption }, { label: "Respostas com fonte", metric: coverage }, { label: "Utilidade", metric: usefulness }].map(({ label, metric }) => (
          <div key={label} className="min-w-0 space-y-1">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-ui-kpi tabular-nums">{metric.value === null ? "—" : `${metric.value}%`}</dd>
            <dd className="text-xs text-muted-foreground">{metric.detail}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-3 text-xs text-muted-foreground">
        <span><strong className="font-medium text-foreground tabular-nums">{totals.questions}</strong> perguntas no período</span>
        <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full" style={{ backgroundColor: gapColor }} aria-hidden="true" /><span className="tabular-nums">{totals.gaps} sem resposta publicada</span></span>
      </div>
    </section>
  );

  return (
    <div className="grid items-center gap-6 rounded-[10px] bg-sidebar p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-8 dark:bg-card">
      <div
        className="flex min-w-0 flex-col gap-3"
        title="Pessoas elegíveis distintas que consultaram os ativos. Sem confirmação da identidade entre canais, a adoção fica sem base. Não mede cumprimento de rotina."
      >
        <p className="font-label text-ui-label text-muted-foreground">
          Adoção dos ativos
        </p>
        <p className="text-ui-kpi text-foreground tabular-nums">
          {adoption.value === null ? "—" : `${adoption.value}%`}
        </p>
        {adoption.deltaPoints !== null || adoption.value !== null ? <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          {adoption.deltaPoints !== null ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <DeltaPoints delta={adoption.deltaPoints} />
              <span>vs. {periodDays} dias anteriores</span>
            </p>
          ) : null}
          {adoption.value !== null ? <p>{adoption.detail}</p> : null}
        </div> : null}
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-border pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
        <SummaryRow
          delta={coverage.deltaPoints}
          hint="Perguntas respondidas com fonte publicada sobre o total de perguntas, sem contar falhas técnicas."
          label="Cobertura"
          value={coverage.value === null ? "—" : `${coverage.value}%`}
        />
        <SummaryRow
          delta={usefulness.deltaPoints}
          hint="Respostas avaliadas como úteis sobre o total de respostas avaliadas."
          label="Utilidade"
          value={usefulness.value === null ? "—" : `${usefulness.value}%`}
        />
        <SummaryRow
          label={`Perguntas em ${periodDays} dias`}
          value={totals.questions.toLocaleString("pt-BR")}
        />
        <SummaryRow
          label="Sem resposta publicada"
          value={totals.gaps.toLocaleString("pt-BR")}
        />
      </dl>
    </div>
  );
}

function ChartCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="min-w-0 gap-4 rounded-[10px] border-0 bg-sidebar p-5 shadow-none ring-0 dark:bg-card">
      <CardHeader className="gap-1 px-0 pb-0">
        <CardTitle className="text-ui-title text-card-foreground">
          {title}
        </CardTitle>
        {description ? <p className="text-xs text-balance text-muted-foreground">{description}</p> : null}
      </CardHeader>
      <CardContent className="px-0">{children}</CardContent>
    </Card>
  );
}

function Legend({ items }: { items: Array<{ label: string; color: string }> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-[2px]"
            style={{ backgroundColor: item.color }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function niceMax(value: number) {
  if (value <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(value)));
  const normalized = value / step;
  const nice = normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * step;
}

// Retângulo com cantos arredondados só no topo: a base fica ancorada no eixo.
function topRoundedRect(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

export function WeeklyQuestionsChart({ weeks, compact = false }: { weeks: ProcessUsageWeek[]; compact?: boolean }) {
  const width = 744;
  const plotLeft = 40;
  const plotRight = width - 12;
  const plotTop = 18;
  const plotBottom = 321;
  const plotHeight = plotBottom - plotTop;
  const highest = Math.max(0, ...weeks.map((week) => week.answered + week.gaps));
  const maxValue = compact ? Math.max(5, Math.ceil(highest / 5) * 5) : niceMax(highest * 1.2);
  const band = (plotRight - plotLeft) / Math.max(1, weeks.length);
  const barWidth = Math.min(43, band * 0.5);
  const scale = (value: number) => (value / maxValue) * plotHeight;
  const ticks = (compact ? [0, 1] : [0, 0.25, 0.5, 0.75, 1]).map((fraction) =>
    Math.round(maxValue * fraction),
  );

  return (
    <div className="flex flex-col gap-3">
      <Legend
        items={[
          { label: "Respondidas com fonte", color: resolvedColor },
          { label: "Sem resposta publicada", color: gapColor },
        ]}
      />
      <div className="overflow-x-auto">
      {compact ? (
        <div aria-hidden="true" className="relative h-72 min-w-[440px] pt-6 pb-6 pl-8 pr-3 text-xs text-muted-foreground tabular-nums">
          <span className="absolute top-6 left-0 -translate-y-1/2">{maxValue}</span>
          <span className="absolute bottom-6 left-0 translate-y-1/2">0</span>
          <div
            className="grid h-full border-y border-border/65"
            style={{ gridTemplateColumns: `repeat(${Math.max(1, weeks.length)}, minmax(0, 1fr))` }}
          >
            {weeks.map((week) => {
              const total = week.answered + week.gaps;

              return (
                <div key={week.start} className="relative flex h-full items-end justify-center" title={`Semana de ${week.label}: ${week.answered} respondidas com fonte, ${week.gaps} sem resposta publicada`}>
                  <div className="relative w-1/2 max-w-8" style={{ height: `${(total / maxValue) * 100}%` }}>
                    {total > 0 ? <span className="absolute -top-5 left-1/2 -translate-x-1/2">{total}</span> : null}
                    <div className="flex h-full flex-col overflow-hidden rounded-t-sm">
                      {week.gaps > 0 ? <div className="min-h-0" style={{ flex: week.gaps, backgroundColor: gapColor }} /> : null}
                      {week.answered > 0 ? <div className={cn("min-h-0", week.gaps > 0 && "border-t-2 border-background")} style={{ flex: week.answered, backgroundColor: resolvedColor }} /> : null}
                    </div>
                  </div>
                  <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap">{week.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : <svg
        aria-hidden="true"
        className="block h-[360px] w-full overflow-visible"
        preserveAspectRatio="none"
        viewBox={`0 0 ${width} 360`}
      >
        {ticks.map((tick) => {
          const y = plotBottom - scale(tick);

          return (
            <g key={tick}>
              <line
                stroke="var(--border)"
                strokeOpacity="0.65"
                x1={plotLeft}
                x2={plotRight}
                y1={y}
                y2={y}
              />
              <text
                dominantBaseline="middle"
                fill="var(--muted-foreground)"
                fontSize="12"
                x="0"
                y={y}
              >
                {tick}
              </text>
            </g>
          );
        })}

        {weeks.map((week, index) => {
          const center = plotLeft + band * index + band / 2;
          const x = center - barWidth / 2;
          const answeredHeight = scale(week.answered);
          const gapHeight = scale(week.gaps);
          const answeredTop = plotBottom - answeredHeight;
          // 2 px de superfície separam os segmentos empilhados.
          const gapBottom = answeredTop - (week.answered > 0 ? 2 : 0);
          const gapTop = gapBottom - gapHeight;
          const total = week.answered + week.gaps;

          return (
            <g key={week.start}>
              {week.answered > 0 ? (
                week.gaps > 0 ? (
                  <rect
                    fill={resolvedColor}
                    height={answeredHeight}
                    width={barWidth}
                    x={x}
                    y={answeredTop}
                  />
                ) : (
                  <path
                    d={topRoundedRect(
                      x,
                      answeredTop,
                      barWidth,
                      answeredHeight,
                      4,
                    )}
                    fill={resolvedColor}
                  />
                )
              ) : null}
              {week.gaps > 0 ? (
                <path
                  d={topRoundedRect(x, gapTop, barWidth, gapHeight, 4)}
                  fill={gapColor}
                />
              ) : null}
              {total > 0 ? (
                <text
                  fill="var(--muted-foreground)"
                  fontSize="12"
                  textAnchor="middle"
                  x={center}
                  y={(week.gaps > 0 ? gapTop : answeredTop) - 6}
                >
                  {total}
                </text>
              ) : null}
              <text
                fill="var(--muted-foreground)"
                fontSize="12"
                textAnchor="middle"
                x={center}
                y={plotBottom + 22}
              >
                {week.label}
              </text>
              {/* Alvo de hover maior que a barra, com o resumo da semana. */}
              <rect
                fill="transparent"
                height={plotHeight + 20}
                width={band}
                x={plotLeft + band * index}
                y={plotTop - 10}
              >
                <title>{`Semana de ${week.label}: ${week.answered} respondidas com fonte, ${week.gaps} sem resposta publicada`}</title>
              </rect>
            </g>
          );
        })}
      </svg>}
      </div>
      <table className="sr-only">
        <caption>Perguntas por semana</caption>
        <thead>
          <tr>
            <th scope="col">Semana</th>
            <th scope="col">Respondidas com fonte</th>
            <th scope="col">Sem resposta publicada</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.start}>
              <th scope="row">{week.label}</th>
              <td>{week.answered}</td>
              <td>{week.gaps}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ProcessRanking({
  processes,
  periodDays,
  presentation = "chart",
}: {
  processes: ProcessUsageAnalytics["processes"];
  periodDays: number;
  presentation?: "chart" | "table";
}) {
  if (processes.length === 0) {
    return (
      <p className={cn("flex items-center justify-center text-center text-sm text-muted-foreground", presentation === "table" ? "py-10" : "h-[388px]")}>
        Nenhuma resposta citou um processo nos últimos {periodDays} dias.
      </p>
    );
  }

  if (presentation === "table") return (
    <div className="space-y-3">
      <Table variant="operational" aria-label="Ativos mais consultados" className="table-fixed min-w-[440px]">
        <colgroup><col className="w-[64%]" /><col className="w-[18%]" /><col className="w-[18%]" /></colgroup>
        <TableHeader><TableRow><TableHead>Ativo</TableHead><TableHead className="text-right">Consultas</TableHead><TableHead className="text-right">Não úteis</TableHead></TableRow></TableHeader>
        <TableBody>{processes.map(process => <TableRow key={process.assetId}>
          <TableCell className="whitespace-normal">{process.href ? <Link href={process.href} className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">{process.title}</Link> : process.title}</TableCell>
          <TableCell className="text-right tabular-nums">{process.questions}</TableCell>
          <TableCell className="text-right tabular-nums"><span className="inline-flex items-center gap-2">{process.notUseful > 0 ? <span className="size-2 rounded-full" style={{ backgroundColor: notUsefulColor }} aria-hidden="true" /> : null}{process.notUseful}</span></TableCell>
        </TableRow>)}</TableBody>
      </Table>
      <p className="text-xs text-muted-foreground">Não úteis: avaliações das respostas que citaram o ativo.</p>
    </div>
  );

  const max = Math.max(...processes.map((process) => process.questions));

  return (
    <div className="flex flex-col gap-3">
      <Legend
        items={[
          { label: "Consultas", color: queriesColor },
          { label: "Avaliadas como não úteis", color: notUsefulColor },
        ]}
      />
      <ol className="flex max-h-[360px] flex-col gap-3.5 overflow-y-auto">
        {processes.map((process) => {
          const share = (process.questions / max) * 100;
          const notUsefulShare =
            process.questions > 0
              ? (process.notUseful / process.questions) * 100
              : 0;

          return (
            <li
              key={process.assetId}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5"
              title={`${process.title}: ${process.questions} consultas, ${process.notUseful} avaliadas como não úteis`}
            >
              {process.href ? (
                <Link
                  href={process.href}
                  className="truncate rounded-sm text-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {process.title}
                </Link>
              ) : (
                <span className="truncate text-sm text-foreground">
                  {process.title}
                </span>
              )}
              <span className="text-xs text-muted-foreground tabular-nums">
                {process.questions}
                {process.notUseful > 0
                  ? ` · ${process.notUseful} não úteis`
                  : ""}
              </span>
              <div className="col-span-2 h-2.5" aria-hidden="true">
                <div
                  className="flex h-full gap-[2px]"
                  style={{ width: `${share}%` }}
                >
                  <div
                    className={cn(
                      "h-full",
                      process.notUseful > 0
                        ? "rounded-l-[2px]"
                        : "rounded-[2px]",
                    )}
                    style={{
                      backgroundColor: queriesColor,
                      width: `${100 - notUsefulShare}%`,
                    }}
                  />
                  {process.notUseful > 0 ? (
                    <div
                      className="h-full rounded-r-[2px]"
                      style={{
                        backgroundColor: notUsefulColor,
                        width: `${notUsefulShare}%`,
                      }}
                    />
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function ProcessUsageSection({
  analytics,
  concise = false,
}: {
  analytics: ProcessUsageAnalytics;
  concise?: boolean;
}) {
  const { periodDays } = analytics;
  const hasHistory = analytics.weekly.some(
    (week) => week.answered + week.gaps > 0,
  );

  return (
    <section
      aria-labelledby="process-usage-title"
      className="flex scroll-mt-20 flex-col gap-3"
      id="aderencia-ativos"
    >
      <header className="flex flex-col gap-1">
        <h3 id="process-usage-title" className="text-ui-title text-foreground">
          Consultas aos ativos de gestão
        </h3>
        {!concise ? <p className="text-xs text-muted-foreground">
          Como o time consulta SOPs, playbooks e governança no WorkFlow e no
          Slack, nos últimos {periodDays} dias. Mostra adoção e clareza dos
          ativos publicados. Consulta, execução relatada e execução validada são medidas distintas.
        </p> : null}
      </header>

      {hasHistory ? (
        <>
          <ProcessUsageSummary analytics={analytics} />
          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard
              title="Perguntas por semana"
              description={concise ? undefined : "Respondidas com fonte e sem resposta publicada, nas últimas oito semanas."}
            >
              <WeeklyQuestionsChart weeks={analytics.weekly} />
            </ChartCard>
            <ChartCard
              title="Processos mais consultados"
              description={concise ? undefined : `Ativos citados nas respostas dos últimos ${periodDays} dias. Muitas avaliações negativas indicam um processo a revisar.`}
            >
              <ProcessRanking
                processes={analytics.processes}
                periodDays={periodDays}
              />
            </ChartCard>
          </div>
        </>
      ) : (
        <div className="rounded-[10px] bg-sidebar px-6 py-10 text-center dark:bg-card">
          <p className="text-ui-title text-foreground">
            Nenhuma pergunta registrada
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Os indicadores aparecem quando o time começa a perguntar no WorkFlow
            ou no Slack.
          </p>
        </div>
      )}
    </section>
  );
}
