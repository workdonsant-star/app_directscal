"use client";

import { Popover } from "@base-ui/react/popover";
import { MessageCircle, X } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { AiChatWorkspace } from "./ai-chat-workspace";

export function AssetAssistantChat({ assetTitle, user }: {
  assetTitle: string;
  user: { id: string; name: string; avatar?: string };
}) {
  const popupRef = useRef<HTMLDivElement>(null);

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Consultar agente"
        title="Consultar agente"
        render={<Button size="icon" className="fixed right-6 bottom-6 z-30 size-12 rounded-full shadow-md" />}
      >
        <MessageCircle className="size-6" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal keepMounted>
        <Popover.Positioner side="top" align="end" sideOffset={12} collisionPadding={12} positionMethod="fixed" className="z-40">
          <Popover.Popup
            ref={popupRef}
            initialFocus={() => popupRef.current?.querySelector("textarea") ?? true}
            className="flex h-[min(560px,calc(100dvh-100px))] w-[400px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border bg-background shadow-lg outline-none"
          >
            <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
              <div className="min-w-0">
                <Popover.Title className="font-heading text-ui-title">Assistente</Popover.Title>
                <Popover.Description className="truncate text-xs text-muted-foreground">{assetTitle}</Popover.Description>
              </div>
              <Popover.Close aria-label="Fechar conversa" render={<Button variant="ghost" size="icon" />}><X /></Popover.Close>
            </div>
            <AiChatWorkspace user={user} assetTitle={assetTitle} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
