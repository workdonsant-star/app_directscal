"use client";

import { useState, type ReactNode } from "react";
import { ArrowUp, CalendarDays, Check, ChevronDown, CircleAlert, Clock3, Coins, Megaphone, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToday } from "./today-context";
import { type Initiative } from "./today-data";
import { TodayDecisionActions } from "./today-decision-actions";
import { InitiativeFacts } from "./today-parts";
import { monthCapacity, monthTotals, postponement } from "./today-schedule-data";
import styles from "./today.module.css";

const excess = monthTotals().plan - monthCapacity;
const heading = "font-heading text-base font-semibold tracking-tight";

function Adjustment() {
  const { answer } = useToday();
  return (
    <article>
      <div><CalendarDays />Planejamento<span>Dezembro</span></div>
      <h3>Reorganizar {excess} entregas de dezembro</h3>
      <p>O plano prevê {monthTotals().plan} entregas para uma capacidade de {monthCapacity}. A proposta transfere entregas de {postponement.length} iniciativas para janeiro.</p>
      <Dialog>
        <DialogTrigger render={<Button variant="secondary" />}>Ver ajuste sugerido</DialogTrigger>
        <DialogContent className="max-h-[85dvh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Revisar o plano de dezembro</DialogTitle>
            <DialogDescription>Com a mudança, dezembro passa de {monthTotals().plan} para {monthTotals(true).plan} entregas. As datas de janeiro ainda precisam ser definidas.</DialogDescription>
          </DialogHeader>
          <ul className="divide-y">
            {postponement.map(({ row, offer, work, amount, unit, reason }) => (
              <li key={row} className="flex justify-between gap-4 py-2 text-sm">
                <span>{offer} · {work}<span className="block text-muted-foreground">{reason}</span></span>
                <span className="shrink-0">{amount} {unit}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Simulação local. Nenhuma mensagem será enviada.</p>
          <Button onClick={() => answer("fechamento", "Ajuste aceito")}>Passar {excess} para janeiro</Button>
        </DialogContent>
      </Dialog>
    </article>
  );
}

function BriefQuestion({ offer, rows }: { offer: string; rows: Initiative[] }) {
  const [question, setQuestion] = useState("");
  const [text, setText] = useState("");
  const { answers } = useToday();
  const late = rows.filter(row => row.status === "late");
  const plan = /atras|risco|cobr|bloque/i.test(question)
    ? late.map(row => row.offer + " · " + row.note).join(" ") || "Nenhuma iniciativa em atraso neste recorte."
    : /capacidade|planej|cronograma/i.test(question) && !offer
      ? `Dezembro tem ${monthTotals(!!answers.fechamento).plan} entregas planejadas para uma capacidade de ${monthCapacity}.`
      : `Plano sugerido para ${offer || "todas as ofertas"} — conferir as ${rows.length} iniciativas, identificar dependências e preparar um resumo para sua revisão.`;
  return (
    <div className="mt-5">
      <form className="flex items-center gap-3 rounded-xl border bg-background py-2 pr-2 pl-4 focus-within:ring-2 focus-within:ring-ring"
        onSubmit={event => {
          event.preventDefault();
          if (!text.trim()) return;
          setQuestion(text.trim());
          setText("");
        }}>
        <Sparkles size={17} className="shrink-0 text-(--today-active-text)" />
        <input className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
          aria-label="Pergunte ao Symbach" placeholder={offer ? `Pergunte sobre ${offer}` : "Pergunte ao Symbach ou delegue uma tarefa…"}
          value={text} maxLength={500} onChange={e => setText(e.target.value)} />
        <Button type="submit" size="icon" variant="secondary" disabled={!text.trim()} aria-label="Consultar na demo"><ArrowUp /></Button>
      </form>
      {question && <div role="status" className="mt-2 rounded-lg bg-card p-4 text-sm">
        <p className="mb-1 font-medium wrap-anywhere">{question}</p>
        <p>{plan}</p>
        <div className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground">
          Resposta simulada. Nenhuma ação foi executada.
          <button onClick={() => setQuestion("")}>Fechar</button>
        </div>
      </div>}
    </div>
  );
}

export function OwnerBrief({ rows, offer, children }: { rows: Initiative[]; offer: string; children: ReactNode }) {
  const { queue, answers, answer } = useToday();
  const decisions = queue.filter(q => rows.some(r => r.id === q.row));
  const waiting = decisions.filter(q => !answers[q.row]);
  const adjustment = !offer && !answers.fechamento;
  const count = waiting.length + Number(adjustment);
  const late = rows.filter(row => row.status === "late").sort((a,b) => Number(!!b.dateAtRisk) - Number(!!a.dateAtRisk));
  const atRisk = late.filter(row => row.dateAtRisk).length;
  const delays = late.length === 1 ? "um atraso" : `${late.length} atrasos`;
  const history = [
    ...decisions.filter(q => answers[q.row]).map(q => ({ id: q.row, line: rows.find(r => r.id === q.row)?.offer + " · " + answers[q.row] })),
    ...(!offer && answers.fechamento ? [{ id: "fechamento", line: `${excess} entregas passaram para janeiro` }] : []),
  ];
  return (
    <>
      <p role="status" className="mt-2 text-[15px] leading-6 text-muted-foreground">
        {count === 0 ? "Nenhuma decisão pendente." : count === 1 ? "Uma prioridade para você." : `Você tem ${count} prioridades.`}{" "}
        {late.length ? `O Symbach acompanha ${delays}.` : "Nenhuma iniciativa em atraso."}
        {atRisk === 1 && " Uma entrega está em risco."}
      </p>
      {children}
      {count > 0 && <section aria-label="Suas prioridades" className={styles.briefCards}>
        {waiting.map((q,index) => {
          const row = rows.find(r => r.id === q.row)!;
          const launch = q.row === "m2";
          const Icon = launch ? Megaphone : Coins;
          return (
            <article key={q.row}>
              <div><Icon />{row.offer}<span>{row.due}</span></div>
              <h3>{launch ? "Liberar R$ 3.000 para a campanha de hoje?" : "Definir o orçamento do primeiro teste"}</h3>
              <p>{launch ? "Os cinco criativos estão prontos. A publicação às 18h depende da sua aprovação." : "Sugiro R$ 4.500 para testar quatro criativos, com base nos primeiros testes de outras ofertas."}</p>
              <Dialog>
                <DialogTrigger render={<Button variant={index ? "secondary" : "default"} />}>
                  {launch ? "Revisar aprovação" : "Definir limite"}
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{q.title}</DialogTitle>
                    <DialogDescription>{row.offer} · {row.title} · Simulação</DialogDescription>
                  </DialogHeader>
                  <p className="text-sm">{q.sum}</p>
                  <div className="rounded-lg bg-muted p-3 text-sm">
                    <strong>Em que se baseia</strong>
                    <p className="mt-1">{q.source}.</p>
                  </div>
                  <p className="text-sm">{q.effect}</p>
                  <TodayDecisionActions decision={q} />
                </DialogContent>
              </Dialog>
            </article>
          );
        })}
        {adjustment && <Adjustment />}
      </section>}
      {history.map(({ id, line }) => (
        <div key={id} className="mt-3 flex items-center gap-2 text-sm" role="status">
          <Check size={15} />{line}
          <button className="ml-auto text-muted-foreground underline underline-offset-4" onClick={() => answer(id, "")}>Desfazer</button>
        </div>
      ))}
      <BriefQuestion offer={offer} rows={rows} />
      <section className="mt-7" aria-label="Acompanhamento da operação">
        <h2 className={heading}>Em acompanhamento</h2>
        {!late.length && <p className="text-sm text-muted-foreground">Nenhum atraso para acompanhar nesta oferta.</p>}
        {late.map(row => {
          const Icon = row.dateAtRisk ? CircleAlert : Clock3;
          return (
            <details key={row.id} className="group border-b">
              <summary className={styles.briefRow}>
                <Icon size={16} className={row.dateAtRisk ? "text-destructive" : "text-muted-foreground"} />
                <strong className="font-medium">{row.offer}</strong>
                <span className="text-muted-foreground">{row.id === "leva3" ? "Após a cobrança, o áudio chegou às 9h40. Diego entrega amanhã às 15h." : row.note}</span>
                <span className={row.dateAtRisk ? "text-destructive" : "text-muted-foreground"}>{row.dateAtRisk ? "Data em risco" : "Reagendado"}</span>
                <ChevronDown size={15} className="text-muted-foreground group-open:rotate-180" />
              </summary>
              <div className="mb-3 grid gap-4 rounded-lg bg-card p-4 text-sm @3xl:grid-cols-3"><InitiativeFacts row={row} /></div>
            </details>
          );
        })}
        {rows.some(r => r.id === "vsl" && r.facts) &&
          <p className="mt-3 flex items-center gap-2 text-[13px] text-muted-foreground"><Check size={15} />Atlas Essencial · O Symbach encontrou as duas fontes da VSL. Camila vai conferi-las.</p>}
      </section>
    </>
  );
}
