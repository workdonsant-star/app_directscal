import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/internal/decision-alerts/route";
import { processDecisionAlert } from "@/lib/integrations/decision-alerts";

const mock = vi.hoisted(() => ({ rpc: vi.fn(), fetch: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mock.rpc }) }) }));

const token = "teste".repeat(8);
const binding = { id: crypto.randomUUID(), org: crypto.randomUUID(), owner: crypto.randomUUID(), membership: crypto.randomUUID(),
  phone: "+12025550149", verifiedAt: "2026-01-01T10:00Z", consentAt: "2026-01-01T11:00Z", until: "2028-01-01T00:00Z" };
const pending = { attempt: crypto.randomUUID(), reference: "fe12001d8a66" };
const number = binding.phone.slice(1);
const ack = { messaging_product: "whatsapp", contacts: [{ input: number, wa_id: number }], messages: [{ id: "wamid.example" }] };
function configure(bindings: unknown[]) {
  vi.stubEnv("WHATSAPP_ALERTS_CONFIG", JSON.stringify({ senderId: "1000001", template: "alerta_teste", bindings }));
}
function request(body?: string, key = token, search = "") {
  return POST(new Request("https://example.invalid/api/internal/decision-alerts" + search, {
    method: "POST", headers: { Authorization: "Bearer " + key }, body,
  }));
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2027-01-09T00:15Z"));
  vi.stubGlobal("fetch", mock.fetch);
  vi.stubEnv("WHATSAPP_ALERT_WORKER_SECRET", token);
  vi.stubEnv("WHATSAPP_ALERTS_ENABLED", "true");
  vi.stubEnv("WHATSAPP_ALERT_TOKEN", "fixture");
  configure([binding]);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("ignora respostas externas, não aceita conteúdo, escopo ou destinatário e fica desligado por padrão", async () => {
  expect((await request("aprovar", "externo")).status).toBe(401);
  expect((await request("aprovar")).status).toBe(400);
  expect((await request(undefined, token, "?owner=outro")).status).toBe(400);
  vi.stubEnv("WHATSAPP_ALERTS_ENABLED", undefined);
  expect(await (await request()).json()).toEqual({ result: "disabled" });
  expect(mock.rpc).not.toHaveBeenCalled();
  expect(mock.fetch).not.toHaveBeenCalled();
});

it("exige número internacional, consentimento e vínculo verificado único e vigente", async () => {
  for (const extra of [{ phone: "999" }, { membership: undefined }, { verifiedAt: undefined }, { consentAt: undefined },
    { phone: "+0123456789" }, { until: "2026-01-01T00:00Z" }]) {
    configure([{ ...binding, ...extra }]);
    expect((await request()).status).toBe(503);
  }
  configure([binding, { ...binding, id: crypto.randomUUID() }]);
  expect((await request()).status).toBe(503);
  for (const extra of [{ until: "2027-01-08T11:00Z" }, { verifiedAt: "2027-01-10T00:00Z" }]) {
    configure([{ ...binding, ...extra }]);
    expect(await processDecisionAlert()).toBe("idle");
  }
  expect(mock.rpc).not.toHaveBeenCalled();
  expect(mock.fetch).not.toHaveBeenCalled();
});

it("correlaciona a referência da decisão e grava somente o resumo do comprovante", async () => {
  mock.rpc.mockResolvedValueOnce({ data: pending }).mockResolvedValueOnce({ data: "accepted" }).mockResolvedValueOnce({ data: null });
  mock.fetch.mockResolvedValueOnce(Response.json(ack));
  const response = await request();
  expect(await response.json()).toEqual({ result: "accepted" });
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(mock.rpc).toHaveBeenCalledWith("project_decision_alert", { p_org: binding.org, p_actor: binding.owner,
    p_input: { action: "claim", binding: binding.id, membership: binding.membership,
      authorizedAt: "2026-01-01T11:00:00.000Z", until: binding.until } });
  expect(mock.rpc).toHaveBeenLastCalledWith("project_decision_alert", { p_org: binding.org, p_actor: binding.owner,
    p_input: { action: "finish", binding: binding.id, attempt: pending.attempt, state: "accepted",
      receipt: expect.stringMatching(/^[a-f0-9]{64}$/) } });
  expect(JSON.stringify(mock.rpc.mock.calls)).not.toContain(number);
  const [url, options] = mock.fetch.mock.calls[0];
  expect(url).toBe("https://graph.facebook.com/v25.0/1000001/messages");
  expect(options.redirect).toBe("error");
  expect(JSON.parse(options.body)).toEqual({ messaging_product: "whatsapp", to: number, type: "template",
    template: { name: "alerta_teste", language: { code: "pt_BR" },
      components: [{ type: "body", parameters: [{ type: "text", text: pending.reference }] }] } });
  expect(await processDecisionAlert()).toBe("idle");
  expect(mock.fetch).toHaveBeenCalledTimes(1);
});

it("decide entre falha, espera limitada e incerteza sem repetir após envio ambíguo", async () => {
  for (const [status, state, persisted] of [[400, "failed", "failed"], [429, "retry", "waiting"], [503, "uncertain", "uncertain"],
    [200, "uncertain", "uncertain"], [0, "uncertain", "uncertain"]] as const) {
    mock.rpc.mockResolvedValueOnce({ data: pending }).mockResolvedValueOnce({ data: persisted });
    if (status === 0) mock.fetch.mockRejectedValueOnce(new Error());
    else mock.fetch.mockResolvedValueOnce(Response.json({ ...ack, contacts: [{ input: number, wa_id: "12025550155" }] }, { status }));
    expect(await processDecisionAlert()).toBe(persisted);
    expect(mock.rpc.mock.lastCall?.[1].p_input.state).toBe(state);
  }
  expect(mock.fetch).toHaveBeenCalledTimes(5);
});

it("interrompe o envio se a autorização desaparecer durante a reserva", async () => {
  mock.rpc.mockImplementationOnce(() => { configure([]); return { data: pending }; }).mockResolvedValueOnce({ data: "cancelled" });
  expect(await processDecisionAlert()).toBe("cancelled");
  expect(mock.rpc.mock.lastCall?.[1].p_input.state).toBe("cancelled");
  expect(mock.fetch).not.toHaveBeenCalled();
});
