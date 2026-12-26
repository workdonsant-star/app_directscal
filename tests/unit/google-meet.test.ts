import { afterEach, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { collectMeet, summarizeMeeting } from "@/lib/integrations/google-meet";
import { open, seal } from "@/lib/integrations/meet-store";
import { POST } from "@/app/api/internal/google-meet/route";

vi.mock("@/lib/auth/authorization", () => ({ getCurrentAppAccessContext: vi.fn() }));
const date = "2026-12-01T15:00:00Z";
const event = {
  status: "confirmed", organizer: { self: true }, summary: "Revisão",
  start: { dateTime: date }, end: { dateTime: "2026-12-01T15:30:00Z" },
  conferenceData: { conferenceId: "abc-defg-hij", conferenceSolution: { key: { type: "hangoutsMeet" } } },
};
function input() {
  return { now: Date.parse(date) + 3600000, since: Date.parse(date) - 3600000, token: "test", automatic: false,
    known: new Set<string>(), checkAccess: vi.fn(async () => {}), save: vi.fn(async () => {}) };
}
function replies(...responses: unknown[]) {
  const fetcher = vi.fn(async () => Response.json(responses.shift()));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("interrompe a coleta entre páginas se a conexão for revogada", async () => {
  const fetcher = replies({ items: [], nextPageToken: "next" });
  const options = input();
  options.checkAccess.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Revogada"));
  await expect(collectMeet(options)).rejects.toThrow("Revogada");
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(options.save).not.toHaveBeenCalled();
});

it("bloqueia PATCH e próximas salas após revogação entre leitura e escrita", async () => {
  const fetcher = replies({ items: [event, event] }, { name: "spaces/ABC" });
  const options = input();
  options.checkAccess.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error("Revogada"));
  await expect(collectMeet({ ...options, automatic: true, now: Date.parse(date) - 5000 })).rejects.toThrow("Revogada");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(options.checkAccess).toHaveBeenCalledTimes(3);
});

it("pagina falas, preserva autoria, ordena e ignora arquivos repetidos ou incompletos", async () => {
  const source = "conferenceRecords/a/transcripts/b";
  const record = { name: "conferenceRecords/a", startTime: date, endTime: event.end.dateTime };
  const sessions = { transcripts: [{ name: source, startTime: date, state: "FILE_GENERATED" },
    { name: source + "2", startTime: date, state: "STARTED" }] };
  const fetcher = replies({ items: [event] }, { conferenceRecords: [record] }, sessions,
    { participants: [{ name: "p", signedinUser: { displayName: "Ana" } }] },
    { transcriptEntries: [{ participant: "p", text: "Depois", startTime: event.end.dateTime }], nextPageToken: "next" },
    { transcriptEntries: [{ participant: "p", text: "Antes", startTime: date }] },
    { items: [event] }, { conferenceRecords: [record] }, sessions);
  const options = input();
  await collectMeet(options);
  await collectMeet(options);
  expect(options.save).toHaveBeenCalledExactlyOnceWith({ title: "Revisão", source, minutes: 30, started_at: date,
    participants: ["Ana"], content: "Ana: Antes\n\nAna: Depois", notes: null });
  expect(fetcher).toHaveBeenCalledTimes(9);
});

it("ignora convites, eventos privados e salas futuras sem autorização", async () => {
  const fetcher = replies({ items: [event, { ...event, visibility: "private" }, { ...event, organizer: {} }] });
  await collectMeet({ ...input(), now: Date.parse(date) - 5000 });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("altera somente a transcrição em sala futura autorizada", async () => {
  const fetcher = replies({ items: [{ ...event, visibility: "private" }, { ...event, organizer: {} }, event, event] },
    { name: "spaces/ABC" }, {});
  await collectMeet({ ...input(), automatic: true, now: Date.parse(date) - 5000 });
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher).toHaveBeenLastCalledWith("https://meet.googleapis.com/v2/spaces/ABC?updateMask=config.artifactConfig.transcriptionConfig.autoTranscriptionGeneration",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ config: { artifactConfig: { transcriptionConfig: { autoTranscriptionGeneration: "ON" } } } }) }));
});

it("recusa credencial de outra empresa ou finalidade", () => {
  vi.stubEnv("MEET_ENCRYPTION_KEY", "ab".repeat(32));
  const owner = { organization_id: "one", user_id: "actor" };
  const value = seal("fixture", owner, "grant");
  expect(open(value, owner, "grant")).toBe("fixture");
  expect(() => open(value, { ...owner, organization_id: "two" }, "grant")).toThrow();
  expect(() => open(value, owner, "state")).toThrow();
});

it("recusa agendamento sem assinatura ou vencido", async () => {
  const secret = "x".repeat(32);
  vi.stubEnv("MEET_CRON_SECRET", secret);
  const url = "https://example.org";
  const stamp = "1700000000";
  const signature = createHmac("sha256", secret).update("meet:" + stamp).digest("hex");
  expect((await POST(new Request(url))).status).toBe(401);
  expect((await POST(new Request(url, { headers: { "x-meet-time": stamp, "x-meet-signature": signature } }))).status).toBe(401);
});

it("valida notas com responsável ausente e não envia texto sem chave", async () => {
  const notes = { summary: "Planejamento", decisions: [], tasks: [{ task: "Revisar", owner: null, deadline: null }] };
  const fetcher = replies({ choices: [{ message: { content: JSON.stringify(notes) } }] });
  vi.stubEnv("GROQ_API_KEY", "");
  expect(await summarizeMeeting("Texto")).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
  vi.stubEnv("GROQ_API_KEY", "test");
  expect(await summarizeMeeting("Texto")).toEqual(notes);
});
