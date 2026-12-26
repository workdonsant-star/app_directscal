"use client";

import { useState, useSyncExternalStore } from "react";
import { Plus } from "lucide-react";
import { EditorialGeneration } from "./editorial-generation";
import { AppPageHeader } from "@/components/app-page-header";
import { RichTextEditor } from "@/components/management-assets/rich-text-editor";
import { RichTextView } from "@/components/management-assets/rich-text-view";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Choice, options } from "@/components/operations/controls";
import { managementAssetTypeLabels } from "@/lib/contracts/management-assets";
import { emptyRichTextDocument } from "@/lib/contracts/rich-text";
import { methodCatalog, methodDocument, type MethodCatalog, type MethodCommand, type MethodDocument } from "@/lib/contracts/method-catalog";
import { getManagementAssetCategoryFolders, normalizeManagementAssetCategory } from "@/lib/data/management-asset-categories";

const subscribe = () => () => {};

type Item = MethodCatalog["items"][number];
const current = (item: Item) => item.draft ?? item.versions[0].document;

export function MethodLibrary({ initial, saveDemo }: {
  initial: MethodCatalog;
  saveDemo?: (command: MethodCommand) => Promise<MethodCatalog>;
}) {
  const interactive = useSyncExternalStore(subscribe, () => true, () => false);
  const [items, setItems] = useState(initial.items);
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<Item | "new">();
  const [draft, setDraft] = useState<MethodDocument>();
  const [version, setVersion] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const categories = getManagementAssetCategoryFolders(items.map(item => current(item)));
  const rows = items.filter(item => !filter || normalizeManagementAssetCategory(current(item).category) === filter);
  const item = editing === "new" ? undefined : editing;
  const dirty = draft && (!item || JSON.stringify(current(item)) !== JSON.stringify(draft));
  const published = item?.versions.find(v => String(v.version) === version);
  function open(target: Item | "new") {
    setEditing(target);
    setVersion("");
    setMessage("");
    setDraft(target === "new" ? { title: "", type: "sop", category: categories.find(c => c.key === filter)?.title ?? "",
      content: emptyRichTextDocument } : current(target));
  }
  async function saveRemote(command: MethodCommand) {
    const response = await fetch("/api/admin/methods", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
    });
    const body = await response.json();
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        setItems([]); setDraft(undefined); setEditing(undefined);
      }
      throw new Error(body.message);
    }
    return methodCatalog.parse(body);
  }
  async function write(command: MethodCommand) {
    setBusy(true);
    setMessage("");
    try {
      const result = await (saveDemo ?? saveRemote)(command);
      const selected = result.items.find(row => row.id === result.selected);
      if (!selected) throw new Error("Recarregue para conferir a gravação.");
      setItems(result.items);
      open(selected);
      setMessage(command.action === "publish" ? "Versão publicada na biblioteca interna." : "Rascunho salvo.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao gravar o modelo.");
    } finally { setBusy(false); }
  }
  return <>
    <AppPageHeader variant="cover" title="Modelos internos" leading={<SidebarTrigger className="mb-4" />}
      description="Biblioteca metodológica da DirectScal. Publicar aqui mantém o modelo restrito à equipe interna.">
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {!draft ? <>
          <Choice label="Filtrar categoria" value={filter} change={setFilter}
            items={[{ id: "", title: "Todas as categorias" }, ...categories.map(c => ({ id: c.key, title: c.title }))]} />
          <Button className="ml-auto" disabled={!interactive} onClick={() => open("new")}><Plus />Novo modelo</Button>
        </> : <>
          <Button variant="ghost" disabled={busy} onClick={() => {
            if (dirty && !window.confirm("Descartar alterações ainda não salvas?")) return;
            setDraft(undefined); setEditing(undefined); setMessage(""); setFilter("");
          }}>Voltar à biblioteca</Button>
          {item && item.versions.length > 0 && <Choice label="Versão do modelo" value={version} change={setVersion}
            items={[{ id: "", title: "Edição" }, ...item.versions.map(v => ({ id: String(v.version), title: "Versão " + v.version }))]} />}
          {!published && <Button className="ml-auto" disabled={busy || !dirty || !methodDocument.safeParse(draft).success}
            onClick={() => write(item ? { action: "save", id: item.id, revision: item.revision, document: draft }
              : { action: "create", document: draft })}>Salvar rascunho</Button>}
          {!published && item?.draft && <Button variant="outline" disabled={busy || !!dirty}
            onClick={() => write({ action: "publish", id: item.id, revision: item.revision })}>Publicar versão</Button>}
        </>}
      </div>
    </AppPageHeader>
    {message && <p role="status" className="my-3 text-sm">{message}</p>}
    {published ? <article className="mx-auto max-w-3xl space-y-4">
      <h2 className="text-xl font-semibold">{published.document.title}</h2>
      <p className="text-sm text-muted-foreground">{published.document.category} · {managementAssetTypeLabels[published.document.type]} · {new Date(published.publishedAt).toLocaleString("pt-BR")}</p>
      <RichTextView content={published.document.content} />
    </article> : draft ? <section className="mx-auto max-w-3xl space-y-4">
      <fieldset disabled={busy} className="grid gap-3 text-sm sm:grid-cols-2">
        <label className="grid gap-1 sm:col-span-2">Título do modelo<Input value={draft.title} maxLength={160}
          onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
        <label className="grid gap-1">Categoria<Input value={draft.category} list="method-categories" maxLength={100}
          onChange={e => setDraft({ ...draft, category: e.target.value })} /></label>
        <datalist id="method-categories">{categories.map(c => <option key={c.key} value={c.title} />)}</datalist>
        <div className="grid gap-1">Formato<Choice label="Formato" items={options(managementAssetTypeLabels)} value={draft.type}
          disabled={busy} change={type => setDraft({ ...draft, type: type as MethodDocument["type"] })} /></div>
      </fieldset>
      <p className="text-sm text-muted-foreground">Use orientações reutilizáveis. Mantenha evidências de clientes nos respectivos diagnósticos.</p>
      <RichTextEditor key={item?.revision ?? "new"} ariaLabel="Conteúdo do modelo" editable={!busy}
        initialContent={draft.content} onChange={content => setDraft(previous => previous && ({ ...previous, content }))} />
    </section> : <div className="shrink-0"><Table variant="operational" aria-label="Biblioteca metodológica">
      <TableHeader><TableRow>{["Modelo", "Categoria", "Formato", "Publicação", "Rascunho"].map(label =>
        <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.map(row => <TableRow key={row.id}>
        <TableCell><button className="font-medium hover:underline" disabled={!interactive} onClick={() => open(row)}>{current(row).title}</button></TableCell>
        <TableCell>{current(row).category}</TableCell>
        <TableCell>{managementAssetTypeLabels[current(row).type]}</TableCell>
        <TableCell className="tabular-nums">{row.versions.length ? "Versão " + row.versions[0].version : "Sem publicação"}</TableCell>
        <TableCell>{row.draft ? "Em edição" : "—"}</TableCell>
      </TableRow>)}
      {!rows.length && <TableRow><TableCell colSpan={5}>Nenhum modelo disponível.</TableCell></TableRow>}
      </TableBody>
    </Table></div>}
    {!draft && <EditorialGeneration demo={!!saveDemo} items={items} interactive={interactive} />}
  </>;
}
