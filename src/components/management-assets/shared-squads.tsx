"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { squadBoardSchema, squadSnapshot, type SquadBoardData as Board, type SquadSnapshot } from "@/lib/contracts/squads";
import { SquadBoard } from "./squad-board";

type Props = ComponentProps<typeof SquadBoard>;

export function SharedSquads({
  scope,
  storageKey,
  people,
  warning,
}: Pick<Props, "people" | "warning"> & { storageKey: string; scope: string }) {
  const [current, setCurrent] = useState<SquadSnapshot>();
  const [legacy, setLegacy] = useState<Board>();
  const [pending, setPending] = useState<Board>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const url = "/api/operations/squads";
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { headers: { "X-Squad-Scope": scope }, signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const snapshot = squadSnapshot.parse(await response.json());
        if (controller.signal.aborted) return;
        setCurrent(snapshot);
        if (!snapshot.revision) {
          try {
            const raw = localStorage.getItem(storageKey);
            if (raw) setLegacy(squadBoardSchema.parse(JSON.parse(raw)));
          } catch {
            setNotice("Não foi possível consultar a cópia local. Ela foi preservada.");
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Não foi possível abrir o quadro da empresa.");
      });
    return () => controller.abort();
  }, [scope, storageKey]);
  useEffect(() => {
    if (!pending) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);
  async function save(board: Board) {
    if (!current || saving) return;
    setSaving(true);
    setPending(board);
    setError("");
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-Squad-Scope": scope },
        body: JSON.stringify({ revision: current.revision, board }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.message || "Falha ao salvar.");
        return;
      }
      setCurrent(squadSnapshot.parse(result));
      setPending(undefined);
      setLegacy(undefined);
    } catch {
      setError("Não foi possível confirmar a gravação.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="relative w-full">
      {error && (
        <div
          role="alert"
          className="absolute top-16 left-1/2 z-30 grid w-80 -translate-x-1/2 gap-2 rounded-lg border bg-background p-4 text-sm"
        >
          {error}
          {pending && (
            <>
              <a
                className="underline"
                download="quadro-squads.json"
                href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(pending))}
              >
                Baixar cópia das alterações
              </a>
              <Button variant="outline" onClick={() => void save(pending)}>
                Tentar novamente
              </Button>
            </>
          )}
          <Button onClick={() => window.location.reload()}>Recarregar quadro da empresa</Button>
        </div>
      )}
      {legacy && !pending && (
        <div className="absolute top-16 left-1/2 z-20 grid w-80 -translate-x-1/2 gap-2 rounded-lg border bg-background p-4 text-sm">
          Há um quadro neste navegador. Deseja compartilhá-lo com os donos da empresa? A cópia local será
          preservada.
          <Button onClick={() => void save(legacy)}>Importar quadro local</Button>
          <Button variant="outline" onClick={() => setLegacy(undefined)}>
            Começar em branco
          </Button>
        </div>
      )}
      {current ? (
        <div inert={saving || !!error || !!legacy}>
          <SquadBoard
            people={people}
            board={pending ?? current.board}
            persistent
            onSave={save}
            warning={[
              saving
                ? "Salvando…"
                : pending
                  ? "Alterações pendentes"
                  : current.revision
                    ? "Salvo na empresa"
                    : "Quadro da empresa",
              notice,
              warning,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        </div>
      ) : (
        !error && <p role="status">Carregando quadro…</p>
      )}
    </div>
  );
}
