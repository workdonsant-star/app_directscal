"use client";

import Image from "next/image";
import { useRef, useState, useSyncExternalStore } from "react";
import { Check, LockKeyhole, Plus, RotateCcw } from "lucide-react";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { Button } from "@/components/ui/button";
import { demoUser } from "@/lib/data/demo/demo-workspaces";
import { getDemoState, useDemo } from "./demo-store";

const examples = [
  {
    title: "Tom de voz",
    text: "Use o primeiro nome da pessoa. Seja cordial e vá direto ao assunto.",
  },
  {
    title: "Acompanhamento de entregas",
    text: "Cite a oferta e o prazo combinado. Se houver atraso, pergunte o que falta e como podemos ajudar.",
  },
  {
    title: "Dúvidas sobre processos",
    text: "Comece pela próxima ação. Explique os passos em ordem e indique o procedimento de referência.",
  },
];

// A demo tem uma empresa fictícia. A orientação é independente do catálogo e das rotinas.
const key = "symbach:agents:demo:personalization";

function readInstructions() {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return undefined;
  }
}

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener("symbach:agents", notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener("symbach:agents", notify);
  };
}

export function DemoAgentPersonalization() {
  const { state, persistent } = useDemo();
  const company = state.profile?.companyDetails.socialName ?? state.profile?.companyDetails.officialName ?? demoUser.company;
  return (
    <AppPage>
      <AppPageHeader
        variant="cover"
        title="Agentes"
        description={!state.previewPersonId && persistent && (
          <p>Defina como o Symbach se comunica com a equipe da <strong className="font-medium text-foreground">{company}</strong>.</p>
        )}
      />
      {state.previewPersonId ? (
        <p>Área restrita ao dono da empresa. Saia da prévia para continuar.</p>
      ) : !persistent ? (
        <div role="alert" className="mt-6 space-y-3 text-sm">
          <p>Não foi possível acessar a empresa da demo neste navegador.</p>
          <Button variant="secondary" onClick={() => window.location.reload()}>Tentar novamente</Button>
        </div>
      ) : (
        <InstructionsEditor />
      )}
    </AppPage>
  );
}

function InstructionsEditor() {
  const current = useSyncExternalStore(subscribe, readInstructions, () => null);
  const [draft, setDraft] = useState<{ base: string; text: string } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const text = draft?.text ?? current ?? "";
  const ready = typeof current === "string";
  const conflict = ready && !!draft && current !== draft.base;
  const dirty = !!draft && text.trim() !== draft.base;
  const canSave = ready && dirty && !saving && !conflict;

  function status() {
    if (current === null) return "Carregando orientações…";
    if (!ready || conflict || failed || saving) return null;
    if (dirty) return text.trim() ? "Alterações não salvas" : "Ao salvar, o padrão da DirectScal será restaurado.";
    if (saved !== current) return current ? "Orientações personalizadas" : "Padrão da DirectScal";
    return <><Check className="size-4" aria-hidden />{current ? "Orientações salvas" : "Padrão restaurado"}</>;
  }

  function edit(value: string) {
    if (!ready || saving) return;
    setDraft(value === current ? null : { base: draft?.base ?? current, text: value });
    setFailed(false);
    setSaved(null);
  }

  function append(example: string) {
    const next = [text.trimEnd(), example].filter(Boolean).join("\n\n");
    edit(next);
    field.current?.focus();
    requestAnimationFrame(() => field.current?.setSelectionRange(next.length, next.length));
  }

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setFailed(false);
    const commit = () => {
      if (getDemoState().previewPersonId) return;
      if (readInstructions() !== current) {
        window.dispatchEvent(new Event("symbach:agents"));
        return;
      }
      const value = text.trim();
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      window.dispatchEvent(new Event("symbach:agents"));
      setDraft(null);
      setSaved(value);
    };
    try {
      if (navigator.locks) await navigator.locks.request(key, commit);
      else commit();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rule-fade-t mt-4 grid min-w-0 gap-y-8 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,33%)] xl:pt-8">
      <section aria-labelledby="personalization-title" className="min-w-0 lg:pr-8 xl:pr-12">
        <h2 id="personalization-title" className="text-ui-section">
          <label htmlFor="instructions">Hiperpersonalização</label>
        </h2>
        <p id="instructions-help" className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Descreva o tom de voz, as palavras que o time usa e como abordar cada situação.
        </p>
        <form className="mt-5" onSubmit={event => { event.preventDefault(); void save(); }}>
          <div className="rounded-lg border bg-surface-field transition-colors focus-within:border-foreground/60">
            <textarea
              ref={field}
              id="instructions"
              aria-describedby="instructions-help instructions-privacy"
              rows={9}
              className="block min-h-48 w-full resize-y rounded-lg border-0 bg-transparent px-4 pt-4 pb-2 text-base leading-6 outline-none placeholder:text-muted-foreground md:text-sm"
              placeholder="Escreva suas orientações ou adicione um dos exemplos para começar."
              value={text}
              disabled={!ready}
              readOnly={saving}
              onChange={event => edit(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void save();
                }
              }}
            />
            <p id="instructions-privacy" className="flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground">
              <LockKeyhole className="size-3.5 shrink-0" aria-hidden />
              Evite incluir senhas ou dados confidenciais.
            </p>
          </div>
          {current === undefined && (
            <div role="alert" className="mt-4 space-y-2 text-sm">
              <p>Não foi possível ler as orientações neste navegador.</p>
              <Button type="button" variant="secondary" onClick={() => window.dispatchEvent(new Event("symbach:agents"))}>
                Tentar novamente
              </Button>
            </div>
          )}
          {conflict && (
            <div role="alert" className="mt-4 space-y-3 text-sm">
              <p>Outra aba alterou as orientações. Confira a versão salva antes de continuar.</p>
              <blockquote className="max-h-40 overflow-y-auto border-l-2 pl-3 whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
                {current || "Padrão da DirectScal"}
              </blockquote>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={() => setDraft({ base: current, text })}>Manter meu texto</Button>
                <Button type="button" variant="ghost" onClick={() => edit(current)}>Usar versão salva</Button>
              </div>
            </div>
          )}
          {failed && <p role="alert" className="mt-4 text-sm text-destructive">Não foi possível salvar. Seu texto foi mantido. Tente novamente.</p>}
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <p role="status" className="mr-auto flex min-h-5 basis-full items-center gap-1.5 text-sm text-muted-foreground sm:basis-auto lg:max-xl:basis-full">
              {status()}
            </p>
            {current && !draft && (
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground max-sm:h-10" onClick={() => {
                edit("");
                field.current?.focus();
              }}>
                <RotateCcw aria-hidden /> Restaurar padrão
              </Button>
            )}
            {draft && ready && !conflict && (
              <Button type="button" disabled={saving} variant="ghost" className="max-sm:h-10" onClick={() => edit(current)}>Descartar</Button>
            )}
            <Button type="submit" className="max-sm:h-10 max-sm:grow" disabled={!canSave}>
              {saving ? "Salvando…" : "Salvar alterações"}
            </Button>
          </div>
        </form>
        <div className="rule-fade-t mt-6 flex items-start gap-3 pt-5 text-sm leading-relaxed text-muted-foreground">
          <Image src="/directscal/mark.svg" alt="" width={20} height={12} unoptimized className="mt-1.5 shrink-0" />
          <div>
            <p>A DirectScal define os dias, os horários e a frequência dos contatos.</p>
            <p className="mt-1 text-xs">Na demo, as orientações ficam salvas apenas neste navegador.</p>
          </div>
        </div>
      </section>
      <aside aria-labelledby="examples-title" className="min-w-0 border-t pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8 xl:pl-10">
        <h2 id="examples-title" className="text-ui-section">Exemplos de orientação</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Adicione ao texto e adapte à sua empresa.</p>
        <ul className="mt-1">
          {examples.map((example, index) => {
            const added = text.includes(example.text);
            return (
              <li key={example.title} className="not-first:rule-fade-t py-2">
                <button
                  type="button"
                  aria-label={(added ? "Exemplo adicionado — " : "Adicionar exemplo — ") + example.title}
                  aria-describedby={`example-${index}`}
                  disabled={!ready || saving || added}
                  onClick={() => append(example.text)}
                  className="group -mx-3 block w-[calc(100%+1.5rem)] rounded-lg px-3 py-3 text-left text-sm transition-colors outline-none enabled:hover:bg-surface-field focus-visible:ring-2 focus-visible:ring-control-focus"
                >
                  <span className="flex items-center justify-between gap-2 font-semibold">
                    {example.title}
                    {added ? <Check aria-hidden className="size-4 shrink-0" /> : <Plus aria-hidden className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />}
                  </span>
                  <span id={`example-${index}`} className="mt-1.5 block leading-relaxed text-muted-foreground">{example.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}
