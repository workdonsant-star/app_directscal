"use client";

import { workNaming, type PipelineWorkspace } from "@/lib/contracts/work-pipelines";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, Hash, Plus, Trash2, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import {
  available, evaluateName, withNamingDefaults, fieldBlock, fields, literal, numeric, objects,
  ruleSchema, rulesSchema, type Block, type Field, type Rule, type Rules, type Target, type Values,
} from "@/lib/contracts/nomenclature";

const visibleTargets = ["vsl", "creative"] as const;
const selectStyle = "h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring";
const columnsClass = "grid-cols-1 items-center gap-x-5 gap-y-2 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,28%)]";
const samples: Values = {
  offerCode: "ATL", productCode: "ESS", product: "Essencial", custom: "Campanha de dezembro",
  offer: "Atlas Essencial", owner: "Camila Rocha", parent: "Produção de dezembro", batch: "1", ad: "1", hook: "2",
};

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
}

export function LocalNomenclature({ storageKey }: { storageKey: string }) {
  const [published, setPublished] = useState<PipelineWorkspace["naming"]>();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const queue = useRef<Rules>({});
  const writing = useRef(false);
  useEffect(() => {
    let active = true;
    fetch("/api/operations/pipelines", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error();
      const data = workNaming.parse((await response.json()).naming);
      if (active) setPublished(data);
    }).catch(() => { if (active) setMessage("Não foi possível consultar as regras da empresa."); });
    return () => { active = false; };
  }, []);
  const raw = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(storageKey) ?? "{}"; }
    catch { return null; }
  }, () => "{}");
  let rules: Rules;
  try {
    rules = rulesSchema.parse(JSON.parse(raw ?? "null"));
  } catch {
    return <p role="alert">Não foi possível ler as regras deste navegador.</p>;
  }
  if (!published) return <p role="status">{message || "Consultando regras da empresa…"}</p>;
  const drafts: Rules = {};
  const confirmed = withNamingDefaults(published.rules);
  const display = { ...confirmed };
  for (const target of visibleTargets) {
    const rule = rules[target];
    if (rule && JSON.stringify(rule) !== JSON.stringify(confirmed[target])) {
      drafts[target] = rule;
      display[target] = { ...rule, active: confirmed[target].active };
    }
  }
  function store(draft: Rules) {
    const value = JSON.stringify(draft);
    localStorage.setItem(storageKey, value);
    window.dispatchEvent(new StorageEvent("storage", { key: storageKey, newValue: value }));
  }
  function localRules() {
    return rulesSchema.parse(JSON.parse(localStorage.getItem(storageKey) ?? "{}"));
  }
  async function publish(changes: Rules) {
    if (!published) return;
    Object.assign(queue.current, changes);
    if (writing.current) return;
    writing.current = true;
    setPending(true);
    setMessage("");
    let current = published;
    try {
      while (Object.keys(queue.current).length) {
        const sending = queue.current;
        queue.current = {};
        const next = { ...current.rules, ...sending };
        const response = await fetch("/api/operations/names", { method: "PUT",
          headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: current.version, rules: next }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        current = workNaming.parse({ version: data.version, rules: next });
        setPublished(current);
        const remaining = localRules();
        for (const rule of Object.values(sending)) {
          if (JSON.stringify(remaining[rule.target]) === JSON.stringify(rule)) delete remaining[rule.target];
        }
        store(remaining);
      }
      setMessage("Regras aplicadas às novas criações.");
    } catch (error) {
      queue.current = {};
      setMessage(error instanceof Error && !(error instanceof TypeError) ? error.message : "Falha ao aplicar as regras.");
    } finally {
      writing.current = false;
      setPending(false);
    }
  }
  return <>
    <p className="text-sm text-muted-foreground">As chaves mostram as regras em uso na empresa. Ativar uma regra ou editar uma regra ativa atualiza as próximas criações.</p>
    <NomenclatureEditor rules={display} pending={pending} onSave={rule => {
      setMessage("");
      store({ ...localRules(), [rule.target]: rule });
      if (rule.active || confirmed[rule.target]?.active) void publish({ [rule.target]: rule });
    }} />
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-sm text-muted-foreground">Versão da empresa · {published.version}</span>
      {pending ? <span role="status">Aplicando regras…</span> : Object.keys(drafts).length > 0 && <>
        <span className="text-sm">Rascunhos locais · {Object.values(drafts).map(rule =>
          objects[rule.target] + (rule.active ? " (ativar)" : " (desativar)")).join(", ")}</span>
        <Button variant="outline" onClick={() => void publish(drafts)}>Aplicar regras à empresa</Button>
      </>}
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
  </>;
}

export function NomenclatureEditor({ rules, onSave, pending = false }: {
  rules: Rules; onSave: (rule: Rule) => void; demo?: boolean; pending?: boolean;
}) {
  const [drafts, setDrafts] = useState<Partial<Record<Target, Rule>>>({});
  const effective = withNamingDefaults(rules);
  const sections = visibleTargets.map(target => {
    const saved = effective[target];
    const rule = drafts[target] ?? saved;
    return { target, saved, rule, result: evaluateName(rule, samples) };
  });

  return (
    <div className="divide-y border-b">
      <div className={columnsClass + " hidden pb-3 text-sm font-medium text-muted-foreground lg:grid"}>
        <span>Compositor de lógica</span>
        <span>Nomes prontos</span>
      </div>
      {sections.map(({ target, saved, rule, result }) => (
        <RuleSection pending={pending} key={target} saved={saved} rule={rule} result={result}
          onDraftChange={next => setDrafts(current => ({ ...current, [target]: next }))}
          onSave={onSave} />
      ))}

    </div>
  );
}

function RuleSection({ pending, saved, rule, result, onDraftChange, onSave }: {
  pending: boolean;
  saved: Rule;
  rule: Rule;
  result: ReturnType<typeof evaluateName>;
  onDraftChange: (rule?: Rule) => void;
  onSave: (rule: Rule) => void;
}) {
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<number>();
  const { target, blocks } = rule;
  const label = objects[target];

  function persist(next: Rule) {
    try {
      onSave(next);
      setMessage("");
      return true;
    } catch {
      setMessage("Falha ao salvar neste navegador.");
      return false;
    }
  }

  function edit(patch: Partial<Rule>) {
    const next = { ...rule, active: saved.active, ...patch };
    if (!ruleSchema.safeParse(next).success) {
      onDraftChange(next);
      setMessage("Complete a composição para salvar.");
      return;
    }
    onDraftChange(persist(next) ? undefined : next);
  }

  function changeActive(active: boolean) {
    if (ruleSchema.safeParse(rule).success) {
      edit({ active });
      return;
    }
    if (active) {
      setMessage("Complete a composição antes de ativar.");
      return;
    }
    if (persist({ ...saved, active: false })) {
      onDraftChange({ ...rule, active: false });
      setMessage("Complete a composição para salvar.");
    }
  }
  function replace(index: number, block: Block) {
    edit({ blocks: blocks.map((item, i) => i === index ? block : item) });
  }
  function move(index: number, offset: number) {
    const next = [...blocks];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    edit({ blocks: next });
    setEditing(index + offset);
  }
  function add(block: Block) {
    edit({ blocks: [...blocks, block] });
    setAdding(false);
    if (block.kind === "literal") setEditing(blocks.length);
  }
  return <section aria-label={label} className="space-y-2.5 py-4 first:pt-0">
    <div className="relative flex min-h-7 flex-wrap items-center gap-3 pr-14">
      <h2 className="font-heading text-base font-semibold">{label}</h2>
      <Switch disabled={pending} className="absolute top-1 right-0" aria-label={`Ativar regra de ${label}`} checked={saved.active} onCheckedChange={changeActive} />
    </div>
    <div className={columnsClass + " grid"}>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {blocks.map((block, index) => (
          <Popover key={index} open={editing === index} onOpenChange={open => setEditing(open ? index : undefined)}>
            <PopoverPrimitive.Trigger render={<Button variant={block.kind === "literal" ? "ghost" : "outline"}
              className="max-w-full gap-1.5 px-2.5" aria-label={`Bloco ${index + 1} · ${block.kind === "field" ? fields[block.field] : "Texto fixo"}`} />}>
              {block.kind === "literal" ?
                <span className="max-w-48 truncate whitespace-pre font-mono">{block.text.trim() ? block.text : block.text ? "Espaço" : "Texto fixo"}</span> :
                <>{numeric(block.field) ? <Hash className="size-3.5" /> : <Type className="size-3.5" />}{fields[block.field]}<ChevronDown className="size-3" /></>}
            </PopoverPrimitive.Trigger>
            <PopoverContent side="bottom" className="w-64 space-y-3">
              <select aria-label="Campo do bloco" className={selectStyle + " w-full"}
                value={block.kind === "literal" ? "literal" : block.field}
                onChange={event => replace(index, event.target.value === "literal" ? literal(" - ") : fieldBlock(event.target.value as Field))}>
                {available[target].map(field => <option key={field} value={field}>{fields[field]}</option>)}
                <option value="literal">Texto fixo</option>
              </select>
              {block.kind === "literal" ?
                <Input aria-label="Texto fixo" maxLength={60} value={block.text} placeholder="Prefixo ou separador"
                  onChange={event => replace(index, literal(event.target.value))} /> :
                numeric(block.field) ?
                  <select className={selectStyle + " w-full"} aria-label="Dígitos" value={block.width}
                    onChange={event => replace(index, { ...block, width: Number(event.target.value) })}>
                    {[1,2,3,4,5,6].map(width => <option key={width} value={width}>{"1".padStart(width, "0")}</option>)}
                  </select> :
                  <select className={selectStyle + " w-full"} aria-label="Formato" value={block.format}
                    onChange={event => replace(index, { ...block, format: event.target.value as typeof block.format })}>
                    <option value="original">Original</option><option value="upper">Maiúsculas</option><option value="lower">Minúsculas</option>
                  </select>}
              <div className="flex gap-1">
                <Button variant="ghost" size="icon-sm" aria-label="Mover para a esquerda" disabled={!index} onClick={() => move(index,-1)}><ArrowLeft /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Mover para a direita" disabled={index === blocks.length - 1} onClick={() => move(index,1)}><ArrowRight /></Button>
                <Button variant="ghost" size="sm" className="ml-auto" onClick={() => {
                  edit({ blocks: blocks.filter((_, i) => i !== index) });
                  setEditing(undefined);
                }}><Trash2 />Excluir</Button>
              </div>
            </PopoverContent>
          </Popover>
        ))}
        <Popover open={adding} onOpenChange={setAdding}>
          <PopoverPrimitive.Trigger render={<Button variant="ghost" disabled={blocks.length >= 24} className="border-dashed border-input text-muted-foreground" />}>
            <Plus />Adicionar bloco
          </PopoverPrimitive.Trigger>
          <PopoverContent side="bottom" className="max-h-[min(24rem,65vh)] w-56 overflow-auto p-1">
            {available[target].map(field => <Button key={field} variant="ghost" className="w-full justify-start" onClick={() => add(fieldBlock(field))}>
              {numeric(field) ? <Hash /> : <Type />}{fields[field]}
            </Button>)}
            <Button variant="ghost" className="w-full justify-start" onClick={() => add(literal(" - "))}><Plus />Texto fixo ou separador</Button>
          </PopoverContent>
        </Popover>
      </div>
      <div className="min-w-0">
        <span className="mb-1 block text-xs text-muted-foreground lg:hidden">Nome pronto</span>
        <output aria-label={`Prévia de ${label}`} className="min-w-0 [overflow-wrap:anywhere] font-mono text-xs">{"name" in result ? result.name : result.error}</output>
      </div>
    </div>
    {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
  </section>;
}
