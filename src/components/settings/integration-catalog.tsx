"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { integrationApps as apps, type IntegrationId } from "./integration-apps";

const labels = {
  connected: ["Conectada", "Gerenciar"],
  available: ["Não conectada", "Conectar"],
  attention: ["Requer atenção", "Revisar"],
  unavailable: ["Indisponível", "Ver detalhes"],
  error: ["Falha na consulta", "Verificar"],
  local: ["Contas reais", "Ver contas"],
  planned: ["Planejada", ""],
} as const;

type Integration = {
  status: keyof typeof labels;
  panel?: ReactNode;
  href?: string;
};
export type Integrations = Record<IntegrationId, Integration>;

const filters = [
  { value: "all", title: "Todas" },
  { value: "connected", title: "Conectadas" },
  { value: "available", title: "Disponíveis" },
] as const;

function searchable(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function IntegrationCard({ app, integration }: { app: typeof apps[number]; integration: Integration }) {
  const { status, panel, href } = integration;
  const [label, action] = labels[status];
  const name = action + " " + app.name;
  const logo = <Image src={app.logo} alt="" width={36} height={36} unoptimized className="size-9 shrink-0 object-contain" />;
  return (
    <article aria-label={app.name} className="flex min-w-0 flex-col gap-4 rounded-xl bg-card p-5">
      <div className="flex items-center gap-3.5">
        {logo}
        <div>
          <h2 className="text-ui-title font-semibold">{app.name}</h2>
          <p className="text-sm text-muted-foreground">{app.category}</p>
        </div>
      </div>
      <p className="grow text-sm leading-relaxed text-muted-foreground">{app.description}</p>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 pt-1">
        <span className={cn("inline-flex items-center gap-2 text-sm text-muted-foreground", status === "connected" && "text-foreground")}>
          <span aria-hidden="true" className={cn("size-2 rounded-full bg-muted-foreground/50",
            status === "connected" && "bg-chart-positive",
            (status === "attention" || status === "error") && "bg-ap-attention")} />
          {label}
        </span>
        {panel ? (
          <Dialog>
            <DialogTrigger render={<Button variant="outline" aria-label={name} />}>{action}</DialogTrigger>
            <DialogContent className="max-h-[90dvh] max-w-lg gap-5 overflow-y-auto p-6">
              <div className="flex items-center gap-3">
                {logo}
                <DialogTitle className="grow">{app.name}</DialogTitle>
                <DialogClose render={<Button variant="ghost" size="icon-sm" aria-label="Fechar" />}><X /></DialogClose>
              </div>
              <DialogDescription>{app.description}</DialogDescription>
              {panel}
            </DialogContent>
          </Dialog>
        ) : href && (
          <Link className={buttonVariants({ variant: "outline" })} href={href} prefetch={false} aria-label={name}>{action}</Link>
        )}
      </div>
    </article>
  );
}

export function IntegrationCatalog({ integrations, description, initialQuery = "" }: {
  integrations: Integrations;
  description: string;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState("all");
  const term = searchable(query.trim()).replace(/^api (d[ao] )?/, "");
  const results = apps.filter(app => searchable([app.name, app.category, app.description, app.keywords, "API"].join(" ")).includes(term));
  const groups = filters.map(item => ({
    ...item,
    apps: results.filter(({ id }) => {
      const { status } = integrations[id];
      if (item.value === "connected") return status === "connected" || status === "attention";
      if (item.value === "available") return status === "available" || status === "local";
      return true;
    }),
  }));

  const visible = groups.find(group => group.value === filter)?.apps ?? [];
  const empty = term ? "Nenhuma integração encontrada"
    : filter === "connected" ? "Nenhuma integração conectada" : "Nenhuma integração disponível para conectar";

  return (
    <>
      <AppPageHeader variant="cover" title="Integrações" description={description} />
      <Tabs value={filter} onValueChange={value => setFilter(String(value))} className="@container min-w-0 gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <TabsList variant="selector" aria-label="Filtrar integrações" className="max-w-full max-sm:gap-2">
            {groups.map(group => (
              <TabsTrigger key={group.value} value={group.value} className="dark:data-active:text-foreground">
                {group.title}
                <span aria-hidden="true" className="text-xs text-muted-foreground tabular-nums max-sm:hidden">{group.apps.length}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="relative w-full @2xl:w-64">
            <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Buscar integrações" placeholder="Buscar integrações" className="px-9 focus-visible:ring-2 focus-visible:ring-ring"
              value={query} onChange={event => setQuery(event.target.value)} />
            {query && <Button variant="ghost" size="icon" className="absolute top-0 right-0" aria-label="Limpar busca" onClick={() => setQuery("")}><X /></Button>}
          </div>
        </div>
        <TabsContent key={filter} value={filter}>
          {visible.length ? (
            <div className="grid grid-cols-1 gap-4 @min-[38rem]:grid-cols-2 @min-[58rem]:grid-cols-3">
              {visible.map(app => <IntegrationCard key={app.id} app={app} integration={integrations[app.id]} />)}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 border-t py-16 text-center">
              <p role="status" className="text-ui-title">{empty}</p>
              <Button variant="outline" onClick={() => { setQuery(""); setFilter("all"); }}>Ver todas as integrações</Button>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </>
  );
}
