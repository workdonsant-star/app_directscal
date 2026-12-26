import { Download } from "lucide-react";

import { DocumentTableOfContents } from "@/components/document-table-of-contents";
import { RichTextView } from "@/components/management-assets/rich-text-view";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { managementAssetTypeLabels, type ManagementAssetDocument } from "@/lib/contracts";
import { getRichTextOutline } from "@/lib/data/rich-text";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "long",
  year: "numeric",
});

function DownloadButton({ asset, href }: { asset: ManagementAssetDocument; href?: string }) {
  return (
    <Button
      variant="secondary"
      nativeButton={false}
      render={<a href={href ?? `/ativos-de-gestao/download/${asset.type}/${asset.id}`} download />}
    >
      <Download aria-hidden="true" className="size-4" />
      Baixar MD
    </Button>
  );
}

export function ManagementAssetDocumentView({
  asset,
  downloadHref,
  hideHeader = false,
}: {
  asset: ManagementAssetDocument;
  downloadHref?: string;
  hideHeader?: boolean;
}) {
  const tableOfContents = getRichTextOutline(asset.content)
    .filter((item) => item.level === 2)
    .map((item) => ({ href: `#${item.id}`, label: item.label }));
  const typeLabel = managementAssetTypeLabels[asset.type];

  return (
    <div className="grid w-full max-w-[1028px] grid-cols-1 lg:grid-cols-[220px_minmax(0,768px)] lg:gap-10">
      <aside className="hidden lg:block">
        <div className="sticky top-8">
          {tableOfContents.length > 0 ? (
            <DocumentTableOfContents
              ariaLabel={`Navegação do ${typeLabel}`}
              items={tableOfContents}
            />
          ) : null}
          <div className="mt-6">
            <DownloadButton asset={asset} href={downloadHref} />
          </div>
        </div>
      </aside>

      <article className="min-w-0">
        <div className="mb-6 lg:hidden">
          <DownloadButton asset={asset} href={downloadHref} />
        </div>
        {!hideHeader && <header className="border-b pb-8">
          <div className="flex flex-wrap items-center gap-2">
            {asset.category ? (
              <Badge className="rounded-[5px] bg-[rgba(173,229,23,0.36)] text-foreground">
                {asset.category}
              </Badge>
            ) : null}
          </div>

          <h1 className="mt-4 font-doc-heading text-doc-title">
            {asset.title}
          </h1>
          <p className="mt-[10px] max-w-2xl font-doc text-base leading-7 text-muted-foreground">
            {asset.summary}
          </p>
        </header>}

        <dl className="grid grid-cols-2 gap-x-8 gap-y-6 border-b py-7 sm:gap-x-10">
          <div className="min-w-0">
            <dt className="font-sans text-sm text-muted-foreground">
              Líder responsável
            </dt>
            <dd className="mt-2 flex min-h-8 items-center gap-2 text-sm font-medium">
              <Avatar>
                <AvatarImage src={asset.operationalOwnerAvatarUrl} alt="" />
                <AvatarFallback>{asset.operationalOwner.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("")}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 break-words">{asset.operationalOwner}</span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="font-sans text-sm text-muted-foreground">
              Versão
            </dt>
            <dd className="mt-2 flex min-h-8 items-center text-sm font-medium tabular-nums">
              {asset.versionNumber}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="font-sans text-sm text-muted-foreground">
              Atualizado em
            </dt>
            <dd className="mt-2 flex min-h-8 items-center text-sm font-medium tabular-nums">
              <time dateTime={asset.updatedAt}>
                {dateFormatter.format(new Date(asset.updatedAt))}
              </time>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="font-sans text-sm text-muted-foreground">
              Editado por
            </dt>
            <dd className="mt-2 flex min-h-8 items-center break-words text-sm font-medium">
              {asset.lastEditedBy ?? "Não registrado"}
            </dd>
          </div>
        </dl>

        <RichTextView
          content={asset.content}
          className="py-8"
          callouts={asset.type === "sop"}
        />
      </article>
    </div>
  );
}
