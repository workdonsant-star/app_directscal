"use client";

import { useEffect, useRef, useState } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { CalendarDays, ChevronLeft, ChevronRight, Wallet } from "lucide-react";
import { ZodError } from "zod";

import { CashDaily } from "@/components/admin/finance/cash-daily";
import { CashOverview } from "@/components/admin/finance/cash-overview";
import { CashPlanning } from "@/components/admin/finance/cash-planning";
import { CashSettings } from "@/components/admin/finance/cash-settings";
import { CashImport, CashStatements } from "@/components/admin/finance/cash-statements";
import { CashEmpty, monthLabel, monthShort, type SaveCash } from "@/components/admin/finance/cash-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createCashFlow } from "@/lib/finance/cash-flow";
import { addMonths, todayInSaoPaulo, type CashData } from "@/lib/finance/model";
import { loadCashData, updateCashData } from "@/lib/finance/storage";

type CashTab = "overview" | "daily" | "statements" | "planning" | "settings";

function CashMonth({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(month.slice(0, 4));
  const validYear = /^\d{4}$/.test(year) && year >= "1900" && year <= "2199";

  return (
    <div role="group" aria-label="Mês do caixa" className="flex shrink-0 items-center gap-1.5">
      <Button type="button" size="icon" variant="outline" aria-label="Mês anterior" disabled={month <= "1900-01"}
        onClick={() => onChange(addMonths(`${month}-01`, -1).slice(0, 7))}><ChevronLeft aria-hidden /></Button>
      <Popover open={open} onOpenChange={(value) => {
        if (value) setYear(month.slice(0, 4));
        setOpen(value);
      }}>
        <PopoverPrimitive.Trigger render={<Button type="button" variant="outline" className="justify-between tabular-nums" />}
          aria-label={`Mês de referência, ${monthLabel(month)}`}>
          <span className="first-letter:uppercase">{monthLabel(month)}</span>
          <CalendarDays aria-hidden />
        </PopoverPrimitive.Trigger>
        <PopoverContent side="bottom" align="end" aria-label="Selecionar mês" className="grid w-64 gap-2 border border-border bg-muted shadow-none ring-0">
          <Input type="number" min={1900} max={2199} step={1} aria-label="Ano" value={year}
            onChange={(event) => setYear(event.target.value)} />
          <div className="grid grid-cols-4 gap-1">
            {Array.from({ length: 12 }, (_, index) => {
              const key = `${validYear ? year : "2000"}-${String(index + 1).padStart(2, "0")}`;
              return (
                <Button key={index} type="button" variant={month === key ? "outline" : "ghost"} size="sm"
                  aria-label={monthLabel(key)} aria-pressed={month === key} disabled={!validYear}
                  onClick={() => { onChange(key); setOpen(false); }}>{monthShort(key)}</Button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
      <Button type="button" size="icon" variant="outline" aria-label="Próximo mês" disabled={month >= "2199-12"}
        onClick={() => onChange(addMonths(`${month}-01`, 1).slice(0, 7))}><ChevronRight aria-hidden /></Button>
    </div>
  );
}

export function CashWorkspace({ scope }: { scope: string }) {
  const [data, setData] = useState<CashData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<CashTab>("overview");
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadCashData(scope).then((data) => {
      if (active) setData(data);
    }, () => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [scope, attempt]);

  const save: SaveCash = async (update, message, onError) => {
    if (pending.current) return false;
    pending.current = true;
    setSaving(true);
    setNotice(null);
    try {
      setData(await updateCashData(scope, update));
      setNotice(message);
      return true;
    } catch (error) {
      const message = error instanceof ZodError
        ? "O caixa excede os limites de armazenamento do módulo ou contém dados inválidos."
        : error instanceof Error && !(error instanceof DOMException)
          ? error.message
          : "Não foi possível gravar no navegador. Confira o espaço disponível e tente novamente.";
      onError(message);
      return false;
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  const today = todayInSaoPaulo();
  const flow = data ? createCashFlow(data, today) : null;
  const month = selectedMonth ?? flow?.referenceDate?.slice(0, 7) ?? today.slice(0, 7);
  const hasCash = Boolean(data && (data.statements.length || data.plans.length || data.settings.balance));

  return (
    <div className="grid min-w-0 gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-ui-page">Caixa da DSC</h1>
          <p className="mt-1 text-sm text-muted-foreground">Movimentações bancárias, saldo e compromissos previstos.</p>
        </div>
        {data && <CashImport data={data} today={today} saving={saving} save={save} onImported={setSelectedMonth} />}
      </header>
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {data && flow ? (
        <Tabs value={tab} onValueChange={(value) => setTab(value as CashTab)} className="min-w-0 gap-5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="max-w-full overflow-x-auto px-1 py-1 -mx-1">
              <TabsList variant="selector" aria-label="Áreas do caixa" className="h-auto! flex-wrap justify-start gap-x-3 gap-y-1 sm:h-8! sm:flex-nowrap sm:gap-x-8">
                <TabsTrigger value="overview">Visão geral</TabsTrigger>
                <TabsTrigger value="daily">Fluxo diário</TabsTrigger>
                <TabsTrigger value="statements">Extratos</TabsTrigger>
                <TabsTrigger value="planning">Planejamento</TabsTrigger>
                <TabsTrigger value="settings">Ajustes</TabsTrigger>
              </TabsList>
            </div>
            {(tab === "overview" || tab === "daily" || tab === "statements") && <CashMonth month={month} onChange={setSelectedMonth} />}
          </div>
          <TabsContent value="overview">
            {hasCash ? (
              <CashOverview data={data} flow={flow} month={month} today={today} onMonth={setSelectedMonth} onTab={setTab} />
            ) : (
              <div className="grid min-h-72 content-center justify-items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
                <Wallet className="size-6 text-muted-foreground" aria-hidden />
                <h2 className="font-heading text-ui-title">Importe o primeiro extrato</h2>
                <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                  Use o CSV do banco para montar o fluxo realizado. Depois, informe em Ajustes o saldo de fechamento conferido no banco.
                </p>
              </div>
            )}
          </TabsContent>
          <TabsContent value="daily"><CashDaily key={month} flow={flow} month={month} /></TabsContent>
          <TabsContent value="statements"><CashStatements key={month} data={data} flow={flow} month={month} saving={saving} save={save} /></TabsContent>
          <TabsContent value="planning"><CashPlanning data={data} flow={flow} today={today} saving={saving} save={save} /></TabsContent>
          <TabsContent value="settings"><CashSettings data={data} flow={flow} today={today} saving={saving} save={save} /></TabsContent>
        </Tabs>
      ) : loadError ? (
        <CashEmpty title="Não foi possível abrir o caixa neste navegador"
          action={<Button variant="outline" onClick={() => { setLoadError(false); setAttempt(attempt + 1); }}>Tentar novamente</Button>}>
          Confira se o armazenamento deste site está disponível no navegador.
        </CashEmpty>
      ) : (
        <div aria-busy="true" aria-label="Carregando caixa" className="grid gap-4">
          <Skeleton className="h-8 w-full max-w-md" /><Skeleton className="h-64 w-full rounded-xl" />
        </div>
      )}
    </div>
  );
}
