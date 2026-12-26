"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  aiProviders,
  engineSchema,
  replaceEngines,
  type Engine,
  type Catalog,
} from "@/lib/contracts/ai-catalog";

const roles = [
  {
    id: "planner",
    label: "Planejamento",
    description: "Propõe os critérios antes da aprovação do consultor.",
  },
  { id: "conductor", label: "Conversa", description: "Redige perguntas dentro do plano aprovado." },
  {
    id: "classifier",
    label: "Classificação",
    description: "Interpreta respostas para aplicação das regras.",
  },
] as const;

function providerName(id: Engine["provider"]) {
  return aiProviders.find((provider) => provider.id === id)?.name ?? id;
}

export function AiCatalogWorkspace({
  catalog,
  save,
  demo = false,
  connections,
}: {
  catalog: Catalog;
  save: (next: Catalog) => Promise<void>;
  demo?: boolean;
  connections?: React.ReactNode;
}) {
  const { engines, assignments } = catalog;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function commit(next: Catalog) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await save(next);
      setEditing(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o catálogo.");
    } finally {
      setPending(false);
    }
  }
  function change(engine: Engine) {
    return commit(replaceEngines(catalog, [...engines.filter((entry) => entry.id !== engine.id), engine]));
  }
  const enabled = engines.filter((engine) => engine.enabled);
  const [editing, setEditing] = useState<Engine | "new" | null>(null);
  const [providerChoice, setProviderChoice] = useState<Engine["provider"]>("anthropic");

  function start(provider: Engine["provider"]) {
    setError(null);
    setProviderChoice(provider);
    setEditing("new");
  }

  return (
    <div className="flex w-full flex-col gap-9">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-ui-page">Motores de IA</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Cadastre modelos de diferentes provedores e distribua as etapas do agente.{" "}
            {demo
              ? "Esta configuração é fictícia e fica apenas neste navegador."
              : "Esta configuração é compartilhada pela equipe de operação."}
          </p>
        </div>
        <Button type="button" disabled={pending || engines.length >= 30} onClick={() => start("anthropic")}>
          <Plus aria-hidden="true" />
          Adicionar motor
        </Button>
      </header>

      {error && !editing ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <section className="space-y-4" aria-labelledby="ai-providers-title">
        <div>
          <h2 id="ai-providers-title" className="text-ui-section">
            Provedores
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Você pode cadastrar mais de um modelo por provedor.{" "}
            {demo ? "Nenhuma chave de API é solicitada na demo." : "Gerencie as chaves em "}
            {connections}
            {!demo && "."}
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {aiProviders.map((provider) => (
            <div key={provider.id} className="flex flex-col gap-3 rounded-md border p-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold">{provider.name}</h3>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {engines.filter((engine) => engine.provider === provider.id).length} modelos
                </span>
              </div>
              <p className="flex-1 text-sm text-muted-foreground">{provider.description}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="self-start"
                disabled={pending || engines.length >= 30}
                onClick={() => start(provider.id)}
              >
                Adicionar modelo
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4" aria-labelledby="ai-models-title">
        <div>
          <h2 id="ai-models-title" className="text-ui-section">
            Modelos cadastrados
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {demo
              ? "“Disponível” significa apenas que o modelo pode ser escolhido no roteiro fictício. Não indica conexão ativa."
              : "Modelos disponíveis podem ser escolhidos nas etapas. A conexão é verificada separadamente."}
          </p>
        </div>
        {engines.length ? (
          <Table variant="operational">
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Provedor</TableHead>
                <TableHead>Identificador do modelo</TableHead>
                <TableHead>
                  <span className="relative inline-block">
                    <span aria-hidden={!demo} className={demo ? undefined : "invisible"}>Situação na demo</span>
                    {!demo && <span className="absolute inset-0">Situação</span>}
                  </span>
                </TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {engines.map((engine) => (
                <TableRow key={engine.id}>
                  <TableCell className="font-medium">{engine.name}</TableCell>
                  <TableCell>{providerName(engine.provider)}</TableCell>
                  <TableCell className="font-mono text-xs">{engine.model}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{engine.enabled ? "Disponível" : "Pausado"}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() => {
                          setError(null);
                          setEditing(engine);
                        }}
                      >
                        Editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() => void change({ ...engine, enabled: !engine.enabled })}
                      >
                        {engine.enabled ? "Pausar" : "Disponibilizar"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() =>
                          void commit(
                            replaceEngines(
                              catalog,
                              engines.filter((entry) => entry.id !== engine.id),
                            ),
                          )
                        }
                      >
                        Remover
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
            Nenhum modelo cadastrado. Escolha Anthropic, OpenAI ou Google para montar o catálogo
            {demo ? " da demonstração" : ""}.
          </div>
        )}
      </section>

      <section className="space-y-4" aria-labelledby="ai-routing-title">
        <div>
          <h2 id="ai-routing-title" className="text-ui-section">
            Etapas do agente de Rotinas
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Selecione um modelo para cada etapa. Um mesmo modelo pode atender mais de uma etapa; só os
            disponíveis aparecem na seleção.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {roles.map((role) => (
            <div key={role.id} className="space-y-3 rounded-md border p-4">
              <div>
                <label htmlFor={`ai-role-${role.id}`} className="text-sm font-semibold">
                  {role.label}
                </label>
                <p className="mt-1 text-xs text-muted-foreground">{role.description}</p>
              </div>
              <Select
                value={assignments[role.id] ?? "none"}
                items={[
                  { value: "none", label: "Sem modelo" },
                  ...enabled.map((engine) => ({
                    value: engine.id,
                    label: `${engine.name} · ${providerName(engine.provider)}`,
                  })),
                ]}
                disabled={pending}
                onValueChange={(value) =>
                  void commit({
                    engines,
                    assignments: {
                      ...assignments,
                      [role.id]: typeof value === "string" && value !== "none" ? value : null,
                    },
                  })
                }
              >
                <SelectTrigger id={`ai-role-${role.id}`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem modelo</SelectItem>
                  {enabled.map((engine) => (
                    <SelectItem key={engine.id} value={engine.id}>
                      {engine.name} · {providerName(engine.provider)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {demo
            ? "Essas escolhas não alteram os planos já aprovados nem os ciclos simulados. A conexão operacional exigirá configuração segura no servidor e validação de cada provedor."
            : "Essas escolhas registram o planejamento das etapas. As rotinas em execução continuam usando a conexão geral até a homologação."}
        </p>
      </section>

      <Sheet
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open && !pending) {
            setEditing(null);
            setError(null);
          }
        }}
      >
        <SheetContent className="flex flex-col gap-0 data-[side=right]:w-full data-[side=right]:sm:w-[480px] data-[side=right]:sm:max-w-[min(480px,100vw)]">
          <SheetHeader className="border-b px-6 py-6">
            <SheetTitle>{editing === "new" ? "Adicionar modelo" : "Editar modelo"}</SheetTitle>
            <SheetDescription>
              {demo
                ? "Identifique o modelo usado no roteiro da demonstração."
                : "Identifique o modelo usado no planejamento das rotinas."}{" "}
              Não informe chaves de API.
            </SheetDescription>
          </SheetHeader>
          {editing ? (
            <EngineForm
              key={editing === "new" ? `new-${providerChoice}` : editing.id}
              item={editing === "new" ? null : editing}
              providerChoice={providerChoice}
              onCancel={() => {
                setError(null);
                setEditing(null);
              }}
              demo={demo}
              pending={pending}
              error={error}
              onSave={(engine) => void change(engine)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function EngineForm({
  demo,
  pending,
  error,
  item,
  providerChoice,
  onCancel,
  onSave,
}: {
  demo: boolean;
  pending: boolean;
  error: string | null;
  item: Engine | null;
  providerChoice: Engine["provider"];
  onCancel: () => void;
  onSave: (engine: Engine) => void;
}) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const [provider, setProvider] = useState<Engine["provider"]>(item?.provider ?? providerChoice);
  const [name, setName] = useState(item?.name ?? "");
  const [model, setModel] = useState(item?.model ?? "");
  const parsed = engineSchema.safeParse({ id, provider, name, model, enabled: item?.enabled ?? true });
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (parsed.success) onSave(parsed.data);
      }}
    >
      <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
        <div className="space-y-2">
          <label htmlFor="ai-engine-provider" className="text-sm font-medium">
            Provedor
          </label>
          <Select
            value={provider}
            items={aiProviders.map((entry) => ({ value: entry.id, label: entry.name }))}
            onValueChange={(value) => {
              if (value === "anthropic" || value === "openai" || value === "google") setProvider(value);
            }}
          >
            <SelectTrigger id="ai-engine-provider" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {aiProviders.map((entry) => (
                <SelectItem key={entry.id} value={entry.id}>
                  {entry.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <label htmlFor="ai-engine-name" className="text-sm font-medium">
            Nome interno
          </label>
          <Input
            id="ai-engine-name"
            autoFocus
            required
            maxLength={100}
            placeholder="Ex.: Modelo para conversa"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="ai-engine-model" className="text-sm font-medium">
            Identificador do modelo
          </label>
          <Input
            id="ai-engine-model"
            required
            maxLength={120}
            placeholder="Informe o identificador do provedor"
            value={model}
            onChange={(event) => setModel(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {demo
              ? "Na demo, este texto não é consultado no provedor."
              : "O cadastro não faz chamadas ao provedor."}
          </p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t px-6 py-4">
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending || !parsed.success}>
          Salvar modelo
        </Button>
      </div>
    </form>
  );
}
