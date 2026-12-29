"use client";
import { Fragment, useState, type ReactNode } from "react";
import { ChevronRight, ChevronDown, Check, Sparkles } from "lucide-react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Progress } from "@base-ui/react/progress";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectTrigger, SelectItem } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { demoDrOffers } from "@/lib/data/demo/demo-dr-operations";
import { demoDrResolvedTasks } from "@/lib/data/demo/demo-dr-offer-summary";
import { DemoDrBoardViewProvider } from "./demo-dr-board-settings";
import { DemoDrStatusMarker } from "./demo-dr-status-marker";
import { useDemoDrStatuses } from "./demo-dr-statuses";
import { useDemo } from "./demo-store";
import { useToday } from "./today-context";
import { monthCapacity, monthProduction } from "./today-schedule-data";
import { deliveryDay, scenarioPhases, todaySummary, type Initiative } from "./today-data";
import { InitiativeFacts, Meter } from "./today-parts";
import { WorkResults } from "./work-results";
import { AppPageHeader } from "@/components/app-page-header";
import styles from "./today.module.css";

type Reading = { label: string; value: number | string; late?: boolean };

function Metric({
  title,
  readings,
  children,
  action,
  expanded,
  bar,
}: {
  title: string;
  readings: Reading[];
  children: ReactNode;
  expanded?: boolean;
  action?: () => void;
  bar?: ReactNode;
}) {
  return (
    <div className="relative">
      <dl aria-label={title} className="grid auto-cols-fr grid-flow-col gap-2">
        {readings.map(({ label, value, late }) => (
          <div key={label}>
            <dt className="font-medium text-foreground">{label}</dt>
            <dd className={styles.value}><b className={late ? styles.late : undefined}>{value}</b></dd>
          </div>
        ))}
      </dl>
      {bar}
      <div className="mt-auto flex items-center justify-between gap-1">
        <span>{children}</span>
        {expanded !== undefined && <ChevronDown size={15} className={cn("shrink-0", expanded && "rotate-180")} />}
      </div>
      {action && (
        <button type="button" aria-label={title} aria-expanded={expanded}
          className="absolute inset-0 rounded-xl" onClick={action} />
      )}
    </div>
  );
}

function productionReadings(made: number, plan: number, capacity?: number): Reading[] {
  const values = [{ label: "Entregues", value: made }, { label: "Planejadas", value: plan }];
  if (capacity !== undefined) values.push({ label: "Capacidade", value: capacity });
  return values;
}

function Summary({ rows, offer }: { rows: Initiative[]; offer: string }) {
  const { answers } = useToday();
  const production = monthProduction(!!answers.fechamento);
  const [detail, expand] = useState(false);
  const { finished, late, running, due } = todaySummary(rows);
  const totals = ["Criativos", "Páginas", "VSLs"].map((title, i) => ({
    title,
    values: (offer ? [production[offer]] : Object.values(production)).reduce(
      ([a, b], v) => [a + v[i][0], b + v[i][1]],
      [0, 0],
    ),
  }));
  const [made, plan] = totals.reduce(([a, b], v) => [a + v.values[0], b + v.values[1]], [0, 0]);
  return (
    <>
      <section aria-label="Indicadores da operação" className={styles.metrics}>
        <Metric
          title="Produção de dezembro"
          readings={productionReadings(made, plan, offer ? undefined : monthCapacity)}
          expanded={detail}
          action={() => expand(!detail)}
          bar={<Meter value={made} total={plan} capacity={offer ? undefined : monthCapacity} />}
        >
          Dezembro · {offer
            ? plan === made ? "Plano cumprido" : plan - made === 1 ? "Falta 1 entrega" : `Faltam ${plan - made} entregas`
            : plan > monthCapacity ? `${plan - monthCapacity} acima da capacidade` : "Plano dentro da capacidade"}
        </Metric>
        <Metric
          title="Taxa de conclusão"
          readings={[{ label: "Taxa de conclusão", value: due ? Math.round((finished / due) * 100) + "%" : "—" }]}
          bar={<Meter completed value={finished} total={due} />}
        >
          {due ? `${finished} de ${due} previstas até hoje` : "Nenhuma prevista até hoje"}
        </Metric>
        <Metric
          title="Iniciativas em curso"
          readings={[{ label: "Em dia", value: running }, { label: "Em atraso", value: late, late: late > 0 }]}
          bar={<Meter value={running} total={running + late} late={late > 0} />}
        >
          {running + late === 0
            ? "Tudo finalizado"
            : `${running + late} ${running + late === 1 ? "iniciativa" : "iniciativas"} em curso`}
          {late > 0 && ` · ${Math.round((late / (late + running)) * 100)}% em atraso`}
        </Metric>
      </section>
      {detail && (
        <div className={cn(styles.metrics, styles.breakdown)}>
          {totals.map(({ title, values: [a, b] }, i) => b > 0 && (
            <Metric key={title} title={title} readings={productionReadings(a, b, offer ? undefined : [90, 8, 6][i])}
              bar={<Meter value={a} total={b} />}>
              {title}
            </Metric>
          ))}
        </div>
      )}
    </>
  );
}

function Priorities({ work }: { work: boolean }) {
  const { tasks, sent, deliver, rows } = useToday();
  const todo = tasks.filter((t) => !sent.includes(t.row));
  const [active, setActive] = useState<string | null>(null);
  const current = active ?? todo[0]?.row;
  const minutes = todo.reduce((a, t) => a + t.minutes, 0);
  const finished = tasks.length - todo.length;
  const overdue = todo.filter((t) => t.late).length;
  return (
    <>
      {!work && <section className={cn(styles.metrics, styles.teamMetrics)} aria-label="Seu dia">
        <Metric title="Para entregar hoje" readings={[{ label: "A entregar", value: todo.length }, { label: "Tempo (min)", value: minutes }]}>
          {minutes ? "Estimativa para hoje" : "Sem pendências"}
        </Metric>
        <Metric title="Em atraso" readings={[{ label: "Em atraso", value: overdue, late: overdue > 0 }]}>
          {overdue ? "Desde ontem" : "Prazos em dia"}
        </Metric>
        <Metric title="Entregas de hoje" readings={[{ label: "Enviadas", value: finished }, { label: "Previstas", value: tasks.length }]}
          bar={<Meter completed value={finished} total={tasks.length} />}>
          Entregas de hoje
        </Metric>
      </section>}
      <h2 className="mt-8 text-lg font-semibold">{work ? "Entregas para revisão" : "Prioridades de hoje"}</h2>
      <p className="mb-4 text-muted-foreground">
        {work
          ? "Entregas desta simulação. A aprovação ainda depende da revisão."
          : "Primeiro o que atrasou, depois o que trava outra pessoa e o que vence hoje."}
      </p>
      {work && !finished && <p>Nenhuma entrega enviada para revisão.</p>}
      {tasks.map((t, i) => {
        const done = sent.includes(t.row);
        if (work && !done) return null;
        const expanded = t.row === current;
        return (
          <section key={t.row} className="border-t">
            <button
              className="flex w-full items-center gap-3 py-4 text-left"
              aria-expanded={expanded}
              onClick={() => setActive(expanded ? "" : t.row)}
            >
              {done ? <Check size={16} /> : i + 1}
              <span className="flex-1">
                <strong className="font-medium">{t.title}</strong> · {rows.find((r) => r.id === t.row)?.offer}
                <span className="block text-muted-foreground">{done ? "Enviada para revisão" : t.reason}</span>
              </span>
              {!done && (
                <span className="text-right text-xs">
                  {t.minutes} min
                  <br />
                  <span className={t.late ? "text-destructive" : ""}>{t.late ? "Ontem" : "Hoje"}</span>
                </span>
              )}
              <ChevronDown size={16} />
            </button>
            {expanded && (
              <div className="mb-4 space-y-3 rounded-lg bg-card p-5">
                <span className="flex items-center gap-2 font-medium">
                  <Sparkles size={16} />
                  Preparado pelo Symbach
                </span>
                <p>{t.material}</p>
                {!done && (
                  <Button
                    size="sm"
                    onClick={() => {
                      deliver(t.row);
                      setActive(null);
                    }}
                  >
                    Entregar para revisão
                  </Button>
                )}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

function StageRail({ row }: { row: Initiative }) {
  return (
    <span className={styles.rail}>
      {row.stages.map((stage, i) => {
        const current = row.step === i;
        const delayed = current && row.status === "late";
        return (
          <span
            key={stage}
            aria-current={current ? "step" : undefined}
            className={cn(
              "border-t-2 pt-0.5",
              i < row.step && "border-(--today-done)",
              i > row.step && "text-muted-foreground",
              current && "font-semibold",
              current && (delayed
                ? "border-destructive text-destructive"
                : "border-(--today-active) text-(--today-active-text)"),
            )}
          >
            {delayed ? <DelayPreview row={row} compact /> : stage}
          </span>
        );
      })}
    </span>
  );
}

function DelayPreview({ row, compact = false }: { row: Initiative; compact?: boolean }) {
  const [visible, setVisible] = useState(false);
  const stage = row.stages[row.step];
  return (
    <Popover open={visible} onOpenChange={setVisible}>
      <PopoverPrimitive.Trigger
        openOnHover
        delay={180}
        closeDelay={100}
        className="text-left underline decoration-dotted decoration-current/50 underline-offset-4"
        onClick={(event) => event.stopPropagation()}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) setVisible(true);
        }}
        onBlur={() => setVisible(false)}
      >
        {compact ? <>{stage}<span className="sr-only"> em atraso</span></> : `Atraso em ${stage}`}
      </PopoverPrimitive.Trigger>
      <PopoverContent
        side="bottom"
        align="center"
        initialFocus={false}
        finalFocus={false}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[min(75dvh,var(--available-height))] w-[350px] space-y-3 overflow-y-auto p-4 text-[13px] leading-5"
      >
        <PopoverPrimitive.Title className="text-sm font-semibold">
          {row.offer} · {row.title}
        </PopoverPrimitive.Title>
        <InitiativeFacts row={row} />
      </PopoverContent>
    </Popover>
  );
}

function InitiativeDetail({ row }: { row: Initiative }) {
  return (
    <TableRow>
      <TableCell colSpan={6} className="whitespace-normal">
        <div className={styles.detail}>
          <InitiativeFacts row={row} />
        </div>
      </TableCell>
    </TableRow>
  );
}

function offerOrder(a: Initiative, b: Initiative) {
  const rank = { late: 0, run: 1, fim: 2 };
  return rank[a.status] - rank[b.status] ||
    (a.status === "fim" ? deliveryDay(b) - deliveryDay(a) : deliveryDay(a) - deliveryDay(b));
}

function OfferProgress({ items }: { items: Initiative[] }) {
  const progress = items.map((item) => item.status === "fim" ? 1 : item.step / item.stages.length);
  const percent = Math.round(100 * progress.reduce((sum, value) => sum + value, 0) / items.length);
  return (
    <div className="flex items-center gap-3" title="Média das etapas concluídas, com o mesmo peso para cada iniciativa">
      <span className="flex flex-1 gap-1" aria-hidden="true">
        {items.map((item, i) => (
          <Progress.Root key={item.id} render={<span />} className="flex-1" value={progress[i]} max={1}>
            <Progress.Track render={<span />} className="block h-1 rounded-sm bg-muted">
              <Progress.Indicator render={<span />} className={cn(
                "block h-full rounded-sm",
                item.status === "fim" && "bg-(--today-done)",
                item.status === "run" && "bg-(--today-active)",
                item.status === "late" && "bg-destructive",
              )} />
            </Progress.Track>
          </Progress.Root>
        ))}
      </span>
      <span className="w-10 text-right text-xs">{percent}%</span>
    </div>
  );
}

type OfferTableProps = {
  rows: Initiative[];
  selected: string | null;
  commitments?: { offer: string; clearReference: () => void };
};

export function OfferTable(props: OfferTableProps) {
  return (
    <DemoDrBoardViewProvider scope="kickoff">
      <OfferRows {...props} />
    </DemoDrBoardViewProvider>
  );
}

function OfferRows({ rows, selected, commitments }: OfferTableProps) {
  const { pending, open } = useToday();
  const { state } = useDemo();
  const phases = useDemoDrStatuses().available;
  const portfolio = demoDrResolvedTasks(state).filter((task) =>
    task.pipeline === "kickoff" && !state.drArchivedTaskIds?.includes(task.id));
  const [active, select] = useState(commitments ? null : selected);
  const [expanded, setExpanded] = useState(() => commitments?.offer ?? rows.find((r) => r.id === selected)?.offer);
  const linked = commitments && selected;
  const focusedOffer = linked ? commitments.offer : rows.find((r) => r.offer === expanded)?.offer;
  const groups = Array.from(new Set(rows.map((r) => r.offer)), (name) => ({
    name,
    items: rows.filter((r) => r.offer === name).sort(offerOrder),
  }));
  groups.sort((a, b) => Number(b.items[0].status === "late") - Number(a.items[0].status === "late") ||
    a.name.localeCompare(b.name, "pt-BR"));

  return (
    <Table variant="operational" density="compact" aria-label={commitments ? "Combinados por oferta" : "Ofertas de hoje"}
      className={cn(styles.initiativeTable, commitments ? styles.commitments : "mt-6")}>
      <TableHeader>
        <TableRow>
          <TableHead>Oferta</TableHead>
          <TableHead>Etapa da oferta</TableHead>
          <TableHead className="w-[15%]">{commitments ? "Combinados" : "Iniciativas"}</TableHead>
          <TableHead className="w-[30%]">Progressão</TableHead>
          <TableHead>Execução</TableHead>
          <TableHead className="w-24">Entrega</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={cn(!commitments && "[&>tr:not(:last-child)]:rule-fade-b")}>
        {groups.map(({ name, items }) => {
          const offer = demoDrOffers.find((entry) => entry.name === name);
          const status = offer ? portfolio.find((task) => task.offerId === offer.id)?.status : scenarioPhases[name];
          const phase = phases.find((entry) => entry.id === status);
          const showAll = focusedOffer === name;
          const { finished, late } = todaySummary(items);
          const delayed = items.filter((r) => r.status === "late");
          const next = items.filter((r) => r.status !== "fim").sort((a, b) => deliveryDay(a) - deliveryDay(b))[0];
          const decisionIndex = pending.findIndex((q) => items.some((r) => r.id === q.row));
          return (
            <Fragment key={name}>
              <TableRow
                className={cn(styles.offerRow, "cursor-pointer has-aria-expanded:bg-transparent")}
                data-dimmed={focusedOffer && !showAll ? "" : undefined}
                onClick={() => {
                  if (linked) commitments.clearReference();
                  setExpanded(showAll ? undefined : name);
                  select(null);
                }}
              >
                <TableCell className="whitespace-normal">
                  <button type="button" aria-label={name} aria-expanded={showAll}
                    className="flex items-center gap-1.5 text-left font-medium">
                    <ChevronRight size={14} className={cn("shrink-0 text-muted-foreground", showAll && "rotate-90")} />
                    {name}
                    {open && !showAll && decisionIndex >= 0 && (
                      <span className={styles.number}>{decisionIndex + 1}</span>
                    )}
                  </button>
                </TableCell>
                <TableCell className="whitespace-normal text-[13px]">
                  {phase ? (
                    <span className="flex items-center gap-1.5">
                      <DemoDrStatusMarker status={phase.id} />
                      {phase.name}
                    </span>
                  ) : "Sem etapa"}
                </TableCell>
                <TableCell className="text-[13px] text-muted-foreground">
                  {finished} de {items.length} {commitments
                    ? items.length === 1 ? "concluído" : "concluídos"
                    : items.length === 1 ? "concluída" : "concluídas"}
                </TableCell>
                <TableCell><OfferProgress items={items} /></TableCell>
                <TableCell className={cn("whitespace-normal text-[13px]", late > 0 && "text-destructive")}>
                  {late ? (
                    <span className="flex flex-wrap gap-x-2">
                      {delayed.map((row) => <DelayPreview key={row.id} row={row} />)}
                    </span>
                  ) : next ? "Em dia" : "Concluída"}
                </TableCell>
                <TableCell>{next?.due ?? "—"}</TableCell>
              </TableRow>
              {showAll && items.map((row) => {
                const detail = row.id === (linked || active);
                const decision = pending.findIndex((q) => q.row === row.id);
                return (
                  <Fragment key={row.id}>
                    <TableRow className="cursor-pointer has-aria-expanded:bg-transparent" onClick={() => {
                      if (linked) commitments.clearReference();
                      setExpanded(name);
                      select(detail ? null : row.id);
                    }}>
                      <TableCell colSpan={2} />
                      <TableCell className="whitespace-normal">
                        <button type="button" aria-expanded={detail} aria-label={commitments ? name + " · " + row.title : undefined} className="flex items-center gap-1.5 text-left">
                          {row.title}
                          {open && decision >= 0 && (
                            <span className={styles.number} aria-label={`Decisão ${decision + 1}`}>{decision + 1}</span>
                          )}
                        </button>
                      </TableCell>
                      <TableCell><StageRail row={row} /></TableCell>
                      <TableCell className="whitespace-normal text-[13px] leading-4">{row.note}</TableCell>
                      <TableCell>
                        <span className="flex items-center justify-between gap-1">
                          {row.due}
                          <ChevronDown size={13} className={cn("text-muted-foreground", detail && "rotate-180")} />
                        </span>
                      </TableCell>
                    </TableRow>
                    {detail && <InitiativeDetail row={row} />}
                  </Fragment>
                );
              })}
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function Today({ selected, work }: { selected: string | null; work: boolean }) {
  const { rows, person, name } = useToday();
  const firstName = name.trim().split(/\s+/)[0];
  const [offer, set] = useState(rows.find((r) => r.id === selected)?.offer ?? "");
  const options = Array.from(new Set(rows.map((r) => r.offer))).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filtered = rows.filter((r) => person || !offer || r.offer === offer);
  const history = [
    ["Horizonte Pro", "Cobrou o locutor e recebeu os áudios da Leva 3 às 09:40."],
    ["Horizonte Pro", "Reorganizou a agenda de Diego para concluir a edição."],
    ["Atlas Essencial", "Encontrou duas fontes para as provas da VSL."],
  ].filter(([entry]) => !offer || entry === offer);
  return (
    <div className={styles.today}>
      <AppPageHeader variant="cover"
        title={work ? "Seu trabalho" : firstName ? `Olá, ${firstName}` : "Olá"}
        actions={!person && (
          <Select value={offer} onValueChange={(v) => set(v ?? "")}>
            <SelectTrigger aria-label="Oferta">{offer || `Todas as ${options.length} ofertas`}</SelectTrigger>
            <SelectContent>
              <SelectItem value="">Todas as ofertas</SelectItem>
              {options.map((o) => (
                <SelectItem key={o} value={o}>
                  {o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
      {person === "external" ? (
        <p className="mt-8">Nenhuma iniciativa disponível nesta empresa.</p>
      ) : person ? (
        <>
          {work && <WorkResults person={person} />}
          <Priorities work={work} />
          {!work && (
            <>
              <h2 className="mt-8 text-lg font-semibold">Suas ofertas</h2>
              <OfferTable rows={filtered} selected={selected} />
            </>
          )}
        </>
      ) : (
        <>
          <Summary rows={filtered} offer={offer} />
          <OfferTable rows={filtered} selected={selected} />
          {!!history.length && (
            <details className="mt-6">
              <summary className="flex cursor-pointer items-center gap-2 font-semibold">
                <Sparkles size={16} />O que o Symbach resolveu hoje
                <ChevronDown size={16} />
              </summary>
              {history.map(([entry, line]) => (
                <p className="mt-3" key={line}>{entry} · {line}</p>
              ))}
            </details>
          )}
        </>
      )}
    </div>
  );
}
