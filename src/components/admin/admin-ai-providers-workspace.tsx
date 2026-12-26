"use client";

import Link from "next/link";
import { catalogSchema, type Catalog, type CatalogSnapshot } from "@/lib/contracts/ai-catalog";
import { AiCatalogWorkspace } from "./ai-catalog-workspace";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AgentProvider } from "@/lib/data/agent-provider-data-source";

type ProviderItem = {
  provider: AgentProvider;
  revision: string | null;
  name: string;
  model: string;
  configured: boolean;
  keySource: "painel" | "servidor" | null;
  selected: boolean;
};

type ResponseBody = { message?: string; providers?: ProviderItem[] };

export function AdminAiCatalog({ initial }: { initial: CatalogSnapshot }) {
  const [catalog, setCatalog] = useState(initial);
  async function save(next: Catalog) {
    const input = catalogSchema.safeParse({ ...next, revision: catalog.revision });
    if (!input.success)
      throw new Error(
        "Revise o identificador do modelo. Use letras, números, ponto, hífen, dois-pontos ou sublinhado. Não informe credenciais.",
      );
    const response = await fetch("/api/admin/ai-providers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input.data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Não foi possível salvar o catálogo.");
    const parsed = catalogSchema.safeParse(result);
    if (!parsed.success) throw new Error("Não foi possível confirmar a alteração. Recarregue a página.");
    setCatalog(parsed.data);
  }
  return (
    <AiCatalogWorkspace
      catalog={catalog}
      save={save}
      connections={
        <Link href="/admin/motores-de-ia?conexoes=1" className="underline">
          Conexões
        </Link>
      }
    />
  );
}

export function AdminAiProvidersWorkspace({ initialProviders }: { initialProviders: ProviderItem[] }) {
  const [providers, setProviders] = useState(initialProviders);
  const [pending, setPending] = useState(false);
  const versions = Object.fromEntries(providers.map((item) => [item.provider, item.revision]));
  return (
    <div className="flex w-full flex-col gap-8">
      <header className="space-y-2">
        <Link className="text-sm underline" href="/admin/motores-de-ia">
          Motores de IA
        </Link>
        <h1 className="text-ui-page">Conexões</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Conecte os provedores e escolha o modelo que responde às perguntas sobre os ativos publicados. A
          busca e as fontes continuam restritas à empresa de cada pessoa.
        </p>
      </header>
      <div className="grid gap-4 xl:grid-cols-3">
        {providers.map((item) => (
          <ProviderForm
            key={item.provider}
            item={item}
            versions={versions}
            pending={pending}
            setPending={setPending}
            onUpdate={setProviders}
          />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        As chaves ficam cifradas no servidor. Testar envia apenas uma frase fictícia ao modelo, sem dados de
        clientes e sem alterar o motor em uso.
      </p>
    </div>
  );
}

function ProviderForm({
  item,
  versions,
  pending,
  setPending,
  onUpdate,
}: {
  versions: Record<string, string | null>;
  pending: boolean;
  setPending: (value: boolean) => void;
  item: ProviderItem;
  onUpdate: (providers: ProviderItem[]) => void;
}) {
  const [model, setModel] = useState(item.model);
  const [apiKey, setApiKey] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  async function submit(method: "POST" | "PUT" | "DELETE", select = false) {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/ai-providers", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          method === "DELETE"
            ? { provider: item.provider, versions }
            : {
                ...(method === "PUT" ? { versions } : {}),
                provider: item.provider,
                model: model.trim(),
                ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
                ...(method === "PUT" ? { select } : {}),
              },
        ),
        cache: "no-store",
      });
      const body = (await response.json()) as ResponseBody;
      if (!response.ok) throw new Error(body.message || "Não foi possível concluir a operação.");
      if (method !== "POST") {
        const saved = body.providers?.find((entry) => entry.provider === item.provider);
        if (!saved || !body.providers) throw new Error("Recarregue para conferir a conexão.");
        setModel(saved.model);
        onUpdate(body.providers);
      }
      if (method !== "POST") setApiKey("");
      setMessage(
        method === "POST"
          ? "Resposta de teste recebida do modelo."
          : method === "DELETE"
            ? "Conexão removida."
            : select
              ? "Motor selecionado para o agente."
              : "Conexão salva.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível concluir a operação.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="flex flex-col gap-5 rounded-md border p-5" aria-label={item.name}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-ui-section">{item.name}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {item.configured
              ? item.keySource === "painel"
                ? "Chave salva no painel"
                : "Chave configurada no servidor"
              : "Sem chave conectada"}
          </p>
        </div>
        {item.selected ? (
          <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium">Em uso</span>
        ) : null}
      </div>
      <div className="space-y-2">
        <label htmlFor={`${item.provider}-model`} className="text-sm font-medium">
          Modelo
        </label>
        <Input
          disabled={pending}
          id={`${item.provider}-model`}
          value={model}
          onChange={(event) => setModel(event.target.value)}
          maxLength={120}
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      <div className="space-y-2">
        <label htmlFor={`${item.provider}-key`} className="text-sm font-medium">
          Chave de API
        </label>
        <Input
          disabled={pending}
          id={`${item.provider}-key`}
          type="password"
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          autoComplete="new-password"
          placeholder={item.configured ? "Digite para substituir a chave" : "Cole a chave de API"}
        />
        <p className="text-xs text-muted-foreground">A chave salva nunca é mostrada novamente.</p>
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => void submit("PUT")}
          disabled={pending || !model.trim() || (!item.configured && !apiKey.trim())}
        >
          Salvar conexão
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void submit("POST")}
          disabled={pending || !model.trim() || (!item.configured && !apiKey.trim())}
        >
          Testar
        </Button>
        {!item.selected && (item.configured || apiKey.trim()) ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void submit("PUT", true)}
            disabled={pending || !model.trim()}
          >
            Usar no agente
          </Button>
        ) : null}
        {item.keySource === "painel" ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void submit("DELETE")}
            disabled={pending}
          >
            Desconectar
          </Button>
        ) : null}
      </div>
      {message ? (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      ) : null}
    </section>
  );
}
