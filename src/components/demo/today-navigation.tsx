"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useTheme } from "next-themes";
import {
  BookOpen,
  Brain,
  House,
  ChartNoAxesColumn,
  Check,
  ChevronsUpDown,
  ChevronDown,
  ArrowLeft,
  ClipboardList,
  FileChartColumn,
  Inbox,
  ListChecks,
  PanelsTopLeft,
  Rocket,
  Settings,
  Sparkles,
  SquareActivity,
  X,
  type LucideIcon,
} from "lucide-react";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { integrationApps } from "@/components/settings/integration-apps";
import { costsLink, integrationPath, organizationLinks, settingsSection } from "@/components/settings/settings-navigation";
import { useToday } from "./today-context";
import { TurnDecisions } from "./turn-decisions";
import { DemoDrNavigation, DemoPersonPicker } from "./demo-dr-navigation";
import { DemoDrAvatar } from "./demo-dr-person";
import { AgentConversation, AgentMark } from "./agent-conversation";
import { specialistNames } from "./agent-conversation-data";
import { demoSpecialist, type DemoSpecialist } from "@/lib/contracts/local-agents";
import { useDemo } from "./demo-store";
import { demoDrBoardIdentity, demoDrPipelineIds } from "@/lib/data/demo/demo-dr-operations";
import styles from "@/components/workspace-navigation.module.css";

const secondary = [
  ["Assistente", "agente"],
  ["Iniciativas", "projetos"],
  ["Playbooks", "ativos-de-gestao/playbooks"],
  ["Nomenclaturas", "ativos-de-gestao/nomenclaturas"],
  ["Squads", "ativos-de-gestao/squads"],
  ["Processos", "ativos-de-gestao/processos"],
];

function TurnPanel({ floating }: { floating: boolean }) {
  const { open, agent, setOpen, pending, person } = useToday();
  const compact = useCompact();
  const title = agent ? specialistNames[agent] : "Sua vez";
  const visible = open || !!agent;
  const content = agent
    ? <AgentConversation key={agent} agent={agent} compact={compact} />
    : <TurnDecisions key={person} compact={compact} />;
  return (
    <>
      {floating && <Button className="fixed left-1/2 bottom-4 z-20 -translate-x-1/2 rounded-full md:hidden" onClick={() => setOpen(true)}>
        <Inbox />
        Sua vez · {pending.length}
      </Button>}
      {compact ? (
        <Sheet open={visible} onOpenChange={next => { if (!next) setOpen(false); }}>
          <SheetContent
            side="left"
            initialFocus={false}
            overlayClassName="duration-300 motion-reduce:transition-none"
            className="flex flex-col gap-3 overflow-hidden bg-background p-5 data-[side=left]:w-[min(92vw,440px)] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] data-ending-style:duration-[260ms] motion-reduce:transition-none"
          >
            <SheetTitle className="flex items-center gap-2 pr-6">
              {agent && <AgentMark agent={agent} large />}{title}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {agent ? "Conversa e histórico de ações na demo" : "Revise e responda às propostas do agente."}
            </SheetDescription>
            {content}
          </SheetContent>
        </Sheet>
      ) : (
        <div className={styles.turnSlot} data-open={visible} inert={!visible}>
          <aside
            aria-label={title}
            className="absolute inset-y-0 right-2 flex w-(--turn-width) flex-col overflow-hidden rounded-xl bg-background px-6 py-8"
          >
            <div className="mb-4 flex min-h-8 shrink-0 items-center justify-between gap-2">
              <h2 className={agent ? "flex items-center gap-2.5 text-lg font-bold tracking-tight" : "text-ui-page"}>
                {agent && <AgentMark agent={agent} large />}{title}
              </h2>
              <Button aria-label={`Fechar ${title}`} variant="ghost" size="icon-sm" onClick={() => setOpen(false)}>
                <X />
              </Button>
            </div>
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
function useCompact() {
  const [compact, set] = useState(false);
  useEffect(() => {
    const media = matchMedia("(max-width: 1099px)");
    const update = () => set(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return compact;
}
type Props = {
  pathname: string;
  user: { name: string; company: string; avatarUrl?: string | null; initials: string };
};
export function TodayNavigation(props: Props) {
  return (
    <>
      <Suspense fallback={null}>
        <Navigation {...props} />
      </Suspense>
      {props.pathname !== "/demo/agentes" && <TurnPanel floating={!props.pathname.startsWith("/demo/configuracoes")} />}
    </>
  );
}
function Navigation({ pathname, user }: Props) {
  const { setOpenMobile, state: sidebarState } = useSidebar();
  const expanded = sidebarState === "expanded";
  const { state } = useDemo();
  const { theme, setTheme } = useTheme();
  const { open, setOpen, agent, setPanel, pending, person, rows, name } = useToday();
  const [search, showSearch] = useState(false);
  const [library, setLibrary] = useState(pathname.startsWith("/demo/ativos-de-gestao"));
  const [query, setQuery] = useState("");
  const params = useSearchParams();
  const settings = organizationLinks(pathname.slice("/demo".length), settingsSection(params.get("secao")));
  const maturity = !person && /^\/demo\/(pesquisas|relatorios|relatorio)(\/|$)/.test(pathname);
  const agents = pathname === "/demo/agentes";
  const configuring = !person && (pathname.startsWith("/demo/configuracoes") || agents);
  const panel = pathname === "/demo" ? params.get("painel") : null;
  const close = () => {
    setOpenMobile(false);
    showSearch(false);
    setQuery("");
  };
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        showSearch(true);
      }
      if (e.key === "Escape" && !e.defaultPrevented) {
        // O Select do Base UI pode manter a lista fechada montada.
        const overlays = document.querySelectorAll('[role="dialog"], [role="menu"], [role="listbox"]');
        if (!Array.from(overlays).some(element => element.getClientRects().length > 0)) setOpen(false);
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [setOpen]);
  function showAgent(id: DemoSpecialist) {
    close();
    setPanel(agent === id ? null : id);
  }
  function item(title: string, path: string, Icon: LucideIcon, active = pathname === "/demo/" + path) {
    return (
      <SidebarMenuItem key={path}>
        <SidebarMenuButton
          tooltip={title}
          isActive={active}
          aria-current={active ? "page" : undefined}
          render={
            <IntentPrefetchLink
              href={path ? (path.startsWith("?") ? "/demo" + path : "/demo/" + path) : "/demo"}
            />
          }
          onClick={() => {
            if (agent && (path.startsWith("configuracoes") || path === "agentes")) setPanel(null);
            close();
          }}
        >
          <Icon />
          <span>{title}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }
  const turn = (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip="Sua vez"
        aria-expanded={open}
        onClick={() => {
          close();
          setOpen(!open);
        }}
      >
        <Inbox />
        <span>Sua vez</span>
        {pending.length > 0 && (
          <b className="ml-auto grid size-5 shrink-0 place-items-center rounded-full bg-primary text-xs leading-none font-medium text-primary-foreground tabular-nums group-data-[collapsible=icon]:hidden">
            {pending.length}
          </b>
        )}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
  const links = [
    ["Hoje", ""],
    ["Ofertas", "operacoes/esteiras/kickoff"],
    ["Biblioteca", "ativos"],
    ["Memória", "memoria-organizacional"],
    ...secondary,
    ["Ads prontos", "operacoes/esteiras/ads-prontos"],
    ...demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds)
      .filter((id) => id !== "kickoff")
      .map((id) => [demoDrBoardIdentity(id, state.drBoardViews).name, "operacoes/esteiras/" + id]),
    ...(person
      ? [["Seu trabalho", "?painel=trabalho"]]
      : [
          ["Analytics", "?painel=analytics"],
          ["Agentes", "agentes"],
          ["Evolução empresarial", "evolucao"],
          ["Rotinas", "action-points"],
          ["Coletas", "pesquisas"],
          ...[...settings, costsLink].map(({ title, url }) => [title, url.slice(1)]),
          ...(query.trim() ? integrationApps.map(app => [app.name + " · Integrações", integrationPath.slice(1) + "&app=" + app.id]) : []),
        ]),
    ...rows.map((r) => [r.offer + " · " + r.title, "?iniciativa=" + r.id]),
  ];
  return (
    <>
      <Sidebar collapsible="icon" className={styles.navigation} data-demo-navigation="">
        <SidebarHeader>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={"Abrir menu de " + name}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left group-data-[collapsible=icon]:px-0"
            >
              {person ? (
                <DemoDrAvatar name={name} className="size-8" />
              ) : (
                <Avatar>
                  <AvatarImage src={user.avatarUrl ?? undefined} />
                  <AvatarFallback>{user.initials}</AvatarFallback>
                </Avatar>
              )}
              <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                <strong className="block truncate text-sm font-semibold">{name}</strong>
                <span className="block truncate text-xs text-muted-foreground">
                  {person === "external" ? "Outra empresa" : user.company}
                </span>
              </span>
              <ChevronsUpDown className="size-4 group-data-[collapsible=icon]:hidden" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              {!person && (
                <>
                  <DropdownMenuItem render={<Link href="/demo" />} onClick={close}>
                    <PanelsTopLeft />
                    Operação{!maturity && <Check className="ml-auto" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem render={<Link href="/demo/pesquisas/resultados" />} onClick={close}>
                    <SquareActivity />
                    Maturidade{maturity && <Check className="ml-auto" />}
                  </DropdownMenuItem>
                </>
              )}
              <DemoPersonPicker />
              <DropdownMenuItem render={<Link href="/demo/perfil" />} onClick={close}>
                Meu perfil
              </DropdownMenuItem>
              {["light", "dark", "system"].map((t, i) => (
                <DropdownMenuItem key={t} onClick={() => setTheme(t)}>
                  Tema {["claro", "escuro", "do sistema"][i]}
                  {theme === t && <Check className="ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarHeader>
        <SidebarContent role="navigation" aria-label="Navegação principal">
          {configuring ? (
            <div role="group" aria-label="Configurações" className="flex flex-col gap-4">
              <SidebarMenu>{item("Voltar", "", ArrowLeft)}</SidebarMenu>
              <SidebarMenu>
                <li className={styles.label}>Organização</li>
                {settings.map(({ title, url, icon, isActive }) => item(title, url.slice(1), icon, isActive))}
              </SidebarMenu>
              <SidebarMenu>
                <li className={styles.label}>Operação</li>
                {item(costsLink.title, costsLink.url.slice(1), costsLink.icon)}
                {item("Agentes", "agentes", Sparkles)}
                {item("Evolução empresarial", "evolucao", ChartNoAxesColumn)}
              </SidebarMenu>
              {!agents && <SidebarMenu>{turn}</SidebarMenu>}
            </div>
          ) : (
            <>
              <SidebarMenu>
                {!maturity && item("Hoje", "", House, pathname === "/demo/hoje" || (pathname === "/demo" && panel !== (person ? "trabalho" : "analytics")))}
                {!agents && turn}
                {maturity ? (
                  <>
                    {item("Resultados", "pesquisas/resultados", ChartNoAxesColumn)}
                    {item("Coletas", "pesquisas", ClipboardList)}
                    {item("Relatórios", "relatorios", FileChartColumn)}
                  </>
                ) : person ? (
                  item("Seu trabalho", "?painel=trabalho", ListChecks, panel === "trabalho")
                ) : (
                  item("Analytics", "?painel=analytics", ChartNoAxesColumn, panel === "analytics")
                )}
              </SidebarMenu>
              {!maturity && (
                <>
                  {!person && (
                    <SidebarMenu role="group" aria-label="Agentes">
                      <li className={styles.label}>Agentes</li>
                      {demoSpecialist.options.map(id => (
                        <SidebarMenuItem key={id}>
                          <SidebarMenuButton
                            tooltip={specialistNames[id]}
                            aria-label={specialistNames[id]}
                            aria-expanded={agent === id}
                            isActive={agent === id}
                            onClick={() => showAgent(id)}
                          >
                            <AgentMark agent={id} />
                            <span>{specialistNames[id]}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                  )}
                  <SidebarMenu>
                    <li className={styles.label}>Operação</li>
                    {item("Ofertas", "operacoes/esteiras/kickoff", Rocket)}
                    {!person && item("Rotinas", "action-points", ListChecks)}
                  </SidebarMenu>
                  <DemoDrNavigation pathname={pathname} />
                  <SidebarMenu role="group" aria-label="Ativos de gestão">
                    <li className={styles.label}>Conhecimento</li>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        render={<IntentPrefetchLink href="/demo/ativos" />}
                        tooltip="Biblioteca"
                        isActive={pathname === "/demo/ativos"}
                        aria-current={pathname === "/demo/ativos" ? "page" : undefined}
                        onClick={close}
                      >
                        <BookOpen />
                        <span>Biblioteca</span>
                      </SidebarMenuButton>
                      <button
                        className="absolute right-1 top-1.5 p-1 group-data-[collapsible=icon]:hidden"
                        aria-label="Categorias da Biblioteca"
                        aria-expanded={library}
                        onClick={() => setLibrary(!library)}
                      >
                        <ChevronDown size={14} className={library ? "rotate-180" : ""} />
                      </button>
                    </SidebarMenuItem>
                    {library && secondary.slice(2).map(([label, path]) => item(label, path, BookOpen))}
                    {item("Memória", "memoria-organizacional", Brain)}
                  </SidebarMenu>
                </>
              )}
            </>
          )}
        </SidebarContent>
        {!configuring && <SidebarFooter>
          <SidebarMenu>
            {item(
              "Configurações",
              person ? "perfil" : "configuracoes",
              Settings,
              !!person && pathname === "/demo/perfil",
            )}
          </SidebarMenu>
        </SidebarFooter>}
        <SidebarRail
          aria-label={expanded ? "Recolher navegação" : "Expandir navegação"}
          aria-expanded={expanded}
          tabIndex={0}
          title=""
          className={styles.railToggle}
        />
      </Sidebar>
      <Dialog open={search} onOpenChange={showSearch}>
        <DialogContent>
          <DialogTitle>Buscar ou pedir</DialogTitle>
          <DialogDescription>Encontre uma página, uma oferta ou consulte o assistente.</DialogDescription>
          <Input
            aria-label="Busca"
            placeholder="Buscar na operação"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Link href="/demo/agente" onClick={close} className="flex items-center gap-2 text-sm">
            <Sparkles className="size-4" />
            Abrir assistente
          </Link>
          <div className="max-h-[45vh] overflow-auto">
            {!person && !configuring && !maturity && demoSpecialist.options
              .filter(id => specialistNames[id].toLowerCase().includes(query.trim().toLowerCase()))
              .map(id => (
                <button key={id} className="flex w-full items-center gap-2 rounded-md p-2 text-sm hover:bg-muted" onClick={() => showAgent(id)}>
                  <AgentMark agent={id} />{specialistNames[id]}
                </button>
              ))}
            {links
              .filter(([title]) => title.toLowerCase().includes(query.trim().toLowerCase()))
              .map(([title, path]) => (
                <Link
                  key={path}
                  className="block rounded-md p-2 text-sm hover:bg-muted"
                  href={path ? (path.startsWith("?") ? "/demo" + path : "/demo/" + path) : "/demo"}
                  onClick={close}
                >
                  {title}
                </Link>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
