import type { WorkItem } from "@/lib/contracts/mappers";
import type { PipelineWorkspace } from "@/lib/contracts/work-pipelines";
import styles from "@/components/demo/demo-dr-task-dialog.module.css";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Copy, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Choice, nameOf, options, type Person, type Pipeline } from "./controls";

export type Field = Pipeline["properties"][number];
export const palette = {
  gray:["Cinza",styles.tagGray],blue:["Azul",styles.tagBlue],purple:["Roxo",styles.tagPurple],
  teal:["Verde",styles.tagTeal],orange:["Laranja",styles.tagOrange],red:["Vermelho",styles.tagRed],
};

export function optionColor(field: Field, option:string) {
  return field.colors?.find(c=>c.option===option)?.color ?? "gray";
}

export function OptionTag({field,option}:{field:Field;option:string}) {
  const color=optionColor(field,option);
  return <span data-color={color} title={field.title} className={cn(styles.tag,palette[color][1],"max-w-full shrink-0")}>
    <span className="truncate">{option}</span>
  </span>;
}

export const types = { tags: "Tags", person: "Pessoa", category: "Categoria", url: "URL", file:"Arquivo" };

export const normalize = (value:string) => value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu,"");

const taskDefaults: Omit<Field, "id">[] = [
  { title: "Canal", type: "tags", options: ["Meta Ads", "Google Ads", "Native Ads"] },
  { title: "Editor", type: "person", options: [] },
  { title: "Produto", type: "category", options: [] },
  { title: "País", type: "category", options: ["Brasil", "EUA", "França"] },
  { title: "Link Copy", type: "url", options: [] },
  { title: "Link Vídeo", type: "url", options: [] },
];

export function missingTaskFields(fields: Field[]) {
  const used = new Set(fields.map(field => normalize(field.title)));
  return taskDefaults.filter(field => !used.has(normalize(field.title)));
}

export function withTaskFields(fields: Field[] = []): Field[] {
  return [...fields, ...missingTaskFields(fields).map(field => ({
    ...field, options: [...field.options], id: crypto.randomUUID(),
  }))];
}

export function availableFields(board: Pipeline, fields: Field[], others: Pipeline[]) {
  return others.flatMap(source=>source.properties
    .filter(field=>source.sharing?.[field.id]?.includes(board.id) &&
      !fields.some(current=>current.id===field.id || normalize(current.title)===normalize(field.title)))
    .map(field=>({source,field})));
}

export function orderedFields(fields:Field[]) {
  return Object.keys(types).flatMap(type=>fields.filter(field=>field.type===type));
}

export function FieldSharing({others,targets,change,disabled}:{
  others:Pipeline[];targets:string[];change:(ids:string[])=>void;disabled?:boolean;
}){
  if(!others.length)return null;
  const all=others.every(p=>targets.includes(p.id));
  return <details className="min-w-0">
    <summary className="cursor-pointer text-sm">Disponibilizar em esteiras ({targets.length})</summary>
    <p className="py-1 text-xs text-muted-foreground">Cada tarefa mantém seus valores. Retirar o acesso preserva vínculos existentes.</p>
    <div className="max-h-48 overflow-auto">
      {others.length<=100&&<label className="flex items-center gap-2 py-1">
        <input type="checkbox" disabled={disabled} checked={all} onChange={()=>change(all?[]:others.map(p=>p.id))}/>
        Todas as esteiras
      </label>}
      {others.map(target=><label key={target.id} className="flex items-center gap-2 py-1">
        <input type="checkbox" checked={targets.includes(target.id)}
          disabled={disabled||(!targets.includes(target.id)&&targets.length>=100)}
          onChange={e=>change(e.target.checked?[...targets,target.id]:targets.filter(id=>id!==target.id))}/>
        <span className="truncate">{target.title}</span>
      </label>)}
    </div>
  </details>;
}

export function Definitions({ fields, change, board, others, sharing, share }: {
  fields: Field[]; change: (fields: Field[]) => void; board?: Pipeline; others: Pipeline[];
  sharing: Record<string,string[]>; share: (value:Record<string,string[]>)=>void;
}) {
  const [search,setSearch] = useState("");
  const available = board ? availableFields(board,fields,others) : [];
  return <fieldset className="grid gap-3">
    <legend className="mb-2 font-medium">Propriedades personalizadas</legend>
    {fields.map((field, index) => {
      function patch(data: Partial<Field>) {
        change(fields.map(item => item === field ? { ...item, ...data } : item));
      }
      function duplicate() {
        let title = "";
        let index = 1;
        do {
          const suffix = index === 1 ? " (cópia)" : " (cópia " + index + ")";
          title = field.title.trim().slice(0, 100 - suffix.length).trimEnd() + suffix;
          index++;
        } while (fields.some(entry => normalize(entry.title) === normalize(title)));
        const copy = { ...field, id: crypto.randomUUID(), title, options: [...field.options] };
        change(fields.flatMap(entry => entry === field ? [entry, copy] : [entry]));
      }
      const targets = sharing[field.id] ?? [];
      const adopted = others.filter(p=>p.properties.some(f=>f.id===field.id));
      return <div key={field.id} className="grid gap-2">
        <div className="flex items-center gap-2">
          <Input aria-label={`Nome da propriedade ${index + 1}`} placeholder="Nome da propriedade" required maxLength={100}
            value={field.title} onChange={e => patch({ title: e.target.value })} />
          <Choice className="w-36 shrink-0" label={`Tipo da propriedade ${index + 1}`} value={field.type} items={options(types)}
            change={type => patch({ type: type as Field["type"], options: [], colors:undefined })} />
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Duplicar propriedade ${index + 1}`}
            title="Duplicar propriedade" disabled={fields.length >= 30 || !field.title.trim()} onClick={duplicate}><Copy /></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remover propriedade ${index + 1}`}
            onClick={() => change(fields.filter(item => item !== field))}><X /></Button>
        </div>
        {(field.type === "tags" || field.type === "category") && <Input aria-label={`Opções da propriedade ${index + 1}`}
          placeholder="Opções separadas por vírgula" value={field.options.join(",")}
          onChange={e => patch({ options: e.target.value.trim() ? e.target.value.split(",") : [] })} />}
        {adopted.length>0 && <p className="text-xs text-muted-foreground">
          Nome, tipo e opções também mudam em {adopted.map(p=>p.title).join(", ")}.
        </p>}
        {board && <FieldSharing others={others} targets={targets} change={ids=>share({...sharing,[field.id]:ids})}/>}
      </div>;
    })}
    {!!available.length && <div className="grid gap-1">
      <Input aria-label="Buscar propriedade compartilhada" placeholder="Buscar propriedade compartilhada"
        value={search} onChange={e=>setSearch(e.target.value)}/>
      {available.filter(({field})=>normalize(field.title).includes(normalize(search))).map(({field,source})=>
        <Button key={source.id+field.id} type="button" variant="ghost" disabled={fields.length>=30}
          className="justify-start" onClick={()=>{change([...fields,field]);setSearch("");}}>
          <Plus/>Adicionar {field.title} de {source.title}
        </Button>)}
    </div>}
    <Button type="button" className="justify-self-start" variant="ghost" disabled={fields.length >= 30}
      onClick={() => change([...fields, { id: crypto.randomUUID(), title: "", type: "tags", options: [] }])}><Plus />Adicionar propriedade</Button>
  </fieldset>;
}

export function setProperty(data: Record<string, string[]>, id: string, values: string[]) {
  const next = { ...data };
  if (values.length) next[id] = values;
  else delete next[id];
  return next;
}

export function displayValue(field: Field, values: string[], people: Person[]) {
  return values.map(value => field.type === "person" ? nameOf(people, value) : value).join(", ");
}

export function PropertyInput({ field, people, values, change, disabled }: {
  field: Field; people: { id: string; title: string }[]; values: string[];
  change: (values: string[]) => void; disabled?: boolean;
}) {
  if (field.type === "file") return <span className="text-xs text-muted-foreground">Abra o item salvo para anexar arquivos.</span>;
  if (field.type === "url") return <textarea aria-label={field.title} disabled={disabled}
    className="min-w-0 rounded-lg bg-input p-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    placeholder="Uma URL por linha" value={values.join("\n")}
    onChange={e => change(e.target.value ? e.target.value.split("\n") : [])} />;
  const choices = field.type === "person" ? [...people, ...values.filter(id => !people.some(p => p.id === id))
    .map(id => ({ id, title: "Pessoa indisponível" }))] : field.options.map(title => ({ title, id: title }));
  if (field.type === "category") return <Choice renderOption={option=><OptionTag field={field} option={option}/>} label={normalize(field.title) === "produto" ? "Categoria de produto" : field.title} disabled={disabled} value={values[0] ?? ""}
    items={[{ id: "", title: "Sem categoria" }, ...choices]} change={value => change(value ? [value] : [])} />;
  return <div role="group" aria-label={field.title} className="flex max-h-28 max-w-96 flex-wrap gap-2 overflow-auto">
    {choices.map(({ id, title }) => <label key={id} className="flex items-center gap-1 break-all">
      <input type="checkbox" disabled={disabled} checked={values.includes(id)}
        onChange={e => change(e.target.checked ? [...values, id] : values.filter(value => value !== id))} />{field.type==="tags"?<OptionTag field={field} option={title}/>:title}
    </label>)}
  </div>;
}

const batchFields = new Set(["canal", "editor", "pais", "produto", "kpi", "categoria", "link-copy", "link copy", "link da copy"]);

export function previewProperties(rows: WorkItem[], board: Pipeline, overrides: PipelineWorkspace["creativeOverrides"],
  changes: Map<string, WorkItem["properties"]>) {
  const parents = new Map(rows.filter(row => row.taskType === "creative_batch" && !row.archived &&
    row.pipelineId === board.id && changes.has(row.id)).map(row => [row.id, row]));
  const fields = board.properties.filter(field => field.type !== "file" && batchFields.has(normalize(field.title)));
  return rows.map(row => {
    const own = changes.get(row.id);
    if (own) return { ...row, properties: own };
    const parent = row.parentId && parents.get(row.parentId);
    if (!parent || row.archived || row.taskType !== "creative" || row.pipelineId !== board.id) return row;
    const next = changes.get(parent.id)!;
    const properties = { ...row.properties };
    for (const { id } of fields) {
      if (overrides?.[row.id]?.includes(id) ||
          JSON.stringify(row.properties[id]) !== JSON.stringify(parent.properties[id])) continue;
      if (next[id]) properties[id] = next[id];
      else delete properties[id];
    }
    return { ...row, properties };
  });
}
