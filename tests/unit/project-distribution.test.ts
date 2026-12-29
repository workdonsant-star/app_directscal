import { expect, it, vi } from "vitest";
import { distributionInput, type ProjectSelection } from "@/lib/contracts/project-distribution";
import { explainDistribution } from "@/lib/data/project-distribution";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/work-pipelines", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));

const requestId = crypto.randomUUID(), pipelineId = crypto.randomUUID(), offerId = crypto.randomUUID();
const plan = { action: "plan", requestId, pipelineId, offerId, taskType: "creative_batch", deadline: null,
  nominee: null, itemId: null };

it("não aceita evidência, autoridade ou responsável injetados na atribuição", () => {
  expect(distributionInput.parse(plan)).toMatchObject({ changePriority: false, moveQueue: false });
  for (const command of [{ ...plan, matching: 40 }, { ...plan, role: "owner" }, { ...plan, deadline: "2027-02-31" },
    { action: "assign", requestId, planId: crypto.randomUUID(), personId: crypto.randomUUID() },
    { action: "availability", requestId, pipelineId, personId: crypto.randomUUID(), until: null, reason: "particular" }])
    expect(distributionInput.safeParse(command).success).toBe(false);
});

it("explica com os fatos visíveis sem substituir uma pessoa omitida pela primeira alternativa", () => {
  const personId = crypto.randomUUID();
  const snapshot: ProjectSelection = {
    requestId, pipelineId, offerId, at: new Date().toISOString(), taskType: "creative_batch", deadline: "2027-02-01",
    state: "selected", specialty: "copy", reason: "experience", planId: null, itemId: null, boardVersion: 2,
    version: null, appliedVersion: null, revision: [], selectedId: personId, candidates: [
      { personId, name: "Ana", available: true, matching: 1, onOffer: 3, inFormat: 2, open: 4, dueFirst: 2,
        preferred: false, excluded: false, indicated: false, eligible: true },
    ],
  };
  expect(explainDistribution(snapshot)).toContain("Ana tinha 1 entrega comparável e 4 tarefas abertas");
  expect(explainDistribution({ ...snapshot, selectedId: null })).not.toContain("Ana");
  expect(explainDistribution({ ...snapshot, reason: "priority", state: "needs_leader" })).toContain("liderança");
});
