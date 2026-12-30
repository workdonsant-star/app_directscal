import { beforeEach, expect, it, vi } from "vitest";
import { delegationChange, projectDelegation } from "@/lib/contracts/project-delegation";
import { POST } from "@/app/api/operations/agents/delegation/route";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ schema: () => ({ rpc: mocks.rpc }) }) }));
vi.mock("@/lib/data/work-pipelines", async original => ({
  ...await original<typeof import("@/lib/data/work-pipelines")>(), getWorkContext: mocks.session, squadScope: () => "session",
}));

const context = { p_org: crypto.randomUUID(), p_actor: crypto.randomUUID() };
const grant = { action: "grant", version: 0, director: crypto.randomUUID(), startsAt: "2027-01-05T21:10", endsAt: "2027-01-20T21:10" };
function request(body: unknown, scope = "session") {
  return POST(new Request("https://example.invalid/api/operations/agents/delegation", {
    method: "POST", headers: { "X-Agent-Scope": scope, "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
}
beforeEach(() => { vi.clearAllMocks(); mocks.session.mockResolvedValue(context); });

it("delega todo o período sem filtro, titular declarado ou fuso determinado pelo cliente", async () => {
  expect(delegationChange.parse(grant)).toEqual(grant);
  expect((await request(grant, "outra")).status).toBe(409);
  for (const extra of [{ categories: ["priority"] }, { owner: context.p_actor }, { director: "" }, { endsAt: grant.startsAt },
    { startsAt: grant.startsAt + "Z" }, { startsAt: "2027-02-30T15:00" }, { version: -1 }]) {
    expect((await request({ ...grant, ...extra })).status).toBe(400);
  }
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.rpc.mockResolvedValueOnce({ error: { code: "PT403" } });
  expect((await request({ ...grant, startsAt: null })).status).toBe(403);
  expect(mocks.rpc).toHaveBeenCalledWith("project_delegation", { ...context, p_input: { ...grant, startsAt: null } });
});

it("revoga uma concessão e exige período e estado consistentes na resposta privada", async () => {
  const id = crypto.randomUUID();
  const revoke = { action: "revoke", version: 1, id };
  const latest = { id, director: "Diretora", state: "revoked", startsAt: grant.startsAt + "Z", endsAt: grant.endsAt + "Z",
    revokedAt: "2027-01-07T19:00Z" };
  const data = { version: 1, latest, canGrant: true, timeZone: "America/Sao_Paulo", candidates: [] };
  expect(projectDelegation.safeParse({ ...data, latest: { ...latest, revokedAt: null } }).success).toBe(false);
  expect(delegationChange.safeParse({ ...revoke, version: 0 }).success).toBe(false);
  mocks.rpc.mockResolvedValueOnce({ data });
  const response = await request(revoke);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(data);
  expect(response.headers.get("cache-control")).toContain("no-store");
  mocks.rpc.mockResolvedValueOnce({ error: { code: "PT409" } });
  expect((await request(revoke)).status).toBe(409);
});
