import Link from "next/link";
import type { EvolutionGuide } from "@/lib/contracts/company-evolution";
import { getManagementAssetHref } from "@/lib/data/management-asset-routes";
import { useState } from "react";
import { grades, type Reference } from "@/lib/contracts/demo-evolution";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import type { ReactNode } from "react";
export const tabs = {
  resultados: "Resultados",
  referencias: "Linha de base",
  intervencoes: "Intervenções",
  resumos: "Resumos",
  aprovacoes: "Aprovações",
};

export function Picker<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
}) {
  return (
    <Select<T>
      value={value}
      onValueChange={(v) => {
        if (v) onChange(v);
      }}
    >
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export function Grid({
  heads,
  rows,
}: {
  heads: string[];
  rows: ReactNode[][];
}) {
  return (
    <Table variant="operational">
      <TableHeader>
        <TableRow>
          {heads.map((h) => (
            <TableHead key={h}>{h}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((cells, i) => (
          <TableRow key={i}>
            {cells.map((c, j) => (
              <TableCell key={j}>{c}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
export function Detail({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="text-sm leading-6 text-muted-foreground">{children}</div>
    </div>
  );
}

export const interventionGuidance = [
  { hypothesis: "A passagem pode estar incompleta por falta de padrão.", question: "Quem confere o link antes da edição?" },
  { hypothesis: "A equipe tem um roteiro, mas falta definir quem decide.", question: "Qual líder responde pelo aceite?" },
  { hypothesis: "Um SOP não amplia as horas disponíveis. É preciso ajustar a carga.", question: "Quais lotes podem mudar de semana?" },
  { hypothesis: "Evidência insuficiente. Aprofunde a entrevista.", question: "Qual tarefa e qual prazo comprovam o atraso?" },
] as const;

export const interventionGoals = [
  "Briefings com referência ≥ 95% em 30 dias",
  "100% dos lotes com aprovador em 7 dias",
  "Demanda semanal ≤ 40 h em 14 dias",
];

export const interventionMethods = [
  "Padronizar entradas e a conferência na passagem.",
  "Atribuir execução e aprovação a papéis distintos.",
  "Redistribuir demanda conforme a disponibilidade.",
];

const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho",
  "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const years = Array.from({length: 100}, (_, i) => String(2000 + i));

export function PeriodPicker({ label, value, change }: {
  label: string; value: string; change: (month: string) => void;
}) {
  const [year, month] = value.split("-");
  return <div className="flex items-center gap-1">
    <Picker label={"Mês de " + label} value={monthNames[Number(month)-1]} options={monthNames}
      onChange={name => change(year + "-" + String(monthNames.indexOf(name)+1).padStart(2,"0"))}/>
    <Picker label={"Ano de " + label} value={year} options={years} onChange={next => change(next+"-"+month)}/>
  </div>;
}

export function PlanOverview({
  offer,
  status,
  step,
  steps,
  recipient,
  pending,
  memory,
  controls,
  children,
  spent,
  budget,
  attempts,
}: {
  offer: string;
  status: string;
  step: number;
  steps: readonly string[];
  recipient: string;
  pending?: boolean;
  memory: ReactNode;
  controls: ReactNode;
  children?: ReactNode;
  spent: number;
  budget: number;
  attempts: number;
}) {
  const ended = status === "Cancelado" || status === "Concluído";
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto font-medium">
          Preparar oferta · {offer} · {status}
        </h2>
        {controls}
      </div>
      <Grid
        heads={["Etapa", "Estado", "Execução"]}
        rows={steps.map((name, i) => [
          name,
          i < step
            ? "Confirmada"
            : ended
              ? "Cancelada"
              : i !== step
                ? "Pendente"
                : pending
                  ? "Entrega incerta"
                  : status === "Ativo"
                    ? "Próxima"
                    : "Pausada",
          i === 0 && step > 0 && status !== "Cancelado" && memory
            ? memory
            : i === 2
              ? recipient
              : "Uso interno",
        ])}
      />
      {children}
      <p className="text-sm text-muted-foreground">
        {spent} de {budget} créditos utilizados · {attempts} {attempts === 1 ? "tentativa" : "tentativas"} ·
        Uma autorização por ação
      </p>
    </>
  );
}

export function ApprovalCenter({
  fields,
  proposal,
  cost,
  delivery,
  status,
  children,
}: {
  fields: ReactNode;
  proposal?: string;
  cost: number;
  delivery: boolean;
  status: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4 border-t pt-5">
      <h2 className="font-medium">Central de aprovações</h2>
      <div className="flex flex-wrap gap-3">{fields}</div>
      <Detail title={proposal ? "Proposta · " + proposal : "Proposta indisponível"}>
        {cost} {cost === 1 ? "crédito" : "créditos"} · {delivery ? "Entrega simulada" : "Uso interno"} ·{" "}
        {status}
      </Detail>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}

type BaselineRow = Omit<Reference, "at" | "author">;
type BaselineEdit = Omit<BaselineRow, "metric" | "process">;

export function BaselineTable<T extends BaselineRow>({
  rows,
  month,
  units,
  demo = false,
  save,
  history,
  children,
  error,
}: {
  rows: T[];
  month: string;
  units: readonly string[];
  demo?: boolean;
  save: (selected: T, changes: BaselineEdit) => Promise<boolean | string>;
  history: (selected: T) => ReactNode;
  children?: ReactNode;
  error?: string;
}) {
  const [selected, setSelected] = useState<T>();
  const [grade, setGrade] = useState<Reference["grade"]>(grades[0]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const missing = grade === grades[4];
  return (
    <div className="space-y-4">
      <h2 className="font-medium">Referência anterior à intervenção</h2>
      <Grid
        heads={["Indicador", "Referência", "Confiabilidade", "Amostra", "Fonte e limite", "Ação"]}
        rows={rows.map((r, i) => [
          r.metric,
          r.value === null
            ? "—"
            : r.value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " " + units[i],
          r.grade,
          r.sample || "—",
          <div key="source" className="max-w-52 whitespace-normal break-words">
            {r.source || "—"}
            <div className="text-xs text-muted-foreground">{r.limit}</div>
          </div>,
          <Button
            key="edit"
            variant="secondary"
            aria-label={(r.value === null ? "Registrar " : "Revisar ") + r.metric}
            onClick={() => {
              setMessage("");
              setSelected(r);
              setGrade(r.grade);
            }}
          >
            {r.value === null ? "Registrar" : "Revisar"}
          </Button>,
        ])}
      />
      <p className="text-sm text-muted-foreground">
        Esforço soma horas trabalhadas. Lead time inclui esperas. A projeção fica fora dos resultados
        realizados.
      </p>
      {children}
      <Sheet
        open={!!selected}
        onOpenChange={(open) => {
          if (!open && !saving) setSelected(undefined);
        }}
      >
        <SheetContent className="overflow-y-auto">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {selected.metric} · {selected.process}
                </SheetTitle>
                <SheetDescription>
                  {monthNames[Number(month.slice(5)) - 1]} de {month.slice(0, 4)} ·{" "}
                  {units[rows.findIndex((r) => r.metric === selected.metric)]}
                </SheetDescription>
              </SheetHeader>
              <form
                className="grid gap-4 px-6 pb-6 text-sm [&_label]:grid [&_label]:gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (saving) return;
                  const f = new FormData(event.currentTarget);
                  setSaving(true);
                  setMessage("");
                  try {
                    const saved = await save(selected, {
                      grade,
                      value: missing ? null : Number(f.get("value")),
                      source: missing ? "" : String(f.get("source")).trim(),
                      sample: missing ? 0 : Number(f.get("sample")),
                      limit: String(f.get("limit")).trim(),
                    });
                    if (typeof saved === "string") setMessage(saved);
                    else if (saved) setSelected(undefined);
                  } catch {
                    setMessage(
                      "Não foi possível salvar a referência. Confira o histórico e tente novamente.",
                    );
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <Picker label="Confiabilidade" options={grades} value={grade} onChange={setGrade} />
                <fieldset disabled={missing || saving} className={missing ? "hidden" : "contents"}>
                  <label>
                    Valor
                    <Input
                      name="value"
                      type="number"
                      min="0"
                      step={selected.metric === "Volume" ? 1 : demo ? 0.01 : "any"}
                      max={["No prazo", "Retrabalho"].includes(selected.metric) ? 100 : undefined}
                      required
                      defaultValue={selected.value ?? ""}
                    />
                  </label>
                  <label>
                    Amostra
                    <Input
                      name="sample"
                      max={demo ? 1000000 : undefined}
                      type="number"
                      min="1"
                      required
                      defaultValue={selected.sample || ""}
                    />
                  </label>
                  <label>
                    Fonte
                    <Input
                      name="source"
                      required
                      pattern=".*\S.*"
                      maxLength={demo ? 90 : 1000}
                      defaultValue={selected.source}
                    />
                  </label>
                </fieldset>
                <label>
                  Limite da leitura
                  <Input
                    required={demo}
                    name="limit"
                    pattern=".*\S.*"
                    maxLength={demo ? 100 : 1000}
                    defaultValue={selected.limit}
                  />
                </label>
                {(message || error) && <p role="alert">{message || error}</p>}
                <Button type="submit" disabled={saving}>
                  Salvar referência
                </Button>
                <h3 className="font-medium">Histórico</h3>
                {history(selected)}
              </form>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function InterventionGuides({ guides, href = path => path }: {
  guides: EvolutionGuide[] | null;
  href?: (path: string) => string;
}) {
  if (!guides) return <p role="status">Não foi possível consultar os guias das intervenções.</p>;
  if (!guides.length) return null;
  const date = (at: string) => new Date(at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return (
    <ul aria-label="Guias das intervenções" className="space-y-3 py-2">
      {guides.map(({ id, proposal, recordedAt, status, publication }) => (
        <li key={id} className="break-words">
          <p className="font-medium text-foreground">{proposal}</p>
          <p>Diagnóstico de {date(recordedAt)} · {status}</p>
          {publication && (
            <Link className="underline underline-offset-2" href={href(getManagementAssetHref(publication.type, publication.asset))}>
              {publication.title} · v{publication.version} · {date(publication.publishedAt)}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

export function GuideOverview({ guides, href = path => path, busy, recorded, simulatedAt, simulate, children }: {
  guides: EvolutionGuide[] | null;
  href?: (path: string) => string;
  busy?: boolean;
  recorded: boolean;
  simulatedAt?: string;
  simulate: () => void;
  children?: ReactNode;
}) {
  return (
    <Detail title="Estrutura implantada">
      <InterventionGuides guides={guides} href={href} />
      <p role="status">{guides && !guides.some(guide => guide.publication) && "Guia de revisão sem versão vinculada. "}A simulação não altera a Biblioteca nem a pesquisa.
        {simulatedAt && " Simulação registrada em " + simulatedAt + "."}</p>
      <Button className="my-2" variant="secondary" disabled={busy || recorded} onClick={simulate}>
        {recorded ? "Simulação registrada" : "Simular publicação do guia"}
      </Button>
      {children}
      <Link className="mt-2 block underline" href={href("/ativos-de-gestao")}>Abrir Biblioteca</Link>
    </Detail>
  );
}

export function MonthlyHeader({ period, children }: { period: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-medium">Resumo mensal · {period}</h2>
      {children}
    </div>
  );
}
