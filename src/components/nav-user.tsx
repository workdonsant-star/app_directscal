"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState, useSyncExternalStore } from "react";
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
import { LogOutIcon, Monitor, Moon, Sun, UserRound } from "lucide-react";

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function NavUser({
  user,
}: {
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

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Abrir menu de ${displayName}`}
            render={
              <SidebarMenuButton size="lg" className="h-8 gap-2 px-2 py-0 transition-none" />
            }
          >
            <Avatar className="size-5 rounded-full">
              <AvatarImage src={displayAvatar} alt={displayName} />
              <AvatarFallback className="rounded-full text-xs">
                {displayInitials}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate text-left text-sm">{displayName}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-56 rounded-lg"
            side={isMobile ? "top" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuItem render={<Link href={runtime.href(user.role === "superadmin" ? "/admin/perfil" : "/perfil")} />}>
              <UserRound aria-hidden="true" className="size-4" />
              Meu perfil
            </DropdownMenuItem>
            <DropdownMenuItem closeOnClick={false} onClick={() => setTheme(nextTheme(themeChoice))}>
              {themeChoice === "system" ? <Monitor aria-hidden="true" /> : themeChoice === "light" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
              Tema: {themeChoice === "system" ? "Sistema" : themeChoice === "light" ? "Claro" : "Escuro"}
            </DropdownMenuItem>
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
