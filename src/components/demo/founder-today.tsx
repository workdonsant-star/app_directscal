"use client";

import { useSearchParams } from "next/navigation";
import { AppPageHeader } from "@/components/app-page-header";
import { SymbachLogo } from "@/components/symbach-logo";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { founderCommitments, founderDecisionId, founderOffers, founderOverview } from "./founder-today-data";
import { OfferTable } from "./today";
import { useToday } from "./today-context";
import { Meter } from "./today-parts";
import styles from "./today.module.css";

function selectOffer(offer: string) {
  const params = new URLSearchParams(window.location.search);
  params.delete("iniciativa");
  if (offer) params.set("oferta", offer);
  else params.delete("oferta");
  window.history.replaceState(null, "", params.size ? "?" + params : window.location.pathname);
}

function SymbachMessage({ summary, greet }: { summary: string[]; greet: boolean }) {
  const { name } = useToday();
  const firstName = name.trim().split(/\s+/)[0];
  return (
    <article aria-label="Mensagem do Symbach" className="mt-3 flex max-w-3xl items-start gap-3">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-background invert [&_img]:h-4">
        <SymbachLogo compact />
      </span>
      <div className="min-w-0 rounded-2xl rounded-tl-sm bg-muted/50 px-4 py-3">
        <div className="mb-1 flex items-baseline gap-2">
          <span className="font-bold">Symbach</span>
          <time className="text-ui-label text-muted-foreground" dateTime="2026-12-17T11:45:00-03:00">11h45</time>
        </div>
        <div aria-live="polite" aria-atomic="true" className="space-y-1.5 text-base text-pretty wrap-anywhere">
          <p>{greet && (firstName ? `Bom dia, ${firstName}. ` : "Bom dia. ")}{summary[0]}</p>
          <p>{summary[1]}</p>
        </div>
      </div>
    </article>
  );
}

function SectionHeading({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 className="text-ui-title">{title}</h2>
      <span className="text-ui-label text-muted-foreground">{detail}</span>
    </div>
  );
}

export function FounderToday() {
  const { answers } = useToday();
  const params = useSearchParams();
  const selected = founderCommitments.find(row => row.id === params.get("iniciativa"));
  const offer = selected?.offer ?? founderOffers.find(item => item.name === params.get("oferta"))?.name ?? "";
  const { summary, rows, scores, events } = founderOverview(offer, Boolean(answers[founderDecisionId]));
  return (
    <div className={styles.today}>
      <AppPageHeader variant="cover" title="Hoje"
        description={<time className="block text-ui-label" dateTime="2026-12-17">Quinta-feira, 17 de dezembro</time>}
        actions={
          <Select value={offer} onValueChange={value => selectOffer(value ?? "")}>
            <SelectTrigger aria-label="Filtrar por oferta">{offer || "Todas as ofertas"}</SelectTrigger>
            <SelectContent>
              <SelectItem value="">Todas as ofertas</SelectItem>
              {founderOffers.map(({ name }) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
        }
      />
      <SymbachMessage summary={summary} greet={!offer} />
      <section className="mt-8" aria-label="Combinados">
        <SectionHeading title="Combinados" detail={rows.length + " em acompanhamento"} />
        <OfferTable
          key={offer}
          rows={rows}
          selected={selected?.id ?? null}
          commitments={{ offer, clearReference: () => selectOffer(offer) }}
        />
      </section>
      <section className="mt-8" aria-label="Placar de dezembro">
        <SectionHeading title="Placar de dezembro" detail="Realizado / meta do mês" />
        <dl className="grid gap-5 border-y py-5 @min-[620px]:grid-cols-3 @min-[620px]:gap-10">
          {scores.map(({ label, value, target }) => {
            const remaining = target - value;
            return (
              <div key={label} className="grid grid-cols-[1fr_auto] items-baseline @min-[620px]:block">
                <dt className="font-medium">{label}</dt>
                <dd className="flex items-baseline gap-1.5 text-2xl font-bold @min-[620px]:mt-1">
                  {value} <span className="text-sm font-normal text-muted-foreground">/ {target}</span>
                </dd>
                <dd className="col-span-2 text-ui-label text-muted-foreground">
                  <Meter label={label} value={value} total={target} completed={remaining <= 0} />
                  {remaining <= 0 ? "Meta atingida" : remaining === 1 ? "Falta 1 para a meta" : `Faltam ${remaining} para a meta`}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
      <section className="mt-8" aria-label="Desde sua última visita">
        <SectionHeading title="Desde sua última visita" detail="Hoje, após 8h" />
        <ol className="divide-y">
          {events.map(({ time, text }) => (
            <li key={time} className="flex items-baseline gap-5 py-3">
              <time dateTime={time} className="shrink-0 text-ui-label text-muted-foreground">{time.replace(":", "h")}</time>
              <span>{text}</span>
            </li>
          ))}
        </ol>
      </section>
      <p className="mt-6 text-ui-label text-muted-foreground">Dados fictícios</p>
    </div>
  );
}
