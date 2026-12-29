import { useState, type FormEvent, type ReactNode } from "react";
import { Plus, SquarePen, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { costSheet, totalExpenses, type CostSheet, type CostSources } from "@/lib/contracts/monthly-costs";
import { monthlyStructureSchema } from "@/lib/contracts/administrative-cost";
import type { monthlyCosts } from "@/lib/data/monthly-costs";
import { cn } from "@/lib/utils";
import { Choice, options } from "./controls";

const types = { salario: "Remuneração", encargos: "Encargos", beneficio: "Benefício", bonus: "Bônus", fixo: "Custo fixo" };
const examples = { salario: "Salário base", encargos: "Ex. INSS", beneficio: "Ex. Vale-alimentação", bonus: "Ex. Meta de vendas", fixo: "Ex. Aluguel" };
const sections = {
  expenses: {
    title: "Pessoas e custos fixos", item: "custo", empty: "Nenhum custo neste mês",
    hint: "Inclua salários, encargos, benefícios, bônus e despesas fixas.",
    columns: ["Descrição", "Tipo", "Colaborador", "Valor mensal"],
  },
  intervals: {
    title: "Horas por tarefa", item: "intervalo", empty: "Nenhuma hora registrada",
    hint: "Registre o tempo trabalhado sem as pausas. Use o horário de Brasília.",
    columns: ["Tarefa", "Colaborador", "Início", "Fim"],
  },
  options: {
    title: "Pacotes de produtos", item: "pacote", empty: "Nenhum pacote neste mês",
    hint: "O CPA do afiliado e o custo direto do produtor ficam fora do rateio administrativo.",
    columns: ["Produto", "Perfil", "Nível", "Unidades", "Por venda"],
  },
};
type Kind = keyof typeof sections;
type Props = {
  kind: Kind;
  sheet: CostSheet;
  sources: CostSources;
  commercial: ReturnType<typeof monthlyCosts>["commercial"];
  change: (next: CostSheet) => void;
  locked: boolean;
  primary: boolean;
};

export const money = (n: number) => (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const number = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
export const cents = (s: FormDataEntryValue | null) => Math.round(Number(s) * 100);
const items = (rows: CostSources["people"]) => rows.map(r => ({ id: r.id, title: r.name }));
const title = (rows: CostSources["people"], id: string) => rows.find(row => row.id === id)?.name ?? "Vínculo indisponível";
const time = (stamp: string) => stamp.slice(8, 10) + "/" + stamp.slice(5, 7) + " às " + stamp.slice(11);

export function CostEntries(props: Props) {
  const { kind, sheet, sources, locked, primary, commercial, change } = props;
  const section = sections[kind];
  const [index, setIndex] = useState<number>();
  const [removing, setRemoving] = useState<number>();
  const rows = sheet[kind];
  const missing = kind === "options" && !sources.products.length ? "Vincule um produto a uma oferta na esteira para cadastrar pacotes."
    : kind === "intervals" && (!sources.people.length || !sources.tasks.length) ? "Para registrar horas, você precisa de um colaborador e uma tarefa na esteira." : "";
  const add = !locked && !missing && <Button variant={primary ? "default" : "outline"} className="gap-1.5" onClick={() => setIndex(rows.length)}>
    <Plus aria-hidden />Adicionar {section.item}
  </Button>;

  function cells(i: number) {
    if (kind === "expenses") {
      const r = sheet.expenses[i];
      return [r.name, types[r.type] + (r.basisPoints == null ? "" : " · " + number(r.basisPoints / 100) + "%"),
        r.person ? title(sources.people, r.person) : "Empresa", r.amount === null ? "Pendente" : money(r.amount)];
    }
    if (kind === "options") {
      const r = commercial[i];
      return [title(sources.products, r.product), r.profile === "afiliado" ? "Afiliado" : "Produtor", r.level,
        number(r.units), r.perSale === null ? "Desconhecido" : money(r.perSale)];
    }
    const r = sheet.intervals[i];
    return [title(sources.tasks, r.task), title(sources.people, r.person), time(r.start), time(r.end)];
  }

  return <>
    {rows.length ? <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-bold">{section.title}</h2>
          <p className="mt-1 text-muted-foreground">{missing || section.hint}</p>
        </div>
        {add}
      </div>
      <Table variant="operational" aria-label={section.title}>
        <TableHeader><TableRow>
          {section.columns.map((column, i) => <TableHead key={column} className={cn(i === section.columns.length - 1 && "text-right")}>{column}</TableHead>)}
          {!locked && <TableHead className="w-24"><span className="sr-only">Ações</span></TableHead>}
        </TableRow></TableHeader>
        <TableBody>{rows.map((_, i) => {
          const values = cells(i);
          return <TableRow key={i}>
            {values.map((value, j) => <TableCell key={j} className={cn(j === 0 && "max-w-xs font-medium wrap-anywhere whitespace-normal", j === values.length - 1 && "text-right")}>{value}</TableCell>)}
            {!locked && <TableCell><div className="flex justify-end gap-1">
              <Button size="icon-sm" variant="ghost" aria-label={"Editar " + values[0]} onClick={() => setIndex(i)}><SquarePen /></Button>
              <Button size="icon-sm" variant="ghost" aria-label={"Remover " + values[0]} onClick={() => setRemoving(i)}><Trash2 /></Button>
            </div></TableCell>}
          </TableRow>;
        })}</TableBody>
      </Table>
    </> : <div className="flex flex-col items-center gap-2 border-t px-2 py-12 text-center sm:py-16">
      <h2 className="font-heading text-lg font-bold">{section.empty}</h2>
      {!locked && <><p className="mb-3 max-w-md text-muted-foreground">{missing || section.hint}</p>{add}</>}
    </div>}
    {!locked && index !== undefined && <EntryDialog {...props} index={index} close={() => setIndex(undefined)} />}
    {!locked && removing !== undefined && <Dialog open onOpenChange={open => { if (!open) setRemoving(undefined); }}>
      <DialogContent>
        <DialogTitle>Remover {section.item}?</DialogTitle>
        <DialogDescription className="wrap-anywhere">{cells(removing).join(" · ")}</DialogDescription>
        <DialogFooter>
          <Button variant="outline" onClick={() => setRemoving(undefined)}>Cancelar</Button>
          <Button variant="destructive" onClick={() => {
            change({ ...sheet, [kind]: rows.filter((_, i) => i !== removing) });
            setRemoving(undefined);
          }}>Remover</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </>;
}

function FieldChoice({ label, ...props }: Parameters<typeof Choice>[0]) {
  return <div className="grid min-w-0 gap-1.5 font-medium">
    {label}<Choice className="w-full" label={label} {...props} />
  </div>;
}

function EntryDialog({ kind, sheet, sources, change, index, close }: Props & { index: number; close: () => void }) {
  const expense = kind === "expenses" ? sheet.expenses[index] : undefined;
  const interval = kind === "intervals" ? sheet.intervals[index] : undefined;
  const pack = kind === "options" ? sheet.options[index] : undefined;
  const [type, setType] = useState<string>(expense?.type ?? (sources.people.length ? "salario" : "fixo"));
  const [person, setPerson] = useState(expense?.person ?? interval?.person ?? "");
  const [product, setProduct] = useState(pack?.product ?? "");
  const [profile, setProfile] = useState<string>(pack?.profile ?? "afiliado");
  const [task, setTask] = useState(interval?.task ?? "");
  const [warning, warn] = useState("");
  const editing = index < sheet[kind].length;
  const section = sections[kind];
  const select = (set: (value: string) => void) => (value: string) => { warn(""); set(value); };
  const employee = <FieldChoice label="Colaborador" placeholder="Selecione uma pessoa" items={items(sources.people)} value={person} change={select(setPerson)} />;
  const bonus = type === "bonus";
  const amount = expense?.amount ?? pack?.amount;
  const month = new Date(sheet.month + "-01T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = form.get("amount") === "" ? null : cents(form.get("amount"));
    const rows: unknown[] = [...sheet[kind]];
    let conflict: string;
    if (kind === "expenses") {
      if (type !== "fixo" && !person) return warn("Selecione o colaborador deste custo.");
      const name = String(form.get("name")).trim() || (type === "salario" ? "Salário base" : "");
      if (!name) return warn("Informe a descrição do custo.");
      rows[index] = { type, name, amount: value, person: type === "fixo" ? null : person, basisPoints: bonus ? cents(form.get("rate")) : null };
      conflict = type === "salario" ? "Este colaborador já tem uma remuneração no mês. Edite o lançamento existente."
        : "Já existe um custo deste tipo com a mesma descrição.";
    } else if (kind === "options") {
      if (!product) return warn("Selecione um produto.");
      const level = String(form.get("level")).trim();
      if (!level) return warn("Informe o nível do pacote.");
      rows[index] = { product, level, units: Number(form.get("units")), profile, amount: value };
      conflict = "Este nível já tem um pacote com essa quantidade de unidades.";
    } else {
      if (!person || !task) return warn(!person ? "Selecione o colaborador." : "Selecione a tarefa.");
      const start = String(form.get("start"));
      const end = String(form.get("end"));
      if (!start.startsWith(sheet.month) || !end.startsWith(sheet.month)) return warn("Use datas de " + month + " para o início e o fim.");
      if (start >= end) return warn("O fim precisa ser posterior ao início.");
      rows[index] = { task, person, start, end };
      conflict = "O horário coincide com outro intervalo desta pessoa na mesma tarefa.";
    }
    // A capacidade é obrigatória no fechamento, mas não para preparar os lançamentos.
    const parsed = costSheet.safeParse({ ...sheet, [kind]: rows, capacityHours: sheet.capacityHours || 1 });
    if (!parsed.success) {
      if (parsed.error.issues.some(issue => issue.code === "too_big")) return warn("O lançamento excede o limite de quantidade ou valor do mês.");
      if (kind === "options" && sheet.options.some((r, i) => i !== index && r.product === product &&
        (r.profile !== profile || (profile === "produtor" && r.amount !== value)))) {
        return warn("Use o mesmo perfil e, para produtor, o mesmo custo unitário nos pacotes deste produto.");
      }
      const total = totalExpenses(sheet.expenses) - (expense?.amount ?? 0) + (value ?? 0);
      if (kind === "expenses" && !monthlyStructureSchema.shape.totalCents.safeParse(total).success)
        return warn("A soma dos custos do mês excede o limite de R$ 1 bilhão.");
      return warn(conflict);
    }
    change({ ...sheet, [kind]: parsed.data[kind] });
    close();
  }

  let fields: ReactNode;
  if (kind === "expenses") {
    fields = <>
      <FieldChoice label="Tipo de custo" value={type} change={select(setType)} items={options(types)} />
      {type !== "fixo" && employee}
      <label>{type === "salario" ? "Descrição (opcional)" : "Descrição"}
        <Input name="name" maxLength={100} required={type !== "salario"} placeholder={examples[type as keyof typeof examples]} defaultValue={expense?.name} />
      </label>
      {bonus && <label>Percentual (%)<Input required name="rate" min="0" max="100" step="0.01" type="number" defaultValue={expense?.basisPoints == null ? "" : expense.basisPoints / 100} /></label>}
      <label>Valor mensal (R$)<Input name="amount" type="number" min="0" max="1000000000" step="0.01" placeholder="0,00" defaultValue={amount == null ? "" : amount / 100} required={!bonus} /></label>
      {bonus && <p className="text-muted-foreground">Se o bônus ainda não foi apurado, deixe o valor em branco. O rateio ficará pendente.</p>}
    </>;
  } else if (kind === "options") {
    fields = <>
      <FieldChoice label="Produto" placeholder="Selecione um produto" value={product} change={select(setProduct)} items={items(sources.products)} />
      <FieldChoice label="Perfil" value={profile} change={select(setProfile)} items={options({ afiliado: "Afiliado", produtor: "Produtor" })} />
      <div className="grid grid-cols-2 gap-3">
        <label>Nível<Input name="level" maxLength={100} required placeholder="Ex. A" defaultValue={pack?.level} /></label>
        <label>Unidades<Input name="units" type="number" min="1" max="10000" required placeholder="Ex. 6" defaultValue={pack?.units} /></label>
      </div>
      <label>{profile === "afiliado" ? "CPA por venda (R$)" : "Custo unitário (R$)"}
        <Input name="amount" type="number" min="0" max="1000000000" step="0.01" required={profile === "afiliado"} defaultValue={amount == null ? "" : amount / 100} />
      </label>
      {profile === "produtor" && <p className="text-muted-foreground">Deixe em branco se ainda não souber o custo por unidade.</p>}
    </>;
  } else {
    fields = <>
      {employee}
      <FieldChoice label="Tarefa" placeholder="Selecione uma tarefa" value={task} change={select(setTask)} items={items(sources.tasks)} />
      <label>Início<Input type="datetime-local" name="start" required defaultValue={interval?.start} /></label>
      <label>Fim<Input type="datetime-local" name="end" required defaultValue={interval?.end} /></label>
    </>;
  }

  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto text-sm">
      <DialogHeader>
        <DialogTitle>{editing ? "Editar" : "Adicionar"} {section.item}</DialogTitle>
        <DialogDescription>{kind === "intervals" ? "Horário de Brasília, sem pausas." : "O lançamento entra no rascunho de " + month + "."}</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} onChange={() => warn("")} className="grid min-w-0 gap-4 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-1.5 [&_label]:font-medium">
        {fields}
        {warning && <p role="alert" className="text-destructive">{warning}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>Cancelar</Button>
          <Button type="submit">{editing ? "Aplicar alterações" : "Adicionar"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
