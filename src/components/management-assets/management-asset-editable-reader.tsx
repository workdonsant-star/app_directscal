"use client";

import { useAppRuntime } from "@/components/app-runtime";

import { Download, SquarePen } from "lucide-react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { AssetAssistantChat } from "@/components/ai-chat/asset-assistant-chat";
import { AppPageHeader } from "@/components/app-page-header";
import { AppTopbarActionsPortal } from "@/components/app-topbar-actions-portal";
import { ManagementAssetDocumentView } from "./management-asset-document-view";
const RichTextEditor = dynamic(() => import("./rich-text-editor").then((module) => module.RichTextEditor), { loading: () => <p role="status" className="py-6 text-sm text-muted-foreground">Carregando editor…</p> });
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { richTextDocumentSchema, type ManagementAssetDocument } from "@/lib/contracts";
import { isRichTextEmpty } from "@/lib/data/rich-text";

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

function PageField({ label, value, disabled, maxLength, onChange }: {
  label: string;
  value: string;
  disabled: boolean;
  maxLength: number;
  onChange: (value: string) => void;
}) {
  return (
    <span className="relative grid">
      <span aria-hidden="true" className="invisible min-w-0 whitespace-pre-wrap">{value + " "}</span>
      <textarea
        aria-label={label}
        placeholder={label}
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        rows={1}
        onChange={event => onChange(event.target.value.replace(/[\r\n]+/g, " "))}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
        }}
        className="absolute inset-0 size-full wrap-anywhere resize-none overflow-hidden rounded-sm bg-transparent [letter-spacing:inherit] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />
    </span>
  );
}

export function ManagementAssetEditableReader({ asset, canEdit, cover, chatUser, onDownload }: {
  asset: ManagementAssetDocument;
  canEdit: boolean;
  onDownload?: (asset: ManagementAssetDocument) => void;
  chatUser?: { id: string; name: string; avatar?: string };
  cover?: { breadcrumb: { label: string; href?: string }[] };
}) {
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const router = useRouter();
  const runtime = useAppRuntime();
  const [refreshing, startTransition] = useTransition();
  const [base, setBase] = useState<ManagementAssetDocument | null>(null);
  const editing = base !== null;
  const [title, setTitle] = useState(asset.title);
  const [summary, setSummary] = useState(asset.summary);
  const [content, setContent] = useState(asset.content);
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dirty = editing && (title !== base.title || summary !== base.summary || JSON.stringify(content) !== JSON.stringify(base.content));

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function startEditing() {
    setTitle(asset.title);
    setSummary(asset.summary);
    setContent(asset.content);
    setError(null);
    setNotice(null);
    setBase(asset);
  }

  async function save() {
    if (saving || !base || base.id !== asset.id) return;
    const parsed = richTextDocumentSchema.safeParse(content);
    if (!parsed.success || isRichTextEmpty(parsed.data)) {
      setError(parsed.success ? "Escreva o conteúdo antes de salvar." : "Revise os blocos, links e tabelas antes de salvar.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await runtime.request(`/api/management-assets/${asset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersionId: base.versionId, title: title.trim(), summary: summary.trim(), content: parsed.data }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? "Não foi possível salvar o ativo.");
      setBase(null);
      setNotice("Ativo atualizado. A nova versão está disponível para a empresa e para o agente.");
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  const actions = <>
    {!editing && (
      <Button
        nativeButton={!!onDownload}
        variant="ghost"
        className="text-muted-foreground"
        onClick={onDownload ? () => onDownload(asset) : undefined}
        render={onDownload ? undefined : <a href={runtime.href(`/ativos-de-gestao/download/${asset.type}/${asset.id}`)} download />}
      >
        <Download aria-hidden="true" />
        Baixar MD
      </Button>
    )}
    {canEdit && (editing ? <>
      <Button variant="secondary" disabled={saving} onClick={() => dirty ? setDiscardOpen(true) : setBase(null)}>Cancelar</Button>
      <Button disabled={saving || !dirty || !title.trim() || !summary.trim()} onClick={save}>{saving ? "Salvando…" : "Salvar atualização"}</Button>
    </> : <Button variant="secondary" disabled={!ready || refreshing} onClick={startEditing}><SquarePen className="size-4" aria-hidden="true" />Editar ativo</Button>)}
  </>;

  return <>
    {cover ? (
      <AppPageHeader
        variant="cover"
        title={null}
        breadcrumb={cover.breadcrumb}
        actions={actions}
        className="z-20 md:sticky md:-top-8"
      />
    ) : <AppTopbarActionsPortal>{actions}</AppTopbarActionsPortal>}
    <ManagementAssetDocumentView
      asset={base ?? asset}
      titleField={editing ? <PageField label="Título" value={title} disabled={saving} maxLength={200} onChange={setTitle} /> : undefined}
      summaryField={editing ? <PageField label="Resumo" value={summary} disabled={saving} maxLength={2000} onChange={setSummary} /> : undefined}
      message={editing ? (
        <p className="mt-4 text-sm text-muted-foreground">Digite <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">/</kbd> em uma linha vazia para inserir um bloco. Ao salvar, você publica uma nova versão.</p>
      ) : notice && <p role="status" className="mt-4 text-sm text-muted-foreground">{notice}</p>}
    >
      {editing ? <RichTextEditor
        variant="document"
        initialContent={base.content}
        editable={!saving}
        ariaLabel="Conteúdo do ativo de gestão"
        onChange={setContent}
      /> : null}
    </ManagementAssetDocumentView>
    {editing && error && <p role="alert" className="sticky bottom-2 z-20 mx-auto max-w-3xl rounded-lg border bg-background px-4 py-2 text-sm text-destructive">{error}</p>}
    {!editing && chatUser && <AssetAssistantChat key={asset.id} assetTitle={asset.title} user={chatUser} />}
    <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
      <DialogContent>
        <DialogTitle>Descartar alterações?</DialogTitle>
        <DialogDescription>As alterações ainda não salvas serão perdidas. A versão publicada será mantida.</DialogDescription>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setDiscardOpen(false)}>Continuar editando</Button>
          <Button onClick={() => { setDiscardOpen(false); setBase(null); }}>Descartar alterações</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
