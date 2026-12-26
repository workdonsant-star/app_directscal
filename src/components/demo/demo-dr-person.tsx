"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { demoDrOwnerAvatars } from "@/lib/data/demo/demo-dr-operations";
import { demoUser } from "@/lib/data/demo/demo-workspaces";
import { cn } from "@/lib/utils";

function initials(name: string) {
  return name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase();
}

// Foto das pessoas da demo: responsáveis das esteiras e o perfil principal (autor de comentários).
export function DemoDrAvatar({ name, className }: { name: string; className?: string }) {
  const src = demoDrOwnerAvatars[name] ?? (name === demoUser.name ? demoUser.avatarUrl : undefined);
  return (
    <Avatar size="sm" className={cn("after:border-0", className)} aria-hidden="true">
      {src && <AvatarImage src={src} alt="" />}
      <AvatarFallback className="font-medium text-foreground">{initials(name)}</AvatarFallback>
    </Avatar>
  );
}
