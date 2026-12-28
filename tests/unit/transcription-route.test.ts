import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { POST } from "@/app/api/transcription/route";
import { audioLimit } from "@/lib/contracts/organizational-memory";

const provider = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("GROQ_API_KEY", "chave-ficticia");
  vi.stubGlobal("fetch", provider);
});

afterEach(() => {
  provider.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function recording(headers: Record<string, string> = {}, signal?: AbortSignal) {
  return new Request("http://localhost:3000/api/transcription", {
    method: "POST",
    headers: {
      host: "localhost:3000",
      origin: "http://localhost:3000",
      "sec-fetch-site": "same-origin",
      "content-type": "audio/webm",
      "content-length": "5",
      ...headers,
    },
    body: new Uint8Array([1, 2, 3, 4, 5]),
    signal,
  });
}

it("mantém a transcrição local indisponível em produção e sem chave", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect((await POST(recording())).status).toBe(404);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("GROQ_API_KEY", " ");
  expect((await POST(recording())).status).toBe(503);
  expect(provider).not.toHaveBeenCalled();
});

it.each([
  ["host", "app.example.invalid", 403],
  ["origin", "http://localhost:3001", 403],
  ["sec-fetch-site", "cross-site", 403],
  ["content-type", "video/webm", 415],
  ["content-length", "0", 400],
  ["content-length", String(audioLimit + 1), 413],
  ["content-length", "6", 400],
] as const)("recusa %s = %s antes de enviar o áudio", async (key, value, status) => {
  const response = await POST(recording({ [key]: value }));
  expect(response.status).toBe(status);
  expect(provider).not.toHaveBeenCalled();
});

it.each(["webm", "mp4"])("envia somente áudio %s e devolve apenas o texto sem cache", async extension => {
  provider.mockResolvedValueOnce(Response.json({ text: "  Trecho fictício  ", extra: "interno" }));
  const response = await POST(recording({ "content-type": "audio/" + extension }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ text: "Trecho fictício" });
  expect(provider).toHaveBeenCalledTimes(1);
  const [url, options] = provider.mock.calls[0];
  expect(url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
  expect(options).toMatchObject({ method: "POST", cache: "no-store", redirect: "error" });
  const body = options?.body;
  if (!(body instanceof FormData)) throw new Error("Esperava áudio em multipart.");
  expect([...body.keys()].sort()).toEqual(["file", "language", "model"]);
  expect(body.get("language")).toBe("pt");
  expect(body.get("model")).toBe("whisper-large-v3-turbo");
  const file = body.get("file");
  if (!(file instanceof File)) throw new Error("Faltou o áudio.");
  expect(file.name).toBe("audio." + extension);
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
});

it.each([
  [200, 422], [400, 422], [401, 502], [429, 429], [503, 502],
])("trata resposta %i sem expor o provedor ou repetir o envio", async (upstream, status) => {
  provider.mockResolvedValueOnce(Response.json({ text: " ", error: "detalhe privado" }, { status: upstream }));
  const response = await POST(recording());
  expect(response.status).toBe(status);
  expect(await response.text()).not.toContain("detalhe privado");
  expect(provider).toHaveBeenCalledTimes(1);
});

it("propaga o cancelamento ao transporte sem repetir a chamada", async () => {
  const controller = new AbortController();
  const started = Promise.withResolvers<void>();
  provider.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
    options?.signal?.addEventListener("abort", () => reject(new Error("detalhe privado")), { once: true });
    started.resolve();
  }));
  const pending = POST(recording({}, controller.signal));
  await started.promise;
  controller.abort();
  const response = await pending;
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("detalhe privado");
  expect(provider).toHaveBeenCalledTimes(1);
});
