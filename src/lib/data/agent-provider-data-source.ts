import "server-only";
import { catalogSchema, type CatalogSnapshot, type ConnectionVersions } from "@/lib/contracts/ai-catalog";

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { z } from "zod";

import { generateGroundedAnswer } from "@/lib/agent/answer-providers";
import { getAnswerProviderConfig } from "@/lib/agent/config";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/lib/supabase/database.types";

export const agentProviderSchema = z.enum(["anthropic", "openai", "gemini"]);
export type AgentProvider = z.infer<typeof agentProviderSchema>;
type Row = Database["app_private"]["Tables"]["agent_provider_connections"]["Row"];

export const agentProviderDefaults: Record<AgentProvider, { name: string; model: string }> = {
  anthropic: { name: "Anthropic", model: "claude-sonnet-5" },
  openai: { name: "OpenAI", model: "gpt-6-luna" },
  gemini: { name: "Google Gemini", model: "gemini-3.5-flash-lite" },
};

const providers = agentProviderSchema.options;
const sealedSchema = z.object({ iv: z.string(), ciphertext: z.string(), tag: z.string() }).strict();

function encryptionKey() {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("Configure AUTH_SECRET para proteger as chaves de IA.");
  return Buffer.from(hkdfSync("sha256", secret, "directscal-agent-provider-keys", "v1", 32));
}

function sealKey(provider: AgentProvider, apiKey: string): Json {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(provider));
  const ciphertext = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  return { iv: iv.toString("base64url"), ciphertext: ciphertext.toString("base64url"), tag: cipher.getAuthTag().toString("base64url") };
}

function openKey(provider: AgentProvider, raw: Json) {
  const sealed = sealedSchema.parse(raw);
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(sealed.iv, "base64url"));
  decipher.setAAD(Buffer.from(provider));
  decipher.setAuthTag(Buffer.from(sealed.tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

function envKey(provider: AgentProvider) {
  const name = provider === "anthropic" ? "ANTHROPIC_API_KEY" : provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY";
  return process.env[name]?.trim() || null;
}

async function rows() {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .from("agent_provider_connections").select("*");
  if (error) throw error;
  return data as Row[];
}

export async function getAgentProviderOverview() {
  const current = await rows();
  const legacy = getAnswerProviderConfig();
  return providers.map(provider => {
    const row = current.find(item => item.provider === provider);
    const configured = Boolean(row?.sealed_key || envKey(provider));
    return {
      provider,
      revision: row?.revision ?? null,
      name: agentProviderDefaults[provider].name,
      model: row?.model ?? (legacy.provider === provider ? legacy.model : null) ?? agentProviderDefaults[provider].model,
      configured,
      keySource: row?.sealed_key ? "painel" as const : envKey(provider) ? "servidor" as const : null,
      selected: Boolean(row?.selected || (current.every(item => !item.selected) &&
        legacy.provider === provider && (!row || row.model === legacy.model))),
    };
  });
}

async function resolveKey(provider: AgentProvider, current?: Row[]) {
  const row = (current ?? await rows()).find(item => item.provider === provider);
  return row?.sealed_key ? openKey(provider, row.sealed_key) : envKey(provider);
}

export async function getProjectClassifier(catalog: CatalogSnapshot) {
  const engine = catalog.engines.find(row => row.enabled && row.id === catalog.assignments.classifier);
  if (!engine) return null;
  const provider: AgentProvider = engine.provider === "google" ? "gemini" : engine.provider;
  const connections = await rows();
  const connectionRevision = connections.find(row => row.provider === provider)?.revision ?? null;
  return { provider, model: engine.model, connectionRevision, apiKey: await resolveKey(provider, connections) } as const;
}

export async function getActiveAgentProvider() {
  const current = await rows();
  const selected = current.find(item => item.selected);
  if (!selected) {
    const legacy = getAnswerProviderConfig();
    if (legacy.provider === "anthropic" || legacy.provider === "gemini") {
      return { ...legacy, apiKey: await resolveKey(legacy.provider, current) };
    }
    return { ...legacy, apiKey: null };
  }
  return { provider: selected.provider, model: selected.model, apiKey: await resolveKey(selected.provider, current) };
}

export async function verifyAgentProvider(provider: AgentProvider, model: string, submittedKey?: string) {
  const apiKey = submittedKey?.trim() || await resolveKey(provider);
  if (!apiKey) throw new Error("Informe uma chave de API para conectar este provedor.");
  const endpoint = provider === "anthropic"
    ? `https://api.anthropic.com/v1/models/${encodeURIComponent(model)}`
    : provider === "openai"
      ? `https://api.openai.com/v1/models/${encodeURIComponent(model)}`
      : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`;
  const response = await fetch(endpoint, {
    headers: provider === "anthropic"
      ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
      : provider === "openai" ? { Authorization: `Bearer ${apiKey}` } : { "x-goog-api-key": apiKey },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403
    ? "Chave recusada pelo provedor." : response.status === 404
      ? "Modelo não encontrado ou indisponível para esta chave." : `O provedor respondeu com status ${response.status}.`);
}

export async function testAgentProvider(provider: AgentProvider, model: string, submittedKey?: string) {
  const apiKey = submittedKey?.trim() || await resolveKey(provider);
  if (!apiKey) throw new Error("Informe uma chave de API para conectar este provedor.");
  await verifyAgentProvider(provider, model, apiKey);
  const answer = await generateGroundedAnswer(provider, model, "Qual é a cor do marcador de teste?", [{
    label: "S1", chunkId: "teste", assetId: "teste", versionId: "teste", assetType: "sop",
    title: "Teste de conexão", headingPath: "Teste", content: "O marcador de teste é azul.",
    versionNumber: "1", publishedAt: new Date(0).toISOString(), textRank: 1,
    vectorSimilarity: null, score: 1,
  }], [], apiKey);
  if (answer.status !== "answered" || !answer.sources.includes("S1")) {
    throw new Error("O modelo não respondeu com a fonte de teste.");
  }
}

export async function adminAiCatalog(actor: string, input: CatalogSnapshot | null = null) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("admin_ai_catalog", { p_actor: actor, p_input: input });
  if (error) throw error;
  return catalogSchema.parse(data);
}

export async function changeAgentConnection(input: {
  actorId: string; provider: AgentProvider; versions: ConnectionVersions;
} & ({ remove: true } | { remove: false; model: string; apiKey?: string; select?: boolean })) {
  const current = await rows();
  if (providers.some(provider => (current.find(row => row.provider === provider)?.revision ?? null) !== input.versions[provider])) {
    throw new Error("Catálogo alterado", { cause: "PT409" });
  }
  if (!input.remove) {
    const key = input.apiKey || await resolveKey(input.provider, current);
    if (!key) throw new Error("Informe uma chave de API para conectar este provedor.");
    await verifyAgentProvider(input.provider, input.model, key);
  }
  const { error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("change_agent_connection", {
      p_actor: input.actorId, p_provider: input.provider, p_versions: input.versions,
      p_remove: input.remove, p_model: input.remove ? null : input.model,
      p_sealed_key: !input.remove && input.apiKey ? sealKey(input.provider, input.apiKey) : null,
      p_select: !input.remove && Boolean(input.select),
    });
  if (error) throw error;
}
