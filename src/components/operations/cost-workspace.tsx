"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAppRuntime } from "@/components/app-runtime";
import { AppPageHeader } from "@/components/app-page-header";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { costSheet, costWorkspace, type CostSheet, type CostWrite, type CostSources, type CostWorkspace as Workspace } from "@/lib/contracts/monthly-costs";
import { monthlyCosts } from "@/lib/data/monthly-costs";
import { Choice, options } from "./controls";

const money = (n: number) => (n/100).toLocaleString("pt-BR",{ style: "currency", currency: "BRL" });
const number = (n: number) => n.toLocaleString("pt-BR",{ maximumFractionDigits: 3 });
const types = { salario: "Remuneração", encargos: "Encargos", beneficio: "Benefício", bonus: "Bônus", fixo: "Custo fixo" };
const blank = (month: string): CostSheet => ({ month, capacityHours: 0, intervals: [], expenses: [], options: [], productivity: null });
const cents = (s: FormDataEntryValue | null) => Math.round(Number(s)*100);
const items = (rows: CostSources["people"]) => [{ id: "", title: "Selecionar" }, ...rows.map(r => ({ id: r.id, title: r.name }))];
const title = (rows: CostSources["people"],id: string) => rows.find(row => row.id === id)?.name ?? "Vínculo indisponível";

async function access(request: ReturnType<typeof useAppRuntime>["request"], month: string, write?: CostWrite) {
  const response = await request("/api/operations/costs" + (write ? "" : "?month=" + month), {
    method: write ? "PUT" : "GET", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(write),
  });
  if (response.status === 401 || response.status === 403) throw new Error("acesso");
  if (!response.ok) throw new Error(response.status === 409 ? "A versão mudou. Reabra o mês para conferir." : "Confira os vínculos e os dados do mês.");
  return costWorkspace.parse(await response.json());
}

export function CostWorkspace({ demo = false }: { demo?: boolean }) {
  const { request } = useAppRuntime();
  const [month,setMonth] = useState("");
  const [data,setData] = useState<Workspace>();
  const [sheet,setSheet] = useState<CostSheet>();
  const [reason,setReason] = useState("");
  const [history,setHistory] = useState("");
  const [busy,setBusy] = useState(true);
  const [message,setMessage] = useState("");
  useEffect(() => {
    let active = true;
    const current = new Date(Date.now()-10800000).toISOString().slice(0,7);
    access(request, current).then(result => {
      if (!active) return;
      setMonth(current); setData(result); setSheet(result.versions[0]?.sheet ?? blank(current));
    }).catch(() => { if (active) setMessage("Custos indisponíveis. Confira o acesso de dono."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [request]);
  const previous = data?.versions.find(v => String(v.version) === history);
  const latest = data?.versions[0];
  const dirty = sheet && JSON.stringify(sheet) !== JSON.stringify(latest?.sheet ?? blank(sheet.month));
  async function update(write?: CostWrite) {
    if (!write && dirty && !window.confirm("Descartar alterações locais e abrir o mês?")) return;
    setBusy(true); setMessage("");
    try {
      const result = await access(request,month,write);
      setSheet(result.versions[0]?.sheet ?? blank(month));
      setData(result); setHistory(""); setReason("");
      if (write) setMessage("Competência salva · versão " + result.versions[0].version);
    } catch (error) {
      if (error instanceof Error && error.message === "acesso") { setSheet(undefined); setData(undefined); setReason(""); }
      setMessage("Não foi possível acessar a competência. " + (error instanceof Error ? error.message : ""));
    } finally { setBusy(false); }
  }
  function save() {
    const result = costSheet.safeParse(sheet);
    if (!result.success || !reason.trim()) return setMessage("Informe capacidade positiva, motivo e valores válidos. Confira duplicidades, horários e pacotes.");
    void update({ revision: latest?.version ?? 0, sheet: result.data, reason });
  }
  const view = previous?.sheet ?? sheet;
  const sources = previous?.sources ?? data?.sources;
  return <>
    <AppPageHeader variant="cover" title="Custos e produtividade" leading={<SidebarTrigger className="mb-4" />}
      description={demo ? "Simulação local do dono. Use somente valores fictícios." : "Valores mensais restritos ao dono da empresa."}>
      <div className="mt-4 flex flex-wrap items-end gap-3 text-sm">
        <label>Competência<Input disabled={busy} type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>
        <Button disabled={busy || !month} variant="outline" onClick={() => update()}>Abrir mês</Button>
        {data && <Choice disabled={busy} label="Histórico" value={history} change={setHistory} items={[{ id: "", title: "Edição" },
          ...data.versions.map(row => ({ id: String(row.version), title: "Versão " + row.version }))]} />}
        {sheet && !previous && <>
          <label>Capacidade (h)<Input disabled={busy} type="number" min="0" step="0.01" value={sheet.capacityHours || ""}
            onChange={event => setSheet({ ...sheet, capacityHours: Number(event.target.value) })} /></label>
          <label className="min-w-48 flex-1">Motivo do registro<Input disabled={busy} value={reason} maxLength={400} onChange={e => setReason(e.target.value)} /></label>
          <Button disabled={busy || month !== sheet.month} onClick={save}>Salvar competência</Button>
        </>}
      </div>
    </AppPageHeader>
    {message && <p role="status" className="my-2 text-sm">{message}</p>}
    {view && sources && <div inert={busy} className="space-y-4 text-sm tabular-nums">
      <p>{view.month} · {number(view.capacityHours)} h de capacidade · {previous ? previous.reason + " · " + new Date(previous.recordedAt).toLocaleString("pt-BR")
        : dirty ? "Alterações locais" : latest ? "Versão " + latest.version + " com vínculos atuais" : "Novo mês"}</p>
      <CostEditor key={view.month + history + latest?.version} sheet={view} sources={sources} locked={!!previous}
        change={next => { setMessage(""); setSheet(next); }} />
    </div>}
  </>;
}

function CostEditor({ sheet,sources,locked,change }: {
  sheet: CostSheet; sources: CostSources; locked: boolean; change: (sheet: CostSheet) => void;
}) {
  const [type,setType] = useState("salario");
  const [person,setPerson] = useState("");
  const [product,setProduct] = useState("");
  const [profile,setProfile] = useState("afiliado");
  const [task,setTask] = useState("");
  const [warning,warn] = useState("");
  const result = monthlyCosts(sheet,sources);
  function add(event: FormEvent<HTMLFormElement>, kind: "expenses" | "options" | "intervals") {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = form.get("amount") === "" ? null : cents(form.get("amount"));
    const row = kind === "expenses" ? { type, name: form.get("name"), amount,
      person: type === "fixo" ? null : person, basisPoints: type === "bonus" ? cents(form.get("rate")) : null }
      : kind === "options" ? { product, level: form.get("level"), units: Number(form.get("units")), profile, amount }
      : { task, person, start: form.get("start"), end: form.get("end") };
    const next = { ...sheet, [kind]: [...sheet[kind],row] };
    if (!costSheet.safeParse({ ...next, capacityHours: sheet.capacityHours || 1 }).success)
      return warn("Confira os campos. Evite lançamentos repetidos, custos unitários conflitantes e intervalos fora do mês.");
    change(next); warn(""); event.currentTarget.reset();
  }
  const remove = (kind: "expenses" | "options" | "intervals",index: number) => !locked &&
    <Button variant="ghost" size="sm" onClick={() => change({ ...sheet, [kind]: sheet[kind].filter((_,i) => i !== index) })}>Remover</Button>;
  const employee = <div>Colaborador<Choice label="Colaborador" items={items(sources.people)} value={person} change={setPerson} /></div>;
  return <Tabs defaultValue="allocation" onValueChange={() => warn("")} className="gap-5">
    <TabsList variant="selector" className="max-w-full justify-start overflow-x-auto">
      <TabsTrigger value="allocation">Rateio</TabsTrigger><TabsTrigger value="expenses">Pessoas e custos fixos</TabsTrigger>
      <TabsTrigger value="products">Produtos</TabsTrigger><TabsTrigger value="time">Horas</TabsTrigger>
      <TabsTrigger value="metrics">Produtividade</TabsTrigger>
    </TabsList>
    {warning && <p role="alert">{warning}</p>}
    <TabsContent value="allocation" className="space-y-3">
      <h2 className="text-xl font-semibold">{result.complete ? "Custo administrativo" : "Subtotal parcial"} · {money(result.total)}</h2>
      <p>{number(result.used)} h utilizadas de {number(sheet.capacityHours)} h · Excedente {number(Math.max(0,result.used-sheet.capacityHours))} h</p>
      {!result.complete ? <p>Apure os bônus em dinheiro para liberar o rateio.</p> : !sheet.capacityHours ? <p>Informe a capacidade do mês.</p> : <>
        {sources.offers.map(offer => <div key={offer.id} className="border-b pb-3">
          <p>{offer.name} · {money(result.byOffer.get(offer.id) ?? 0)}</p>
          {result.commercial.filter(o => o.product === offer.product).map(o => <p key={o.level+":"+o.units} className="text-muted-foreground">
            {o.level} · {o.units} un. · {o.profile === "afiliado" ? "CPA" : "Custo direto"} por venda · {o.perSale === null ? "Desconhecido" : money(o.perSale)}
          </p>)}
        </div>)}
        <p>Trabalho sem oferta · {money(result.byOffer.get(null) ?? 0)}</p>
        <p>Saldo não atribuído · {money(result.remaining ?? 0)}</p>
        <p>Conciliação · {money(result.allocated)} distribuídos + {money(result.remaining ?? 0)} de saldo = {money(result.total)}</p>
      </>}
      <p className="text-muted-foreground">O tempo simultâneo da mesma pessoa é dividido entre as tarefas. Valores por venda ficam fora do rateio.</p>
    </TabsContent>
    <TabsContent value="expenses" className="space-y-4">
      {!locked && <form className="flex flex-wrap items-end gap-3" onSubmit={e => add(e,"expenses")}>
        <div>Tipo<Choice label="Tipo de custo" value={type} change={setType} items={options(types)} /></div>
        {type !== "fixo" && employee}
        <label>Identificação<Input required name="name" maxLength={100} /></label>
        {type === "bonus" && <label>Percentual<Input required name="rate" min="0" max="100" step="0.01" type="number" /></label>}
        <label>Valor mensal (R$)<Input name="amount" type="number" min="0" step="0.01" required={type !== "bonus"} /></label>
        <Button type="submit" variant="outline">Adicionar custo</Button>
      </form>}
      <p className="text-muted-foreground">Registre cada origem uma vez. Deixe o valor do bônus em branco se a apuração estiver pendente.</p>
      {sheet.expenses.map((row,i) => <p key={i}>{types[row.type]} · {row.person && title(sources.people,row.person) + " · "}{row.name} · {row.basisPoints !== null && row.basisPoints/100 + "% · "}
        {row.amount === null ? "Pendente" : money(row.amount)} {remove("expenses",i)}</p>)}
    </TabsContent>
    <TabsContent value="products" className="space-y-4">
      <p>Cadastre o produto na esteira e vincule a oferta. Para o produtor, deixe o custo vazio quando desconhecido.</p>
      {!locked && <form className="flex flex-wrap items-end gap-3" onSubmit={e => add(e,"options")}>
        <div>Produto<Choice label="Produto" value={product} change={setProduct} items={items(sources.products)} /></div>
        <Choice label="Perfil" value={profile} change={setProfile} items={options({ afiliado: "Afiliado", produtor: "Produtor" })} />
        <label>Nível<Input name="level" maxLength={100} required /></label>
        <label>Unidades<Input name="units" type="number" min="1" required /></label>
        <label>{profile === "afiliado" ? "CPA por venda (R$)" : "Custo unitário (R$)"}<Input name="amount" type="number" min="0" step="0.01" required={profile === "afiliado"} /></label>
        <Button type="submit" variant="outline">Adicionar pacote</Button>
      </form>}
      {result.commercial.map((row,i) => <p key={i}>{title(sources.products,row.product)} · {row.profile} · {row.level} · {row.units} un. · {row.perSale === null ? "Desconhecido" : money(row.perSale) + " por venda"} {remove("options",i)}</p>)}
    </TabsContent>
    <TabsContent value="time" className="space-y-4">
      <p>Registre intervalos efetivamente trabalhados no mês, no horário de Brasília. Exclua pausas.</p>
      {!locked && <form className="flex flex-wrap items-end gap-3" onSubmit={e => add(e,"intervals")}>
        {employee}<div>Tarefa<Choice label="Tarefa" value={task} change={setTask} items={items(sources.tasks)} /></div>
        <label>Início<Input type="datetime-local" name="start" required /></label>
        <label>Fim<Input type="datetime-local" name="end" required /></label>
        <Button type="submit" variant="outline">Adicionar intervalo</Button>
      </form>}
      {sheet.intervals.map((row,i) => <p key={i}>{title(sources.people,row.person)} · {title(sources.tasks,row.task)} · {row.start.replace("T"," ")} a {row.end.replace("T"," ")} {remove("intervals",i)}</p>)}
    </TabsContent>
    <TabsContent value="metrics"><Productivity sheet={sheet} sources={sources} change={change} locked={locked} /></TabsContent>
  </Tabs>;
}

const metrics = {
  previousAccepted: "Aceitas antes", accepted: "Aceitas agora", previousHours: "Horas antes", hours: "Horas agora",
  previousManager: "Gestor antes (h)", manager: "Gestor agora (h)", previousTeam: "Equipe antes (h)", team: "Equipe agora (h)",
  consultant: "Consultoria sem revisão (h)", ai: "IA (R$)", reviewCost: "Revisão humana (R$)", cash: "Saída de caixa (R$)", savings: "Economia realizada (R$)",
};
const monetary = new Set(["ai","reviewCost","cash","savings"]);
function Productivity({ sheet,sources,change,locked }: {
  sheet: CostSheet; sources: CostSources; locked: boolean; change: (sheet: CostSheet) => void;
}) {
  const p = sheet.productivity;
  const stats = monthlyCosts(sheet,sources).productivity;
  const e = sources.editorial;
  const [error,setError] = useState("");
  return <div className="max-w-5xl space-y-4">
    <h3 className="font-semibold">Ativos gerados no mês pela DirectScal</h3>
    <p>{e.drafts} documentos · {e.generationMs} ms de geração · {e.reviews} revisados · {e.reviewMinutes} min de revisão · {e.corrections} correções</p>
    <p>Compare períodos com entregas equivalentes e a mesma regra de aceite. Informe horas de coordenação separadas por grupo. Valores de caixa e economia exigem apuração própria e ficam fora do rateio.</p>
    {!locked && <form key={JSON.stringify(p)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const productivity = { unit: form.get("unit"), limits: form.get("limits"),
        ...Object.fromEntries(Object.keys(metrics).map(key => [key, monetary.has(key) ? cents(form.get(key)) : Number(form.get(key))])) };
      const parsed = costSheet.shape.productivity.safeParse(productivity);
      if (!parsed.success) return setError("Informe entregas inteiras, horas positivas e limites da comparação.");
      setError(""); change({ ...sheet, productivity: parsed.data });
    }}>
      <label>Unidade comparável<Input required name="unit" maxLength={100} defaultValue={p?.unit} /></label>
      {(Object.keys(metrics) as (keyof typeof metrics)[]).map(key => <label key={key}>{metrics[key]}
        <Input name={key} type="number" required min="0" step={key.toLowerCase().includes("accepted") ? 1 : 0.01}
          defaultValue={p ? p[key]/(monetary.has(key) ? 100 : 1) : undefined} /></label>)}
      <label className="sm:col-span-2">Períodos, fontes e limites<Input required name="limits" maxLength={500} defaultValue={p?.limits} /></label>
      <Button className="self-end" type="submit" variant="outline">Aplicar comparação</Button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {p && stats && <div className="space-y-2">
      <h3 className="font-semibold">{stats.current < stats.previous ? "Queda de produtividade" : stats.current === stats.previous ? "Produtividade estável" : "Aumento de produtividade"}</h3>
      <p>{p.unit} · {p.previousAccepted} em {p.previousHours} h → {p.accepted} em {p.hours} h · {number(stats.previous)} → {number(stats.current)} por hora</p>
      <p>Coordenação da gestão e equipe · {number(p.previousManager+p.previousTeam)} → {number(p.manager+p.team)} h</p>
      <p>{stats.coordination >= 0 ? "Capacidade liberada" : "Esforço adicional"} · {number(Math.abs(stats.coordination))} h</p>
      <p>Consultoria com revisão registrada · {number(stats.consulting)} h{e.reviews < e.drafts && " · parcial"}</p>
      <p>IA · {money(p.ai)} · Revisão humana · {money(p.reviewCost)}</p>
      <p>Saída de caixa · {money(p.cash)} · Economia realizada informada · {money(p.savings)}</p>
      <p>Limites · {p.limits}</p>
    </div>}
  </div>;
}
