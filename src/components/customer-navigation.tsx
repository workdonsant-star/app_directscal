"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Activity, ArrowLeft, BookOpen, Brain, ChartNoAxesColumn, Check, ChevronDown, ClipboardList,
  FileChartColumn, House, Inbox, ListChecks, PanelsTopLeft, Rocket, Search, Settings,
  Sparkles, SquareActivity, X, type LucideIcon,
} from "lucide-react";

import { AgentMark } from "@/components/agent-mark";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { NavUser } from "@/components/nav-user";
import { ProjectBell } from "@/components/operations/project-bell";
import { ProjectConversation, useProjectScope } from "@/components/operations/project-conversation";
import { PersonalQueue, useDecisionQueue } from "@/components/operations/project-decisions";
import { PipelineNavigation, usePipelineShortcuts, workPath } from "@/components/operations/navigation";
import { costsLink, organizationLinks, settingsSection } from "@/components/settings/settings-navigation";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { WorkspaceSearch } from "./workspace-search";
import styles from "./workspace-navigation.module.css";

const Processes = dynamic(() => import("./ai-chat/ai-chat-workspace").then(m => m.AiChatWorkspace));
const Operations = dynamic(() => import("./operations/operations-brief").then(m => m.OperationsBrief));

const titles = {
  projetos: "Gestor de projetos",
  operacoes: "Gestor de operações",
  processos: "Especialista de processos",
};
type Specialist = keyof typeof titles;
type Panel = Specialist | "decisions";
type User = { id: string; name: string; company: string; role?: "cliente" | "admin" | "superadmin"; avatarUrl?: string | null };
const home = { title: "Hoje", url: "/inicio", icon: House };
const analytics = { title: "Analytics", url: "/inicio?painel=analytics", icon: ChartNoAxesColumn };
const offers = { title: "Ofertas", url: workPath + "?quadro=kickoff", icon: Rocket };
const routines = { title: "Rotinas", url: "/action-points", icon: ListChecks };
const memory = { title: "Memória", url: "/memoria-organizacional", icon: Brain };
const library = { title: "Biblioteca", url: "/ativos-de-gestao", icon: BookOpen };
const reports = { title: "Relatórios", url: "/relatorios", icon: FileChartColumn };
const profile = { title: "Meu perfil", url: "/perfil", icon: Settings };
const activity = { title: "Atividade dos agentes", url: "/atividade-dos-agentes", icon: Activity };
const setup = { title: "Configurações", url: "/configuracoes", icon: Settings };
const agentSettings = { title: "Agentes", url: "/agentes", icon: Sparkles };
const evolution = { title: "Evolução empresarial", url: "/evolucao", icon: ChartNoAxesColumn };
const small = "(max-width: 1099px)";
function subscribe(update: () => void) {
  const media = matchMedia(small);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

export function CustomerNavigation({ user, enabledModuleIds }: { user: User; enabledModuleIds?: string[] }) {
  const path = usePathname();
  const params = useSearchParams();
  const { state, setOpenMobile, openMobile, isMobile } = useSidebar();
  const compact = useSyncExternalStore(subscribe, () => matchMedia(small).matches, () => false);
  const owner = user.role === "cliente";
  const hasMaturity = !enabledModuleIds || enabledModuleIds.includes("module_omdx");
  const scope = useProjectScope();
  const shortcuts = usePipelineShortcuts(owner);
  const is = (root: string) => path === root || path.startsWith(root + "/");
  const maturity = is("/omdx") || is("/relatorios") || is("/relatorio");
  const collecting = is("/omdx/diagnosticos") || /^\/omdx\/[^/]+\/(configurar|compartilhar)$/.test(path);
  const configuring = owner && (is("/configuracoes") || is("/agentes") || is("/evolucao") || is("/operacoes/relatorio"));
  const panel = path === "/inicio" ? params.get("painel") : null;
  const organization = organizationLinks(path, settingsSection(params.get("secao"), params.get("slack")));
  const settings = [costsLink, agentSettings, evolution];
  const categories = [
    ["Playbooks", "playbooks"], ["Nomenclaturas", "nomenclaturas"],
    ...(owner ? [["Squads", "squads"], ["Processos", "processos"]] : []),
  ].map(([title, slug]) => ({ title, url: library.url + "/" + slug, icon: BookOpen }));
  const category = categories.find(c => is(c.url));
  const [expanded, expand] = useState(Boolean(category));
  const [previous, setPrevious] = useState(path);
  const [searching, search] = useState(false);
  const [selected, select] = useState<Panel | null>(null);
  const [serial, bump] = useState(0);
  const trigger = useRef<HTMLElement | null>(null);
  if (previous !== path) {
    setPrevious(path);
    if (category) expand(true);
    if (configuring || maturity) select(null);
  }
  const active = !scope && (selected === "projetos" || selected === "decisions") ? null : selected;
  const queue = useDecisionQueue(scope, active === "decisions");
  const panelClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (active && !compact && active !== "projetos") panelClose.current?.focus({ preventScroll: true });
  }, [active, compact]);
  const close = () => { setOpenMobile(false); search(false); };
  function closePanel() {
    select(null);
    trigger.current?.focus();
  }
  function toggle(id: Panel) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close();
    select(active === id ? null : id);
    if (id === "projetos") bump(n => n + 1);
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpenMobile(false);
        search(true);
      }
      if (event.key === "Escape" && active && !compact &&
        !Array.from(document.querySelectorAll('[role="dialog"]:not([data-workspace-panel]),[role="menu"],[role="listbox"],[data-slot="popover-content"]'))
          .some(element => !element.hasAttribute("data-closed") && element.getClientRects().length)) closePanel();
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [active, compact, setOpenMobile]);

  function item({ title, url, icon: Icon }: { title: string; url: string; icon: LucideIcon }, current = is(url)) {
    return <SidebarMenuItem key={url}>
      <SidebarMenuButton render={<IntentPrefetchLink href={url} />} tooltip={title} isActive={current}
        aria-current={current ? "page" : undefined} onClick={close}>
        <Icon /><span>{title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>;
  }
  const diagnostics = [
    ...(hasMaturity ? [
      { title: "Resultados", url: "/omdx", icon: ChartNoAxesColumn, active: is("/omdx") && !collecting },
      { title: "Coletas", url: "/omdx/diagnosticos", icon: ClipboardList, active: collecting },
    ] : []),
    { ...reports, active: is("/relatorios") || is("/relatorio") },
  ];
  const personal = { title: "Seu trabalho", url: "/inicio?painel=trabalho", icon: ListChecks };
  const secondary = !owner && scope ? personal : analytics;
  const specialists: Specialist[] = [];
  if (scope) specialists.push("projetos");
  if (owner) specialists.push("operacoes", "processos");
  const turn = scope && <SidebarMenuItem>
    <SidebarMenuButton tooltip="Sua vez" aria-label="Sua vez" aria-expanded={active === "decisions"}
      isActive={active === "decisions"} onClick={() => toggle("decisions")}>
      <Inbox /><span>Sua vez</span>
      {queue.count > 0 && <b className="ml-auto grid size-5 shrink-0 place-items-center rounded-full bg-primary text-xs font-medium text-primary-foreground tabular-nums group-data-[collapsible=icon]:hidden">{queue.count}</b>}
    </SidebarMenuButton>
  </SidebarMenuItem>;
  const menu = <>
    <DropdownMenuItem render={<Link href="/inicio" />} onClick={close}>
      <PanelsTopLeft />Operação{!maturity && <Check className="ml-auto" />}
    </DropdownMenuItem>
    {hasMaturity && <DropdownMenuItem render={<Link href="/omdx" />} onClick={close}>
      <SquareActivity />Maturidade{maturity && <Check className="ml-auto" />}
    </DropdownMenuItem>}
    {shortcuts.previewMenu}
    <DropdownMenuItem onClick={() => { setOpenMobile(false); search(true); }} aria-keyshortcuts="Control+K Meta+K">
      <Search />Buscar ou pedir<kbd className="ml-auto text-xs text-muted-foreground">⌘ K</kbd>
    </DropdownMenuItem>
    {scope && <DropdownMenuItem render={<Link href={activity.url} />} onClick={close}><Activity />{activity.title}</DropdownMenuItem>}
    {!hasMaturity && <DropdownMenuItem render={<Link href={reports.url} />} onClick={close}><FileChartColumn />Relatórios</DropdownMenuItem>}
  </>;
  const title = active === "decisions" ? "Sua vez" : active ? titles[active] : "";
  const heading = <>{active && active !== "decisions" && <AgentMark agent={active} large />}{title}</>;
  const content = <>
    {scope && <ProjectConversation key={scope} scope={scope} open={active === "projetos"} serial={serial} compact={compact} close={closePanel} />}
    {scope && active === "decisions" && <PersonalQueue scope={scope} queue={queue} close={closePanel} />}
    {active === "operacoes" && owner && <Operations close={closePanel} />}
    {active === "processos" && owner && <Processes compact user={{ id: user.id, name: user.name, avatar: user.avatarUrl ?? undefined }} />}
  </>;
  return <>
    <Sidebar collapsible="icon" className={styles.navigation} data-customer-navigation="">
      <SidebarHeader>
        <div className="flex items-center group-data-[collapsible=icon]:flex-col">
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:w-full">
            <NavUser user={{ ...user, initials: "DS", avatar: user.avatarUrl ?? undefined }}
              workspace={{ company: shortcuts.person ? "Prévia · " + shortcuts.person.name : user.company, menu, close }} />
          </div>
          <ProjectBell />
        </div>
      </SidebarHeader>
      <SidebarContent role="navigation" aria-label="Navegação principal">
        {configuring ? <div role="group" aria-label="Configurações" className="flex flex-col gap-4">
          <SidebarMenu>{item({ title: "Voltar", icon: ArrowLeft, url: "/inicio" })}</SidebarMenu>
          <SidebarMenu>
            <li className={styles.label}>Organização</li>
            {organization.map(link => item(link, link.isActive))}
          </SidebarMenu>
          <SidebarMenu>
            <li className={styles.label}>Operação</li>
            {settings.map(link => item(link, is(link.url) || link === evolution && is("/operacoes/relatorio")))}
          </SidebarMenu>
          {turn && <SidebarMenu>{turn}</SidebarMenu>}
        </div> : <>
          <SidebarMenu>
            {!maturity && item(home, path === home.url && !["analytics","trabalho"].includes(panel ?? ""))}
            {turn}
            {maturity ? diagnostics.map(link => item(link, link.active)) : item(secondary, panel === (secondary === personal ? "trabalho" : "analytics"))}
          </SidebarMenu>
          {!maturity && <>
            {specialists.length > 0 && <SidebarMenu role="group" aria-label="Agentes">
              <li className={styles.label}>Agentes</li>
              {specialists.map(id => <SidebarMenuItem key={id}>
                <SidebarMenuButton tooltip={titles[id]} aria-label={titles[id]} aria-expanded={active === id}
                  isActive={active === id} onClick={() => toggle(id)}>
                  <AgentMark agent={id} /><span>{titles[id]}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>)}
            </SidebarMenu>}
            <SidebarMenu>
              <li className={styles.label}>Operação</li>
              {item(offers, path === workPath && params.get("quadro") === "kickoff")}
              {item(routines)}
            </SidebarMenu>
            <PipelineNavigation shortcuts={shortcuts} />
            <SidebarMenu role="group" aria-label="Ativos de gestão">
              <li className={styles.label}>Conhecimento</li>
              <SidebarMenuItem>
                <SidebarMenuButton render={<IntentPrefetchLink href={library.url} />} tooltip={library.title}
                  onClick={close} isActive={is(library.url) && !category} aria-current={is(library.url) && !category ? "page" : undefined}>
                  <BookOpen /><span>Biblioteca</span>
                </SidebarMenuButton>
                <button type="button" className="absolute right-1 top-1 p-1 group-data-[collapsible=icon]:hidden"
                  aria-label="Categorias da Biblioteca" aria-expanded={expanded} onClick={() => expand(!expanded)}>
                  <ChevronDown size={14} className={expanded ? "rotate-180" : ""} />
                </button>
              </SidebarMenuItem>
              {expanded && (isMobile || state === "expanded") && categories.map(link => item(link))}
              {owner && item(memory)}
            </SidebarMenu>
          </>}
        </>}
      </SidebarContent>
      {!configuring && <SidebarFooter>
        <SidebarMenu>{item(owner ? setup : { ...profile, title: "Configurações" })}</SidebarMenu>
      </SidebarFooter>}
      <SidebarRail aria-label={state === "expanded" ? "Recolher navegação" : "Expandir navegação"}
        aria-expanded={state === "expanded"} tabIndex={0} title="" className={styles.railToggle} />
    </Sidebar>
    {scope && isMobile && !openMobile && !active && !configuring && <Button
      className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full" onClick={() => toggle("decisions")}>
      <Inbox />Sua vez · {queue.count}
    </Button>}
    {searching && <WorkspaceSearch scope={scope} close={close} owner={owner} shortcuts={shortcuts}
      agents={specialists.map(id => ({ id, title: titles[id] }))} choose={toggle}
      pages={[home, analytics, ...(secondary === personal ? [personal] : []), offers, routines,
        library, ...categories, ...diagnostics, profile,
        ...(scope ? [activity] : []), ...(owner ? [memory, ...organization, ...settings] : [])]} />}
    {compact ? <Sheet open={!!active} onOpenChange={open => { if (!open) closePanel(); }}>
      <SheetContent side="left" showCloseButton={false} className="flex flex-col gap-3 overflow-hidden bg-background p-5 text-sm data-[side=left]:w-[min(92vw,440px)]">
        <div className="flex items-center justify-between gap-2">
          <SheetTitle className="flex items-center gap-2">{heading}</SheetTitle>
          <Button variant="ghost" size="icon-sm" aria-label={active === "projetos" ? "Fechar conversa" : "Fechar"} onClick={closePanel}><X /></Button>
        </div>
        <SheetDescription className="sr-only">{title}</SheetDescription>
        {content}
      </SheetContent>
    </Sheet> : <div className={styles.turnSlot} data-open={!!active} inert={!active}>
      <aside data-workspace-panel="" aria-label={title} role={active === "decisions" ? "dialog" : undefined}
        className="absolute inset-y-0 right-2 flex w-(--turn-width) flex-col gap-4 overflow-hidden rounded-xl bg-background px-6 py-8 text-sm">
        <div className="flex min-h-8 shrink-0 items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">{heading}</h2>
          <Button ref={panelClose} variant="ghost" size="icon-sm" aria-label={active === "projetos" ? "Fechar conversa" : "Fechar"} onClick={closePanel}><X /></Button>
        </div>
        {content}
      </aside>
    </div>}
  </>;
}
