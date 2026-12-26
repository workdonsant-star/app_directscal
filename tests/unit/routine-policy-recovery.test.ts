import { it, expect } from "vitest";
import { policyResponseSchema } from "@/lib/contracts/routine-contacts";
import { applyDemoRoutineRequest, demoRoutineWorkspace } from "@/lib/data/demo/demo-admin-routines";
import { createDemoState } from "@/lib/data/demo/demo-state";

it("repete a mesma tentativa sem abrir revisão e preserva o escopo do setor", () => {
  const state = createDemoState();
  const url = new URL("https://demo.invalid/api/admin/companies/demo-vertex/routine-contact-policy");
  const input = {
    id: crypto.randomUUID(),
    expectedRevision: 0,
    enabled: false,
    sectorIds: [demoRoutineWorkspace(state).sectors[0].id],
    weekdays: [1, 2],
    startHour: 8,
    endHour: 17,
    timeZone: "America/Manaus",
    maxCompanyPerDay: 5,
    maxPersonPerDay: 2,
    reason: "Revisão da equipe",
  };
  const next = applyDemoRoutineRequest(state, url, "POST", input)!;
  expect(next.body).toEqual({ revision: 1 });
  const retry = applyDemoRoutineRequest(next.state, url, "POST", input)!;
  expect(retry.state).toBe(next.state);
  expect(retry.body).toEqual(next.body);
  const policy = policyResponseSchema.parse(
    applyDemoRoutineRequest(next.state, url, "GET", null)?.body,
  ).policy!;
  expect(policy).toMatchObject({ revision: 1, enabled: false, enabledAt: null });
  expect(policyResponseSchema.safeParse({ policy: { ...policy, enabled: true } }).success).toBe(false);
  for (const changes of [{ id: crypto.randomUUID() }, { reason: "Tentativa diferente" }])
    expect(applyDemoRoutineRequest(next.state, url, "POST", { ...input, ...changes })?.status).toBe(409);
  const edit = { ...input, id: crypto.randomUUID(), expectedRevision: 1 };
  expect(
    applyDemoRoutineRequest(next.state, url, "POST", { ...edit, sectorIds: [crypto.randomUUID()] })?.status,
  ).toBe(400);
  expect(
    applyDemoRoutineRequest({ ...next.state, slackConnected: false }, url, "POST", { ...edit, enabled: true })
      ?.status,
  ).toBe(409);
});
