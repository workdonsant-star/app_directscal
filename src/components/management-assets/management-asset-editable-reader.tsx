"use client";

import { useAppRuntime } from "@/components/app-runtime";

import { Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Fragment, useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { AssetAssistantChat } from "@/components/ai-chat/asset-assistant-chat";
import { AppPageHeader } from "@/components/app-page-header";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { AppTopbarActionsPortal } from "@/components/app-topbar-actions-portal";
import { ManagementAssetDocumentView } from "./management-asset-document-view";
const RichTextEditor = dynamic(() => import("./rich-text-editor").then((module) => module.RichTextEditor), { loading: () => <p role="status" className="py-6 text-sm text-muted-foreground">Carregando editor…</p> });
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import type { ManagementAssetDocument } from "@/lib/contracts";

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function ManagementAssetEditableReader({ asset, canEdit, cover, chatUser }: {
  asset: ManagementAssetDocument;
  canEdit: boolean;
  chatUser?: { id: string; name: string; avatar?: string };
  cover?: { breadcrumb: { label: string; href?: string }[]; controls: ReactNode };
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
    setSaving(true);
    setError(null);
    try {
      const response = await runtime.request(`/api/management-assets/${asset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersionId: base.versionId, title, summary, content }),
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
    {canEdit && (editing ? <>
      <Button variant="secondary" disabled={saving} onClick={() => dirty ? setDiscardOpen(true) : setBase(null)}>Cancelar</Button>
      <Button disabled={saving || !dirty || !title.trim() || !summary.trim()} onClick={save}>{saving ? "Salvando…" : "Salvar atualização"}</Button>
    </> : <Button variant="secondary" disabled={!ready || refreshing} onClick={startEditing}><Pencil className="size-4" aria-hidden="true" />Editar ativo</Button>)}
  </>;
  const editorTitle = "Atualizar ativo de gestão";
  const editorDescription = "Ao salvar, uma nova versão será publicada. A versão anterior permanece no histórico.";

  return <>
    {cover ? (
      <AppPageHeader
        variant="cover"
        className="bg-linear-to-b from-muted/75 to-background lg:pl-[300px]"
        title={editing ? editorTitle : asset.title}
        description={editing ? editorDescription : asset.summary}
        leading={
          <div className="mb-3 flex min-h-8 flex-wrap items-center gap-2">
            <Breadcrumb className="min-w-0 flex-1 lg:min-w-[min(100%,16rem)]">
              <BreadcrumbList>
                {cover.breadcrumb.map((item, index) => (
                  <Fragment key={index}>
                    {index > 0 && <BreadcrumbSeparator />}
                    <BreadcrumbItem>
                      {item.href ? <BreadcrumbLink render={<Link href={runtime.href(item.href)} />}>{item.label}</BreadcrumbLink> : <BreadcrumbPage>{item.label}</BreadcrumbPage>}
                    </BreadcrumbItem>
                  </Fragment>
                ))}
              </BreadcrumbList>
            </Breadcrumb>
            <div className="order-last ml-auto flex w-full flex-wrap items-center justify-end gap-2 md:order-none md:w-auto">{actions}</div>
            {cover.controls}
          </div>
        }
      />
    ) : <AppTopbarActionsPortal>{actions}</AppTopbarActionsPortal>}
    {notice && <p role="status" className="mb-6 text-sm text-muted-foreground">{notice}</p>}
    {editing ? <div className="w-full max-w-[1028px] lg:pl-[260px]">
      {!cover && <>
        <h1 className="text-ui-page">{editorTitle}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{editorDescription}</p>
      </>}
      <div className="my-6 space-y-5">
        <div className="space-y-2"><label htmlFor="asset-title" className="text-sm font-medium">Título</label><Input id="asset-title" value={title} maxLength={200} disabled={saving} onChange={(event) => setTitle(event.target.value)} /></div>
        <div className="space-y-2"><label htmlFor="asset-summary" className="text-sm font-medium">Resumo</label><Input id="asset-summary" value={summary} maxLength={2000} disabled={saving} onChange={(event) => setSummary(event.target.value)} /></div>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
      <RichTextEditor initialContent={base.content} editable={!saving} ariaLabel="Conteúdo do ativo de gestão" onChange={setContent} />
    </div> : <ManagementAssetDocumentView asset={asset} hideHeader={!!cover} downloadHref={runtime.href(`/ativos-de-gestao/download/${asset.type}/${asset.id}`)} />}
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
