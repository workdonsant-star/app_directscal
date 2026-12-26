"use client";
import { useAppRuntime } from "@/components/app-runtime";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RoutineChoice } from "./routine-editor";
import {
  policyReceiptSchema,
  routineContactPolicyInputSchema,
  type RoutineContactPolicy,
} from "@/lib/contracts/routine-contacts";

const zones = [
  { value: "America/Sao_Paulo", label: "São Paulo / Brasília" },
  { value: "America/Manaus", label: "Manaus" },
  { value: "America/Rio_Branco", label: "Rio Branco" },
  { value: "America/Fortaleza", label: "Fortaleza" },
];
const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta"];
export function RoutineContactPolicyForm({
  companyId,
  sectors,
  initial,
  onSaved,
  onPending,
  onStale,
  readPolicy,
}: {
  companyId: string;
  sectors: { id: string; name: string }[];
  initial: RoutineContactPolicy | null;
  readPolicy: () => Promise<RoutineContactPolicy | null>;
  onStale: () => void;
  onSaved: (policy: RoutineContactPolicy | null, confirmed: boolean) => void;
  onPending: (pending: boolean) => void;
}) {
  const runtime = useAppRuntime();
  const [attempt] = useState(() => crypto.randomUUID());
  const [enabled, setEnabled] = useState(initial?.enabled ?? false);
  const [selected, setSelected] = useState(
    initial?.sectorIds.filter((id) => sectors.some((sector) => sector.id === id)) ?? [],
  );
  const [weekdays, setWeekdays] = useState(initial?.weekdays ?? [1, 2, 3, 4, 5]);
  const [start, setStart] = useState(String(initial?.startHour ?? 9));
  const [end, setEnd] = useState(String(initial?.endHour ?? 17));
  const [zone, setZone] = useState<string>(initial?.timeZone ?? "America/Sao_Paulo");
  const [companyLimit, setCompanyLimit] = useState(String(initial?.maxCompanyPerDay ?? 10));
  const [personLimit, setPersonLimit] = useState(String(initial?.maxPersonPerDay ?? 1));
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [confirmedRevision, setConfirmedRevision] = useState<number | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    if (needsCheck) {
      setPending(true);
      onPending(true);
      try {
        const latest = await readPolicy();
        if (confirmedRevision !== null && (!latest || latest.revision < confirmedRevision ||
            (latest.revision === confirmedRevision && latest.id !== attempt))) {
          throw new Error("Revisão ainda indisponível.");
        }
        onSaved(latest, latest?.id === attempt);
      } catch {
        setError("Não foi possível conferir a configuração. Tente novamente.");
      } finally {
        setPending(false);
        onPending(false);
      }
      return;
    }
    const parsed = routineContactPolicyInputSchema.safeParse({
      id: attempt,
      expectedRevision: initial?.revision ?? 0,
      enabled,
      sectorIds: selected,
      weekdays,
      startHour: Number(start),
      endHour: Number(end),
      timeZone: zone,
      maxCompanyPerDay: Number(companyLimit),
      maxPersonPerDay: Number(personLimit),
      reason,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(
        issue?.code === "custom"
          ? issue.message
          : !weekdays.length
            ? "Selecione ao menos um dia de contato."
            : "Revise os limites e o motivo do acompanhamento.",
      );
      return;
    }
    setPending(true);
    onPending(true);
    let committed = false;
    try {
      const endpoint = `/api/admin/companies/${companyId}/routine-contact-policy`;
      const response = await runtime.request(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status !== 400) {
          setNeedsCheck(true);
          onStale();
        }
        setError(body.message ?? "Não foi possível salvar a configuração.");
        return;
      }
      const { revision } = policyReceiptSchema.parse(body);
      if (revision !== parsed.data.expectedRevision + 1) throw new Error();
      committed = true;
      setConfirmedRevision(revision);
      const current = await readPolicy();
      if (
        !current ||
        current.revision < revision ||
        (current.revision === revision && current.id !== attempt)
      )
        throw new Error();
      onSaved(current, current.id === attempt);
    } catch {
      setNeedsCheck(true);
      onStale();
      setError(
        committed
          ? "A configuração foi gravada. Confira a revisão atual antes de editar."
          : "Não foi possível confirmar a gravação. Confira a revisão antes de editar.",
      );
    } finally {
      setPending(false);
      onPending(false);
    }
  }
  const hours = (first: number, last: number) =>
    Array.from({ length: last - first + 1 }, (_, i) => ({
      value: String(first + i),
      label: `${String(first + i).padStart(2, "0")}:00`,
    }));
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <fieldset
        disabled={pending || needsCheck}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-6"
      >
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span>
            <span className="block font-medium">Autorizar contatos no Slack</span>
            <span className="text-muted-foreground">
              O agente pode contatar somente os responsáveis das rotinas nos setores selecionados, dentro
              desta janela. Inclui um único lembrete por ciclo após 24 horas sem retorno, sujeito aos mesmos
              limites. Após 48 horas, o silêncio aparece na fila da operação, sem novas cobranças automáticas.
            </span>
          </span>
        </label>
        {initial?.sectorIds.some((id) => !sectors.some((sector) => sector.id === id)) && (
          <p className="text-sm text-muted-foreground">
            Setores que deixaram de estar ativos foram retirados da nova seleção. A configuração anterior
            permanece no histórico.
          </p>
        )}
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium">Público do acompanhamento</legend>
          {sectors.length ? (
            sectors.map((sector) => (
              <label key={sector.id} className="flex items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(sector.id)}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked
                        ? [...current, sector.id]
                        : current.filter((id) => id !== sector.id),
                    )
                  }
                  className="size-4 accent-primary"
                />
                {sector.name}
              </label>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              Cadastre um setor ativo antes de autorizar contatos.
            </p>
          )}
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Dias de contato</legend>
          <div className="flex flex-wrap gap-2">
            {days.map((day, i) => (
              <Button
                key={day}
                type="button"
                size="sm"
                variant={weekdays.includes(i + 1) ? "secondary" : "outline"}
                aria-pressed={weekdays.includes(i + 1)}
                onClick={() =>
                  setWeekdays((current) =>
                    current.includes(i + 1)
                      ? current.filter((value) => value !== i + 1)
                      : [...current, i + 1],
                  )
                }
              >
                {day}
              </Button>
            ))}
          </div>
        </fieldset>
        <RoutineChoice label="Fuso dos contatos" value={zone} items={zones} onChange={setZone} />
        <div className="grid grid-cols-2 gap-4">
          <RoutineChoice label="Início da janela" value={start} items={hours(6, 21)} onChange={setStart} />
          <RoutineChoice label="Fim da janela" value={end} items={hours(7, 22)} onChange={setEnd} />
        </div>
        <p className="text-sm text-muted-foreground">
          O fim da janela não inclui novos envios. Os ciclos seguem o acordo da rotina; esta janela define
          quando o agente pode entrar em contato.
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label htmlFor="contact-company-limit" className="text-sm font-medium">
              Limite diário da empresa
            </label>
            <Input
              id="contact-company-limit"
              type="number"
              min={1}
              max={50}
              value={companyLimit}
              onChange={(event) => setCompanyLimit(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="contact-person-limit" className="text-sm font-medium">
              Limite diário por pessoa
            </label>
            <Input
              id="contact-person-limit"
              type="number"
              min={1}
              max={5}
              value={personLimit}
              onChange={(event) => setPersonLimit(event.target.value)}
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <label htmlFor="contact-policy-reason" className="text-sm font-medium">
            Motivo e acordo de contato
          </label>
          <textarea
            id="contact-policy-reason"
            rows={3}
            maxLength={2000}
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="w-full resize-y rounded-md border border-transparent bg-input px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        {initial && (
          <p className="text-xs text-muted-foreground tabular-nums">
            Revisão atual: {initial.revision}. Alterações preservam as configurações e os contatos anteriores.
          </p>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="px-6 pb-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="shrink-0 border-t px-6 py-4">
        <Button type="submit" disabled={pending}>
          {needsCheck
            ? pending
              ? "Conferindo…"
              : "Conferir configuração"
            : pending
              ? "Salvando…"
              : "Salvar configuração"}
        </Button>
      </div>
    </form>
  );
}
