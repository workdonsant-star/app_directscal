"use client";

import { UsersRound, Copy, MoreHorizontal, RotateCcw, Settings2, TextCursorInput, Trash2 } from "lucide-react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { SidebarPipelines } from "@/components/sidebar-pipelines";
import { SidebarCreatePopover } from "@/components/sidebar-create-popover";
import { DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent } from "@/components/ui/popover";
import {
  SidebarGroupLabel, SidebarMenuAction, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import {
  demoDrBoardIdentity, demoDrBoardNameLimit, demoDrHref, resolveDemoDrOffers, demoDrPipelineIds,
  type DemoDrBoardScope, type DemoDrPipelineId,
} from "@/lib/data/demo/demo-dr-operations";

import { demoDrPipelinePeople, deleteDemoDrPipeline, duplicateDemoDrPipeline } from "@/lib/data/demo/demo-state";
import { saveDemoDrBoardView } from "./demo-dr-board-settings";
import { DemoDrPipelineSettings } from "./demo-dr-pipeline-settings";
import { DemoDrIconPicker, DemoDrOfferIcon } from "./demo-dr-offer-picker";
import { previewDemoPerson, demoDrCurrentAuthor, getDemoState, updateDemo, useDemo } from "./demo-store";

const readyAdsHref = "/demo/operacoes/esteiras/ads-prontos";

function focusName(input: HTMLInputElement | null) {
  input?.focus();
  input?.select();
}

function BoardNavigationItem({ scope, url, active, onNavigate, onDuplicate, onDelete }: {
  scope: DemoDrBoardScope;
  url: string;
  active: boolean;
  onNavigate: () => void;
  onDuplicate: (id: DemoDrPipelineId) => void;
  onDelete: (id: DemoDrPipelineId) => void;
}) {
  const { state } = useDemo();
  const view = state.drBoardViews?.[scope];
  const identity = demoDrBoardIdentity(scope, state.drBoardViews);
  const [draft, setDraft] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [configuring, setConfiguring] = useState(false);
  const cancelDelete = useRef<HTMLButtonElement>(null);

  function saveName(value: string) {
    const name = value.trim();
    if (name && name !== identity.name) saveDemoDrBoardView(scope, { name });
    setDraft(null);
  }

  return (
    <SidebarMenuItem>
      {draft === null ? (
        <SidebarMenuButton render={<IntentPrefetchLink href={url} />} tooltip={identity.name}
          isActive={active} aria-current={active ? "page" : undefined} onClick={onNavigate}>
          <DemoDrOfferIcon offer={identity} />
          <span>{identity.name}</span>
        </SidebarMenuButton>
      ) : (
        <div className="flex min-h-9 items-center gap-2 rounded-md bg-sidebar-accent px-2 pr-8 text-sm text-sidebar-accent-foreground">
          <DemoDrOfferIcon offer={identity} className="invisible" />
          <input ref={focusName} aria-label="Nome da esteira" maxLength={demoDrBoardNameLimit} value={draft}
            className="min-w-0 flex-1 rounded-sm bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={(event) => saveName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter" || event.key === "Escape") {
                event.preventDefault();
                if (event.key === "Enter") saveName(event.currentTarget.value);
                else setDraft(null);
                requestAnimationFrame(() => trigger.current?.focus());
              }
            }} />
        </div>
      )}
      {!state.previewPersonId && <>
      <DropdownMenu>
        <DropdownMenuTrigger ref={trigger} aria-label={`Opções de ${identity.name}`} render={<SidebarMenuAction showOnHover />}>
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start" className="w-56" finalFocus={draft !== null || deleting || configuring ? false : undefined}>
          <DropdownMenuItem onClick={() => setDraft(identity.name)}>
            <TextCursorInput aria-hidden="true" />Renomear esteira
          </DropdownMenuItem>
          {scope !== "all" && <>
            <DropdownMenuItem onClick={() => setConfiguring(true)}>
              <Settings2 aria-hidden="true" />Configurações da esteira
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDuplicate(scope)}>
              <Copy aria-hidden="true" />Duplicar esteira
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden="true" />Excluir esteira
            </DropdownMenuItem>
          </>}
        </DropdownMenuContent>
      </DropdownMenu>
      <Popover>
        <PopoverPrimitive.Trigger aria-label={`Alterar ícone de ${identity.name}`} title="Alterar ícone"
          className="absolute left-1 top-1/2 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:hidden">
          <DemoDrOfferIcon offer={identity} />
        </PopoverPrimitive.Trigger>
        <PopoverContent aria-label="Alterar ícone" className="w-72">
          <DemoDrIconPicker value={identity} onChange={({ icon, color }) => {
            saveDemoDrBoardView(scope, icon !== undefined ? { icon } : { iconColor: color });
          }} />
          <button type="button" disabled={!view?.icon && !view?.iconColor}
            onClick={() => saveDemoDrBoardView(scope, { icon: undefined, iconColor: undefined })}
            className="mt-2 flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50">
            <RotateCcw className="size-4" aria-hidden="true" />Restaurar ícone padrão
          </button>
        </PopoverContent>
      </Popover>
      </>}
      {scope !== "all" && configuring && <DemoDrPipelineSettings pipeline={scope} name={identity.name} onClose={() => setConfiguring(false)} finalFocus={() => trigger.current} />}
      {scope !== "all" && <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent initialFocus={cancelDelete} finalFocus={() => trigger.current}>
          <DialogHeader>
            <DialogTitle>Excluir esteira?</DialogTitle>
            <DialogDescription>A esteira “{identity.name}” e todas as suas tarefas, inclusive as arquivadas, serão excluídas. Esta ação não pode ser desfeita.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button ref={cancelDelete} variant="outline" onClick={() => setDeleting(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={() => { setDeleting(false); onDelete(scope); }}>Excluir esteira</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
    </SidebarMenuItem>
  );
}

export function DemoDrNavigation({ pathname }: { pathname: string }) {
  const { state } = useDemo();
  const router = useRouter();
  const search = useSearchParams();
  const { setOpenMobile } = useSidebar();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [offerId, extraOffer] = search.getAll("oferta");
  const [questionId, extraQuestion] = search.getAll("pergunta");
  const offer = extraOffer === undefined ? resolveDemoDrOffers(state.drOfferEdits, state.drCreatedOffers).find((entry) => entry.id === offerId) : undefined;
  const question = extraQuestion === undefined && (questionId === "revisao" || questionId === "andamento")
    ? questionId
    : undefined;
  const url = (pipeline?: DemoDrPipelineId) => demoDrHref("esteiras", offer?.id, question, pipeline);
  const closeMobile = () => setOpenMobile(false);

  function createBoard() {
    const trimmed = name.trim();
    if (!trimmed) return;
    const id = `est-${crypto.randomUUID().replaceAll("-", "")}` as const;
    saveDemoDrBoardView(id, { name: trimmed });
    setCreating(false);
    setName("");
    closeMobile();
    router.push(url(id));
  }

  function duplicateBoard(sourceId: DemoDrPipelineId) {
    const id = `est-${crypto.randomUUID().replaceAll("-", "")}` as const;
    updateDemo((current) => duplicateDemoDrPipeline(current, sourceId, id));
    if (!getDemoState().drBoardViews?.[id]) {
      setError("Limite de tarefas criadas atingido. Não foi possível duplicar a esteira.");
      return;
    }
    setError("");
    closeMobile();
    router.push(url(id));
  }

  function deleteBoard(id: DemoDrPipelineId) {
    updateDemo((current) => deleteDemoDrPipeline(current, id));
    setError("");
    if (pathname === demoDrHref("esteiras", undefined, undefined, id)) {
      const next = demoDrPipelineIds(getDemoState().drBoardViews, getDemoState().drDeletedPipelineIds).find((entry) => entry !== "kickoff");
      router.replace(next ? url(next) : demoDrHref("esteiras", undefined, undefined, "kickoff"));
    }
  }

  return (
    <SidebarPipelines readyHref={readyAdsHref} readyActive={pathname === readyAdsHref} onNavigate={closeMobile}
      footer={error && <p role="alert" className="px-2 py-1 text-xs text-destructive">{error}</p>}
      header={!state.previewPersonId && <SidebarCreatePopover groupLabel="Esteiras" label="Adicionar esteira" maxLength={demoDrBoardNameLimit}
        open={creating} onOpenChange={(open) => { setCreating(open); if (!open) setName(""); }}
        name={name} onNameChange={setName} onSubmit={(event) => { event.preventDefault(); createBoard(); }} />}
    >
        {state.previewPersonId && <SidebarGroupLabel>Esteiras</SidebarGroupLabel>}
        {/* Sem a visão consolidada: só as esteiras, a partir da primeira depois de Ofertas. */}
        {demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).filter((id) => id !== "kickoff").map((pipeline) => (
          <BoardNavigationItem key={pipeline} scope={pipeline} url={url(pipeline)} onNavigate={closeMobile} onDuplicate={duplicateBoard} onDelete={deleteBoard}
            active={pathname === demoDrHref("esteiras", undefined, undefined, pipeline)} />
        ))}
    </SidebarPipelines>
  );
}

export function DemoPersonPicker(){
  const { state } = useDemo();
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger aria-label="Simular acesso">
        <UsersRound aria-hidden="true" />
        <span>{state.previewPersonId ? "Como " + demoDrCurrentAuthor(state) : "Simular acesso"}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-56">
              <p className="px-2 py-1 text-xs text-muted-foreground">Prévia das esteiras nesta aba</p>
              <DropdownMenuItem onClick={() => previewDemoPerson()}>Meu perfil (dono)</DropdownMenuItem>
              {demoDrPipelinePeople.slice(1).map(person => (
                <DropdownMenuItem key={person.id} onClick={() => previewDemoPerson(person.id)}>{person.name}</DropdownMenuItem>
              ))}
              <DropdownMenuItem onClick={() => previewDemoPerson("external")}>Outra empresa</DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
