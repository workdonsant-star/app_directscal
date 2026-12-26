"use client";

import {
  ArrowLeft,
  House,
  Rocket,
  Brain,
  TrendingUp,
  ClipboardList,
  FileChartColumn,
  FilePenLine,
  FileText,
  Files,
  ScrollText,
  Plug,
  PanelLeftClose,
  Sparkle,
  Building2,
  BookOpen,
  BookOpenText,
  Tags,
  ListTree,
  Megaphone,
  Settings,
  SquarePlus,
  ListChecks,
  UserRoundCheck,
  Users,
  Wallet,
} from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useAppRuntime } from "@/components/app-runtime";

import { PipelineNavigation, workPath } from "@/components/operations/navigation";
import { SidebarTools } from "@/components/sidebar-tools";
import { NavMain } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { SymbachLogo } from "@/components/symbach-logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

function SidebarNavigation({ children }: { children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    const scroller = viewport.current;
    const content = navigation.current;
    if (!scroller || !content) return;

    const measure = () => {
      setHasMore(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop > 1);
    };

    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(content);
    scroller.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", measure);
    };
  }, []);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <SidebarContent
        ref={viewport}
        className="px-3 scroll-pb-36 overscroll-contain group-data-[collapsible=icon]:overflow-y-auto"
      >
        <nav ref={navigation} aria-label="Navegação principal" className="shrink-0">
          {children}
        </nav>
      </SidebarContent>
      {hasMore && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-linear-to-b from-sidebar/0 via-sidebar/40 via-55% to-sidebar"
        />
      )}
    </div>
  );
}

function SettingsNavigation({ active, additionalLinks, onNavigate, demoMode, hideDemoCosts }: {
  hideDemoCosts: boolean;
  demoMode: boolean;
  active: boolean;
  additionalLinks: ComponentProps<typeof NavMain>["items"];
  onNavigate: () => void;
}) {
  const searchParams = useSearchParams();
  const costs = useAppRuntime().pathname(usePathname()) === "/configuracoes/custos";
  const requested = searchParams.get("secao");
  const section = requested === "meta" || requested === "empresa" || requested === "slack" || (!demoMode && requested === "meet")
    ? requested
    : Boolean(searchParams.get("slack")) ? "slack" : "setores";

  return (
    <NavMain
      label="Configurações"
      onNavigate={onNavigate}
      items={[
        { title: "Setores e lideranças", url: "/configuracoes", icon: Users, isActive: active && !costs && section === "setores" },
        { title: "Empresa", url: "/configuracoes?secao=empresa", icon: Building2, isActive: active && section === "empresa" },
        { title: "Slack", url: "/configuracoes?secao=slack", icon: Plug, isActive: active && section === "slack" },
        { title: "Meta Ads", url: "/configuracoes?secao=meta", icon: Plug, isActive: active && section === "meta" },
        ...(!demoMode ? [{ title: "Google Meet", url: "/configuracoes?secao=meet", icon: Plug, isActive: active && section === "meet" }] : []),
        ...(!hideDemoCosts ? [{ title: "Custos e produtividade", url: "/configuracoes/custos", icon: Wallet, isActive: costs }] : []),
        ...additionalLinks,
      ]}
    />
  );
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function AppSidebar({
  demoMode = false,
  hideDemoCosts = false,
  operationsNavigation,
  headerTools = <SidebarTools />,
  acquisitionEnabled = false,
  enabledModuleIds,
  user,
}: {
  demoMode?: boolean;
  hideDemoCosts?: boolean;
  operationsNavigation?: ReactNode;
  // Ações à direita do logo no desktop expandido e controle na borda da sidebar.
  headerTools?: ReactNode;
  acquisitionEnabled?: boolean;
  enabledModuleIds?: string[];
  user: {
    avatar?: string;
    company: string;
    id: string;
    initials?: string;
    name: string;
    avatarUrl?: string | null;
    role?: "superadmin" | "admin" | "cliente";
  };
}) {
  const runtime = useAppRuntime();
  const query = useSearchParams();
  const pathname = runtime.pathname(usePathname());
  const { isMobile, state, setOpenMobile } = useSidebar();
  const compact = !isMobile && state === "collapsed";
  // A animação de recolher e abrir só começa depois da primeira troca, para não rodar ao carregar a página.
  const [shownState, setShownState] = useState(state);
  const [animated, setAnimated] = useState(false);
  if (state !== shownState) {
    setShownState(state);
    setAnimated(true);
  }
  const closeMobileSidebar = () => setOpenMobile(false);
  const is = (url: string) => pathname === url || pathname.startsWith(`${url}/`);
  const sidebarUser = {
    ...user,
    avatar: user.avatarUrl ?? undefined,
    initials: user.initials ?? (getInitials(user.name) || "DS"),
  };
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const isSettings = pathname === "/configuracoes" || pathname.startsWith("/configuracoes/");
  const isOrganizationAdmin = user.role === "admin";
  const hasMaturity = enabledModuleIds === undefined || enabledModuleIds.includes("module_omdx");
  const isCollections = is("/omdx/diagnosticos") || /^\/omdx\/[^/]+\/(configurar|compartilhar)$/.test(pathname);
  const isReports = is("/relatorios") || is("/relatorio");
  const showSettingsLink = !isAdmin && !isOrganizationAdmin;
  const showSettingsNavigation = isSettings || (showSettingsLink && (is("/agentes") || isReports || (hasMaturity && isCollections)));
  const memoryLink = { title: "Memória", url: "/memoria-organizacional", icon: Brain, isActive: is("/memoria-organizacional") };
  const agentsLink = { title: "Agentes", url: "/agentes", icon: Sparkle, isActive: is("/agentes") };
  const work = [
    { title: "Visão geral", url: "/inicio", icon: House, isActive: is("/inicio") },
    { title: "Ofertas", url: demoMode ? "/operacoes/esteiras/kickoff" : workPath + "?quadro=kickoff", icon: Rocket,
      isActive: demoMode ? is("/operacoes/esteiras/kickoff") || is("/operacoes/ofertas") :
        pathname === workPath && query.get("quadro") === "kickoff" },
    ...(demoMode || user.role === "cliente" ? [
      { title: "Evolução empresarial", url: "/evolucao", icon: TrendingUp,
        isActive: is("/evolucao") || is("/operacoes/relatorio") },
      memoryLink,
    ] : []),
  ];
  const tools = [
    { title: "Assistente", url: "/assistente", icon: Sparkle, isActive: is("/assistente") },
    { title: "Rotinas", url: "/action-points", icon: ListChecks, isActive: is("/action-points") },
  ];
  const diagnosticLinks = [
    ...(hasMaturity ? [
      { title: "Coletas", url: "/omdx/diagnosticos", icon: SquarePlus, isActive: isCollections },
    ] : []),
    { title: "Relatórios", url: "/relatorios", icon: FileChartColumn, isActive: isReports },
  ];
  const assetLinks = [
    { title: "Biblioteca", url: "/ativos-de-gestao", icon: BookOpen, isActive: is("/ativos-de-gestao") && !is("/ativos-de-gestao/playbooks") && !is("/ativos-de-gestao/nomenclaturas") && !is("/ativos-de-gestao/squads") && !is("/ativos-de-gestao/processos") },
    { title: "Playbooks", url: "/ativos-de-gestao/playbooks", icon: BookOpenText, isActive: is("/ativos-de-gestao/playbooks") },
    { title: "Nomenclaturas", url: "/ativos-de-gestao/nomenclaturas", icon: Tags, isActive: is("/ativos-de-gestao/nomenclaturas") },
    ...(demoMode || user.role === "cliente" ? [
      { title: "Processos", url: "/ativos-de-gestao/processos", icon: ListTree, isActive: is("/ativos-de-gestao/processos") },
      { title: "Squads", url: "/ativos-de-gestao/squads", icon: Users, isActive: is("/ativos-de-gestao/squads") }] : []),
    ...(isOrganizationAdmin ? [...diagnosticLinks, ...tools] : []),
  ];
  const adminGroups = [
    ...(!demoMode && user.role === "superadmin" ? [{
      label: "Financeiro",
      items: [{
        title: "Caixa da DSC",
        url: "/admin/financeiro",
        icon: Wallet,
        isActive: pathname === "/admin/financeiro",
      }],
    }] : []),
    {
      label: "Empresas",
      items: [{
        title: "Empresas cadastradas",
        url: "/admin/empresas",
        icon: Building2,
        isActive: pathname === "/admin/empresas" || pathname.startsWith("/admin/empresas/"),
      }],
    },
    ...(user.role === "superadmin" ? [{
      label: "Metodologia",
      items: [{ title: "Modelos internos", url: "/admin/metodologia", icon: BookOpen, isActive: pathname === "/admin/metodologia" }],
    }] : []),
    {
      label: "Equipe",
      items: [{
        title: "Especialistas",
        url: "/admin/especialistas",
        icon: UserRoundCheck,
        isActive: pathname === "/admin/especialistas" || pathname.startsWith("/admin/especialistas/"),
      }],
    },
    ...(demoMode || user.role === "superadmin" ? [{
      label: "Agentes",
      items: [
          { title: "Contratos", url: "/admin/geradores/contratos", icon: ScrollText, isActive: pathname === "/admin/geradores/contratos" },
          { title: "Diagnósticos", url: "/admin/geradores/diagnosticos", icon: ClipboardList, isActive: pathname === "/admin/geradores/diagnosticos" },
          { title: "Documentos gerais", url: "/admin/geradores/documentos", icon: Files, isActive: pathname === "/admin/geradores/documentos" },
          { title: "Propostas", url: "/admin/geradores/propostas", icon: FilePenLine, isActive: pathname === "/admin/geradores/propostas" },
          { title: "SOPs", url: "/admin/geradores/sops", icon: FileText, isActive: pathname === "/admin/geradores/sops" },
        { title: "Motores de IA", url: "/admin/motores-de-ia", icon: Plug, isActive: pathname === "/admin/motores-de-ia" },
      ],
    }] : []),
    ...(acquisitionEnabled ? [{
      label: "Aquisição",
      items: [{
        title: "Campanhas",
        url: "/admin/campanhas",
        icon: Megaphone,
        isActive: pathname === "/admin/campanhas" || pathname.startsWith("/admin/campanhas/"),
      }],
    }] : []),
  ];

  return (
    <Sidebar collapsible="icon" className={cn("dark symbach-navigation [&_svg]:opacity-80 [&_svg:not([data-icon-color])]:text-muted-foreground [&_.lucide-sparkle]:fill-current", animated && "symbach-navigation-motion", headerTools && "symbach-navigation-with-tools")}>
      {/* O logo, as ferramentas e os títulos das capas compartilham o centro de 40px. */}
      <SidebarHeader className={cn("h-14 shrink-0 flex-row items-center px-5 py-0", headerTools && "md:h-20")}>
        <SymbachLogo compact={compact} />
        {headerTools && !isMobile && !compact && <div className="ml-auto -mr-2 flex items-center">{headerTools}</div>}
        <Button variant="ghost" size="icon" aria-label="Fechar menu" onClick={closeMobileSidebar} className="ml-auto hover:bg-sidebar-accent hover:text-sidebar-accent-foreground md:hidden">
          <PanelLeftClose aria-hidden="true" />
        </Button>
      </SidebarHeader>
      {isAdmin ? (
        <SidebarContent className="px-3">
          <nav aria-label="Navegação principal">
            {adminGroups.map((group) => (
              <NavMain
                key={group.label}
                label={group.label}
                items={group.items}
                onNavigate={closeMobileSidebar}
              />
            ))}
          </nav>
        </SidebarContent>
      ) : showSettingsNavigation ? (
        <SidebarNavigation>
          {showSettingsLink && <NavMain label={null} items={[{ title: "Voltar", url: "/inicio", icon: ArrowLeft }]} onNavigate={closeMobileSidebar} />}
          <Suspense fallback={null}>
            <SettingsNavigation hideDemoCosts={hideDemoCosts} demoMode={demoMode} active={isSettings} additionalLinks={demoMode || user.role === "cliente" ? [...diagnosticLinks, agentsLink, ...(!demoMode ? tools : [])] : diagnosticLinks} onNavigate={closeMobileSidebar} />
          </Suspense>
        </SidebarNavigation>
      ) : (
        <SidebarNavigation>
          <NavMain label="Trabalho" hideLabel items={work} onNavigate={closeMobileSidebar} />
          {demoMode ? operationsNavigation : <PipelineNavigation key={user.id} owner={user.role === "cliente"} />}
          <NavMain label="Ativos de gestão" items={assetLinks} onNavigate={closeMobileSidebar} />
        </SidebarNavigation>
      )}
      <SidebarFooter className="gap-1 px-3 pt-1 pb-4 [&>[data-sidebar=group]]:py-0">
        <div className="symbach-sidebar-profile flex items-center gap-2 px-2 group-data-[collapsible=icon]:flex-col">
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:w-full">
            <NavUser user={sidebarUser} />
          </div>
          {showSettingsLink && !showSettingsNavigation && (
            <IntentPrefetchLink
              href={runtime.href("/configuracoes")}
              aria-label="Configurações"
              title="Configurações"
              onClick={closeMobileSidebar}
              className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-8 shrink-0 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground")}
            >
              <Settings aria-hidden="true" />
            </IntentPrefetchLink>
          )}
        </div>
      </SidebarFooter>
      {/* Área de clique invisível na borda: só o cursor indica; sem linha nem divisão. */}
      {headerTools && (
        <SidebarRail aria-label={compact ? "Expandir navegação" : "Recolher navegação"}
          title={compact ? "Expandir navegação" : "Recolher navegação"}
          tabIndex={0}
          className="after:hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sidebar-ring" />
      )}
    </Sidebar>
  );
}
