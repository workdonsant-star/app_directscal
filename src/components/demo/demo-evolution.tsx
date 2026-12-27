"use client";

import { useState } from "react";
import { AppPageHeader } from "@/components/app-page-header";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

import { Button } from "@/components/ui/button";
import {
  processes,
  tools,
  type Evolution,
  type Reference,
} from "@/lib/contracts/demo-evolution";
import { DemoHeaderControls } from "./demo-shell";
import { refreshDemoState, useDemo } from "./demo-store";
import {
  initialEvolution,
  baseline,
  sampleMonths,
  monthTitle,
  compare,
  units,
  format,
  scenarios,
} from "./demo-evolution-model";
import { Reports, Approvals } from "./demo-evolution-actions";

import { Grid, Detail, Picker, saveEvolution, currentManagerAccess } from "./demo-evolution-ui";

import { demoHref } from "@/lib/data/demo/demo-routes";
import { demoAssets } from "@/lib/data/demo/demo-data";
import { MonthlyHeader, PeriodPicker, GuideOverview, BaselineTable, tabs, interventionGoals, interventionMethods, interventionGuidance } from "../evolution-ui";
export function DemoEvolution({ initialTab, selection }: {
  initialTab?: string;
  selection: { processo: Reference["process"]; base: string; ate: string };
}) {
  const { state, persistent } = useDemo();
  const data = state.evolution ?? initialEvolution;
  const [process, setProcess] = useState(selection.processo);
  const [base, setBase] = useState(selection.base);
  const [end, setEnd] = useState(selection.ate);
  function remember(key: string, value: string) {
    const url = new URL(window.location.href);
    url.searchParams.set(key, value);
    window.history.replaceState(null, "", url);
  }
  const [tab, setTab] = useState(
    initialTab && Object.hasOwn(tabs, initialTab) ? initialTab : "resultados",
  );
  return (
    <div className="min-w-0 space-y-6 tabular-nums">
      <AppPageHeader
        title="Evolução empresarial"
        description="Compare o desempenho dos processos e acompanhe as decisões da operação."
        variant="cover"
        leading={<DemoHeaderControls />}
        className="bg-linear-to-b from-muted/75 to-background"
      />
      {state.previewPersonId ? (
        <p>Área restrita ao dono da empresa. Saia da prévia para continuar.</p>
      ) : (
        <>
          {!persistent && (
            <p role="alert">
              Armazenamento indisponível. As mudanças duram apenas nesta sessão.
            </p>
          )}
          <Tabs
            value={tab}
            onValueChange={(v) => {
              if (v === "resumos" || v === "resultados" || v === "aprovacoes") refreshDemoState();
              setTab(v);
              remember("secao", v);
            }}
            className="gap-6"
          >
            <div className="overflow-x-auto pb-1">
              <TabsList variant="selector">
                {Object.entries(tabs).map(([k, v]) => (
                  <TabsTrigger key={k} value={k}>
                    {v}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            {["resultados", "referencias"].includes(tab) && (
              <div className="flex flex-wrap items-center gap-3">
                <Picker
                  label="Processo"
                  value={process}
                  options={processes}
                  onChange={v => { setProcess(v); remember("processo", v); }}
                />
                <span className="text-sm text-muted-foreground">Produção de criativos ·</span>
                <PeriodPicker label="referência" value={base} change={v => { setBase(v); remember("base", v); }} />
                {tab === "resultados" && <>
                  <span className="text-sm text-muted-foreground">até</span>
                  <PeriodPicker label="comparação" value={end} change={v => { setEnd(v); remember("ate", v); }} />
                </>}
              </div>
            )}
            <TabsContent value="resultados">
              {end <= base ? (
                <p role="status">Selecione um mês posterior à referência.</p>
              ) : !sampleMonths.includes(base) || !sampleMonths.includes(end) ? (
                <p role="status">Sem dados para essa comparação. A demo cobre setembro a novembro de 2026.</p>
              ) : (
                <Results key={[base, end, data.accessRevision].join("/")} process={process} data={data} base={base} end={end} />
              )}
            </TabsContent>
            <TabsContent value="referencias">
              {sampleMonths.includes(base) ? (
                <References key={base} process={process} data={data} base={base} />
              ) : (
                <p role="status">Sem referência para esse mês. A demo cobre setembro a novembro de 2026.</p>
              )}
            </TabsContent>
            <TabsContent value="intervencoes">
              <Interventions data={data} />
            </TabsContent>
            <TabsContent value="resumos">
              <Reports data={data} />
            </TabsContent>
            <TabsContent value="aprovacoes">
              <Approvals plan={data.plan} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
type Props = { data: Evolution; process: Reference["process"]; base: string };
function References({ data, process, base }: Props) {
  const original = baseline(process, [], base);
  return (
    <BaselineTable
      key={process}
      demo
      month={base}
      rows={baseline(process, data.references, base)}
      units={units}
      save={async (selected, changes) => {
        let recorded = false;
        await saveEvolution((current, author) => {
          const latest = baseline(process, current.references, base).find((r) => r.metric === selected.metric);
          if (!latest || latest.revision !== selected.revision || latest.at !== selected.at) return {};
          recorded = true;
          return {
            references: [
              ...current.references,
              { ...selected, ...changes, month: base, author, revision: crypto.randomUUID(), at: new Date().toISOString() },
            ],
          };
        });
        return recorded || "A referência mudou. Feche e reabra para conferir a última revisão.";
      }}
      history={(selected) =>
        [...original, ...data.references]
          .filter((r) => r.metric === selected.metric && r.process === process && (r.month ?? "2026-10") === base)
          .reverse()
          .map((r, i) => (
            <Detail key={i} title={new Date(r.at).toLocaleString("pt-BR") + " · " + (r.value ?? "—")}>
              <p>
                {original.includes(r)
                  ? "Referência inicial"
                  : "Ajuste manual · " + (r.author ?? "Autoria não registrada")}
              </p>
              {r.grade} · {r.source || "Sem fonte"} · amostra {r.sample || "—"} · {r.limit}
            </Detail>
          ))
      }
    />
  );
}
function Results({ data, process, base, end }: Props & { end: string }) {
  const from = monthTitle(base);
  const to = monthTitle(end);
  const november = end === "2026-11";
  const { state } = useDemo();
  const guide = (state.assets ?? demoAssets).find(asset => asset.id === demoAssets[0].id);
  const [reading, setReading] = useState(false);
  const [scenario, setScenario] = useState(scenarios[0]);
  const rows = compare(process, data.references, scenario, base, end);
  const [volume, , , , , productivity] = rows;
  const incompatible =
    scenario === "Outro instrumento" ||
    scenario === "Outros grupos" ||
    scenario === "Mudança de equipe";
  const change = (r: typeof volume) =>
    r.delta === null
      ? r.warning
      : (r.delta > 0 ? "+" : "") + format(r.delta) + "%";
  const refs = baseline(process, data.references, base);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between gap-3 items-center">
        <h2 className="font-medium">Execução operacional</h2>
        <Picker
          label="Cenário"
          options={scenarios}
          value={scenario}
          onChange={setScenario}
        />
      </div>
      {scenario !== scenarios[0] && (
        <p role="status" className="text-sm">
          {scenario} · Simulação. As comparações afetadas foram suspensas.
          {scenario === "Amostra diferente"
            ? " A cobertura caiu de 100% para 60%."
            : ""}
        </p>
      )}
      <Grid
        heads={[
          "Indicador",
          from,
          to,
          "Variação relativa",
          "Fonte de " + from.toLowerCase(),
        ]}
        rows={rows.map((r, i) => [
          r.name,
          ...[true, false].map((old) => {
            const n = old ? r.before : r.now;
            return n == null || !Number.isFinite(n) ? (
              "Indisponível"
            ) : (
              <div key={String(old)}>
                {format(n)} {r.unit}
                <span className="ml-2 text-xs text-muted-foreground">
                  {r.denominator(old)}
                </span>
              </div>
            );
          }),
          change(r),
          i === 5
            ? "Volume / esforço"
            : refs[i].grade + " · " + (refs[i].source || "Sem fonte"),
        ])}
      />
      <div className="grid gap-6 md:grid-cols-3">
        <GuideOverview href={demoHref} recorded={!!data.published}
          simulate={() => void saveEvolution(() => ({ published: true }))}
          guides={guide ? [{
            id: "rotina", proposal: "Registrar as responsabilidades da rotina", recordedAt: "2026-09-30T12:00:00Z",
            status: "Publicado", publication: {
              asset: guide.id, type: guide.type, title: guide.title, version: guide.versionNumber,
              versionId: guide.versionId, publishedAt: guide.publishedAt,
            },
          }] : []} />
        <Detail title="Reavaliação de maturidade">
          Pesquisa v1 · Fundador, Liderança e Operação.{" "}
          {base === "2026-09" ? (
            <>Sem comparação · Setembro sem coleta. {november ? "Novembro 3,3/5." : "Outubro 3,2/5."}</>
          ) : (
            <>Outubro 3,2/5. {incompatible
              ? "Sem comparação · " + scenario
              : "Novembro 3,3/5 · mesmos grupos e instrumento."}</>
          )}{" "}
          Publicações não alteram as respostas.
        </Detail>
        <Detail title={"Fontes de " + to.toLowerCase()}>
          Esteira de {process}.{" "}
          {scenario === "Dados ausentes"
            ? "Horas indisponíveis."
            : november ? "Horas medidas por apontamentos." : "Horas declaradas em entrevista."}{" "}
          Lead time inclui espera.{" "}
          Variações usam {from.toLowerCase()} como base.
        </Detail>
      </div>
      <section className="space-y-3 border-t pt-5">
        <MonthlyHeader period={to}>
          {data.access && (
            <Button variant="secondary" onClick={() => setReading(!reading && !!currentManagerAccess(data.accessRevision))}>
              {reading ? "Fechar leitura" : "Ler como gestora"}
            </Button>
          )}
        </MonthlyHeader>
        {!data.access ? (
          <p>Acesso do gestor revogado em Resumos.</p>
        ) : (
          <>
            {reading && (
              <Detail title={"Marina · " + process + " · " + to + " de 2026"}>
                Fonte de volume e esforço ·{" "}
                {refs[0].source || "Volume indisponível"} e{" "}
                {refs[3].source || "Esforço indisponível"} em {from.toLowerCase()}. Em {to.toLowerCase()}, {volume.now} peças e{" "}
                {Number.isFinite(rows[3].now)
                  ? rows[3].now + " h trabalhadas"
                  : "horas indisponíveis"}
                .
              </Detail>
            )}
            <Detail title="O que mudou">
              Volume {change(volume)} · Produtividade {change(productivity)}.{" "}
              {volume.delta !== null &&
                volume.delta > 0 &&
                productivity.delta !== null &&
                productivity.delta < 0 &&
                "O volume cresceu e a produção por hora caiu."}
            </Detail>
            <Detail title="Intervenções realizadas">
              {november
                ? "04/11 · Revisão da passagem entre Copy e Vídeo. 11/11 · Treinamento de " + process + ". Fonte nas atas da operação."
                : "Sem intervenção registrada em outubro."}
            </Detail>
            <Detail title="Em aberto">
              {november
                ? "O efeito do treinamento sobre as horas por peça ainda precisa ser verificado. A coincidência entre datas não demonstra causa."
                : "A ausência de coleta em setembro impede comparar a maturidade."}
            </Detail>
          </>
        )}
      </section>
    </div>
  );
}
const versions = ["SOP-1", "RACI-1", "CAP-1"] as const;
const instructions = [
  "Antes do envio, Copy confere a referência no briefing. Vídeo devolve o lote quando o campo estiver vazio.",
  "Copy prepara o lote e Vídeo confere os insumos. Registre um único responsável pelo aceite antes de iniciar a edição.",
  "Compare a demanda de edição com as horas disponíveis. Reagende o excedente com a liderança antes de distribuir os lotes.",
];
const cases = [
  {
    name: "Referências ausentes",
    measurement: "PASSAGEM-11" as const,
    summary: "6 de 20 briefings chegaram sem referência.",
    evidence:
      "CP-12 e VD-14 · 6 de 20 briefings chegaram a Vídeo sem referência. Copy não tem um campo obrigatório.",
  },
  {
    name: "Responsabilidade indefinida",
    measurement: "ACEITE-11" as const,
    summary: "As duas áreas divergem sobre quem aprova a entrega.",
    evidence: "Ata 07 · Copy e Vídeo atribuem a aprovação final um ao outro.",
  },
  {
    name: "Falta de recursos",
    measurement: "CARGA-11" as const,
    summary: "A demanda semanal supera a capacidade de edição em 20 horas.",
    evidence: "Escala VD-09 · demanda de 60 h para 40 h disponíveis em Vídeo.",
  },
  {
    name: "Relato isolado",
    evidence: "Entrevista CP-04 · atraso sem tarefa identificada.",
  },
];
type InterventionDecision = Evolution["decisions"][number];

function Interventions({ data }: { data: Evolution }) {
  const [index, setIndex] = useState(0);
  const [selected, setChoice] = useState<(typeof tools)[number]>();
  const [company, setCompany] = useState("Vertex Logistics");
  const item = cases[index];
  const insufficient = index === 3;
  const history = data.decisions.filter((d) => d.id === item.name);
  const current = history[0];
  const previous = current?.choice;
  const choice =
    selected ?? (previous && !(index === 2 && previous === tools[0]) ? previous : (tools[index] ?? tools[0]));
  const method = tools.indexOf(choice);
  const version = versions[method];
  const approvedChoice = current?.result === "Aprovada" && current.choice === choice;
  const approval =
    approvedChoice &&
    current.approval?.company === company &&
    current.approval.decisionId === current.record?.revision &&
    current.record.evidence === item.evidence &&
    current.approval.measurement === item.measurement &&
    current.approval.version === version &&
    !insufficient &&
    !(index === 2 && method === 0)
      ? current.approval
      : undefined;

  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function commit(command: InterventionDecision["result"] | "advance") {
    if (busy || company !== "Vertex Logistics") return;
    if ((command === "advance" || command === "Revogada") && !approval) return;
    if (insufficient && command !== "Esclarecimento solicitado") return;
    if (index === 2 && method === 0) return;
    setBusy(true);
    setNotice("");
    try {
      let changed = false;
      await saveEvolution((state, author) => {
        const latest = state.decisions.find((d) => d.id === item.name);
        if (JSON.stringify(latest) !== JSON.stringify(current)) return {};
        if (command === "advance") {
          const saved = latest?.approval;
          if (!saved || saved.decisionId !== approval?.decisionId || saved.stage === "Rascunho") return {};
          const stage = saved.stage === "Decisão" ? "Proposta" : "Rascunho";
          changed = true;
          return {
            decisions: state.decisions.map((d) =>
              d === latest ? { ...d, approval: { ...saved, stage } } : d,
            ),
          };
        }
        const revision = crypto.randomUUID();
        const decision: InterventionDecision = {
          id: item.name,
          choice: insufficient ? null : choice,
          result: command,
          record: { revision, author, evidence: item.evidence },
          at: new Date().toISOString(),
        };
        if (command === "Aprovada" && item.measurement) {
          decision.approval = {
            decisionId: revision,
            company: "Vertex Logistics",
            measurement: item.measurement,
            version,
            stage: "Decisão",
          };
        }
        changed = true;
        return { decisions: [decision, ...state.decisions] };
      });
      if (!changed) {
        setChoice(undefined);
        setNotice("A decisão mudou em outra aba. Confira o histórico antes de continuar.");
      }
    } catch {
      setNotice("Não foi possível registrar a decisão. Confira o histórico antes de tentar novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3">
        <Picker
          label="Empresa"
          value={company}
          options={["Vertex Logistics", "Lumen Health"]}
          onChange={(value) => {
            setNotice("");
            setCompany(value);
          }}
        />
        {company === "Vertex Logistics" && (
          <Picker
            label="Vulnerabilidade"
            options={cases.map((c) => c.name)}
            value={item.name}
            onChange={(name) => {
              const i = cases.findIndex((c) => c.name === name);
              setNotice("");
              setIndex(i);
              setChoice(undefined);
            }}
          />
        )}
      </div>
      {company !== "Vertex Logistics" ? (
        <p>Sem acesso às evidências desta empresa.</p>
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-2">
            <Detail title="Evidência · Copy e Vídeo">{item.evidence}</Detail>
            <Detail title="Hipótese">{interventionGuidance[index].hypothesis}</Detail>
            <Detail title="Pergunta pendente">{interventionGuidance[index].question}</Detail>
            <Detail title="Limite">
              Amostra de novembro de 2026. Confirme a recorrência antes de ampliar a intervenção.
            </Detail>
          </div>
          <section className="space-y-4 border-t pt-5">
            <h2 className="font-medium">
              {insufficient ? "Aprofundamento necessário" : "Recomendação · " + tools[index]}
            </h2>
            {!insufficient && (
              <div className="flex flex-wrap items-center gap-4">
                <Picker
                  label="Intervenção"
                  value={choice}
                  options={index === 2 ? tools.slice(1) : tools}
                  onChange={setChoice}
                />
                <Detail title={approval ? "Método aprovado" : "Método em análise"}>
                  {interventionMethods[method]}
                </Detail>
                <Detail title="Critério de sucesso">{interventionGoals[method]}</Detail>
              </div>
            )}
            {!insufficient && !approval && (
              <p className="text-sm text-muted-foreground" role="status">
                {approvedChoice && "A aprovação anterior ficou no histórico. Revise a evidência e decida novamente. "}
                Aprovar {choice} permite preparar uma proposta nesta demo. Nenhum documento será publicado.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {(["Aprovada", "Rejeitada", "Esclarecimento solicitado"] as const).map((result, i) =>
                (insufficient && i < 2) || (approval && i === 0) ? null : (
                  <Button
                    key={result}
                    variant={i === 0 ? "default" : "secondary"}
                    disabled={busy}
                    onClick={() => void commit(result)}
                  >
                    {["Aprovar", "Rejeitar", "Pedir esclarecimento"][i]}
                  </Button>
                ),
              )}
            </div>
          </section>
          {notice && (
            <p className="text-sm text-destructive" role="alert">
              {notice}
            </p>
          )}
          {approval && (
            <section aria-label="Fluxo editorial" className="space-y-4 border-t pt-5">
              <h2 className="font-medium">
                {approval.stage === "Decisão" ? "Decisão aprovada" : approval.stage + " editorial"} · {choice}
              </h2>
              <p className="text-sm text-muted-foreground">
                Medição de Processos · {approval.measurement} · Modelo aprovado · {version} · Simulação local
              </p>
              {approval.stage !== "Decisão" && (
                <div className="grid gap-4 md:grid-cols-2">
                  <Detail title="Justificativa">
                    {item.summary} {interventionMethods[method]}
                  </Detail>
                  <Detail title="Indicador proposto">{interventionGoals[method]}</Detail>
                  <Detail title="Limite da análise">
                    Amostra de novembro de 2026, restrita a Copy e Vídeo.
                  </Detail>
                  <Detail title="A confirmar">{interventionGuidance[index].question}</Detail>
                  {approval.stage === "Rascunho" && (
                    <Detail title="Orientação para a equipe">{instructions[method]}</Detail>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {approval.stage !== "Rascunho" && (
                  <Button disabled={busy} onClick={() => void commit("advance")}>
                    {approval.stage === "Decisão" ? "Preparar proposta" : "Aprovar proposta e gerar rascunho"}
                  </Button>
                )}
                <Button disabled={busy} variant="secondary" onClick={() => void commit("Revogada")}>
                  Revogar aprovação
                </Button>
              </div>
            </section>
          )}
          {history.length > 0 && (
            <Grid
              heads={["Decisão humana", "Intervenção", "Registro", "Evidência"]}
              rows={history.map((d) => [
                d.result,
                insufficient ? "—" : d.choice,
                new Date(d.at).toLocaleString("pt-BR"),
                d.record ? (
                  <details key={d.record.revision} className="max-w-96 whitespace-normal break-words">
                    <summary className="cursor-pointer">Ver evidência</summary>
                    <p className="pt-2">{d.record.evidence}</p>
                    <p className="text-sm text-muted-foreground">Decisão de {d.record.author}</p>
                  </details>
                ) : (
                  "Sem registro da evidência"
                ),
              ])}
            />
          )}
        </>
      )}
    </div>
  );
}
