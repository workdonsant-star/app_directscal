import {
  BookOpen, ChevronRight, Clock3, FileText, History, ListChecks, ListTree,
  SquarePen, TableProperties, UserRound, type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { DocumentTableOfContents } from "@/components/document-table-of-contents";
import { RichTextView } from "@/components/management-assets/rich-text-view";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { managementAssetTypeLabels, type ManagementAssetDocument } from "@/lib/contracts";
import { getRichTextOutline } from "@/lib/data/rich-text";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "long",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

const pageIcons = { sop: ListChecks, playbook: BookOpen, governanca: FileText, raci: TableProperties };

function Property({ icon: Icon, label, children }: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-8 grid-cols-[minmax(0,9.75rem)_minmax(0,1fr)] items-center gap-x-3 py-1 max-sm:grid-cols-[42%_minmax(0,1fr)]">
      <dt className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {label}
      </dt>
      <dd className="flex min-w-0 items-center gap-2 wrap-anywhere tabular-nums">{children}</dd>
    </div>
  );
}

function DocumentProperties({ asset }: { asset: ManagementAssetDocument }) {
  return (
    <dl className="mt-5 border-b pb-5 text-sm">
      <Property icon={UserRound} label="Líder responsável">
        <Avatar size="sm" className="size-5">
          <AvatarImage src={asset.operationalOwnerAvatarUrl} alt="" />
          <AvatarFallback>{asset.operationalOwner.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("")}</AvatarFallback>
        </Avatar>
        <span>{asset.operationalOwner}</span>
      </Property>
      <Property icon={History} label="Versão">{asset.versionNumber}</Property>
      <Property icon={Clock3} label="Atualizado em">
        <time dateTime={asset.updatedAt}>{dateFormatter.format(new Date(asset.updatedAt))}</time>
      </Property>
      <Property icon={SquarePen} label="Editado por">{asset.lastEditedBy ?? "Não registrado"}</Property>
    </dl>
  );
}

export function ManagementAssetDocumentView({
  asset, titleField, summaryField, children, message,
}: {
  asset: ManagementAssetDocument;
  titleField?: ReactNode;
  summaryField?: ReactNode;
  children?: ReactNode;
  message?: ReactNode;
}) {
  const items = children ? [] : getRichTextOutline(asset.content)
    .filter(item => item.level === 2)
    .map(item => ({ href: `#${item.id}`, label: item.label }));
  const Icon = pageIcons[asset.type];
  const typeLabel = managementAssetTypeLabels[asset.type];
  const outline = items.length > 0 && (
    <DocumentTableOfContents ariaLabel="Seções do documento" items={items} />
  );

  return (
    <div className="@container min-w-0">
      <div className="grid grid-cols-[minmax(0,1fr)] pt-6 pb-28 @min-[1040px]:grid-cols-[minmax(3rem,1fr)_minmax(0,48rem)_minmax(14rem,1fr)] @sm:pt-10">
        <article className="mx-auto w-full max-w-3xl min-w-0 wrap-anywhere @min-[1040px]:col-start-2">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Icon aria-hidden="true" className="size-5" />
            {typeLabel}
          </div>
          <h1 className="font-doc-heading text-3xl font-bold tracking-tight @sm:text-doc-title @sm:leading-11">
            {titleField ?? asset.title}
          </h1>
          <div className="mt-2 font-doc text-doc-body leading-6 text-muted-foreground">
            {summaryField ?? <p>{asset.summary}</p>}
          </div>
          <DocumentProperties asset={asset} />
          {outline && (
            <details className="group mt-4 @min-[1040px]:hidden">
              <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-sm text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring">
                <ListTree aria-hidden="true" className="size-4 text-muted-foreground" />
                Nesta página
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground group-open:rotate-90" />
              </summary>
              <div className="mt-3 pl-6">{outline}</div>
            </details>
          )}
          {message}
          <div className="pt-7">
            {children ?? (
              <RichTextView
                content={asset.content}
                className="leading-7 text-foreground [&>h2:not(:first-child)]:pt-5"
                callouts={asset.type === "sop"}
              />
            )}
          </div>
        </article>
        {outline && (
          <aside className="sticky top-24 hidden max-h-[calc(100svh-9rem)] max-w-64 self-start overflow-y-auto pl-10 @min-[1040px]:block">
            <p className="mb-3 text-sm font-medium">Nesta página</p>
            <div className="[&_a]:border-l-2 [&_a]:border-border [&_a]:py-1 [&_a]:pl-3 [&_a]:wrap-anywhere [&_a[aria-current]]:border-foreground [&_nav]:gap-0">
              {outline}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
