"use client";

import Link from "next/link";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { AppPage } from "@/components/app-page";
import { AppTopbar } from "@/components/app-topbar";
import { AppTopbarActionsPortal } from "@/components/app-topbar-actions-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { SharedProject } from "@/lib/contracts/initiative-projects";
import { initiativeStatuses } from "@/lib/initiatives/storage";
import { InitiativeForm } from "./initiatives-workspace";
import { useSharedProjects } from "./use-shared-projects";

const labels: Record<string, string> = {
  create: "Criou o projeto",
  import: "Importou o projeto",
  edit: "Editou o projeto",
  access: "Alterou os participantes",
  add: "Criou a tarefa",
  link: "Vinculou uma tarefa da esteira",
  unlink: "Desvinculou uma tarefa da esteira",
  block: "Registrou um bloqueio",
  resolve: "Resolveu o bloqueio",
  approve: "Aprovou a entrega",
};

type Panel = "edit" | "add" | "link" | "people" | "task";
const titles = {
  edit: "Editar projeto",
  add: "Nova tarefa",
  link: "Vincular tarefa da esteira",
  people: "Participantes",
  task: "Tarefa",
};
type Remote = ReturnType<typeof useSharedProjects>;
type Command = Parameters<Remote["write"]>[0];
type Payload<T> = T extends { id: string } ? Omit<T, "id" | "version"> : never;
const formatDate = (date: string) => (date ? date.split("-").reverse().join("/") : "A definir");

export function SharedProjectPage({ id, scope }: { id: string; scope: string }) {
  const remote = useSharedProjects(scope, id);
  const project = remote.data?.projects[0];
  return (
    <>
      <AppTopbar
        breadcrumb={[{ label: "Projetos", href: "/iniciativas" }, { label: project?.title ?? "Detalhe" }]}
      />
      <AppPage>
        {project && remote.data ? (
          <ProjectDetail project={project} actor={remote.data.actor} remote={remote} />
        ) : remote.error ? (
          <div className="space-y-3">
            <p role="alert">{remote.error}</p>
            <Link href="/iniciativas" className="text-sm underline">
              Voltar para projetos
            </Link>
          </div>
        ) : (
          <p role="status">Carregando projeto…</p>
        )}
      </AppPage>
    </>
  );
}

function ProjectDetail({
  project,
  actor,
  remote,
}: {
  project: SharedProject;
  actor: string;
  remote: Remote;
}) {
  const [panel, setPanel] = useState<{ kind: Panel; version: number; task?: SharedProject["tasks"][number] }>();
  const [assignee, setAssignee] = useState(actor);
  const [item, setItem] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const people = project.people.filter((p) => p.included);
  const links = project.items.filter((i) => i.linked);
  const available = project.items.filter((i) => !i.linked);
  const task = panel?.task;
  const conflict = !!panel && panel.version !== project.version;
  const disabled = remote.busy || conflict;
  function open(kind: Panel, task?: SharedProject["tasks"][number]) {
    setPanel({ kind, version: project.version, task });
    setAssignee(actor);
    setChecked([]);
    setItem("");
    setNotice("");
  }
  async function commit(payload: Payload<Command>) {
    if (disabled) return;
    const result = await remote.write({ ...payload, id: project.id, version: project.version });
    if (result) {
      setPanel(undefined);
      setNotice("Alterações salvas.");
    }
  }
  const matches = (name: string) =>
    name.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"));
  const own = project.tasks.filter((t) => matches(t.title));
  const visible = links.filter((t) => matches(t.title));
  const error = remote.error && (
    <div role="alert" className="text-sm text-destructive">
      {remote.error}
      <Button variant="link" onClick={remote.reload}>
        Atualizar projeto
      </Button>
    </div>
  );
  return (
    <section className="space-y-7">
      <AppTopbarActionsPortal>
        <Button variant="outline" onClick={() => open("people")}>
          Participantes
        </Button>
        <Button variant="outline" onClick={() => open("link")}>
          Vincular tarefa
        </Button>
        <Button onClick={() => open("add")}>
          <Plus />
          Nova tarefa
        </Button>
      </AppTopbarActionsPortal>
      <header className="space-y-3">
        <div className="flex items-center gap-2">
          <h1 className="text-ui-page">{project.title}</h1>
          {project.manager && (
            <Button variant="ghost" size="icon" aria-label="Editar projeto" onClick={() => open("edit")}>
              <Pencil />
            </Button>
          )}
        </div>
        {project.objective && <p className="max-w-2xl text-sm text-muted-foreground">{project.objective}</p>}
        <p className="text-sm tabular-nums">
          {initiativeStatuses[project.status]} · {project.owner || "Responsável a definir"} · Prazo{" "}
          {formatDate(project.deadline)}
        </p>
      </header>
      {!panel && error}
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      <Tabs defaultValue="tasks">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList variant="selector" aria-label="Projeto">
            <TabsTrigger value="tasks">Todas as tarefas</TabsTrigger>
            <TabsTrigger value="history">Atividade</TabsTrigger>
          </TabsList>
          <Button variant="ghost" disabled={remote.busy} onClick={remote.reload}>
            Atualizar
          </Button>
        </div>
        <TabsContent value="tasks" className="space-y-4 pt-5">
          <Input
            type="search"
            aria-label="Buscar tarefas"
            placeholder="Buscar tarefas"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="max-w-sm"
          />
          <Table variant="operational" aria-label="Tarefas do projeto">
            <TableHeader>
              <TableRow>
                {["Tarefa", "Executor", "Prazo", "Status", "Origem", ""].map((label, index) => (
                  <TableHead key={index}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {own.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>
                    <button
                      className="cursor-pointer text-left font-medium hover:underline focus-visible:ring-2"
                      onClick={() => open("task", t)}
                    >
                      {t.title}
                    </button>
                  </TableCell>
                  <TableCell>{people.find((p) => p.id === t.assignee)?.name ?? "Sem acesso"}</TableCell>
                  <TableCell className="tabular-nums">{formatDate(t.deadline)}</TableCell>
                  <TableCell>{t.done ? "Concluída" : t.blocker ? "Bloqueada" : "Em andamento"}</TableCell>
                  <TableCell>Projeto</TableCell>
                  <TableCell />
                </TableRow>
              ))}
              {visible.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>
                    <Link className="font-medium hover:underline focus-visible:ring-2"
                      href={`/operacoes/esteiras?esteira=${t.pipelineId}&tarefa=${t.id}`}>
                      {t.title}
                    </Link>
                  </TableCell>
                  <TableCell>{t.assignee}</TableCell>
                  <TableCell className="tabular-nums">{formatDate(t.deadline)}</TableCell>
                  <TableCell>{t.stage}</TableCell>
                  <TableCell>
                    <Link className="hover:underline" href={"/operacoes/esteiras?esteira=" + t.pipelineId}>
                      {t.pipeline}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={remote.busy}
                      aria-label={"Desvincular " + t.title}
                      onClick={() => commit({ action: "unlink", item: t.id })}
                    >
                      Desvincular
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!own.length && !visible.length && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    {query
                      ? "Nenhuma tarefa encontrada."
                      : "Crie uma tarefa ou vincule uma tarefa da esteira."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TabsContent>
        <TabsContent value="history" className="pt-5">
          <ol className="space-y-5">
            {project.events.map((event) => (
              <li key={event.version} className="text-sm">
                <p className="text-xs text-muted-foreground">
                  {event.author} · {new Date(event.at).toLocaleString("pt-BR")}
                </p>
                <p>
                  {labels[event.action]} {project.tasks.find((t) => t.id === event.taskId)?.title}
                </p>
                {event.note && <p className="whitespace-pre-wrap break-words">{event.note}</p>}
              </li>
            ))}
          </ol>
        </TabsContent>
      </Tabs>
      <Sheet
        open={!!panel}
        onOpenChange={(value) => {
          if (!value && !remote.busy) setPanel(undefined);
        }}
      >
        <SheetContent className="overflow-y-auto bg-background px-6 pb-6 data-[side=right]:w-full data-[side=right]:sm:max-w-[640px]">
          {panel && (
            <>
              <SheetHeader className="px-0 pt-10">
                <SheetTitle>{task?.title ?? titles[panel.kind]}</SheetTitle>
                <SheetDescription>{project.title}</SheetDescription>
              </SheetHeader>
              {error}
              {conflict && (
                <p role="alert">O projeto mudou. Confira as alterações antes de abrir novamente.</p>
              )}
              {panel.kind === "edit" && (
                <InitiativeForm
                  disabled={disabled}
                  initial={{
                    id: project.id,
                    title: project.title,
                    objective: project.objective,
                    owner: project.owner,
                    status: project.status,
                    kind: project.kind,
                    deadline: project.deadline,
                  }}
                  onSave={(value) =>
                    commit({
                      action: "edit",
                      fields: {
                        title: value.title,
                        objective: value.objective,
                        owner: value.owner,
                        deadline: value.deadline,
                        status: value.status,
                        kind: value.kind,
                      },
                    })
                  }
                />
              )}
              {panel.kind === "people" && (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Participar do projeto não concede acesso às esteiras.
                  </p>
                  {project.people.map((p) => (
                    <div className="flex items-center justify-between gap-3 text-sm" key={p.id}>
                      {p.name}
                      {project.manager && p.id !== actor ? (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={disabled}
                          aria-label={(p.included ? "Remover " : "Adicionar ") + p.name}
                          onClick={() =>
                            commit({ action: "access", participant: p.id, enabled: !p.included })
                          }
                        >
                          {p.included ? "Remover" : "Adicionar"}
                        </Button>
                      ) : p.id === actor ? (
                        "Você"
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
              {panel.kind === "link" && (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    O status, o prazo e o responsável continuam na esteira. Só quem tem acesso à origem vê a
                    tarefa.
                  </p>
                  {available.length ? (
                    <>
                      <Select
                        items={available.map((t) => ({ value: t.id, label: t.pipeline + " · " + t.title }))}
                        value={item || null}
                        onValueChange={(value) => setItem(value ?? "")}
                      >
                        <SelectTrigger aria-label="Tarefa da esteira" className="w-full">
                          <SelectValue placeholder="Escolha a tarefa" />
                        </SelectTrigger>
                        <SelectContent>
                          {available.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.pipeline} · {t.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        disabled={disabled || !available.some((t) => t.id === item)}
                        onClick={() => commit({ action: "link", item })}
                      >
                        Confirmar vínculo
                      </Button>
                    </>
                  ) : (
                    <p className="text-sm">Nenhuma tarefa disponível.</p>
                  )}
                </div>
              )}
              {panel.kind === "add" && (
                <form
                  className="space-y-4 text-sm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    const criteria = String(data.get("criteria"))
                      .split("\n")
                      .map((v) => v.trim())
                      .filter(Boolean);
                    void commit({
                      action: "add",
                      title: String(data.get("title")),
                      deadline: String(data.get("deadline")),
                      assignee,
                      criteria,
                    });
                  }}
                >
                  <label className="block space-y-2">
                    Nome da tarefa
                    <Input name="title" minLength={3} required maxLength={200} />
                  </label>
                  <Select
                    items={people.map((p) => ({ value: p.id, label: p.name }))}
                    value={assignee}
                    onValueChange={(value) => value && setAssignee(value)}
                  >
                    <SelectTrigger aria-label="Executor" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {people.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <label className="block space-y-2">
                    Prazo
                    <Input name="deadline" type="date" />
                  </label>
                  <label className="block space-y-2">
                    Critérios de aprovação, um por linha
                    <textarea
                      name="criteria"
                      required
                      minLength={3}
                      rows={4}
                      className="block w-full rounded-md bg-input p-3"
                    />
                  </label>
                  <Button type="submit" disabled={disabled}>
                    Criar tarefa
                  </Button>
                </form>
              )}
              {task && (
                <div className="space-y-5 text-sm">
                  {task.blocker && <p className="break-words text-destructive">{task.blocker}</p>}
                  <h3 className="font-medium">Critérios de entrega</h3>
                  {task.criteria.map((c) => (
                    <label key={c} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={task.done || checked.includes(c)}
                        disabled={disabled || !!task.blocker || task.done || !project.manager}
                        onChange={(e) =>
                          setChecked(e.target.checked ? [...checked, c] : checked.filter((x) => x !== c))
                        }
                      />
                      {c}
                    </label>
                  ))}
                  {task.done ? (
                    <p>Entrega aprovada.</p>
                  ) : (
                    <>
                      {!task.blocker && project.manager && (
                        <form
                          className="space-y-3"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commit({
                              action: "approve",
                              taskId: task.id,
                              checked: task.criteria.filter((c) => checked.includes(c)),
                              evidence: String(new FormData(e.currentTarget).get("evidence")),
                            });
                          }}
                        >
                          <label>
                            Evidência da entrega
                            <Input required minLength={3} maxLength={1200} name="evidence" />
                          </label>
                          <Button
                            disabled={disabled || checked.length !== task.criteria.length}
                            type="submit"
                          >
                            Aprovar entrega
                          </Button>
                        </form>
                      )}
                      <form
                        className="space-y-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const message = String(new FormData(e.currentTarget).get("message"));
                          void commit(
                            task.blocker
                              ? { action: "resolve", taskId: task.id, resolution: message }
                              : { action: "block", taskId: task.id, reason: message },
                          );
                        }}
                      >
                        <label>
                          {task.blocker ? "Como o bloqueio foi resolvido?" : "Motivo do bloqueio"}
                          <Input name="message" required minLength={3} maxLength={1200} />
                        </label>
                        <Button disabled={disabled} variant="outline" type="submit">
                          {task.blocker ? "Registrar resolução" : "Registrar bloqueio"}
                        </Button>
                      </form>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
