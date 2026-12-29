"use client";

import { useState } from "react";
import { ChevronDown, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { demoDrPipelinePeople } from "@/lib/data/demo/demo-state";
import { DemoDrAvatar } from "./demo-dr-person";
import { useToday } from "./today-context";
import { priorities } from "./today-data";

const team = demoDrPipelinePeople.filter(person => priorities[person.id]);
const months = [["Set", 5, 9], ["Out", 6, 9], ["Nov", 7, 10], ["Dez", 8, 9]] as const;
const records = [
  {
    id: "pagina", people: ["demo-camila", "demo-diego"], context: "Horizonte Pro · 16 dez",
    title: "A nova página de vendas converteu mais",
    result: "Com 9.400 visitas em cada versão, a nova gerou 263 vendas e a anterior, 197.",
    source: "Teste da página de vendas encerrado em 16 de dezembro às 18h, após atingir a amostra prevista.",
    authors: "Camila escreveu a copy e Diego montou a página.",
    limit: "O resultado vale para esta oferta e este público. Não isola o efeito da copy.",
  },
  {
    id: "hooks", people: ["demo-camila", "demo-diego"], context: "Atlas Essencial · Novembro",
    title: "Dois de cinco criativos foram validados", result: "40% de validação",
    source: "Resultado do Meta Ads conferido no encerramento do teste de novembro.",
    authors: "Camila escreveu os hooks e Diego editou os vídeos.",
    limit: "Cinco criativos ainda são uma amostra pequena para afirmar uma tendência.",
  },
  {
    id: "leva4", people: ["demo-camila", "demo-diego"], context: "Atlas Essencial · 17 dez",
    title: "Os oito criativos da Leva 4 foram ao ar", result: "Roteiros entregues em 14 dez, no prazo",
    source: "Entrega de 14 de dezembro na esteira de Copywriting e publicação de 17 de dezembro.",
    authors: "Camila escreveu os roteiros e Diego editou os vídeos.",
    limit: "Dois vídeos voltaram por falta de legenda. Nenhum roteiro voltou. O resultado do teste ainda está pendente.",
  },
  {
    id: "adaptacao", people: ["demo-camila", "demo-rafael"], context: "Violão em Casa · 12 dez",
    title: "Um roteiro foi adaptado para outra oferta", result: "VSL curta em produção",
    source: "Rafael citou o roteiro original na tarefa de 12 de dezembro.",
    authors: "Camila escreveu o roteiro original e Rafael fez a adaptação.",
    limit: "A VSL ainda não foi ao ar. A adaptação não comprova resultado de vendas.",
  },
];

function RecordDetails({ record, person }: { record: (typeof records)[number]; person: string }) {
  const { person: viewer, reviews, setReviews } = useToday();
  const key = person + "/" + record.id;
  return (
    <div className="space-y-4 py-4">
      <dl className="grid gap-4 @3xl:grid-cols-3">
        {[[ "Origem", record.source ], ["Quem participou", record.authors], ["Limite", record.limit]].map(([title, line]) =>
          <div key={title}><dt className="font-medium">{title}</dt><dd className="mt-1 text-muted-foreground">{line}</dd></div>)}
      </dl>
      {reviews[key] && <p role="status" className="wrap-anywhere">Revisão solicitada na demo · {reviews[key]}</p>}
      {viewer === person && (reviews[key] ? (
        <Button variant="secondary" size="sm" onClick={() => setReviews(prev => ({ ...prev, [key]: "" }))}>Retirar solicitação</Button>
      ) : (
        <details>
          <summary className="cursor-pointer font-medium underline underline-offset-4">Contestar registro</summary>
          <form className="mt-3 grid justify-items-start gap-2" onSubmit={event => {
            event.preventDefault();
            const reason = String(new FormData(event.currentTarget).get("reason")).trim();
            if (reason) setReviews(prev => ({ ...prev, [key]: reason }));
          }}>
            <textarea name="reason" aria-label="O que precisa de correção?" placeholder="O que precisa de correção?" required maxLength={400}
              className="w-full rounded-lg border bg-background p-3 focus-visible:ring-2 focus-visible:ring-ring" />
            <p className="text-xs text-muted-foreground">Visível ao gestor nesta simulação. Nenhuma mensagem será enviada.</p>
            <Button size="sm" type="submit">Solicitar revisão</Button>
          </form>
        </details>
      ))}
    </div>
  );
}

export function WorkResults({ person }: { person: string }) {
  const { person: viewer, sent } = useToday();
  const [copy, setCopy] = useState("");
  const member = team.find(p => p.id === person);
  if (!member || (viewer && viewer !== person)) return null;
  const items = records.filter(record => record.people.includes(person));
  const [first, ...others] = items;
  const tasks = priorities[person];
  const delivered = tasks.filter(t => sent.includes(t.row));
  const summary = [member.name + " · 17 de dezembro", ...items.map(r => [r.context, r.title, r.result, r.authors, r.limit].join(" · ")),
    ...(person === "demo-camila" ? ["8 de 9 peças aprovadas de primeira em dezembro."] : []),
    ...delivered.map(t => t.title + " · Aguardando revisão")].join("\n\n");
  return (
    <section className="@container mt-5 min-w-0 space-y-6 text-sm tabular-nums" aria-label={"Resultados de " + member.name}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-muted-foreground">{member.name} · Até 17 de dezembro · Dados fictícios</span>
        <Button variant="secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(summary); setCopy("Resumo copiado"); }
          catch { setCopy("Selecione o resumo para copiar"); }
        }}><Copy />Copiar resumo</Button>
      </div>
      {copy && <div role="status">{copy}{copy.startsWith("Selecione") && <textarea aria-label="Resumo" readOnly value={summary} className="mt-2 block h-32 w-full rounded-lg border p-3" />}</div>}
      {first && <section className="rounded-xl border bg-card p-5">
        <p className="text-muted-foreground">{first.context}</p>
        <h2 className="mt-1 font-heading text-xl font-semibold tracking-tight">{first.title}</h2>
        {first.id === "pagina" && <div className="my-5 grid max-w-3xl gap-3">
          {([["Nova versão", 263], ["Anterior", 197]] as const).map(([title, sales]) => (
            <div key={title} className="flex items-center gap-3">
              <span className="w-20 shrink-0">{title}</span>
              <span className="h-2 flex-1 rounded-full bg-muted">
                <span className={sales === 263 ? "block h-full rounded-full bg-primary" : "block h-full rounded-full bg-muted-foreground"}
                  style={{ width: sales / 263 * 100 + "%" }} />
              </span>
              <b className="w-10 text-right">{(sales / 9400 * 100).toFixed(1).replace(".", ",")}%</b>
            </div>
          ))}
        </div>}
        <p className="mt-2">{first.result}</p>
        <details className="mt-4 group">
          <summary className="flex cursor-pointer items-center gap-2 font-medium">Como sabemos <ChevronDown size={15} className="group-open:rotate-180" /></summary>
          <RecordDetails record={first} person={person} />
        </details>
      </section>}
      {!!others.length && <div>
        <h2 className="text-ui-title">Outros resultados</h2>
        {others.map(record => <details className="group border-b" key={record.id}>
          <summary className="flex cursor-pointer items-center gap-3 py-4">
            <span className="flex flex-1 flex-wrap items-center justify-between gap-2">
              <span><strong className="font-medium">{record.title}</strong><span className="mt-1 block text-[13px] text-muted-foreground">{record.context}</span></span>
              <span className="text-muted-foreground">{record.result}</span>
            </span>
            <ChevronDown className="shrink-0 group-open:rotate-180" size={16} />
          </summary>
          <RecordDetails record={record} person={person} />
        </details>)}
      </div>}
      {person === "demo-camila" && <div className="grid gap-6 @3xl:grid-cols-2">
        <section>
          <h2 className="text-ui-title">Aprovadas de primeira</h2>
          <p className="mt-1 text-muted-foreground">Roteiros de Camila que passaram sem ajustes na revisão.</p>
          <div className="mt-5 flex gap-5">
            {months.map(([month, approved, total]) => <div key={month} className="flex flex-1 flex-col items-center gap-2 text-[13px]">
              <span>{approved} de {total}</span>
              <div className="flex h-20 w-full max-w-16 items-end rounded-t bg-muted">
                <div className="w-full rounded-t bg-primary" style={{height: approved / total * 100 + "%"}} />
              </div>
              <span className="text-muted-foreground">{month}</span>
            </div>)}
          </div>
        </section>
        <section>
          <h2 className="text-ui-title">Comentários da equipe</h2>
          {[
            ["Diego Martins", "O roteiro chegou completo. Gravei sem precisar perguntar nada.", "Slack · Leva 4 · 14 dez"],
            ["Marina Alves", "A prova no início mudou a página. Vamos usar essa estrutura nas próximas.", "Página de vendas · 16 dez"],
          ].map(([name, line, source]) => <figure className="mt-4 flex items-start gap-3" key={name}>
            <DemoDrAvatar name={name} />
            <div><blockquote>“{line}”</blockquote><figcaption className="mt-1 text-[13px] text-muted-foreground">{name} · {source}</figcaption></div>
          </figure>)}
        </section>
      </div>}
      {!viewer && <section>
        <h2 className="text-ui-title">Entregas para revisão</h2>
        {!delivered.length && <p className="mt-2 text-muted-foreground">Nenhuma entrega enviada para revisão.</p>}
        {delivered.map(task => <p key={task.row} className="mt-2">{task.title} · Aguardando revisão</p>)}
      </section>}
    </section>
  );
}

export function PeopleResults() {
  const [selected, select] = useState(team[0].id);
  const { person } = useToday();
  if (person) return null;
  return (
    <div className="@container">
      <div className="grid items-start gap-5 @4xl:grid-cols-[210px_minmax(0,1fr)] @4xl:gap-8">
        <div className="flex flex-wrap gap-1 @4xl:flex-col">
          {team.map(member => (
            <button key={member.id} aria-pressed={selected === member.id} onClick={() => select(member.id)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted">
              <DemoDrAvatar name={member.name} />{member.name}
            </button>
          ))}
        </div>
        <div className="min-w-0 [&>section]:mt-0"><WorkResults key={selected} person={selected} /></div>
      </div>
    </div>
  );
}
