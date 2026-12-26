"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import {
  FileText,
  Layers,
  Minus,
  Plus,
  Users,
  Frame,
  Network,
  Hand,
  MousePointer2,
  Scan,
  Undo2,
  Redo2,
  GripHorizontal,
  MoveDiagonal2,
} from "lucide-react";
import { SquadOverlay, squadOverlays } from "./squad-overlays";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useAppRuntime } from "@/components/app-runtime";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import {
  layoutSquads,
  setChapterMembers,
  shiftGroup,
  type Point,
  placePerson,
  squadBoardSchema,
  type SquadBoardData as Board,
} from "@/lib/contracts/squads";

type Person = { avatar?: string | null; id: string; name: string; position?: string | null };
type Group = "tribes" | "squads" | "chapters" | "guilds";
const labels = { tribes: "tribo", squads: "squad", chapters: "chapter", guilds: "guilda" };
const help = {
  tribes: "Uma tribo reúne squads que trabalham por um objetivo comum.",
  squads: "Uma squad é uma equipe da tribo. Descreva sua missão no charter.",
  chapters: "Um chapter reúne pessoas da mesma especialidade nas squads desta tribo.",
  guilds: "Uma guilda conecta pessoas com um interesse comum, inclusive de tribos diferentes.",
};
type Edit = {
  position?: Point;
  kind: Group;
  id?: string;
  tribeId?: string;
  name: string;
  charter: string;
  people: string[];
};
type Cell = { squadId: string; chapterId: string | null };
type Props = {
  warning?: string;
  people: Person[];
  board: Board;
  onSave: (next: Board) => void;
  persistent: boolean;
};

const tools = [
  { kind: "tribes", icon: Frame, label: "Tribo", tone: "text-foreground" },
  { kind: "squads", icon: Users, label: "Squad", tone: "text-chart-2" },
  { kind: "chapters", icon: Layers, label: "Chapter", tone: "text-chart-3" },
  { kind: "guilds", icon: Network, label: "Guilda", tone: "text-chart-1" },
] as const;
const arrows: Record<string, Point> = {
  ArrowLeft: { x: -10, y: 0 },
  ArrowRight: { x: 10, y: 0 },
  ArrowUp: { x: 0, y: -10 },
  ArrowDown: { x: 0, y: 10 },
};
export function SquadBoard({ people, board: rawBoard, onSave, persistent, warning }: Props) {
  const board = layoutSquads(rawBoard);
  const [edit, setEdit] = useState<Edit>();
  const [cell, setCell] = useState<Cell>();
  const [person, setPerson] = useState<string>();
  const [query, setQuery] = useState("");

  const [error, setError] = useState("");
  const dragged = useRef<string | null>(null);

  const directory = new Map(people.map((p) => [p.id, p]));
  const name = (id: string) => directory.get(id)?.name ?? "Pessoa indisponível";
  const squadName = (id: string) => board.squads.find((s) => s.id === id)?.name;
  const chapterName = (id: string | null) => board.chapters.find((c) => c.id === id)?.name ?? "Sem chapter";
  function close() {
    setEdit(undefined);
    setCell(undefined);
    setPerson(undefined);
    setQuery("");
    setError("");
  }
  function save(next: Board) {
    const result = squadBoardSchema.safeParse(next);
    if (!result.success) {
      setError("Revise os dados e os vínculos do quadro.");
      return;
    }
    setPast([...past.slice(-39), board]);
    setFuture([]);
    setHint("");
    onSave(result.data);
    close();
  }
  function open(kind: Group, tribeId?: string, id?: string, position?: Point) {
    const current = board[kind].find((g) => g.id === id);
    setEdit({
      kind,
      position: current && "position" in current ? current.position : position,
      tribeId,
      id,
      name: current?.name ?? "",
      charter: board.squads.find((s) => s.id === id)?.charter ?? "",
      people:
        kind === "chapters"
          ? board.assignments.filter((a) => a.chapterId === id).map((a) => a.personId)
          : (board.guilds.find((g) => g.id === id)?.people ?? []),
    });
  }
  function submit(draft: Edit) {
    const { kind, id, tribeId, people, charter } = draft;
    const title = draft.name.trim();
    if (
      !title ||
      board[kind].some(
        (g) =>
          g.id !== id &&
          ("tribeId" in g ? g.tribeId === tribeId : true) &&
          g.name.toLowerCase() === title.toLowerCase(),
      )
    ) {
      setError("Informe um nome único neste grupo.");
      return;
    }
    const group = {
      ...board[kind].find((g) => g.id === id),
      position: draft.position,
      id: id ?? crypto.randomUUID(),
      name: title,
      tribeId,
      people,
      charter,
    };
    if ((kind === "chapters" || kind === "guilds") && !id && !people.length) {
      setError("Selecione ao menos uma pessoa.");
      return;
    }
    const updated = kind === "chapters" ? setChapterMembers(board, group.id, people) : board;
    save({
      ...updated,
      [kind]: id ? board[kind].map((g) => (g.id === id ? group : g)) : [...board[kind], group],
    });
  }
  function remove(draft: Edit) {
    const { kind, id } = draft;
    if (
      (kind === "tribes" && [...board.squads, ...board.chapters].some((g) => g.tribeId === id)) ||
      board.assignments.some((a) => a.squadId === id)
    ) {
      setError("Mova ou remova as pessoas e os grupos vinculados antes de excluir.");
      return;
    }
    if (window.confirm("Excluir " + draft.name + " do quadro?"))
      save({
        ...(kind === "chapters" && id ? setChapterMembers(board, id, []) : board),
        [kind]: board[kind].filter((g) => g.id !== id),
      });
  }
  function move(id: string, target: Cell) {
    if (directory.has(id)) save(placePerson(board, id, target.squadId, target.chapterId));
  }
  const options = people.filter((p) =>
    [p.name, p.position].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const eligible = board.assignments.filter(
    (a) =>
      edit?.kind === "guilds" || board.squads.some((t) => t.id === a.squadId && t.tribeId === edit?.tribeId),
  );
  const runtime = useAppRuntime();
  const [tool, setTool] = useState<Group | "hand" | "select">("select");
  const [past, setPast] = useState<Board[]>([]);
  const [future, setFuture] = useState<Board[]>([]);
  const [camera, setCamera] = useState({ x: 0, y: 0, k: 1 });
  const [preview, setPreview] = useState<Board>();
  const [front, setFront] = useState("");
  const [hint, setHint] = useState("");
  const surface = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    x: number;
    y: number;
    mode: "move" | "resize" | "pan";
    kind?: Group;
    id?: string;
    origin: typeof camera;
    moved: boolean;
  } | null>(null);
  const scene = preview ?? board;
  const [highlight, setHighlight] = useState<string>();
  const overlays = squadOverlays(scene);
  const groups = tools
    .filter((t) => t.kind === "tribes" || t.kind === "squads")
    .flatMap(({ kind }) => scene[kind].map((item) => ({ kind, item })));
  const bounds = groups.map(({ item, kind }) => {
    const { x, y } = item.position!;
    const size =
      "size" in item && item.size
        ? item.size
        : {
            width: 280,
            height:
              kind === "squads"
                ? 134 + 52 * scene.assignments.filter((a) => a.squadId === item.id).length
                : 114,
          };
    return { x, y, ...size };
  });
  const left = Math.min(...bounds.map((b) => b.x)),
    top = Math.min(...bounds.map((b) => b.y));
  const right = Math.max(...bounds.map((b) => b.x + b.width)),
    bottom = Math.max(...bounds.map((b) => b.y + b.height));
  function fit() {
    const el = surface.current;
    if (!el || !bounds.length) {
      setCamera({ x: 0, y: 0, k: 1 });
      return;
    }
    const k = Math.max(
      0.15,
      Math.min(1, (el.clientWidth - 160) / (right - left), (el.clientHeight - 160) / (bottom - top)),
    );
    setCamera({
      x: (el.clientWidth + 70 - (left + right) * k) / 2,
      y: (el.clientHeight - (top + bottom) * k) / 2,
      k,
    });
  }
  const initialFit = useEffectEvent(fit);
  useLayoutEffect(() => {
    initialFit();
  }, []);
  function zoom(
    factor: number,
    x = (surface.current?.clientWidth ?? 0) / 2,
    y = (surface.current?.clientHeight ?? 0) / 2,
  ) {
    setCamera((c) => {
      const k = Math.max(0.15, Math.min(2.5, c.k * factor));
      return { x: x - ((x - c.x) * k) / c.k, y: y - ((y - c.y) * k) / c.k, k };
    });
  }
  useEffect(() => {
    const el = surface.current!;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else setCamera((c) => ({ ...c, x: c.x - e.deltaX, y: c.y - e.deltaY }));
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  function undo(redo = false) {
    const next = (redo ? future : past).at(-1);
    if (!next) return;
    if (redo) {
      setPast([...past, board]);
      setFuture(future.slice(0, -1));
    } else {
      setFuture([...future, board]);
      setPast(past.slice(0, -1));
    }
    onSave(next);
  }
  function choose(next: typeof tool) {
    setHint("");
    if ((next === "squads" || next === "chapters") && !board.tribes.length) {
      setHint("Crie uma tribo primeiro. Clique no quadro para posicioná-la.");
      setTool("tribes");
      return;
    }
    if (next === "chapters" || next === "guilds") {
      setTool("select");
      open(next, next === "chapters" ? board.tribes[0].id : undefined);
      return;
    }
    setTool(next);
    surface.current?.focus({ preventScroll: true });
  }
  function insert(kind: Group, clientX: number, clientY: number) {
    const rect = surface.current!.getBoundingClientRect();
    const position = {
      x: (clientX - rect.left - camera.x) / camera.k,
      y: (clientY - rect.top - camera.y) / camera.k,
    };
    if (kind === "chapters" || kind === "guilds") {
      choose(kind);
      return;
    }
    const child = kind === "squads";
    const target = board.tribes.findLast(
      (t) =>
        position.x >= t.position!.x &&
        position.x <= t.position!.x + t.size!.width &&
        position.y >= t.position!.y &&
        position.y <= t.position!.y + t.size!.height,
    );
    if (child && !board.tribes.length) {
      choose(kind);
      return;
    }
    setTool("select");
    setHint("");
    open(kind, child ? (target ?? board.tribes[0]).id : undefined, undefined, position);
  }
  function start(e: React.PointerEvent, kind?: Group, id?: string, resize = false) {
    if (e.button > 1 || gesture.current) return;
    e.stopPropagation();
    if (tool !== "hand" && tool !== "select" && e.button === 0) {
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const mode = tool === "hand" || !id || e.button === 1 ? "pan" : resize ? "resize" : "move";
    if (id && mode !== "pan") setFront(id);
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { mode, kind, id, x: e.clientX, y: e.clientY, origin: camera, moved: false };
  }
  function drag(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;
    g.moved = true;
    if (g.mode === "pan") {
      setCamera({ ...g.origin, x: g.origin.x + dx, y: g.origin.y + dy });
      return;
    }
    const delta = { x: dx / camera.k, y: dy / camera.k };
    if (g.mode === "move") setPreview(shiftGroup(board, g.kind!, g.id!, delta));
    else
      setPreview({
        ...board,
        tribes: board.tribes.map((t) =>
          t.id === g.id
            ? {
                ...t,
                size: {
                  width: Math.max(300, t.size!.width + delta.x),
                  height: Math.max(180, t.size!.height + delta.y),
                },
              }
            : t,
        ),
      });
  }
  function end(e: React.PointerEvent) {
    if (!gesture.current && tool !== "hand" && tool !== "select") {
      insert(tool, e.clientX, e.clientY);
      return;
    }
    const g = gesture.current;
    gesture.current = null;
    if (preview) {
      save(preview);
      setPreview(undefined);
    } else if (g?.mode === "move" && !g.moved) {
      const item = board[g.kind!].find((x) => x.id === g.id)!;
      open(g.kind!, "tribeId" in item ? item.tribeId : undefined, g.id);
    }
  }
  const selected = tools.find((t) => t.kind === tool);
  const floating = "absolute z-30 flex items-center gap-1 rounded-xl border bg-popover p-1.5 shadow-sm";
  function portrait(id: string) {
    return (
      <Avatar size="sm" key={id} title={name(id)} className="ring-2 ring-background">
        <AvatarImage draggable={false} src={directory.get(id)?.avatar ?? undefined} alt="" />
        <AvatarFallback>
          {name(id)
            .split(" ")
            .slice(0, 2)
            .map((n) => n[0])
            .join("")}
        </AvatarFallback>
      </Avatar>
    );
  }
  return (
    <main
      className="relative h-dvh w-full overflow-hidden bg-background text-sm select-none"
      onKeyDown={(e) => {
        if (edit || cell || person) return;
        if (e.key === "Escape") choose("select");
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
          e.preventDefault();
          undo(e.shiftKey);
        }
      }}
    >
      <div
        ref={surface}
        tabIndex={0}
        aria-label="Quadro de squads"
        className={cn(
          "absolute inset-0 touch-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
          selected ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing",
        )}
        style={{
          backgroundImage:
            "radial-gradient(circle, color-mix(in srgb,var(--muted-foreground) 32%,transparent) 1px,transparent 1px)",
          backgroundSize: Math.max(12, 22 * camera.k) + "px " + Math.max(12, 22 * camera.k) + "px",
          backgroundPosition: camera.x + "px " + camera.y + "px",
        }}
        onPointerDownCapture={(e) => {
          if (selected || tool === "hand") start(e);
        }}
        onPointerDown={(e) => start(e)}
        onPointerMove={drag}
        onPointerUp={end}
        onPointerCancel={() => {
          gesture.current = null;
          setPreview(undefined);
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("application/x-squad-tool")) e.preventDefault();
        }}
        onDrop={(e) => {
          const kind = tools.find((t) => t.kind === e.dataTransfer.getData("application/x-squad-tool"))?.kind;
          if (kind) {
            e.preventDefault();
            insert(kind, e.clientX, e.clientY);
          }
        }}
      >
        <div
          className="absolute origin-top-left"
          style={{ transform: "translate(" + camera.x + "px," + camera.y + "px) scale(" + camera.k + ")" }}
        >
          {overlays.map((g) => (
            <SquadOverlay key={g.id} group={g} highlight={highlight === g.id} />
          ))}
          {groups.map(({ kind, item }) => {
            const { icon: Icon, tone, label } = tools.find((t) => t.kind === kind)!;
            const tribe = kind === "tribes",
              squad = kind === "squads";
            const members = scene.assignments.filter((a) => a.squadId === item.id);
            const teamId = "tribeId" in item ? item.tribeId : undefined;
            const point = item.position!;
            const target = { squadId: item.id, chapterId: null };
            return (
              <section
                key={item.id}
                data-node={kind}
                aria-label={item.name}
                className={cn(
                  "absolute rounded-2xl border",
                  tribe
                    ? "border-2 border-dashed border-muted-foreground/50 bg-[color-mix(in_srgb,var(--muted)_30%,var(--background))]"
                    : "w-[280px] border-muted-foreground/25 bg-card",
                  front === item.id && "ring-2 ring-primary/60",
                )}
                style={{
                  left: point.x,
                  top: point.y,
                  zIndex: tribe ? 1 : front === item.id ? 5 : 3,
                  ...("size" in item ? item.size : {}),
                }}
                onDragOver={(e) => {
                  if (dragged.current && !tribe) e.preventDefault();
                }}
                onDrop={(e) => {
                  const id = dragged.current;
                  if (!id || tribe) return;
                  e.preventDefault();
                  e.stopPropagation();
                  dragged.current = null;
                  const current = board.assignments.find((a) => a.personId === id)!;
                  if (squad)
                    move(id, {
                      ...target,
                      chapterId: board.chapters.some(
                        (c) => c.id === current.chapterId && c.tribeId === teamId,
                      )
                        ? current.chapterId
                        : null,
                    });
                }}
              >
                <button
                  className={cn(
                    "flex h-[68px] w-full touch-none items-center gap-3 rounded-xl px-5 text-left hover:bg-muted/60",
                    selected ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing",
                  )}
                  aria-label={label + " " + item.name}
                  title="Arraste para mover ou clique para editar"
                  onPointerDown={(e) => start(e, kind, item.id)}
                  onClick={(e) => {
                    if (!e.detail) open(kind, teamId, item.id);
                  }}
                  onKeyDown={(e) => {
                    const d = arrows[e.key];
                    if (d) {
                      e.preventDefault();
                      save(shiftGroup(board, kind, item.id, d));
                    }
                  }}
                >
                  <Icon className={cn("size-5 shrink-0", tone)} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted-foreground">{label}</span>
                    <strong className={cn("block truncate font-semibold", tribe ? "text-xl" : "text-base")}>
                      {item.name}
                    </strong>
                  </span>
                  {squad ? (
                    <FileText className="size-4 text-muted-foreground" />
                  ) : (
                    <GripHorizontal className="size-4 text-muted-foreground" />
                  )}
                </button>
                {tribe ? (
                  <button
                    aria-label={"Redimensionar " + item.name}
                    className="absolute right-0 bottom-0 cursor-nwse-resize touch-none rounded-lg p-2 text-muted-foreground"
                    onKeyDown={(e) => {
                      const d = arrows[e.key];
                      if (!d) return;
                      e.preventDefault();
                      save({
                        ...board,
                        tribes: board.tribes.map((t) =>
                          t.id !== item.id
                            ? t
                            : {
                                ...t,
                                size: {
                                  width: Math.max(300, t.size!.width + d.x),
                                  height: Math.max(180, t.size!.height + d.y),
                                },
                              },
                        ),
                      });
                    }}
                    onPointerDown={(e) => start(e, kind, item.id, true)}
                  >
                    <MoveDiagonal2 className="size-4" />
                  </button>
                ) : (
                  <div className="px-3 pb-3">
                    {members.map((a) => (
                      <button
                        key={a.personId}
                        draggable={directory.has(a.personId)}
                        onPointerDown={(e) => e.stopPropagation()}
                        onDragStart={(e) => {
                          dragged.current = a.personId;
                          e.dataTransfer.setData("text/plain", "Symbach");
                        }}
                        onDragEnd={() => {
                          dragged.current = null;
                        }}
                        onClick={() => setPerson(a.personId)}
                        className="flex h-[52px] w-full cursor-grab items-center gap-3 rounded-lg px-2 text-left hover:bg-muted"
                      >
                        {portrait(a.personId)}
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{name(a.personId)}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[
                              chapterName(a.chapterId),
                              ...scene.guilds.filter((g) => g.people.includes(a.personId)).map((g) => g.name),
                            ].join(" · ")}
                          </span>
                        </span>
                      </button>
                    ))}
                    <Button
                      className="mt-2 h-10 w-full border border-dashed text-muted-foreground"
                      variant="ghost"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setCell(target)}
                    >
                      <Plus />
                      Adicionar pessoa
                    </Button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
      {overlays.length > 0 && (
        <div
          aria-label="Chapters e guildas"
          className="absolute inset-x-4 top-20 z-20 flex max-h-24 flex-wrap justify-center gap-2 overflow-auto md:inset-x-28 md:top-16"
        >
          {overlays.map((g) => {
            const chapter = g.kind === "chapters";
            const Icon = chapter ? Layers : Network;
            const tribeId = "tribeId" in g ? g.tribeId : undefined;
            const tribeName = board.tribes.find((t) => t.id === tribeId)?.name;
            return (
              <button
                key={g.id}
                onMouseEnter={() => setHighlight(g.id)}
                onMouseLeave={() => setHighlight(undefined)}
                onFocus={() => setHighlight(g.id)}
                onBlur={() => setHighlight(undefined)}
                onClick={() => open(g.kind, tribeId, g.id)}
                title={chapter ? "Editar chapter de " + tribeName : "Editar guilda"}
                className="flex max-w-64 items-center gap-2 rounded-full border bg-popover px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                <Icon className={cn("size-4 shrink-0", chapter ? "text-chart-3" : "text-chart-1")} />
                <span className="sr-only">{chapter ? "Chapter" : "Guilda"}</span>
                <span className="truncate">
                  {chapter && board.tribes.length > 1 ? tribeName + " · " : ""}
                  {g.name}
                </span>
                <span className="text-muted-foreground tabular-nums">{g.rows.length}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className={cn(floating, "top-4 left-4 px-3")}>
        <SidebarTrigger className="md:hidden" />
        <h1 className="mr-3 text-base font-semibold">Squads</h1>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Desfazer"
          disabled={!past.length}
          onClick={() => undo()}
        >
          <Undo2 />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Refazer"
          disabled={!future.length}
          onClick={() => undo(true)}
        >
          <Redo2 />
        </Button>
      </div>
      <div className="absolute top-4 right-5 flex items-center gap-4">
        <span className="hidden rounded-lg bg-background px-2 py-1 text-xs text-muted-foreground tabular-nums md:block">
          {board.assignments.filter((a) => directory.has(a.personId)).length} de {people.length} pessoas
          alocadas
        </span>
        {runtime.utilities}
      </div>
      <div
        className={cn(floating, "top-1/2 left-4 -translate-y-1/2 flex-col")}
        role="group"
        aria-label="Ferramentas"
      >
        {(
          [
            { kind: "select", icon: MousePointer2, label: "Selecionar", tone: "" },
            { kind: "hand", icon: Hand, label: "Mover", tone: "" },
            ...tools,
          ] as const
        ).map(({ kind, icon: Icon, label, tone }) => (
          <button
            key={kind}
            aria-pressed={tool === kind}
            draggable={kind === "tribes" || kind === "squads"}
            onDragStart={(e) => {
              e.dataTransfer.setData("application/x-squad-tool", kind);
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => choose(kind)}
            className={cn(
              "flex h-14 w-16 flex-col items-center justify-center gap-1 rounded-lg text-xs hover:bg-muted",
              tool === kind && "bg-muted font-semibold ring-1 ring-border",
            )}
          >
            <Icon className={cn("size-5", tone)} />
            {label}
          </button>
        ))}
      </div>
      {!board.tribes.length && !selected && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 translate-x-[-35%] -translate-y-1/2 text-center">
          <strong className="text-lg">Comece por uma tribo</strong>
          <p className="mt-1 text-muted-foreground">Arraste uma tribo da barra lateral para o quadro.</p>
        </div>
      )}
      <div
        className="absolute bottom-5 left-5 max-w-[55%] rounded-lg bg-background px-2 py-1 text-xs text-muted-foreground"
        role="status"
      >
        {hint ||
          (selected
            ? "Clique para posicionar " + labels[selected.kind] + " · Esc para cancelar"
            : warning ||
              (!persistent ? "Sem armazenamento local" : "Arraste tribos e squads · Salvo neste navegador"))}
      </div>
      <div className={cn(floating, "right-4 bottom-4")}>
        <Button variant="ghost" size="icon-sm" aria-label="Diminuir zoom" onClick={() => zoom(0.8)}>
          <Minus />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="tabular-nums"
          aria-label="Redefinir zoom"
          onClick={() => zoom(1 / camera.k)}
        >
          {Math.round(camera.k * 100)}%
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Aumentar zoom" onClick={() => zoom(1.25)}>
          <Plus />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Enquadrar tudo" onClick={fit}>
          <Scan />
        </Button>
      </div>
      <Dialog
        open={!!(edit || cell || person)}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-auto">
          {edit && (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                submit(edit);
              }}
            >
              <DialogTitle>
                {edit.id ? "Editar" : "Criar"} {labels[edit.kind]}
              </DialogTitle>
              <DialogDescription>{help[edit.kind]}</DialogDescription>
              <label className="grid gap-2 text-sm">
                Nome
                <Input
                  required
                  maxLength={64}
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </label>
              {!edit.id && edit.tribeId && (
                <label className="grid gap-2 text-sm">
                  Tribo
                  <select
                    value={edit.tribeId}
                    className="rounded-md border bg-background p-2"
                    onChange={(e) => setEdit({ ...edit, tribeId: e.target.value, people: [] })}
                  >
                    {board.tribes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {edit.kind === "squads" && (
                <label className="grid gap-2 text-sm">
                  Charter
                  <textarea
                    className="rounded-md border bg-background p-2"
                    rows={5}
                    maxLength={2000}
                    placeholder="Missão, responsabilidades e indicadores"
                    value={edit.charter}
                    onChange={(e) => setEdit({ ...edit, charter: e.target.value })}
                  />
                </label>
              )}
              {(edit.kind === "guilds" || edit.kind === "chapters") && (
                <fieldset className="grid max-h-60 gap-2 overflow-y-auto text-sm">
                  <legend className="mb-2">Participantes · {edit.people.length}</legend>
                  {!eligible.length && "Adicione pessoas às squads para selecioná-las aqui."}
                  {eligible.map(({ personId: id, squadId, chapterId }) => (
                    <label key={id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={edit.people.includes(id)}
                        onChange={(e) =>
                          setEdit({
                            ...edit,
                            people: e.target.checked
                              ? [...edit.people, id]
                              : edit.people.filter((p) => p !== id),
                          })
                        }
                      />
                      {portrait(id)}
                      <span>
                        {name(id)} · {squadName(squadId)}
                        {edit.kind === "chapters" && chapterId && chapterId !== edit.id && (
                          <span className="block text-xs text-muted-foreground">
                            {edit.people.includes(id) ? "Sai de " : "Chapter atual · "}
                            {chapterName(chapterId)}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
              <div className="flex gap-2">
                {edit.id && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => remove(edit)}
                  >
                    Excluir
                  </Button>
                )}
                <Button type="button" variant="outline" className="ml-auto" onClick={close}>
                  Cancelar
                </Button>
                <Button type="submit">Salvar</Button>
              </div>
            </form>
          )}
          {cell && (
            <>
              <DialogTitle>Adicionar pessoa</DialogTitle>
              <DialogDescription>
                {squadName(cell.squadId)} · {chapterName(cell.chapterId)}. Selecionar uma pessoa já alocada
                move seu vínculo para esta posição.
              </DialogDescription>
              <label className="grid gap-2 text-sm">
                Chapter
                <select
                  className="rounded-md border bg-background p-2"
                  value={cell.chapterId ?? ""}
                  onChange={(e) => setCell({ ...cell, chapterId: e.target.value || null })}
                >
                  <option value="">Sem chapter</option>
                  {board.chapters
                    .filter((c) => c.tribeId === board.squads.find((s) => s.id === cell.squadId)?.tribeId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              <Input
                aria-label="Buscar pessoa"
                placeholder="Buscar por nome ou cargo"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {!options.length && <p>Nenhuma pessoa encontrada.</p>}
              {options.map((p) => {
                const current = board.assignments.find((a) => a.personId === p.id);
                return (
                  <Button
                    key={p.id}
                    variant="ghost"
                    className="h-auto justify-between whitespace-normal text-left"
                    disabled={current?.squadId === cell.squadId && current.chapterId === cell.chapterId}
                    onClick={() => move(p.id, cell)}
                  >
                    {p.name} {p.position}
                    <span className="text-muted-foreground">
                      {current ? squadName(current.squadId) : "Disponível"}
                    </span>
                  </Button>
                );
              })}
            </>
          )}
          {person && (
            <>
              <DialogTitle>{name(person)}</DialogTitle>
              <DialogDescription>
                Escolha a nova posição ou retire a pessoa da squad e de suas guildas.
              </DialogDescription>
              {directory.has(person) &&
                board.tribes.map((t) => (
                  <div key={t.id} className="grid gap-1">
                    <strong>{t.name}</strong>
                    {board.squads
                      .filter((s) => s.tribeId === t.id)
                      .flatMap((s) =>
                        [
                          ...board.chapters.filter((c) => c.tribeId === t.id),
                          { id: null, name: "Sem chapter" },
                        ].map((c) => (
                          <Button
                            className="h-auto justify-start whitespace-normal"
                            variant="ghost"
                            key={s.id + "/" + c.id}
                            disabled={board.assignments.some(
                              (a) => a.personId === person && a.squadId === s.id && a.chapterId === c.id,
                            )}
                            onClick={() => move(person, { squadId: s.id, chapterId: c.id })}
                          >
                            {s.name} · {c.name}
                          </Button>
                        )),
                      )}
                  </div>
                ))}
              <Button
                variant="outline"
                onClick={() => {
                  if (window.confirm("Retirar a pessoa da squad e das guildas?"))
                    save(placePerson(board, person, null, null));
                }}
              >
                Retirar do quadro
              </Button>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {!edit && (
            <Button variant="outline" onClick={close}>
              Cancelar
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
