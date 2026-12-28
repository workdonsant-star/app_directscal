"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { projectFields, type SharedProject } from "@/lib/contracts/initiative-projects";
import { useSharedProjects } from "./use-shared-projects";
import { useState } from "react";
import { Plus } from "lucide-react";
import { AppTopbarActionsPortal } from "@/components/app-topbar-actions-portal";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProjectOverview, type Project } from "./project-overview";
import type { ExecutiveCardMetric } from "@/components/omdx/overview-executive-cards";
import {
  initiativeKinds,
  initiativeStatuses,
  useInitiatives,
  type Initiative,
} from "@/lib/initiatives/storage";
import { z } from "zod";

function weeklyDeliveries(projects: SharedProject[], today: string): ExecutiveCardMetric {
  const date = new Date(today);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  const monday = date.toISOString().slice(0, 10);
  date.setUTCDate(date.getUTCDate() + 4);
  const friday = date.toISOString().slice(0, 10);
  const deliveries = new Map<string, boolean>();
  for (const project of projects) {
    for (const task of project.tasks) {
      if (task.deadline >= monday && task.deadline <= friday) deliveries.set("task:" + task.id, task.done);
    }
    for (const item of project.items) {
      if (item.linked && item.deadline >= monday && item.deadline <= friday) {
        deliveries.set("item:" + item.id, item.done);
      }
    }
  }
  const planned = deliveries.size;
  const done = [...deliveries.values()].filter(Boolean).length;
  const pending = planned - done;
  return {
    title: "Entregas da semana",
    value: planned ? `${done} / ${planned}` : "—",
    classification: !planned ? "Sem dados" : pending ? "Atenção" : "Consistente",
    description: "Tarefas entregues sobre as previstas de segunda a sexta nos projetos visíveis.",
    caption: !planned
      ? projects.length
        ? "Sem entregas previstas"
        : "Sem dados de entregas"
      : !pending
        ? "Todas entregues"
        : pending === 1
          ? "1 entrega pendente"
          : `${pending} entregas pendentes`,
  };
}

function projectSnapshot(rows: (Initiative | SharedProject)[]) {
  const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
  const items = rows.map((item): Project => {
    const due = z.iso.date().safeParse(item.deadline).data ?? "";
    const done = item.status === "concluida";
    const delayDays = due && !done ? Math.max(0, (Date.parse(today) - Date.parse(due)) / 86400000) : 0;
    const owner = item.owner.trim();
    const shared = "tasks" in item;
    const steps: Project["steps"] = shared
      ? [
          ...item.tasks.map((t) => ({
            name: t.title,
            status: t.done ? ("feito" as const) : t.blocker ? ("bloqueado" as const) : ("atual" as const),
          })),
          ...item.items
            .filter((t) => t.linked)
            .map((t) => ({ name: t.title, status: t.done ? ("feito" as const) : ("atual" as const) })),
        ]
      : [];
    const blocked = shared ? item.tasks.find((task) => task.blocker) : undefined;
    return {
      id: shared ? "compartilhado-" + item.id : item.id,
      name: item.title,
      area: initiativeKinds[item.kind] + (shared ? " · Projeto" : " · Neste navegador"),
      status: done ? "concluido" : "rodando",
      statusLabel: initiativeStatuses[item.status],
      blocker: blocked?.blocker ? { reason: blocked.blocker } : undefined,
      band:
        delayDays || blocked
          ? "critico"
          : item.status === "pausada"
            ? "atencao"
            : due || done
              ? "funcionando"
              : "indefinido",
      owner: {
        name: owner || "A definir",
        initials: owner
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part.charAt(0))
          .join("")
          .toUpperCase(),
      },
      objective: item.objective || "Objetivo a definir",
      start: "",
      due,
      delayDays,
      nextStep:
        blocked?.title ??
        steps.find((step) => step.status !== "feito")?.name ??
        (steps.length ? "Etapas concluídas" : "A definir"),
      steps,
      milestones: due ? [{ date: due, label: "Prazo" }] : [],
    };
  });
  const sharedRows = rows.filter((item): item is SharedProject => "tasks" in item);
  const blocks = sharedRows.flatMap((item) => item.tasks).filter((t) => t.blocker).length;
  const dated = items.filter((p) => p.status === "rodando" && p.due);
  const late = dated.filter((p) => p.delayDays > 0);
  const count = dated.length - late.length;
  const average = late.reduce((sum, p) => sum + p.delayDays, 0) / (late.length || 1);
  const metrics: ExecutiveCardMetric[] = [
    {
      title: "No prazo",
      value: dated.length ? Math.round((100 * count) / dated.length) + "%" : "—",
      classification: !dated.length ? "Sem dados" : late.length ? "Atenção" : "Consistente",
      description: "Projetos em aberto cujo prazo ainda não venceu.",
      caption: dated.length ? `${count} de ${dated.length} com prazo` : "Sem prazos registrados",
    },
    weeklyDeliveries(sharedRows, today),
    {
      title: "Bloqueios abertos",
      value: sharedRows.length ? String(blocks) : "—",
      classification: !sharedRows.length ? "Sem dados" : blocks ? "Crítico" : "Consistente",
      description: "Bloqueios nas tarefas próprias dos projetos compartilhados.",
      caption: sharedRows.length ? "Nas tarefas próprias" : "Sem dados de bloqueios",
    },
    {
      title: "Atraso médio",
      value: late.length
        ? average.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + (average === 1 ? " dia" : " dias")
        : "—",
      classification: late.length ? "Atenção" : "Sem dados",
      description: "Dias desde o vencimento dos projetos em aberto com prazo vencido.",
      caption: late.length ? "Nos projetos atrasados" : "Sem prazos vencidos",
    },
  ];
  return { items, today, metrics };
}

const blank: Initiative = {
  id: "",
  title: "",
  kind: "website",
  objective: "",
  owner: "",
  deadline: "",
  status: "planejada",
};

export function InitiativeForm({
  initial,
  disabled = false,
  onSave,
}: {
  initial: Initiative;
  disabled?: boolean;
  onSave: (item: Initiative) => void;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <form
      id="initiative-form"
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        const titleInput = event.currentTarget.querySelector<HTMLInputElement>("#initiative-title");
        if (draft.title.trim().length < 3) {
          titleInput?.setCustomValidity("Use pelo menos 3 caracteres no nome.");
          titleInput?.reportValidity();
          return;
        }
        onSave({
          ...draft,
          title: draft.title.trim(),
          owner: draft.owner.trim(),
          objective: draft.objective.trim(),
        });
      }}
    >
      <div className="space-y-2">
        <label htmlFor="initiative-title" className="text-sm font-medium">
          Nome da iniciativa
        </label>
        <Input
          id="initiative-title"
          required
          minLength={3}
          maxLength={120}
          value={draft.title}
          onChange={(e) => {
            e.currentTarget.setCustomValidity("");
            setDraft({ ...draft, title: e.target.value });
          }}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {(
          [
            ["kind", "Tipo", initiativeKinds],
            ["status", "Status", initiativeStatuses],
          ] as const
        ).map(([field, label, options]) => (
          <div key={field} className="space-y-2">
            <label id={`initiative-${field}-label`} className="text-sm font-medium">
              {label}
            </label>
            <Select
              value={draft[field]}
              items={Object.entries(options).map(([value, text]) => ({
                value,
                label: text,
              }))}
              onValueChange={(value) => {
                if (value && value in options) setDraft({ ...draft, [field]: value });
              }}
            >
              <SelectTrigger aria-labelledby={`initiative-${field}-label`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(options).map(([value, text]) => (
                  <SelectItem key={value} value={value}>
                    {text}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <label htmlFor="initiative-objective" className="text-sm font-medium">
          Objetivo
        </label>
        <textarea
          id="initiative-objective"
          maxLength={1200}
          rows={4}
          value={draft.objective}
          onChange={(e) => setDraft({ ...draft, objective: e.target.value })}
          placeholder="Qual resultado esta iniciativa deve produzir?"
          className="w-full rounded-md border border-transparent bg-input p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="initiative-owner" className="text-sm font-medium">
            Responsável
          </label>
          <Input
            id="initiative-owner"
            maxLength={120}
            value={draft.owner}
            onChange={(e) => setDraft({ ...draft, owner: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="initiative-deadline" className="text-sm font-medium">
            Prazo
          </label>
          <Input
            id="initiative-deadline"
            type="date"
            value={draft.deadline}
            onChange={(e) => setDraft({ ...draft, deadline: e.target.value })}
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={disabled}>
          Salvar iniciativa
        </Button>
      </div>
    </form>
  );
}

export function InitiativesWorkspace({ scope }: { scope: string }) {
  const { initiatives, save, isLoaded, storageError } = useInitiatives(scope);
  const remote = useSharedProjects(scope);
  const router = useRouter();
  const [local, setLocal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  async function persist(item: Initiative) {
    if (!local) {
      const fields = projectFields.safeParse({
        title: item.title,
        kind: item.kind,
        deadline: item.deadline,
        status: item.status,
        owner: item.owner,
        objective: item.objective,
      });
      if (!fields.success) {
        setNotice("Confira o prazo e os dados do projeto.");
        return;
      }
      const created = await remote.write({ action: "create", fields: fields.data });
      if (!created) return;
      setCreating(false);
      setQuery("");
      setNotice("Iniciativa salva.");
      router.push("/iniciativas/compartilhado-" + created.id);
      return;
    }
    const next = item.id
      ? initiatives.map((current) => (current.id === item.id ? item : current))
      : [...initiatives, { ...item, id: crypto.randomUUID() }];
    if (save(next)) {
      setCreating(false);
      setQuery("");
      setNotice("Iniciativa salva.");
    } else
      setNotice(
        "Não foi possível salvar. Confira se outra aba alterou os dados ou se o navegador bloqueou o armazenamento.",
      );
  }
  const shared = remote.data?.projects ?? [];
  const imported = new Set(shared.map((item) => item.localId));
  const filtered = [...shared, ...initiatives.filter((item) => !imported.has(item.id))].filter((item) =>
    `${item.title} ${item.owner}`.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")),
  );
  if (remote.blocked) return <p role="alert">{remote.error}</p>;
  if (!isLoaded) {
    return (
      <div role="status" aria-label="Carregando iniciativas" className="space-y-4">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }
  return (
    <section className="space-y-6">
      <AppTopbarActionsPortal>
        <Input
          type="search"
          aria-label="Buscar iniciativas"
          placeholder="Buscar iniciativa ou responsável"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-[min(32vw,17rem)]"
        />

        <Button
          disabled={storageError}
          onClick={() => {
            setNotice("");
            setLocal(false);
            setCreating(true);
          }}
        >
          <Plus className="size-4" />
          Nova iniciativa
        </Button>
      </AppTopbarActionsPortal>
      {remote.error && !creating && (
        <p role="alert" className="text-sm text-destructive">
          {remote.error}{" "}
          <Button variant="link" onClick={remote.reload}>
            Atualizar
          </Button>
        </p>
      )}
      {storageError && shared.length > 0 && (
        <p role="alert">A gravação no navegador está bloqueada para preservar os dados locais.</p>
      )}
      <ProjectOverview
        {...projectSnapshot(filtered)}
        empty={
          storageError ? (
            <span role="alert">
              Não foi possível ler as iniciativas deste navegador. A gravação está bloqueada para preservar os
              dados locais.
            </span>
          ) : query ? (
            "Nenhuma iniciativa encontrada."
          ) : (
            "Crie sua primeira iniciativa para organizar a execução."
          )
        }
        actions={(project) => (
          <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
            <Link
              className={buttonVariants({ size: "sm" })}
              href={`/iniciativas/${encodeURIComponent(project.id)}`}
            >
              Abrir projeto
            </Link>
            {initiatives.some((item) => item.id === project.id) && (
              <ImportProject
                item={initiatives.find((item) => item.id === project.id)!}
                remote={remote}
                open={(id) => router.push("/iniciativas/compartilhado-" + id)}
              />
            )}
          </div>
        )}
      />
      <p role="status" className="text-sm text-muted-foreground">
        {notice}
      </p>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Nova iniciativa</DialogTitle>
            <DialogDescription>Defina a frente de trabalho e o resultado esperado.</DialogDescription>
          </DialogHeader>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={local}
              disabled={remote.busy}
              onChange={(e) => setLocal(e.target.checked)}
            />
            Salvar somente neste navegador
          </label>
          <p className="text-sm text-muted-foreground">
            {local
              ? "As tarefas serão uma prévia temporária."
              : "Só você terá acesso até adicionar participantes."}
          </p>
          {!local && remote.error && <p role="alert">{remote.error}</p>}
          <InitiativeForm
            initial={blank}
            onSave={persist}
            disabled={remote.busy || (!local && !remote.data)}
          />
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ImportProject({
  item,
  remote,
  open,
}: {
  item: Initiative;
  remote: ReturnType<typeof useSharedProjects>;
  open: (id: string) => void;
}) {
  const [snapshot, setSnapshot] = useState<Initiative>();
  const { id: localId, ...fields } = item;
  if (!snapshot)
    return (
      <Button variant="outline" size="sm" disabled={!remote.data} onClick={() => setSnapshot(item)}>
        Importar projeto
      </Button>
    );
  const changed = JSON.stringify(snapshot) !== JSON.stringify(item);
  return (
    <div className="basis-full space-y-2 text-sm">
      <p>
        Importar “{item.title}” com os dados acima? A cópia local ficará preservada. Tarefas de demonstração e
        permissões ficam de fora.
      </p>
      <p>O responsável permanece como texto. Adicione participantes depois da importação.</p>
      {changed && <p role="alert">O cadastro mudou. Feche e confira os dados novamente.</p>}
      {remote.error && <p role="alert">{remote.error}</p>}
      <Button
        size="sm"
        disabled={changed || remote.busy || !remote.data}
        onClick={async () => {
          const project = await remote.write({ action: "import", localId, fields, confirmed: true });
          if (project) open(project.id);
        }}
      >
        Confirmar importação
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setSnapshot(undefined)}>
        Cancelar
      </Button>
    </div>
  );
}
