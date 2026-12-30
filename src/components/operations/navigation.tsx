"use client";

import { Copy, Trash2, TextCursorInput, MoreHorizontal, RotateCcw, Settings2, UsersRound } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useCallback, createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { BoardIcon, BoardIconPicker } from "@/components/board-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { SidebarPipelines } from "@/components/sidebar-pipelines";
import { SidebarCreatePopover } from "@/components/sidebar-create-popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SidebarGroupLabel, SidebarMenuAction, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { copywritingIcon } from "@/lib/asset-navigation-icons";
import type { WorkItem } from "@/lib/contracts/mappers";
import type { PipelineWorkspace, PipelineCommand } from "@/lib/contracts/work-pipelines";
import { withTaskFields } from "./properties";
import { initialStages } from "./stages";
import { PipelineEditor } from "./pipeline-editor";

export const workPath = "/operacoes/esteiras";
export const templates = [
  { id: "kickoff", title: "Ofertas", icon: "workflow", description: "Acompanhe o portfólio de ofertas, da preparação aos testes e à escala." },
  { id: "copywriting", title: "Copywriting", icon: copywritingIcon, description: "Escreva e revise textos de anúncios, roteiros e páginas de venda." },
  { id: "video", title: "Vídeo", icon: "clapperboard", description: "Acompanhe a gravação, a edição e a revisão dos vídeos." },
  { id: "devops", title: "DevOps", icon: "code-xml", description: "Organize a configuração técnica e a publicação das ofertas." },
  { id: "contingencia", title: "Contingência", icon: "life-buoy", description: "Prepare alternativas para manter as campanhas ativas em caso de interrupção." },
  { id: "trafego", title: "Tráfego", icon: "megaphone", description: "Acompanhe a publicação, os testes e os ajustes das campanhas." },
];

export function matchingTemplate(title?: string) {
  return templates.find(entry => entry.title.localeCompare(title ?? "", "pt-BR", { sensitivity: "base" }) === 0);
}

type Navigation = Pick<PipelineWorkspace, "pipelines" | "people" | "owner"> & Partial<Pick<PipelineWorkspace, "actorId">>;
type BoardPosition = { route: string; tab: string; scrollTop: number };
type Snapshot = PipelineWorkspace & { rows: WorkItem[] };
const NavigationContext = createContext<{
  workspace?: Navigation;
  publish: (value?: Navigation) => void;
  cached?: Snapshot;
  cachedAt?: number;
  position?: BoardPosition;
  savePosition: (value: BoardPosition) => void;
  remember: (value?: Snapshot) => void;
}>({ publish: () => {}, remember: () => {}, savePosition: () => {} });

export function PipelineNavigationProvider({ children }: { children: ReactNode }) {
  // O layout remonta este provedor ao mudar a conta ou a organização.
  const [workspace, setWorkspace] = useState<Navigation>();
  const [position, savePosition] = useState<BoardPosition>();
  const [entry, setEntry] = useState<{snapshot: Snapshot; at: number}>();
  const remember = useCallback((snapshot?: Snapshot) => {
    const at = Date.now();
    setEntry(old => !snapshot ? undefined : old?.snapshot === snapshot ? old : { snapshot, at });
  }, []);
  useEffect(() => {
    if (!entry) return;
    const timer = window.setTimeout(() => setEntry(old => old === entry ? undefined : old), 30000);
    return () => window.clearTimeout(timer);
  }, [entry]);
  const publish = useCallback((value?: Navigation) => {
    setWorkspace(value);
    if (!value) savePosition(undefined);
    setEntry(entry => {
      const previous = entry?.snapshot;
      if (!previous || !value || previous.owner !== value.owner ||
        (value.actorId && previous.actorId !== value.actorId)) return;
      if (previous.pipelines === value.pipelines) return entry;
      const roles = new Map(value.pipelines.map(board => [board.id, board.role]));
      return previous.pipelines.every(board => roles.get(board.id) === board.role) ? entry : undefined;
    });
  }, []);
  return <NavigationContext.Provider value={{ workspace, publish, position, savePosition, cached: entry?.snapshot, cachedAt: entry?.at, remember }}>{children}</NavigationContext.Provider>;
}

export function usePipelineNavigation() {
  return useContext(NavigationContext);
}

export function usePipelineShortcuts(owner: boolean) {
  const { workspace, publish, cachedAt } = useContext(NavigationContext);
  const path = usePathname();
  const [preview, setPreview] = useState("");
  const onBoard = path === workPath;
  const boards = workspace?.pipelines ?? [];
  const person = workspace?.people.find(entry => entry.id === preview && !entry.owner);
  const canManage = owner && workspace?.owner !== false && !person;

  useEffect(() => {
    if (onBoard || (cachedAt && Date.now() - cachedAt < 3000)) return;
    const controller = new AbortController();
    fetch("/api/operations/pipelines", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok && ![401, 403].includes(response.status)) return;
        const result = response.ok ? await response.json() : undefined;
        if (!controller.signal.aborted) publish(result);
      })
      .catch(() => { /* Uma falha de rede não altera os atalhos já carregados. */ });
    return () => controller.abort();
  }, [onBoard, publish, cachedAt]);

  const visible = boards.filter(board => !person || board.participants[person.id]);
  const entries = templates.slice(1).flatMap(template => {
    const board = visible.find(row => matchingTemplate(row.title) === template);
    return board || canManage ? [{ ...template, board }] : [];
  });
  const links = [...entries, ...visible.filter(board => !entries.some(e => e.board === board) &&
    board !== boards.find(row => matchingTemplate(row.title)?.id === "kickoff"))
    .map(board => ({ id: board.id, title: board.title, icon: "workflow", board }))];
  const previewMenu = owner && (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger aria-label="Simular acesso">
        <UsersRound /><span>{person ? "Como " + person.name : "Simular acesso"}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-64">
        <p className="px-2 py-1 text-xs text-muted-foreground">Prévia dos atalhos de esteiras. Sua conta continua ativa.</p>
        <DropdownMenuItem onClick={() => setPreview("")}>Meu perfil (dono)</DropdownMenuItem>
        {workspace?.people.filter(p => !p.owner).map(p =>
          <DropdownMenuItem key={p.id} onClick={() => setPreview(p.id)}>{p.name}</DropdownMenuItem>)}
        {!workspace?.people.some(p => !p.owner) && <p className="px-2 py-1 text-xs text-muted-foreground">Sem outros participantes.</p>}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
  return { links, previewMenu, person, canManage, workspace, publish, boards, onBoard };
}

export function PipelineNavigation({ shortcuts }: { shortcuts: ReturnType<typeof usePipelineShortcuts> }) {
  const { links, canManage, workspace, publish, boards, onBoard } = shortcuts;
  const params = useSearchParams();
  const router = useRouter();
  const { setOpenMobile } = useSidebar();
  const [deleting, setDeleting] = useState<PipelineWorkspace["pipelines"][number]>();
  const skipBlur = useRef(false);
  const [renaming, setRenaming] = useState("");
  const cancel = useRef<HTMLButtonElement>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = params.get("esteira");
  const scope = params.get("quadro");
  const edited = boards.find(board => board.id === editing);
  async function save(command: PipelineCommand) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/operations/pipelines", {
        method: command.action === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
      });
      const result = await response.json();
      if (!response.ok) {
        if ([401,403].includes(response.status)) publish(undefined);
        setError(command.action === "delete" && response.status === 409
          ? "Confira a versão, as ofertas vinculadas, as decisões, os contatos de projeto e os criativos em Ads prontos antes de excluir."
          : result.message);
        return;
      }
      if (command.action === "icon") {
        if (workspace) publish({ ...workspace, pipelines: boards.map(board => board.id === command.id
          ? { ...board, sidebarIcon: command.value ?? undefined } : board) });
        return;
      }
      setName(""); setCreating(false); setEditing(""); setOpenMobile(false);
      setRenaming("");
      setDeleting(undefined);
      if (command.action === "delete") {
        const remaining = boards.filter(row => row.id !== command.id);
        if (workspace) publish({ ...workspace, pipelines: remaining });
        const next = remaining.find(row => row.id === selected) ?? remaining[0];
        router.replace(workPath + (next ? "?esteira=" + next.id : "?quadro=kickoff") + "&revisao=" + command.id);
        return;
      }
      const target = "title" in command && matchingTemplate(command.title)?.id === "kickoff"
        ? "?quadro=kickoff" : "?esteira=" + result.id;
      const revision = command.action === "update" ? "&revisao=" + (command.version + 1) : "";
      router.push(workPath + target + revision);
    } catch { setError("Falha na comunicação. Confira as esteiras antes de repetir."); }
    finally { setBusy(false); }
  }

  const close = () => setOpenMobile(false);
  const ready = onBoard && scope === "ads-prontos";
  return <SidebarPipelines readyHref={workPath + "?quadro=ads-prontos"} readyActive={ready} onNavigate={close}
    footer={<>
      {error && !edited && !creating && !deleting && <p role="alert" className="px-3 text-xs">{error}</p>}
      {deleting && canManage && <Dialog open onOpenChange={value => { if (!value && !busy) { setDeleting(undefined); setError(""); } }}>
        <DialogContent initialFocus={cancel}>
          <DialogHeader>
            <DialogTitle>Excluir esteira?</DialogTitle>
            <DialogDescription>A esteira “{deleting.title}” e todas as suas tarefas, inclusive as arquivadas, serão excluídas. Esta ação não pode ser desfeita.</DialogDescription>
          </DialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button ref={cancel} disabled={busy} variant="outline" onClick={() => { setDeleting(undefined); setError(""); }}>Cancelar</Button>
            <Button disabled={busy} variant="destructive" onClick={() => save({action:"delete",id:deleting.id,version:deleting.version})}>Excluir esteira</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
      {edited && workspace && canManage && <PipelineEditor pipelines={workspace.pipelines} board={edited} people={workspace.people} error={error}
      busy={busy} save={save} close={() => { setEditing(""); setError(""); }} />}
    </>}
    header={canManage ? <SidebarCreatePopover groupLabel="Esteiras" label="Adicionar esteira" maxLength={100}
      open={creating} onOpenChange={open => { setCreating(open); setName(""); setError(""); }}
      name={name} onNameChange={setName} saving={busy} error={error}
      onSubmit={event => {
        event.preventDefault();
        if (!name.trim()) return;
        if (boards.some(row => row.title.localeCompare(name.trim(), "pt-BR", { sensitivity: "base" }) === 0)) {
          setError("Já existe uma esteira com esse nome."); return;
        }
        void save({ action: "create", title: name.trim(), stages: initialStages(name.trim()), participants: {}, properties: withTaskFields() });
      }} /> : <SidebarGroupLabel>Esteiras</SidebarGroupLabel>}
  >
      {links.map(({ id, title, icon, board }) => {
        const label = board?.title ?? title;
        const editable = board && canManage;
        const identity = board?.sidebarIcon ?? { icon, color: "gray" as const };
        const active = onBoard && !ready && (scope ? scope === id : board?.id === (selected ?? boards[0]?.id) && !!board);
        if (canManage && board && renaming === board.id) return <SidebarMenuItem key={id}>
          <form onSubmit={event => {
            skipBlur.current = true;
            event.preventDefault();
            if (busy) return;
            if (!name.trim() || name.trim() === board.title) { setRenaming(""); return; }
            if (boards.some(row => row.id !== board.id && row.title.localeCompare(name.trim(), "pt-BR", { sensitivity:"base" }) === 0)) {
              setError("Já existe uma esteira com esse nome."); return;
            }
            const { stages, participants, properties, version, editingMode } = board;
            void save({ action:"update", id:board.id, title:name.trim(), stages, participants, properties, version, ...(matchingTemplate(name.trim())?.id === "copywriting" ? { editingMode } : {}) });
          }}>
            <Input aria-label="Renomear esteira" maxLength={100} autoFocus onFocus={event => { skipBlur.current = false; event.target.select(); }}
              value={name} disabled={busy} onChange={event => setName(event.target.value)}
              onKeyDown={event => { if (event.key === "Escape") { skipBlur.current = true; setRenaming(""); setError(""); } }}
              onBlur={event => { if (!skipBlur.current && !busy) event.currentTarget.form?.requestSubmit(); }} />
          </form>
        </SidebarMenuItem>;
        return <SidebarMenuItem key={id}>
          <SidebarMenuButton render={<IntentPrefetchLink href={workPath + (board ? "?esteira=" + board.id : "?quadro=" + id)} />}
            isActive={active} aria-current={active ? "page" : undefined} tooltip={label} onClick={close}>
            <BoardIcon offer={identity} className={editable ? "invisible group-data-[collapsible=icon]:visible" : undefined} /><span>{label}</span>
          </SidebarMenuButton>
          {board && canManage && <Popover>
            <PopoverPrimitive.Trigger aria-label={"Alterar ícone de " + label} title="Alterar ícone"
              className="absolute left-1 top-1/2 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:hidden">
              <BoardIcon offer={identity} />
            </PopoverPrimitive.Trigger>
            <PopoverContent aria-label="Alterar ícone" className="w-72">
              <fieldset disabled={busy}>
                <BoardIconPicker value={identity} onChange={change => save({
                  action:"icon", id:board.id, previous:board.sidebarIcon ?? null, value:{ ...identity, ...change },
                })} />
                <button type="button" disabled={!board.sidebarIcon}
                  onClick={() => save({ action:"icon", id:board.id, previous:board.sidebarIcon ?? null, value:null })}
                  className="mt-2 flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50">
                  <RotateCcw className="size-4" aria-hidden="true" />Restaurar ícone padrão
                </button>
              </fieldset>
            </PopoverContent>
          </Popover>}
          {board && canManage && <DropdownMenu>
            <DropdownMenuTrigger aria-label={"Opções de " + label} render={<SidebarMenuAction showOnHover />}><MoreHorizontal /></DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="start" className="w-56" finalFocus={editing || deleting || renaming ? false : undefined}>
              <DropdownMenuItem disabled={busy} onClick={() => { setError(""); setName(label); setRenaming(board.id); }}><TextCursorInput />Renomear esteira</DropdownMenuItem>
              <DropdownMenuItem disabled={busy} onClick={() => { setError(""); setEditing(board.id); }}><Settings2 />Configurações da esteira</DropdownMenuItem>
              <DropdownMenuItem disabled={busy} onClick={() => save({ action:"duplicate",id:board.id,version:board.version })}><Copy />Duplicar esteira</DropdownMenuItem>
              <DropdownMenuItem disabled={busy} variant="destructive" onClick={() => { setError(""); setDeleting(board); }}><Trash2 />Excluir esteira</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>}
        </SidebarMenuItem>;
      })}
  </SidebarPipelines>;
}
