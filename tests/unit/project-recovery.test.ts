import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { conversationRequest, recoveryQuery, recoveryStatus } from "@/lib/contracts/project-conversation";

const id = randomUUID();
it("recupera uma referência, sem aceitar novas instruções, prazo ou identidade", () => {
  const input = { action: "resume", requestId: id };
  expect(conversationRequest.parse(input)).toEqual(input);
  for (const extra of [{ actor: id }, { deadline: "2030-01-01" }, { message: "Outra ordem" }, { channel: "slack" }])
    expect(conversationRequest.safeParse({ ...input, ...extra }).success).toBe(false);
  expect(recoveryQuery.safeParse({ recovery: "1", organizationId: id }).success).toBe(false);
});
it("separa a incerteza da entrega da pausa voluntária e da falta de interpretação", () => {
  const request = { id, at: new Date().toISOString(), offer: null, channel: "slack", reason: "uncertain" };
  const data = { ai: "unavailable", slack: "paused", requests: [request] };
  expect(recoveryStatus.parse(data)).toEqual(data);
  expect(recoveryStatus.safeParse({ ...data, requests: [{ ...request, text: "privado" }] }).success).toBe(false);
  expect(recoveryStatus.safeParse({ ...data, ai: "success" }).success).toBe(false);
});
