import { expect, it } from "vitest";
import { teamWork, teamUpdate } from "@/lib/contracts/project-team";
import { decisionChange } from "@/lib/contracts/project-decisions";
import { teamQueue } from "@/lib/project-team";

const id = () => crypto.randomUUID();
const at = "2027-01-05T15:30:00Z";
const ref = { id: id(), version: 3, boardVersion: 2 };
const task = { ...ref, title: "Edição da chamada", stage: "Edição", pipelineId: id(), pipeline: "Vídeo", mine: true,
  blocked: false, done: false, code: null, priority: "Alta", batch: null, ad: null, hook: null, deadline: "2027-01-06", dueTime: null };
const editing = { round: 2, attachmentId: id(), filename: "texto.txt", receivedAt: at, completedAt: null, returned: false };
const work = { canWrite: true, readAt: at, timeZone: "America/Sao_Paulo" };
const data = (change = {}, receipt = {}) => teamWork.safeParse({
  ...work, tasks: [{ ...task, ...change, editing: { ...editing, ...receipt } }],
});

it("expõe o anexo aprovado só ao executor e omite informações da origem", () => {
  expect(data().success).toBe(true);
  expect(data({ mine: false }).success).toBe(false);
  for (const invalid of [{ sourceId: id() }, { round: 0 }, { filename: "../texto" }, { attachmentId: "abc" }])
    expect(data({}, invalid).success).toBe(false);
});

it("uma edição devolvida continua na fila bloqueada e a concluída sai da fila", () => {
  const waiting = data({ blocked: true }, { returned: true });
  const done = data({ done: true, stage: "Concluída" }, { completedAt: at });
  expect(waiting.success && teamQueue(waiting.data, "Todas")).toHaveLength(1);
  expect(done.success && teamQueue(done.data, "Todas")).toHaveLength(0);
  expect(data({}, { completedAt: at }).success).toBe(false);
  expect(data({ done: true }, { returned: true, completedAt: at }).success).toBe(false);
});

it("as ações do editor exigem versão e texto e não aceitam escolher a origem, o editor ou o teste de mídia", () => {
  for (const action of ["returnEdit", "finishEdit"]) {
    const input = { action, ...ref, text: "Chamada final", requestId: id() };
    expect(teamUpdate.parse(input)).toEqual(input);
    for (const invalid of [{ text: " " }, { text: "a".repeat(501) }, { version: 0 }, { sourceId: id() },
      { assigneeId: id() }, { adStatus: "Em teste" }]) expect(teamUpdate.safeParse({ ...input, ...invalid }).success).toBe(false);
  }
});

it("nova tentativa pede somente a decisão para verificar a versão, o prazo e o editor no servidor", () => {
  const retry = { action: "retryEdit", id: id(), requestId: id() };
  expect(decisionChange.parse(retry)).toEqual(retry);
  expect(decisionChange.safeParse({ ...retry, destination: id() }).success).toBe(false);
  expect(decisionChange.safeParse({ ...retry, personId: id() }).success).toBe(false);
});
