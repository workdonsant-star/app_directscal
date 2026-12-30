import { expect, it } from "vitest";
import { personalDecisions } from "@/lib/contracts/project-decisions";
import { reviewAttachment, teamReceipt, teamUpdate } from "@/lib/contracts/project-team";

const uuid = () => crypto.randomUUID();
const request = { action: "review", id: uuid(), version: 1, boardVersion: 3, requestId: uuid(), attachmentId: uuid() };

it("restringe o link a um anexo privado desta tarefa e da origem atual", () => {
  const origin = "https://example.invalid";
  const path = "/api/operations/attachments?itemId=" + request.id + "&id=" + request.attachmentId;
  expect(reviewAttachment(origin + path, origin, request.id)).toBe(request.attachmentId);
  for (const link of ["", path, origin + path + "&id=" + uuid(), origin + path + "#x", "https://a.invalid" + path,
    "https://user@example.invalid" + path, origin + path.replace(request.id, uuid()), origin + path.replace(request.attachmentId, "a")]) {
    expect(reviewAttachment(link, origin, request.id)).toBeUndefined();
  }
});

it("exige material, escopo da tarefa e versões, sem aceitar autoaprovação", () => {
  expect(teamUpdate.parse(request)).toEqual(request);
  for (const fields of [{ attachmentId: undefined }, { boardVersion: 0 }, { version: 0 }, { reviewer: uuid() },
    { answer: "approve" }, { action: "deliver", text: "https://example.invalid" }]) {
    expect(teamUpdate.safeParse({ ...request, ...fields }).success).toBe(false);
  }
  expect(teamReceipt.safeParse({ reviewId: uuid(), commentId: uuid(), moved: false }).success).toBe(true);
});

it("separa a aprovação de copy da alteração de prioridade e identifica o anexo e a rodada", () => {
  const evidence = { stage: "Revisão", deadline: null, round: 2, filename: "texto.txt", attachmentId: request.attachmentId };
  const entry = { action: "copy", id: uuid(), state: "open", mine: true, itemId: request.id, version: 2, revision: 1,
    canOpen: true, delegation: null, title: "Roteiro", pipelineId: uuid(), requester: "Autor", holder: "Revisor",
    original: null, proposed: "Aprovar versão", reason: "Conferir.", impact: "Liberar a peça.", evidence,
    createdAt: "2027-01-08T19:20:00Z", expiresAt: "2027-01-09T19:20:00Z", outcome: null };
  const accepts = (change: object) => personalDecisions.safeParse({ canWrite: true, entries: [{ ...entry, ...change }] }).success;
  expect(accepts({})).toBe(true);
  for (const change of [{ proposed: "Alta" }, { original: "Normal" }, { evidence: { ...evidence, round: 0 } },
    { evidence: { ...evidence, attachmentId: undefined } }, { evidence: { ...evidence, filename: "../texto.txt" } }]) {
    expect(accepts(change)).toBe(false);
  }
});
