"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { costMonthSchema } from "@/lib/contracts/administrative-cost";
import { compareMonths, contexts, format, measurements, monthlyDecisions, reassessment, units,
  type ComparisonContext } from "@/lib/data/evolution-months";
import { AppPageHeader } from "@/components/app-page-header";
import { GuideOverview, BaselineTable, PlanOverview, ApprovalCenter, Grid, Detail, Picker, PeriodPicker, tabs, interventionGuidance, interventionGoals, interventionMethods } from "@/components/evolution-ui";
import { DigestRelease, MonthlyReader } from "@/components/reports/digest-release";
import { ManagementDigest } from "@/components/reports/management-digest";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { processes, tools } from "@/lib/contracts/demo-evolution";
import {
  issues,
  outcomes,
  currentPlan,
  planSteps,
  evolutionData,
  evolutionScopeHeader,
  nextEntry,
  type EvolutionData,
  type EvolutionGuide, type EvolutionSources,
  type EvolutionCommand,
  type Measurement,
} from "@/lib/contracts/company-evolution";
import { Choice } from "./controls";
import { AccessDenied, request } from "./client";

type Props = { busy: boolean; data: EvolutionData; save: (command: EvolutionCommand) => Promise<boolean> };
const row = "flex flex-wrap items-center gap-3";
const MemoryLink = process.env.NODE_ENV === "development" ? "a" : Link;
const when = (at: string) => new Date(at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

export function CompanyEvolution({ scope, actor, initialTab, month, initialBase, initialEnd, initialProcess, sources, guides }: {
  guides: EvolutionGuide[] | null;
  scope: string; actor: string; initialTab?: string; month: string; initialBase?: string; initialEnd?: string;
  initialProcess?: Measurement["process"]; sources: EvolutionSources;
}) {
  const [tab, setTab] = useState(initialTab && Object.hasOwn(tabs, initialTab) ? initialTab : "resultados");
  const [data, setData] = useState<EvolutionData>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [process, setProcess] = useState<Measurement["process"]>(initialProcess ?? "Copy");
  const [base, setBase] = useState(() => initialBase ??
    new Date(Date.parse(month + "-01T00:00:00Z") - 86400000).toISOString().slice(0, 7),
  );
  const [end, setEnd] = useState(initialEnd ?? month);
  const [selectedManager, setSelectedManager] = useState("");
  const people = data?.people.slice().sort((a,b) => Number(a.id === actor) - Number(b.id === actor)) ?? [];
  const manager = people.find(person => person.id === selectedManager) ?? people[0];
  function remember(key: string, value: string) {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    window.history.replaceState(null, "", url);
  }
  useEffect(() => {
    let active = true;
    request("evolution", "GET", undefined, { [evolutionScopeHeader]: scope })
      .then((result) => {
        if (active) setData(evolutionData.parse(result));
      })
      .catch((e) => {
        if (active) setError(e instanceof AccessDenied ? e.message : "Não foi possível consultar a evolução.");
      });
    return () => {
      active = false;
    };
  }, [scope]);
  async function save(command: EvolutionCommand) {
    if (!data || busy) return false;
    setBusy(true);
    setError("");
    try {
      const result = await request("evolution", "POST", { revision: data.revision, command }, {
        [evolutionScopeHeader]: scope,
      });
      setData(evolutionData.parse(result));
      return true;
    } catch (e) {
      if (e instanceof AccessDenied) setData(undefined);
      setError(e instanceof Error ? e.message : "Falha ao salvar.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="min-w-0 space-y-6 tabular-nums">
      <AppPageHeader
        title="Evolução empresarial"
        description="Compare o desempenho dos processos e acompanhe as decisões da operação."
        variant="cover"
        leading={<SidebarTrigger className="mb-4 md:hidden" />}
        className="bg-linear-to-b from-muted/75 to-background"
      />
      {error && (
        <p role="alert">
          {error}{" "}
          <Button variant="outline" onClick={() => location.reload()}>
            Recarregar
          </Button>
        </p>
      )}
      {!data && !error && <p role="status">Carregando evolução…</p>}
      {data && (
        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v);
            remember("secao", v);
          }}
          className="gap-6"
        >
          <div className="overflow-x-auto pb-1">
            <TabsList variant="selector">
              {Object.entries(tabs).map(([key, label]) => (
                <TabsTrigger key={key} value={key}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {(tab === "resultados" || tab === "referencias") && (
            <div className={row}>
              <Picker label="Processo" value={process} options={processes} onChange={v => {setProcess(v); remember("processo", v);}} />
              <span className="text-sm text-muted-foreground">Produção de criativos ·</span>
              <PeriodPicker label="referência" value={base} change={v => {setBase(v); remember("base", v);}}/>
              {tab === "resultados" && <>
                <span className="text-sm text-muted-foreground">até</span>
                <PeriodPicker label="comparação" value={end} change={v => {setEnd(v); remember("ate", v);}}/>
              </>}
            </div>
          )}
          <TabsContent value="resultados">
            {costMonthSchema.safeParse(base).success && costMonthSchema.safeParse(end).success && end > base ? (
              <Results guides={guides} busy={busy} publish={() => save({action:"publishGuide"})} manager={manager} key={base + end + process} sources={sources} data={data} process={process} base={base} end={end} />
            ) : (
              "Selecione um mês posterior à referência."
            )}
          </TabsContent>
          <TabsContent value="referencias">
            {costMonthSchema.safeParse(base).success && (
              <References
                key={base + process}
                data={data}
                process={process}
                month={base}
                save={save}
                error={error}
              />
            )}
          </TabsContent>
          <TabsContent value="intervencoes">
            <Decisions busy={busy} data={data} save={save} />
          </TabsContent>
          <TabsContent value="resumos" className="space-y-8">
            {manager && <DigestRelease month={month} people={people} recipient={manager.id} setRecipient={setSelectedManager}/>}
            <h2 className="font-medium">Relatório individual do dono</h2>
            <ManagementDigest embedded />
          </TabsContent>
          <TabsContent value="aprovacoes">
            <Approvals busy={busy} key={data.revision} data={data} save={save} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function monthLabel(month: string) {
  return month.split("-").reverse().join("/");
}

function Results({ data, process, base, end, sources, manager, busy, publish, guides }: {
  guides: EvolutionGuide[] | null;
  busy: boolean; publish: () => Promise<boolean>;
  manager?: EvolutionData["people"][number];
  data: EvolutionData; process: Measurement["process"]; base: string; end: string; sources: EvolutionSources;
}) {
  const [context, setContext] = useState<ComparisonContext>(contexts[0]);
  const rows = compareMonths(data, process, base, end, context);
  const [volume, , , effort, , productivity] = rows;
  const interventions = monthlyDecisions(data, end);
  const approvals = interventions.filter(d => d.result === "Aprovada");
  const questions = interventions.filter(d => d.result === "Esclarecimento solicitado");
  const assessment = reassessment(sources.collections, base, end, context);
  const linked = new Set(guides?.map(guide => guide.publication?.asset));
  const monthly = sources.publications?.filter(asset => asset.month === end);
  const assets = monthly?.filter(asset => !linked.has(asset.id));
  const sourceNames = [...new Set(rows.map(r => r.current.source).filter(Boolean))];
  const display = (m: typeof volume.old) => m.value === null ? "Indisponível" : (
    <div className="whitespace-normal">
      {format(m.value)} {m.unit}
      <span className="ml-2 text-xs text-muted-foreground">{m.denominator}</span>
    </div>
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-medium">Execução operacional</h2>
        <Picker label="Comparabilidade" options={contexts} value={context} onChange={setContext} />
      </div>
      {context !== contexts[0] && <p role="status" className="text-sm">
        {context} · {context === "Base zero" ? "Simulação com retrabalho inicial igual a zero. " :
          context === "Dados ausentes" ? "Simulação sem horas trabalhadas no mês final. " : ""}
        As comparações afetadas foram suspensas para esta leitura.
      </p>}
      <Grid
        heads={["Indicador", monthLabel(base), monthLabel(end), "Variação relativa", "Fonte de " + monthLabel(base)]}
        rows={rows.map(({ old, current, change }) => [
          old.name === "Produtividade" ? "Produtividade · peças/h" : old.name, display(old), display(current), change,
          <div key="source" className="max-w-64 whitespace-normal break-words">
            {old.grade}{old.name !== "Produtividade" && " · " + (old.source || "Sem fonte")}
            {old.limit && <p className="text-xs text-muted-foreground">{old.limit}</p>}
          </div>,
        ])}
      />
      <div className="grid gap-6 md:grid-cols-3">
        <GuideOverview guides={guides} busy={busy} recorded={!!data.guideSimulatedAt}
          simulatedAt={data.guideSimulatedAt ? when(data.guideSimulatedAt) : undefined} simulate={() => void publish()}>
          <div>
            {!assets ? "Não foi possível consultar a Biblioteca." : !monthly?.length ?
            "Nenhuma versão vigente publicada em " + monthLabel(end) + "." : !assets.length ? null :
            <ul>{assets.slice(0,3).map(asset => <li key={asset.id} className="break-words">{asset.title} · v{asset.version}</li>)}
              {assets.length > 3 && <li>e mais {assets.length - 3}</li>}</ul>}
          </div>
        </GuideOverview>
        <Detail title="Reavaliação de maturidade">
          {assessment.before && assessment.after ? <>
            <p>{assessment.before.groups.join(", ")} · Mesmo instrumento.</p>
            <p>{monthLabel(base)} · {format(assessment.before.score)}/5</p>
            <p>{monthLabel(end)} · {format(assessment.after.score)}/5</p>
          </> : <p>Sem comparação · {assessment.warning}</p>}
          <p>Publicações não alteram as respostas.</p>
          {sources.collections !== "disabled" && <Link className="mt-2 block underline"
            href={assessment.after ? "/omdx?diagnostico="+encodeURIComponent(assessment.after.id) : "/omdx"}>Abrir resultados</Link>}
        </Detail>
        <Detail title={"Fontes de " + monthLabel(end)}>
          <p className="break-words">{sourceNames.join(" · ") || "Nenhuma fonte registrada."}</p>
          {effort.current.value === null && <p>Horas trabalhadas indisponíveis.</p>}
          <p>Lead time inclui espera. A projeção fica fora dos resultados.</p>
        </Detail>
      </div>
      <section className="space-y-3 border-t pt-5">
        <MonthlyReader period={monthLabel(end)} key={manager?.id} manager={manager} title={process + " · " + monthLabel(end)} preview={<>
          Fontes de {monthLabel(base)} · {volume.old.source || "Volume indisponível"} e {effort.old.source || "Esforço indisponível"}.
          <p>Volume · {volume.current.value === null ? "Indisponível" : format(volume.current.value) + " peças"}</p>
          <p>Esforço · {effort.current.value === null ? "Indisponível" : format(effort.current.value) + " h trabalhadas"}</p>
        </>}>
          <Detail title="O que mudou">
            Volume {volume.change} · Produtividade {productivity.change}.
            {volume.delta !== null && volume.delta > 0 && productivity.delta !== null && productivity.delta < 0 &&
              " O volume cresceu e a produção por hora caiu."}
          </Detail>
          <Detail title="Intervenções aprovadas na empresa">
            {!approvals.length && "Nenhuma intervenção aprovada no mês."}
            {approvals.map(d => <p className="break-words" key={d.revision}>{when(d.at)} · {d.method} · {d.evidence}</p>)}
          </Detail>
          <Detail title="Em aberto">
            {questions.map(d => <p className="break-words" key={d.revision}>{when(d.at)} · {d.issue} · {d.evidence}</p>)}
            {!questions.length && <p>Nenhum esclarecimento solicitado no mês.</p>}
            <p>As decisões abrangem a empresa. A coincidência entre datas não demonstra causa.</p>
          </Detail>
        </MonthlyReader>
      </section>
    </div>
  );
}

function References({
  data,
  process,
  month,
  save,
  error,
}: Pick<Props, "data" | "save"> & { process: Measurement["process"]; month: string; error: string }) {
  const history = data.history
    .flatMap(({ entry, at, mine, revision }) =>
      entry.action === "reference" && entry.month === month && entry.process === process
        ? [{ entry, date: when(at), author: mine ? "Você" : "Outro dono", revision }]
        : [],
    )
    .reverse();
  const original = measurements({ ...data, history: [] }, process, month);
  return (
    <BaselineTable
      month={month}
      rows={measurements(data, process, month)}
      units={units}
      error={error}
      save={(selected, changes) => save({ ...selected, ...changes })}
      history={(selected) => (
        <>
          {history
            .filter(({ entry }) => entry.metric === selected.metric)
            .map(({ entry, date, author, revision }) => (
              <Detail
                key={revision}
                title={date + " · " + (entry.value === null ? "—" : format(entry.value))}
              >
                <p>Ajuste manual · {author}</p>
                <p className="break-words">
                  {entry.grade} · {entry.source || "Sem fonte"} · amostra {entry.sample || "—"} ·{" "}
                  {entry.limit}
                </p>
              </Detail>
            ))}
          {original.map(
            (entry, i) =>
              entry.metric === selected.metric && (
                <Detail key={entry.metric} title="Medição da esteira">
                  {format(entry.value)} {entry.value !== null && units[i]} · amostra {entry.sample || "—"}
                </Detail>
              ),
          )}
        </>
      )}
    >
      <details>
        <summary>Histórico de revisões</summary>
        {history.length ? (
          <Grid
            heads={["Data", "Autor", "Indicador", "Valor", "Qualidade", "Amostra", "Fonte", "Limite"]}
            rows={history.map(({ entry, date, author }) => [
              date,
              author,
              entry.metric,
              format(entry.value),
              entry.grade,
              entry.sample || "—",
              entry.source || "—",
              entry.limit,
            ])}
          />
        ) : (
          "Nenhuma revisão neste mês."
        )}
      </details>
    </BaselineTable>
  );
}

function Decisions({ data, save, busy }: Props) {
  const [issue, setIssue] = useState<(typeof issues)[number]>(issues[0]);
  const [method, setMethod] = useState<(typeof tools)[number]>(tools[0]);
  const [drafts, setDrafts] = useState<Partial<Record<typeof issue, string>>>({});
  const evidence = drafts[issue] ?? "";
  const index = issues.indexOf(issue);
  const guidance = interventionGuidance[index];
  const isolated = issue === issues[3];
  const choices = issue === issues[2] ? tools.slice(1) : tools;
  const rows = data.history.flatMap(({ at, entry: e }) =>
    e.action === "decision" && e.issue === issue
      ? [[e.result, e.method ?? "—", when(at), <div key="evidence" className="max-w-96 whitespace-normal break-words">{e.evidence}</div>]]
      : [],
  );
  return (
    <fieldset className="min-w-0 space-y-6" disabled={busy}>
      <Picker label="Vulnerabilidade" value={issue} options={issues} onChange={v => {
        setIssue(v);
        setMethod(tools[issues.indexOf(v)] ?? tools[0]);
      }}/>
      <div className="grid gap-6 md:grid-cols-2">
        <Detail title="Evidência · Copy e Vídeo">
          <Input aria-label="Evidência" placeholder="Registre a evidência da decisão"
            value={evidence} maxLength={1000} onChange={e => setDrafts({...drafts,[issue]:e.target.value})}/>
        </Detail>
        <Detail title="Hipótese">{guidance.hypothesis}</Detail>
        <Detail title="Pergunta pendente">{guidance.question}</Detail>
        <Detail title="Limite">Confirme a recorrência antes de ampliar a intervenção.</Detail>
      </div>
      <section className="space-y-4 border-t pt-5">
        <h2 className="font-medium">{isolated ? "Aprofundamento necessário" : "Recomendação · " + tools[index]}</h2>
        {!isolated && <div className="flex flex-wrap items-center gap-4">
          <Picker label="Intervenção" value={method} options={choices} onChange={setMethod}/>
          <Detail title="Método">{interventionMethods[tools.indexOf(method)]}</Detail>
          <Detail title="Critério de sucesso sugerido">{interventionGoals[tools.indexOf(method)]}</Detail>
        </div>}
      <div className={row}>
        {outcomes.map(
          (result, i) =>
            (!isolated || i === 2) && (
              <Button
                key={result}
                variant={i ? "outline" : "default"}
                disabled={!evidence.trim()}
                onClick={async () => {
                  if (
                    await save({
                      action: "decision",
                      issue,
                      evidence,
                      method: isolated ? null : method,
                      result,
                    })
                  )
                    setDrafts(current => ({...current, [issue]: ""}));
                }}
              >
                {["Aprovar", "Rejeitar", "Pedir esclarecimento"][i]}
              </Button>
            ),
        )}
      </div>
      </section>
      <Detail title="Histórico de decisões">A decisão não cria documentos automaticamente.</Detail>
      {!!rows.length && (
        <Grid heads={["Decisão humana", "Intervenção", "Registro", "Evidência"]} rows={rows.reverse()} />
      )}
    </fieldset>
  );
}

function Approvals({ data, save, busy }: Props) {
  const plan = currentPlan(data);
  const active = plan && (plan.status === "Ativo" || plan.status === "Pausado") ? plan : undefined;
  const [offer, setOffer] = useState(active?.offer ?? data.offers[0]?.id ?? "");
  const [recipient, setRecipient] = useState(active?.recipient ?? data.people[0]?.id ?? "");
  const [budget, setBudget] = useState(String(active?.budget ?? 5));
  const [custom, setCustom] = useState(!["1", "5", "10"].includes(budget));
  const [now, setNow] = useState(0);
  const [validity, setValidity] = useState<"15 minutos" | "5 minutos" | "5 segundos">("15 minutos");
  const expiry = active?.expires;
  const offerName = data.offers.find((o) => o.id === plan?.offer)?.title;
  const recipientName = data.people.find((p) => p.id === plan?.recipient)?.title;
  const step = active && planSteps[active.step];
  const blocked =
    !offerName || !recipientName || !step || !active || active.spent + step.cost > active.budget;
  const proposal =
    active &&
    [
      "Consultar a ata de " + offerName,
      "Preparar briefing de " + offerName,
      "Enviar briefing de " + offerName + " para " + recipientName,
    ][active.step];
  useEffect(() => {
    if (!expiry) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [expiry]);
  const valid = now > 0 && !!nextEntry(data, { action: "execute" }, now);
  const changed =
    active && (active.offer !== offer || active.recipient !== recipient || budget === "" || active.budget !== Number(budget));
  function approvalStatus() {
    if (active && active.offer !== offer) return "Salvar reinicia as etapas e mantém os créditos utilizados.";
    if (!offerName || !recipientName) return "Confira a oferta e o destinatário.";
    if (changed) return "Salve as alterações antes de autorizar.";
    if (blocked) return "Orçamento insuficiente para a próxima etapa.";
    if (active?.status === "Pausado") return "Plano pausado";
    if (!expiry) return "Aguardando autorização";
    if (!now) return "Verificando autorização…";
    if (Date.parse(expiry) <= now) return "Autorização expirada";
    return valid ? "Válida até " + when(expiry) : "Autorização invalidada. Autorize novamente.";
  }
  const actions = {
    start: "Início",
    edit: "Alteração",
    grant: "Autorização",
    deny: "Negativa",
    pause: "Pausa",
    resume: "Retomada",
    revoke: "Revogação",
    cancel: "Cancelamento",
    execute: "Simulação",
  };
  const attempts = data.history.reduce((count, { entry }) => {
    if (entry.action !== "plan") return count;
    if (entry.event === "start") return 0;
    return entry.event === "execute" ? count + 1 : count;
  }, 0);
  const rows = data.history.flatMap(({ at, entry: e }) => {
    if (e.action !== "plan") return [];
    const title = data.offers.find((o) => o.id === e.offer)?.title ?? "Oferta indisponível";
    const person = data.people.find((p) => p.id === e.recipient)?.title ?? "Pessoa indisponível";
    return [
      [
        when(at),
        <details key={at}>
          <summary className="cursor-pointer">
            {actions[e.event]} · {title}
          </summary>
          {e.status} · {e.step} de 3 etapas · {e.spent} de {e.budget} créditos · {person}
        </details>,
      ],
    ];
  });
  const fields = (
    <>
      <Choice label="Oferta" items={data.offers} value={offer} change={setOffer} />
      <Choice label="Destinatário" items={data.people} value={recipient} change={setRecipient} />
      <Choice
        label="Orçamento"
        items={[
          ...[1, 5, 10]
            .filter((n) => n >= (active?.spent ?? 0))
            .map((n) => ({ id: String(n), title: n === 1 ? "1 crédito" : n + " créditos" })),
          { id: "custom", title: "Personalizar" },
        ]}
        value={custom ? "custom" : budget}
        change={(v) => {
          setCustom(v === "custom");
          if (v !== "custom") setBudget(v);
        }}
      />
      {custom && (
        <Input
          className="w-24"
          aria-label="Limite de créditos"
          required
          type="number"
          min={active?.spent ?? 0}
          max={10000}
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
        />
      )}
      {active && !valid && (
        <Picker
          label="Validade"
          value={validity}
          options={["15 minutos", "5 minutos", "5 segundos"] as const}
          onChange={setValidity}
        />
      )}
      {(!active || changed) && (
        <Button disabled={!recipient || !offer} type="submit">
          {active ? "Salvar alterações" : "Iniciar plano"}
        </Button>
      )}
    </>
  );
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      {plan && (
        <PlanOverview
          offer={offerName ?? "Oferta indisponível"}
          status={plan.status}
          step={plan.step}
          steps={planSteps.map((s) => s.title)}
          recipient={recipientName ?? "Pessoa indisponível"}
          spent={plan.spent}
          budget={plan.budget}
          attempts={attempts}
          memory={
            offerName && (
              <MemoryLink
                key="memory"
                className={buttonVariants({ variant: "secondary" })}
                href={"/memoria-organizacional?q=" + encodeURIComponent(offerName)}
              >
                Consultar ata
              </MemoryLink>
            )
          }
          controls={
            active && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => save({ action: active.status === "Ativo" ? "pause" : "resume" })}
                >
                  {active.status === "Ativo" ? "Interromper" : "Retomar"}
                </Button>
                <Button variant="destructive" onClick={() => save({ action: "cancel" })}>
                  Cancelar objetivo
                </Button>
              </>
            )
          }
        />
      )}
      {!data.offers.length && <p>Cadastre uma oferta para iniciar o plano.</p>}
      {(!!data.offers.length || active) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || (active && !changed)) return;
            void save(
              active
                ? { action: "edit", offer, recipient, budget: Number(budget) }
                : { action: "start", offer, recipient, budget: Number(budget) },
            );
          }}
        >
          {active && step ? (
            <ApprovalCenter
              fields={fields}
              cost={step.cost}
              delivery={active.step === 2}
              proposal={offerName && recipientName ? proposal : undefined}
              status={<span role="status">{approvalStatus()}</span>}
            >
              {valid ? (
                <Button
                  type="button"
                  disabled={blocked || changed}
                  onClick={() => save({ action: "execute" })}
                >
                  Executar uma vez
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={active.status !== "Ativo" || blocked || changed || (!!expiry && !now)}
                  onClick={() =>
                    save({
                      action: "grant",
                      seconds: validity === "15 minutos" ? 900 : validity === "5 minutos" ? 300 : 5,
                    })
                  }
                >
                  Permitir uma vez
                </Button>
              )}
              {expiry && Date.parse(expiry) > now && (
                <Button type="button" variant="outline" onClick={() => save({ action: "revoke" })}>
                  Revogar autorização
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                disabled={active.status !== "Ativo"}
                onClick={() => save({ action: "deny" })}
              >
                Negar
              </Button>
            </ApprovalCenter>
          ) : (
            <div className="space-y-4">
              <Detail title="Plano de ação">
                Cada autorização vale para uma etapa. Custos e ações são simulados. Nenhuma mensagem será
                enviada.
              </Detail>
              <div className="flex flex-wrap gap-3">{fields}</div>
            </div>
          )}
        </form>
      )}
      {!!rows.length && <Grid heads={["Histórico", "Evento"]} rows={rows.reverse()} />}
    </fieldset>
  );
}
