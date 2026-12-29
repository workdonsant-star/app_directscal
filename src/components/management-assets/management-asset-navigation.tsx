"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from "react";

import { useRouter } from "next/navigation";
import { useAppRuntime } from "@/components/app-runtime";
import { MoreHorizontal, Plus, SquarePen, Trash2, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { assetNavigationPreferencesSchema, type AssetNavigationPreferences } from "@/lib/contracts/asset-navigation";
import type { ManagementAssetCategoryFolder } from "@/lib/data/management-asset-categories";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type Preferences = AssetNavigationPreferences;
const allCategories = "__all";

export function ManagementAssetCategoryTabs({ folders, initialPreferences, canManage, activeCategoryKey, children }: {
  folders: ManagementAssetCategoryFolder[];
  initialPreferences: Preferences;
  canManage: boolean;
  activeCategoryKey?: string;
  children: ReactNode;
}) {
  const runtime = useAppRuntime();
  const activeTab = activeCategoryKey ?? allCategories;
  const [nameEditor, setNameEditor] = useState<{ folder: ManagementAssetCategoryFolder | null } | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [nameAnchor, setNameAnchor] = useState<HTMLButtonElement | null>(null);
  const [deletingFolder, setDeletingFolder] = useState<ManagementAssetCategoryFolder | null>(null);
  const [deleteAnchor, setDeleteAnchor] = useState<HTMLButtonElement | null>(null);
  const [documentCount, setDocumentCount] = useState<number | null>(null);
  const [destination, setDestination] = useState("");
  const [newDestinationName, setNewDestinationName] = useState("");
  const deleteRequest = useRef(0);
  const router = useRouter();
  const [preferences, setPreferences] = useState(initialPreferences);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const suppressClick = useRef(false);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const dragSession = useRef<{ key: string; startX: number; order: string[]; originalOrder: string[]; rows: { key: string; center: number }[]; scrollArea: HTMLElement | null; initialScroll: number; moved: boolean } | null>(null);
  const optionsButton = useRef<HTMLButtonElement>(null);
  const folderMap = new Map(folders.map(folder => [folder.key, folder]));
  for (const category of preferences.categories ?? []) {
    if (category.deleted) { folderMap.delete(category.key); continue; }
    const previous = folderMap.get(category.key);
    folderMap.set(category.key, { ...category, count: previous?.count ?? 0, href: previous?.href ?? `/ativos-de-gestao/categorias/${encodeURIComponent(category.key)}` });
  }
  const orderedFolders = [...folderMap.values()].sort((a, b) => {
    const first = (dragOrder ?? preferences.order).indexOf(a.key);
    const second = (dragOrder ?? preferences.order).indexOf(b.key);
    return (first < 0 ? Infinity : first) - (second < 0 ? Infinity : second);
  });
  const activeFolder = orderedFolders.find(folder => folder.key === activeCategoryKey);

  async function save(next: Preferences) {
    if (saving || !canManage) return;
    const previous = preferences;
    setPreferences(next);
    setDragOrder(null);
    setSaving(true);
    setError(null);
    try {
      const response = await runtime.request("/api/settings/asset-navigation", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: next.order, icons: next.icons }),
      });
      if (!response.ok) throw new Error("Não foi possível salvar a organização do menu.");
      setPreferences(assetNavigationPreferencesSchema.parse(await response.json()));
      router.refresh();
    } catch {
      setPreferences(previous);
      setError("Não foi possível salvar a organização do menu. Tente novamente.");
    } finally {
      setSaving(false);
      setDragOrder(null);
    }
  }

  async function saveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !nameEditor || !categoryName.trim()) return;
    const folder = nameEditor.folder;
    setSaving(true); setError(null);
    try {
      const response = await runtime.request("/api/settings/asset-categories", {
        method: folder ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: categoryName.trim(), ...(folder ? { key: folder.key } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível salvar a categoria.");
      setPreferences(previous => ({ ...previous, categories: [...(previous.categories ?? []).filter(item => item.key !== result.key), { key: result.key, title: result.title }] }));
      setNameEditor(null);
      if (!folder) {
        router.push(runtime.href(`/ativos-de-gestao/categorias/${encodeURIComponent(result.key)}`));
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar a categoria.");
    } finally { setSaving(false); }
  }

  async function loadDocumentCount(folder: ManagementAssetCategoryFolder) {
    const requestId = ++deleteRequest.current;
    setDocumentCount(null);
    try {
      const response = await runtime.request(`/api/settings/asset-categories?key=${encodeURIComponent(folder.key)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !Number.isSafeInteger(result.count) || result.count < 0) throw new Error(result.message || "Não foi possível consultar os documentos.");
      if (requestId === deleteRequest.current) setDocumentCount(result.count);
    } catch (cause) {
      if (requestId === deleteRequest.current) setError(cause instanceof Error ? cause.message : "Não foi possível consultar os documentos.");
    }
  }

  function openDelete(folder: ManagementAssetCategoryFolder) {
    setError(null); setDestination(""); setNewDestinationName("");
    setDeleteAnchor(optionsButton.current); setDeletingFolder(folder);
    void loadDocumentCount(folder);
  }

  function closeDelete() { deleteRequest.current += 1; setDeletingFolder(null); setError(null); }

  async function removeCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !deletingFolder || documentCount === null) return;
    setSaving(true); setError(null);
    try {
      const response = await runtime.request("/api/settings/asset-categories", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: deletingFolder.key,
          ...(destination === "__new" ? { newTitle: newDestinationName.trim() } : destination ? { destinationKey: destination } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível excluir a categoria.");
      closeDelete();
      const target = orderedFolders.find(folder => folder.key === result.destinationKey);
      router.replace(runtime.href(target?.href ?? (result.destinationKey ? `/ativos-de-gestao/categorias/${encodeURIComponent(result.destinationKey)}` : "/ativos-de-gestao")));
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível excluir a categoria.");
      void loadDocumentCount(deletingFolder);
    } finally { setSaving(false); }
  }
  const destinationItems = [
    ...orderedFolders.filter(folder => folder.key !== deletingFolder?.key).map(folder => ({ value: folder.key, label: folder.title })),
    { value: "__new", label: "Criar nova categoria" },
  ];

  function move(index: number, direction: -1 | 1) {
    const order = orderedFolders.map(folder => folder.key);
    const target = index + direction;
    if (target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    void save({ ...preferences, order });
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, key: string) {
    if (saving || !canManage || event.button !== 0) return;
    suppressClick.current = false;
    const scrollArea = event.currentTarget.closest<HTMLElement>("[data-asset-tab-scroll]");
    const rows = Array.from(scrollArea?.querySelectorAll<HTMLElement>("[data-asset-category]") ?? [])
      .map(tab => ({ key: tab.dataset.assetCategory!, center: tab.getBoundingClientRect().left + tab.getBoundingClientRect().width / 2 }));
    dragSession.current = { key, startX: event.clientX, order: orderedFolders.map(folder => folder.key), originalOrder: orderedFolders.map(folder => folder.key), rows, scrollArea: scrollArea ?? null, initialScroll: scrollArea?.scrollLeft ?? 0, moved: false };
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const session = dragSession.current;
    if (!session) return;
    if (!session.moved && Math.abs(event.clientX - session.startX) < 5) return;
    if (!session.moved) event.currentTarget.setPointerCapture(event.pointerId);
    session.moved = true;
    suppressClick.current = true;
    event.preventDefault();
    setDraggedKey(session.key);
    const next = session.originalOrder.filter(key => key !== session.key);
    const position = event.clientX + (session.scrollArea?.scrollLeft ?? 0) - session.initialScroll;
    const index = session.rows.filter(row => row.key !== session.key && position > row.center).length;
    next.splice(index, 0, session.key);
    session.order = next;
    setDragOrder(next);
    if (session.scrollArea) {
      const area = session.scrollArea.getBoundingClientRect();
      if (event.clientX < area.left + 32) session.scrollArea.scrollLeft -= 12;
      else if (event.clientX > area.right - 32) session.scrollArea.scrollLeft += 12;
    }
  }

  function finishDrag(cancelled = false) {
    const session = dragSession.current;
    dragSession.current = null;
    setDraggedKey(null);
    if (!cancelled && session?.moved && session.order.some((key, index) => key !== session.originalOrder[index])) {
      void save({ ...preferences, order: session.order });
    } else {
      setDragOrder(null);
    }
  }

  return (
    <>
      <Tabs value={activeTab} onValueChange={value => {
        if (value === activeTab || saving || suppressClick.current) return;
        const destination = value === allCategories ? "/ativos-de-gestao" : orderedFolders.find(folder => folder.key === value)?.href;
        if (destination) router.push(runtime.href(destination));
      }} className="gap-6">
        <div className="flex min-w-0 items-center gap-3">
          <div data-asset-tab-scroll className="min-w-0 flex-1 overflow-x-auto py-1" onClickCapture={event => {
            if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; }
          }} onDragStart={event => event.preventDefault()} onPointerMove={drag} onPointerUp={() => finishDrag()}
            onPointerCancel={() => finishDrag(true)} onLostPointerCapture={() => { if (dragSession.current) finishDrag(true); }}>
            {canManage && <p id="asset-drag-instructions" className="sr-only">Arraste para mudar a posição. Pelo teclado, use Alt e as setas para esquerda e direita. Escape cancela o arraste.</p>}
            <TabsList variant="selector" aria-label="Categorias de ativos" className="justify-start gap-1">
              <TabsTrigger value={allCategories} disabled={saving} className="px-3 dark:data-active:text-foreground">Todos</TabsTrigger>
              {orderedFolders.map((folder, index) => (
                <TabsTrigger key={folder.key} value={folder.key} data-asset-category={folder.key} disabled={saving}
                  aria-describedby={canManage ? "asset-drag-instructions" : undefined}
                  onPointerDown={event => startDrag(event, folder.key)}
                  onKeyDown={event => {
                    if (event.key === "Escape") finishDrag(true);
                    if (canManage && event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                      event.preventDefault(); event.stopPropagation(); move(index, event.key === "ArrowLeft" ? -1 : 1);
                    }
                  }} className={cn("px-3 dark:data-active:text-foreground", canManage && "select-none", draggedKey === folder.key && "ring-1 ring-foreground/30")}>
                  {folder.title}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {canManage && (
            <div className="flex shrink-0 items-center gap-1">
              {activeFolder && <DropdownMenu>
                <DropdownMenuTrigger ref={optionsButton} disabled={saving} aria-label={`Opções de ${activeFolder.title}`} title={`Opções de ${activeFolder.title}`} render={<Button variant="ghost" size="icon" className="size-8" />}><MoreHorizontal aria-hidden="true" /></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onClick={() => { setError(null); setCategoryName(activeFolder.title); setNameAnchor(optionsButton.current); setNameEditor({ folder: activeFolder }); }}><SquarePen aria-hidden="true" />Renomear categoria</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openDelete(activeFolder)}><Trash2 aria-hidden="true" />Excluir categoria</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>}
              <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Adicionar categoria" title="Adicionar categoria" disabled={saving}
                onClick={event => { setError(null); setCategoryName(""); setNameAnchor(event.currentTarget); setNameEditor({ folder: null }); }}><Plus aria-hidden="true" /></Button>
            </div>
          )}
        </div>
        {error && !nameEditor && !deletingFolder ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <TabsContent value={activeTab}>{children}</TabsContent>
      </Tabs>
    <Popover modal={false} open={deletingFolder !== null} onOpenChange={open => { if (!open && !saving) closeDelete(); }}>
      <PopoverContent anchor={deleteAnchor} aria-label="Excluir categoria" className="w-96">
        <form onSubmit={removeCategory} className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Excluir {deletingFolder?.title}</span>
            <Button type="button" variant="ghost" size="icon-xs" aria-label="Fechar exclusão de categoria" disabled={saving} onClick={closeDelete}><X aria-hidden="true" /></Button>
          </div>
          {documentCount === null ? !error && <p role="status" className="text-sm text-muted-foreground">Verificando documentos…</p> : documentCount > 0 ? <>
            <p className="text-sm text-muted-foreground">Esta categoria contém {documentCount} {documentCount === 1 ? "documento" : "documentos"}. Escolha outra categoria ou crie uma nova para recebê-los.</p>
            <Select value={destination || null} items={destinationItems} disabled={saving} onValueChange={value => { if (value) setDestination(value); }}>
              <SelectTrigger aria-label="Categoria de destino" className="w-full"><SelectValue placeholder="Escolher categoria de destino" /></SelectTrigger>
              <SelectContent>{destinationItems.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
            </Select>
            {destination === "__new" ? <Input aria-label="Nome da nova categoria de destino" placeholder="Nome da nova categoria" required maxLength={80} disabled={saving} value={newDestinationName} onChange={event => setNewDestinationName(event.target.value)} /> : null}
            <p className="text-xs text-muted-foreground">Todos os documentos serão transferidos. Nenhum documento será excluído.</p>
          </> : <p className="text-sm text-muted-foreground">Esta categoria está vazia. Você pode excluí-la.</p>}
          {error ? <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{error}</p>{documentCount === null ? <Button type="button" variant="secondary" onClick={() => { if (deletingFolder) { setError(null); void loadDocumentCount(deletingFolder); } }}>Tentar novamente</Button> : null}</div> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={saving} onClick={closeDelete}>Cancelar</Button>
            <Button type="submit" variant="destructive" disabled={saving || documentCount === null || (documentCount > 0 && (!destination || (destination === "__new" && !newDestinationName.trim())))}>
              {saving ? "Salvando…" : documentCount && documentCount > 0 ? "Transferir e excluir" : "Excluir categoria"}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
    <Popover modal={false} open={nameEditor !== null} onOpenChange={open => { if (!open && !saving) setNameEditor(null); }}>
      <PopoverContent anchor={nameAnchor} aria-label={nameEditor?.folder ? "Renomear categoria" : "Adicionar categoria"} side="bottom" align="end">
        <form onSubmit={saveCategory} className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{nameEditor?.folder ? "Renomear categoria" : "Adicionar categoria"}</span>
            <Button type="button" size="icon-xs" variant="ghost" aria-label="Fechar edição de categoria" disabled={saving} onClick={() => setNameEditor(null)}><X aria-hidden="true" /></Button>
          </div>
          <label className="sr-only" htmlFor="asset-category-name">{nameEditor?.folder ? "Nome da categoria" : "Adicionar categoria"}</label>
          <Input id="asset-category-name" autoFocus required maxLength={80} value={categoryName} disabled={saving}
            placeholder="Nome da categoria" onChange={event => setCategoryName(event.target.value)} />
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={saving} onClick={() => setNameEditor(null)}>Cancelar</Button>
            <Button type="submit" disabled={saving || !categoryName.trim()}>{saving ? "Salvando…" : nameEditor?.folder ? "Salvar nome" : "Adicionar"}</Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
    </>
  );
}
