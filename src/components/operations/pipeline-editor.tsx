import { Definitions, missingTaskFields, withTaskFields } from "./properties";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PipelineCommand } from "@/lib/contracts/work-pipelines";
import { Choice, Panel, options, type Person, type Pipeline } from "./controls";

import { insertStage } from "./stage-controls";
import { initialStages } from "./stages";

export function PipelineEditor({ pipelines, board, initialTitle, people, save, busy, close, error }: {
  pipelines: Pipeline[]; initialTitle?: string; board?: Pipeline; people: Person[]; save: (command: PipelineCommand) => void;
  busy: boolean; close: () => void; error: string;
}) {
  const [editingMode, setEditingMode] = useState(board?.editingMode ?? "batch");
  const [sharing, setSharing] = useState(board?.sharing ?? {});
  const [properties, setProperties] = useState(() => board?.properties ?? withTaskFields());
  const missingCount = missingTaskFields(properties).length;
  const fits = properties.length + missingCount <= 30;
  const [title, setTitle] = useState(board?.title ?? initialTitle ?? "");
  const [stages, setStages] = useState(() => board?.stages ?? initialStages(initialTitle));
  const [participants, setParticipants] = useState<Pipeline["participants"]>(board?.participants ?? {});
  const copy = title.trim().toLowerCase() === "copywriting";
  function shift(index: number, delta: number) {
    const next = [...stages];
    next.splice(index + delta, 0, ...next.splice(index, 1));
    setStages(next);
  }
  return <Panel title={board ? "Configurações da esteira" : "Nova esteira"} close={close} busy={busy}>
    <form className="space-y-6" onSubmit={event => {
      event.preventDefault();
      const grants = Object.fromEntries(properties.flatMap(field=>
        sharing[field.id]?.length ? [[field.id,sharing[field.id]]] : []));
      const data = { title, stages, participants, properties:properties.map(f=>({
        ...f,colors:f.colors?.filter(c=>f.options.some(o=>o.trim()===c.option)),
      })), ...(board ? {sharing:grants} : {}), ...(copy ? { editingMode } : {}) };
      save(board ? { ...data, action: "update", id: board.id, version: board.version } : { ...data, action: "create" });
    }}>
      <label className="grid gap-2">Nome da esteira<Input required maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>
      {copy && <fieldset className="space-y-2.5">
        <legend className="font-medium">Envio para edição em Vídeo</legend>
        {([
          ["batch", "Mover a tarefa inteira", "Ao concluir a tarefa, todos os criativos seguem juntos em um único cartão."],
          ["individual", "Mover os criativos individualmente", "Cada criativo concluído vira um cartão. Concluir a tarefa envia os restantes."],
        ] as const).map(([mode, label, hint]) => (
          <label key={mode} className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input type="radio" name="editingMode" aria-label={label} checked={editingMode === mode}
              onChange={() => setEditingMode(mode)} className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span>{label}<span className="mt-0.5 block text-muted-foreground">{hint}</span></span>
          </label>
        ))}
      </fieldset>}
      <fieldset className="space-y-2">
        <legend className="mb-2 font-medium">Etapas</legend>
        {stages.map((stage, index) => <div key={stage.id} className="flex items-center gap-1">
          <Input required maxLength={100} aria-label={`Etapa ${index + 1}`} value={stage.title}
            onChange={e => setStages(stages.map(s => s === stage ? { ...s, title: e.target.value } : s))} />
          <label className="mx-1 flex items-center gap-1 text-xs"><input type="checkbox" checked={!!stage.completed}
            onChange={e => setStages(stages.map(s => s === stage ? { ...s, completed: e.target.checked } : s))} />Conclusão</label>
          <Button type="button" size="icon-sm" variant="ghost" disabled={!index} aria-label={`Subir ${stage.title}`} onClick={() => shift(index, -1)}><ArrowUp /></Button>
          <Button type="button" size="icon-sm" variant="ghost" disabled={index === stages.length - 1} aria-label={`Descer ${stage.title}`} onClick={() => shift(index, 1)}><ArrowDown /></Button>
          <Button type="button" size="icon-sm" variant="ghost" disabled={stages.length === 1} aria-label={`Remover ${stage.title}`} onClick={() => setStages(stages.filter(s => s !== stage))}><X /></Button>
        </div>)}
        <Button type="button" variant="ghost" disabled={stages.length >= 100} onClick={() => setStages([...stages, { id: crypto.randomUUID(), title: "" }])}><Plus />Adicionar etapa</Button>
        {board?.retiredStages?.filter(old=>!stages.some(s=>s.id===old.id)).map(old=>
          <Button type="button" key={old.id} variant="ghost" disabled={stages.length>=100}
            onClick={()=>setStages(insertStage(stages,old))}>Restaurar {old.title}</Button>)}
      </fieldset>
      <Definitions fields={properties} change={setProperties}
        board={board} others={pipelines.filter(p=>p.id!==board?.id)} sharing={sharing} share={setSharing}/>
      {missingCount > 0 && <div>
        <Button type="button" size="sm" variant="ghost" disabled={busy || !fits}
          onClick={() => setProperties(withTaskFields(properties))}>
          <Plus />Completar propriedades padrão
        </Button>
        {!fits && <p className="text-xs text-muted-foreground">As propriedades restantes excedem o limite de 30.</p>}
      </div>}
      <fieldset><legend className="font-medium">Participantes</legend>
        <p className="mb-2 text-muted-foreground">Apenas contas do painel podem participar. O dono sempre tem acesso.</p>
        {people.filter(person => !person.owner).map(person => <div className="flex items-center justify-between gap-3 py-1" key={person.id}>
          {person.name}
          <Choice label={`Papel de ${person.name}`} value={participants[person.id] ?? "none"}
            items={options({ none: "Sem acesso", member: "Membro", leader: "Líder" })}
            change={role => {
              const next = { ...participants };
              if (role === "member" || role === "leader") next[person.id] = role;
              else delete next[person.id];
              setParticipants(next);
            }} />
        </div>)}
      </fieldset>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button type="submit" disabled={busy || !title.trim() || stages.some(stage => !stage.title.trim())}>Salvar esteira</Button>
    </form>
  </Panel>;
}
