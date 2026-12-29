import { expect, it } from "vitest";
import { batchPositions, workCommandsSchema } from "@/lib/contracts/work-items";

const draft = {
  action: "create", kind: "task", taskType: "creative_batch", title: "Aurora", pipelineId: crypto.randomUUID(),
  stageId: crypto.randomUUID(), offerId: crypto.randomUUID(), assigneeId: crypto.randomUUID(),
  description: "Entregar a versão revisada.", brief: { hooks: 1, bodies: 2 },
};

it("aceita múltiplos briefs na mesma oferta e conserva o comando individual numerado", () => {
  expect(workCommandsSchema.parse([draft, draft])).toHaveLength(2);
  const legacy = { ...draft, brief: { ...draft.brief, firstAd: 45, batch: 12 } };
  expect(workCommandsSchema.parse([legacy])[0]).toMatchObject(legacy);
  expect(workCommandsSchema.parse([legacy, legacy])).toHaveLength(2);
  expect(workCommandsSchema.safeParse([draft]).success).toBe(false);
  expect(workCommandsSchema.safeParse(Array.from({ length: 101 }, () => draft)).success).toBe(false);
});

it("recusa mistura com edição, outra esteira, responsável vazio e leva com mais de 500 peças", () => {
  for (const change of [{ pipelineId: crypto.randomUUID() }, { assigneeId: null }, { offerId: crypto.randomUUID() },
    { action: "update", version: 1, id: crypto.randomUUID() }, { description: "  " }, { brief: { hooks: 5, bodies: 101 } }])
    expect(workCommandsSchema.safeParse([draft, { ...draft, ...change }]).success).toBe(false);
});

it("não aceita recibo sem posição ou com identificadores de tarefa inválidos", () => {
  const row = { position: 1, batch: 13, firstAd: 49, items: null, decisionId: null };
  expect(batchPositions.parse([row])).toEqual([row]);
  expect(batchPositions.safeParse([{ ...row, position: 0 }]).success).toBe(false);
  expect(batchPositions.safeParse([{ ...row, items: [{ id: "inválido", version: 1 }] }]).success).toBe(false);
});
