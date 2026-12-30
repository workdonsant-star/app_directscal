import { expect, test } from "vitest";
import { previewChanges, projectTasks, TaskWrites } from "@/components/operations/task-changes";
import { editCommand } from "@/components/operations/controls";
import { pendingTask } from "@/components/operations/task-creation";
import type { PipelineWorkspace } from "@/lib/contracts/work-pipelines";

function sample() {
  const stageId = crypto.randomUUID();
  const board: PipelineWorkspace["pipelines"][number] = {
    id: crypto.randomUUID(), title: "Editorial", role: "owner", participants: {}, version: 1,
    stages: [{ id: stageId, title: "Entrada" }], properties: [], preferences: {},
  };
  const workspace = {
    actorId: crypto.randomUUID(), owner: true, people: [], naming: { version: 0, rules: {} }, pipelines: [board],
  };
  const rows = ["Primeira", "Segunda"].map(title => {
    const [row] = pendingTask({ action: "create", stageId, title, kind: "task", taskType: "operational", offerId: null },
      board, { ...workspace, rows: [] })!;
    return { ...row, version: 1 };
  });
  return { ...workspace, rows };
}

test("encadeia edições, exige recibo e recusa a versão dependente depois de uma falha", () => {
  const base = sample();
  const [row] = base.rows;
  const edit = [{ ...editCommand(row), priority: "Alta" }];
  const projected = projectTasks(base, edit)!;
  const second = [{ ...editCommand(projected.rows[0]), deadline: "2027-02-12" }];
  expect(projectTasks(projected, second)?.rows[0]).toMatchObject({ version: 3, priority: "Alta", deadline: "2027-02-12" });
  expect(previewChanges(base, second)).toBeUndefined();
  expect(previewChanges(base, edit)?.confirm?.([{ id: row.id, version: 3 }])).toBeUndefined();
  expect(previewChanges(base, edit)?.confirm?.([{ id: row.id, version: 2 }])).toEqual(projected);
  expect(row.version).toBe(1);
});

test("desfaz a exclusão recusada sem perder a edição independente", () => {
  const base = sample();
  const [{ id, pipelineId, version }, other] = base.rows;
  const without = projectTasks(base, [{ action: "delete", id, pipelineId, version, confirmDecisions: true }])!;
  const edit = [{ ...editCommand(other), title: "Revisada" }];
  expect(projectTasks(without, edit)?.rows.map(row => row.title)).toEqual(["Revisada"]);
  expect(projectTasks(base, edit)?.rows.map(row => row.title)).toEqual(["Primeira", "Revisada"]);
});

test("serializa a rede, continua após recusa e invalida a fila ao perder acesso", async () => {
  const writes = new TaskWrites();
  const gate = Promise.withResolvers<void>();
  const calls: number[] = [];
  const first = writes.enqueue(async () => { calls.push(1); await gate.promise; throw new Error("conflito"); });
  const second = writes.enqueue(async () => { calls.push(2); });
  await Promise.resolve();
  expect(calls).toEqual([1]);
  gate.resolve();
  await expect(first).rejects.toThrow("conflito");
  await second;
  const third = writes.enqueue(async () => { calls.push(3); });
  writes.invalidate();
  await expect(third).rejects.toThrow("A esteira mudou");
  expect(calls).toEqual([1, 2]);
});
