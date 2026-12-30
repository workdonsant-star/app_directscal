"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useAppRuntime } from "@/components/app-runtime";
import { useProfileConfirmation } from "@/components/profile/profile-confirmation";
import { nextTheme } from "@/components/theme-cycle";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Check, ChevronsUpDown, LogOutIcon, Monitor, Moon, Sun, UserRound } from "lucide-react";

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function NavUser({
  user, workspace,
}: {
  workspace?: { menu: ReactNode; company: string; close: () => void };
  user: {
    avatar?: string;
    id: string;
    initials: string;
    name: string;
    role?: "superadmin" | "admin" | "cliente";
  };
}) {
  const router = useRouter();
  const runtime = useAppRuntime();
  useEffect(() => {
    function refresh() { if (document.visibilityState === "visible") router.refresh(); }
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => { window.removeEventListener("focus", refresh); window.clearInterval(timer); };
  }, [router]);
  const { isMobile } = useSidebar();
  const { theme, setTheme } = useTheme();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const selectedTheme = mounted ? theme : undefined;
  const themeChoice = selectedTheme === "light" || selectedTheme === "dark" ? selectedTheme : "system";
  const confirmed = useProfileConfirmation()?.profile;
  const displayName = confirmed?.name ?? user.name;
  const displayAvatar = confirmed ? confirmed.avatarUrl ?? undefined : user.avatar;
  const displayInitials = getInitials(displayName) || user.initials;

  async function handleSignOut() {
    setIsSigningOut(true);

    if (runtime.signOut) {
      await runtime.signOut();
      setIsSigningOut(false);
      return;
    }

    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    await signOut({ callbackUrl: "/entrar", redirect: false }).catch(
      () => null,
    );
    router.push("/entrar");
    router.refresh();
  }

  const avatar = (
    <Avatar className={workspace ? "size-8" : "size-5 rounded-full"}>
      <AvatarImage src={displayAvatar} alt="" />
      <AvatarFallback className="rounded-full text-xs">{displayInitials}</AvatarFallback>
    </Avatar>
  );

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Abrir menu de ${displayName}`}
            render={workspace
              ? <button className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left group-data-[collapsible=icon]:px-0" />
              : <SidebarMenuButton size="lg" className="h-8 gap-2 px-2 py-0 transition-none" />}
          >
            {avatar}
            {workspace ? <>
              <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                <strong className="block truncate text-sm font-semibold">{displayName}</strong>
                <span className="block truncate text-xs text-muted-foreground">{workspace.company}</span>
              </span>
              <ChevronsUpDown className="size-4 group-data-[collapsible=icon]:hidden" />
            </> : <span className="min-w-0 flex-1 truncate text-left text-sm">{displayName}</span>}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-56 rounded-lg"
            side={workspace ? "bottom" : isMobile ? "top" : "right"}
            align={workspace ? "start" : "end"}
            sideOffset={4}
          >
            {workspace?.menu}
            <DropdownMenuItem onClick={workspace?.close} render={<Link href={runtime.href(user.role === "superadmin" ? "/admin/perfil" : "/perfil")} />}>
              <UserRound aria-hidden="true" className="size-4" />
              Meu perfil
            </DropdownMenuItem>
            {workspace ? (["light", "dark", "system"] as const).map((key, i) => (
              <DropdownMenuItem key={key} onClick={() => setTheme(key)}>
                Tema {["claro", "escuro", "do sistema"][i]}
                {key === themeChoice && <Check className="ml-auto" />}
              </DropdownMenuItem>
            )) : <DropdownMenuItem closeOnClick={false} onClick={() => setTheme(nextTheme(themeChoice))}>
              {themeChoice === "system" ? <Monitor aria-hidden="true" /> : themeChoice === "light" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
              Tema: {themeChoice === "system" ? "Sistema" : themeChoice === "light" ? "Claro" : "Escuro"}
            </DropdownMenuItem>}
            <DropdownMenuItem
              disabled={isSigningOut}
              onClick={handleSignOut}
              variant="destructive"
            >
              <LogOutIcon className="size-4" />
              {isSigningOut ? "Saindo" : "Sair"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
