"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAppRuntime } from "@/components/app-runtime";
import { Button } from "@/components/ui/button";
import type { ManagementAssetCategoryFolder } from "@/lib/data/management-asset-categories";
import { useMemo, useRef, useState, type RefObject } from "react";

import type { CustomerDocument } from "@/lib/contracts/customer-documents";
import { CustomerDocumentDownloadLink } from "@/components/management-assets/customer-document-download-link";
import { AssetCheckbox } from "./asset-checkbox";
import { TableSelectionBar } from "@/components/ui/table-selection";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { managementAssetTypeLabels } from "@/lib/contracts/management-assets";
import { getManagementAssetHref } from "@/lib/data/management-asset-routes";
import type { ManagementAsset } from "@/lib/types";

const allCategories = "Todas as categorias";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "long",
  year: "numeric",
});

function authorInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function getAssetHref(asset: ManagementAsset) {
  return getManagementAssetHref(asset.type, asset.id);
}

function ManagementAssetsTable({ assets, files, folders, showCategory, canEdit, selected, saving, toggle, toggleAll, anchor, fromHeader }: {
  anchor: RefObject<HTMLInputElement | null>; fromHeader: boolean;
  assets: ManagementAsset[]; files: CustomerDocument[]; folders: ManagementAssetCategoryFolder[]; showCategory: boolean; canEdit: boolean; selected: Set<string>; saving: boolean;
  toggle: (id: string) => void; toggleAll: () => void;
}) {
  const runtime = useAppRuntime();
  const first = selected.values().next().value;
  const all = assets.length > 0 && selected.size === assets.length;
  const mixed = selected.size > 0 && !all;
  return (
    <Table variant="operational" density="compact" selectionGutter={canEdit} aria-label="Ativos de gestão" className="min-w-[720px]">
      <TableHeader>
        <TableRow>
          <TableHead scope="col" className="relative">
            {canEdit && assets.length > 0 && <AssetCheckbox
              anchor={fromHeader ? anchor : undefined} mixed={mixed}
              label="Selecionar todos os resultados" checked={all}
              disabled={saving} onChange={toggleAll} />}
            Ativo
          </TableHead>
          <TableHead scope="col">Tipo</TableHead>
          {showCategory && <TableHead scope="col">Categoria</TableHead>}
          <TableHead scope="col">Autoria</TableHead>
          <TableHead scope="col">Atualizado em</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {assets.map((asset) => {
          const href = runtime.href(getAssetHref(asset) ?? "");
          return (
            <TableRow key={asset.id}>
              <TableCell className="relative w-1/2 min-w-64 whitespace-normal">
                {canEdit && <AssetCheckbox
                  anchor={!fromHeader && asset.id === first ? anchor : undefined}
                  label={`Selecionar ${asset.title}`} checked={selected.has(asset.id)}
                  disabled={saving} onChange={() => toggle(asset.id)} />}
                {href ? (
                  <Link
                    href={href}
                    className="group inline-flex items-center gap-2 rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Abrir ${managementAssetTypeLabels[asset.type]} ${asset.title}`}
                  >
                    {asset.title}
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
                  </Link>
                ) : <span className="font-medium">{asset.title}</span>}
              </TableCell>
              <TableCell>
                <Badge variant="outline">{managementAssetTypeLabels[asset.type]}</Badge>
              </TableCell>
              {showCategory && <TableCell>{asset.category ?? "Sem categoria"}</TableCell>}
              <TableCell>
                <div className="flex items-center gap-2">
                  <Avatar size="sm">
                    {asset.author.avatarUrl ? <AvatarImage src={asset.author.avatarUrl} alt="" /> : null}
                    <AvatarFallback>{authorInitials(asset.author.name)}</AvatarFallback>
                  </Avatar>
                  <div>
                    <p>{asset.author.name}</p>
                    <p className="text-xs text-muted-foreground">{asset.author.role}</p>
                  </div>
                </div>
              </TableCell>
              <TableCell className="tabular-nums text-muted-foreground">
                <time dateTime={asset.updatedAt}>{dateFormatter.format(new Date(asset.updatedAt))}</time>
              </TableCell>
            </TableRow>
          );
        })}
        {files.map(file => (
          <TableRow key={file.id}>
            <TableCell className="min-w-64 whitespace-normal">
              <CustomerDocumentDownloadLink document={file} className="font-medium" />
              <p className="text-xs text-muted-foreground">{file.fileName}</p>
            </TableCell>
            <TableCell><Badge variant="outline">{file.mimeType === "application/pdf" ? "PDF" : "DOCX"}</Badge></TableCell>
            {showCategory && <TableCell>{folders.find(folder => folder.key === file.categoryKey)?.title ?? "Sem categoria"}</TableCell>}
            <TableCell className="text-muted-foreground">DirectScal</TableCell>
            <TableCell className="tabular-nums text-muted-foreground"><time dateTime={file.publishedAt}>{dateFormatter.format(new Date(file.publishedAt))}</time></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function ManagementAssetsLibrary({
  assets,
  categoryFilter,
  files = [],
  showCategory = false,
  folders = [],
  canEdit = false,
}: {
  assets: ManagementAsset[];
  categoryFilter: boolean;
  files?: CustomerDocument[];
  showCategory?: boolean;
  folders?: ManagementAssetCategoryFolder[];
  canEdit?: boolean;
}) {
  const router = useRouter();
  const runtime = useAppRuntime();
  const anchor = useRef<HTMLInputElement>(null);
  const [fromHeader, setFromHeader] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [targetType, setTargetType] = useState("keep");
  const [targetCategory, setTargetCategory] = useState("keep");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(allCategories);
  const categories = useMemo(
    () => [
      allCategories,
      ...Array.from(
        new Set(
          assets.flatMap((asset) =>
            asset.category === null ? [] : [asset.category],
          ),
        ),
      ).sort((a, b) => a.localeCompare(b, "pt-BR")),
    ],
    [assets],
  );
  const categoryItems = useMemo(
    () => categories.map((item) => ({ label: item, value: item })),
    [categories],
  );
  const filteredAssets = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");

    return assets.filter((asset) => {
      const matchesCategory =
        !categoryFilter ||
        category === allCategories ||
        asset.category === category;
      const matchesQuery =
        normalizedQuery.length === 0 ||
        `${asset.title} ${asset.summary} ${asset.category ?? ""}`
          .toLocaleLowerCase("pt-BR")
          .includes(normalizedQuery);

      return matchesCategory && matchesQuery;
    });
  }, [assets, category, categoryFilter, query]);

  const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
  const filteredFiles = files.filter(file => {
    const categoryName = folders.find(folder => folder.key === file.categoryKey)?.title ?? "Sem categoria";
    return (!categoryFilter || category === allCategories || categoryName === category) &&
      `${file.title} ${file.fileName} ${categoryName}`.toLocaleLowerCase("pt-BR").includes(normalizedQuery);
  });
  const visibleIds = new Set(filteredAssets.map(asset => asset.id));
  const selected = new Set([...selectedIds].filter(id => visibleIds.has(id)));
  const allSelected = filteredAssets.length > 0 && filteredAssets.every(asset => selected.has(asset.id));
  function clearSelection() {
    setSelectedIds(new Set()); setTargetType("keep"); setTargetCategory("keep"); setError("");
  }
  function toggle(id: string) {
    setFromHeader(false);
    setSelectedIds(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setMessage("");
  }
  function toggleAll() {
    setFromHeader(!allSelected);
    setSelectedIds(previous => {
      const next = new Set(previous);
      for (const asset of filteredAssets) { if (allSelected) next.delete(asset.id); else next.add(asset.id); }
      return next;
    });
    setMessage("");
  }
  async function applyChanges() {
    if (saving || selected.size === 0) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await runtime.request("/api/management-assets/bulk", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetIds: [...selected], changes: {
          ...(targetType !== "keep" ? { type: targetType } : {}),
          ...(targetCategory !== "keep" ? { categoryKey: targetCategory } : {}),
        } }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível alterar os ativos.");
      setMessage(`${selected.size} ${selected.size === 1 ? "ativo atualizado" : "ativos atualizados"}.`);
      setSelectedIds(new Set()); setTargetType("keep"); setTargetCategory("keep");
      const destination = folders.find(folder => folder.key === targetCategory);
      if (destination) router.replace(runtime.href(destination.href));
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível alterar os ativos.");
    } finally { setSaving(false); }
  }
  const typeItems = [{ value: "keep", label: "Manter tipo" }, ...Object.entries(managementAssetTypeLabels).map(([value, label]) => ({ value, label }))];
  const folderItems = [{ value: "keep", label: "Manter categoria" }, ...folders.map(folder => ({ value: folder.key, label: folder.title }))];

  if (assets.length === 0 && files.length === 0) {
    return (
      <div className="rounded-lg bg-card px-6 py-12 text-center">
        <p className="font-heading text-base font-medium">
          Nenhum ativo disponível
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Os conteúdos aparecem aqui depois que forem publicados pela Directscal.
        </p>
      </div>
    );
  }

  return (
    <div className="relative space-y-6">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {categoryFilter ? (
          <Select
            value={category}
            disabled={saving}
            items={categoryItems}
            onValueChange={(value) => {
              if (typeof value === "string") {
                setCategory(value);
                clearSelection();
              }
            }}
          >
            <SelectTrigger
              aria-label="Filtrar por categoria"
              className="w-44 xl:w-56"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categories.map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        <div className="relative w-56 max-w-full min-w-24 xl:w-96">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            disabled={saving}
            onChange={(event) => { setQuery(event.currentTarget.value); clearSelection(); }}
            placeholder="Buscar por título ou conteúdo"
            aria-label="Buscar ativos"
            className="pl-8"
          />
        </div>
      </div>

      {canEdit && selected.size > 0 ? <TableSelectionBar anchor={anchor}><div role="region" className="flex max-w-full flex-wrap items-center gap-2 rounded-lg border bg-popover p-2 text-popover-foreground shadow-md" aria-label="Alterar ativos selecionados" aria-busy={saving}>
        <span className="text-sm tabular-nums">{selected.size} {selected.size === 1 ? "selecionado" : "selecionados"}</span>
        <Select value={targetType} items={typeItems} disabled={saving} onValueChange={value => { if (value) setTargetType(value); }}>
          <SelectTrigger aria-label="Novo tipo" className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>{typeItems.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={targetCategory} items={folderItems} disabled={saving} onValueChange={value => { if (value) setTargetCategory(value); }}>
          <SelectTrigger aria-label="Nova categoria" className="w-52"><SelectValue /></SelectTrigger>
          <SelectContent>{folderItems.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
        </Select>
        <Button onClick={applyChanges} disabled={saving || (targetType === "keep" && targetCategory === "keep")}>{saving ? "Salvando…" : "Aplicar alterações"}</Button>
        <Button variant="ghost" disabled={saving} onClick={() => { clearSelection(); }}>Limpar seleção</Button>
        {error ? <p role="alert" className="w-full text-sm text-destructive">{error}</p> : null}
        {targetCategory !== "keep" ? <p className="w-full text-sm text-muted-foreground">Os ativos selecionados serão movidos para a pasta {folders.find(folder => folder.key === targetCategory)?.title}.</p> : null}
      </div></TableSelectionBar> : null}

      {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}

      {filteredAssets.length === 0 && filteredFiles.length === 0 ? (
        <div className="rounded-lg bg-card px-6 py-12 text-center">
          <p className="font-heading text-base font-medium">
            Nenhum resultado encontrado
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Ajuste a busca ou selecione outra categoria.
          </p>
        </div>
      ) : (
        <ManagementAssetsTable anchor={anchor} fromHeader={fromHeader} assets={filteredAssets} files={filteredFiles} folders={folders} showCategory={showCategory} canEdit={canEdit} selected={selected} saving={saving} toggle={toggle} toggleAll={toggleAll} />
      )}
    </div>
  );
}
