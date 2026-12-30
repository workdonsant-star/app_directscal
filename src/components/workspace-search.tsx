"use client";

import Link from "next/link";
import { useRef, useState, type ComponentProps } from "react";
import { Sparkles, X } from "lucide-react";
import { AgentMark } from "./agent-mark";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { TaskResults } from "./operations/project-team";
import { integrationApps } from "./settings/integration-apps";
import { integrationPath } from "./settings/settings-navigation";

type Page = { title: string; url: string };
const normalize = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
const result = "flex w-full items-center gap-2 rounded-md p-2 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";

export function WorkspaceSearch({ scope, close, owner, pages, agents, choose }: {
  scope?: string;
  close: () => void;
  owner: boolean;
  pages: Page[];
  agents: { id: ComponentProps<typeof AgentMark>["agent"]; title: string }[];
  choose: (id: ComponentProps<typeof AgentMark>["agent"]) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [query, set] = useState("");
  const term = normalize(query.trim());
  const filter = ({ title }: { title: string }) => normalize(title).includes(term);
  const links = [
    ...pages, { title: "Iniciativas", url: "/iniciativas" },
    ...(owner && term ? integrationApps.map(app => ({ title: app.name + " · Integrações", url: integrationPath + "&app=" + app.id })) : []),
  ].filter(filter);
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent initialFocus={field}>
      <div className="flex items-center justify-between">
        <DialogTitle>Buscar ou pedir</DialogTitle>
        <Button variant="ghost" size="icon-sm" aria-label="Fechar busca" onClick={close}><X /></Button>
      </div>
      <DialogDescription>Encontre uma página{scope ? ", uma tarefa" : ""} ou consulte o assistente.</DialogDescription>
      <Input ref={field} type="search" aria-label="Busca" placeholder="Buscar na operação" maxLength={200}
        value={query} onChange={event => set(event.target.value)} />
      <Link href="/assistente" onClick={close} className={result}><Sparkles className="size-4" />Abrir assistente</Link>
      <div className="max-h-[45svh] overflow-auto p-1">
        {agents.filter(filter).map(agent => <button type="button" key={agent.id} className={result} onClick={() => choose(agent.id)}>
          <AgentMark agent={agent.id} />{agent.title}
        </button>)}
        {links.map(({ title, url }) => <Link prefetch={false} key={url} href={url} className={result} onClick={close}>{title}</Link>)}
        {!scope && !links.length && !agents.some(filter) && <p role="status">Nenhum resultado.</p>}
        {scope && term && <TaskResults scope={scope} query={query} />}
      </div>
    </DialogContent>
  </Dialog>;
}
