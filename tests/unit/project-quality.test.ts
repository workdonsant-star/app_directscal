import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { parseQualityCommand, qualityReport, qualityFilter, qualityReceipt } from "@/lib/contracts/project-quality";
import { buildSlackConversationHistory } from "@/lib/integrations/slack-format";
import { getQuestionEvent } from "@/lib/integrations/slack-question";

const actionId = randomUUID();
const report = { actionId, version: 4, reason: "Estou livre. Crie duas levas para a Aurora." };
const text = "Reportar ação " + actionId + " v4 — " + report.reason;
const command = { ...report, itemId: randomUUID(), requestId: randomUUID() };
it("valida a referência e impede a injeção de autoridade ou canal", () => {
  expect(qualityReport.parse(command)).toEqual(command);
  for (const extra of [{ actorId: randomUUID() }, { channel: "slack" }, { version: 0 }, { reason: "   " }, { notes: "a" }])
    expect(qualityReport.safeParse({ ...command, ...extra }).success).toBe(false);
});
it("restringe protocolos a um filtro e à devolutiva pública", () => {
  expect(qualityFilter.safeParse({ mine: "1", actionId }).success).toBe(false);
  const receipt = { title: "Abertura", actionAt: new Date().toISOString(), protocol: randomUUID(), actionId, itemId: command.itemId, version: 4, channel: "panel",
    agent: "projetos", state: "review", createdAt: new Date().toISOString(), response: null, respondedAt: null };
  expect(qualityReceipt.parse(receipt)).toEqual(receipt);
  expect(qualityReceipt.safeParse({ ...receipt, notes: "privado" }).success).toBe(false);
});
it("separa a ordem citada do comando de reporte e exige a versão", () => {
  expect(parseQualityCommand(text)).toEqual({ operation: "report", ...report });
  expect(parseQualityCommand(text.replace(" v4", ""))).toBeNull();
  expect(parseQualityCommand("Consultar protocolo " + actionId)).toEqual({ operation: "read", protocol: actionId });
});
it("só aceita a DM e não envia relatos ao histórico usado pelo modelo", () => {
  const event = { type: "message", channel: "D1", channel_type: "im", user: "U1", ts: "23.0", text };
  const payload = { type: "event_callback", team_id: "T1", event };
  expect(getQuestionEvent(payload)?.text).toBe(text);
  expect(getQuestionEvent({ ...payload, event: { ...event, channel_type: "channel", channel: "C1" } })).toBeNull();
  expect(buildSlackConversationHistory([event], { currentTs: "25.0", botUserId: "B1" }).history).toEqual([]);
});
