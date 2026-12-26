import { audioLimit, recordingType, transcriptionSchema } from "@/lib/contracts/organizational-memory";

function failure(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return failure(404, "Indisponível.");
  const host = request.headers.get("host");
  if (!host || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
      request.headers.get("origin") !== `http://${host}` ||
      request.headers.get("sec-fetch-site") !== "same-origin") {
    return failure(403, "Use o Symbach no servidor local.");
  }
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return failure(503, "Configure GROQ_API_KEY no servidor local.");
  const type = recordingType.safeParse(request.headers.get("content-type")?.split(";")[0]);
  if (!type.success) return failure(415, "Formato de áudio incompatível.");
  const size = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0) return failure(400, "Gravação vazia ou sem tamanho.");
  if (size > audioLimit) return failure(413, "A gravação ultrapassa 24 MB.");

  const audio = await request.blob();
  if (audio.size !== size) return failure(400, "Gravação incompleta.");
  const body = new FormData();
  body.set("file", audio, type.data === "audio/webm" ? "audio.webm" : "audio.mp4");
  body.set("model", "whisper-large-v3-turbo");
  body.set("language", "pt");
  const timeout = AbortSignal.timeout(120_000);
  try {
    const result = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: `Bearer ${key}` }, body,
      cache: "no-store", redirect: "error", signal: AbortSignal.any([request.signal, timeout]),
    });
    if (result.status === 429) return failure(429, "Limite da Groq atingido. Tente novamente mais tarde.");
    if (result.status === 401) return failure(502, "A Groq recusou a chave configurada.");
    if (result.status === 400) return failure(422, "A Groq não conseguiu ler a gravação.");
    if (!result.ok) return failure(502, "A Groq não concluiu a transcrição.");
    const parsed = transcriptionSchema.safeParse(await result.json());
    if (!parsed.success) return failure(422, "Não foi possível identificar fala no áudio.");
    return Response.json(parsed.data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return timeout.aborted ? failure(504, "Tempo de transcrição esgotado.") : failure(502, "Falha na conexão com a Groq.");
  }
}
