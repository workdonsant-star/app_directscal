"use client";

import {
  ClipboardList,
  ClipboardCheck,
  FilePenLine,
  FileText,
  Files,
  ScrollText,
  Plug,
  PanelLeftClose,
  Building2,
  BookOpen,
  Megaphone,
  UserRoundCheck,
  Wallet,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useAppRuntime } from "@/components/app-runtime";

import { SidebarTools } from "@/components/sidebar-tools";
import { NavMain } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import { SymbachLogo } from "@/components/symbach-logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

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
  headerTools = <SidebarTools />,
  acquisitionEnabled = false,
  user,
}: {
  demoMode?: boolean;
  // Ações à direita do logo no desktop expandido e controle na borda da sidebar.
  headerTools?: ReactNode;
  acquisitionEnabled?: boolean;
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
  const sidebarUser = {
    ...user,
    avatar: user.avatarUrl ?? undefined,
    initials: user.initials ?? (getInitials(user.name) || "DS"),
  };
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
        ...(!demoMode && user.role === "superadmin" ? [{ title: "Central de Qualidade", url: "/admin/qualidade",
          icon: ClipboardCheck, isActive: pathname === "/admin/qualidade" }] : []),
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
        {headerTools && !compact && !isMobile && <div className="ml-auto -mr-2 flex items-center">{headerTools}</div>}
        <Button variant="ghost" size="icon" aria-label="Fechar menu" onClick={closeMobileSidebar} className="ml-auto hover:bg-sidebar-accent hover:text-sidebar-accent-foreground md:hidden">
          <PanelLeftClose aria-hidden="true" />
        </Button>
      </SidebarHeader>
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
      <SidebarFooter className="gap-1 px-3 pt-1 pb-4 [&>[data-sidebar=group]]:py-0">
        <div className="symbach-sidebar-profile flex items-center gap-2 px-2 group-data-[collapsible=icon]:flex-col">
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:w-full">
            <NavUser user={sidebarUser} />
          </div>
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
