"use client";

import { Check, Copy, Link2 } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function AdUrl({ task, detail = false }: { task: { id:string; offerId?:string|null }; detail?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState("");
  const params = new URLSearchParams({ sb_offer: task.offerId ?? "", sb_ad: task.id, utm_source: "meta" });
  const url = task.offerId
    ? `https://vendas.example/?${params}&utm_campaign={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}`
    : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
    } catch {
      input.current?.focus();
      input.current?.select();
    }
  }

  return (
    <div className={cn("relative z-10 flex min-w-0 max-w-full items-center gap-2 text-sm",
      detail ? "col-span-full h-8 w-full px-2" : "w-52")}>
      {detail && <span className="inline-flex items-center gap-2 text-muted-foreground"><Link2 className="size-4" />URL</span>}
      {url ? <>
        <input ref={input} aria-label="URL do anúncio" readOnly value={url} title={url} onFocus={event => event.target.select()}
          className="min-w-0 flex-1 truncate rounded bg-transparent text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        <button type="button" aria-label={copied === url ? "URL copiada" : "Copiar URL"} title="Copiar URL ilustrativa"
          onClick={copy} onBlur={() => setCopied("")}
          className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring">
          {copied === url ? <Check className="size-4" /> : <Copy className="size-4" />}
        </button>
      </> : <span className="text-muted-foreground" title="Sem oferta">—</span>}
    </div>
  );
}

