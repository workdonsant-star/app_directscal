import { expect, it } from "vitest";
import { templates } from "@/components/demo/agent-models";
import { initiatives } from "@/components/demo/today-data";
import { agentRequest, agentSnapshot, demoAgents, localAgentInput } from "@/lib/contracts/local-agents";

const profile = {
  id: "f2ed8b6a-9c28-42d0-955a-82c52a3348fd",
  name: "Revisão editorial",
  description: "Confere os roteiros.",
};

it("os modelos de agente apontam para iniciativas distintas de Hoje e geram perfis válidos", () => {
  const catalog = Object.entries(templates).map(([id, template]) => {
    expect(id).toBe(template.id);
    const rows = template.examples.map(example => example.row);
    expect(new Set(rows).size).toBeGreaterThanOrEqual(2);
    expect(rows.every(row => initiatives.some(item => item.id === row))).toBe(true);
    const fields = localAgentInput.parse({ name: template.name, description: template.description });
    return { ...fields, id: crypto.randomUUID(), templateId: id };
  });
  expect(demoAgents.parse(catalog)).toHaveLength(6);
});

it("o catálogo da demo aceita perfis anteriores e recusa modelos repetidos ou desconhecidos", () => {
  const model = { ...profile, templateId: "copy" };
  expect(demoAgents.parse([profile])).toEqual([{ ...profile, active: true, revision: 0 }]);
  expect(demoAgents.safeParse([model, { ...model, id: crypto.randomUUID(), name: "Outro" }]).success).toBe(false);
  expect(demoAgents.safeParse([model, profile]).success).toBe(false);
  expect(demoAgents.safeParse([{ ...profile, templateId: "outro" }]).success).toBe(false);
});

it("o modelo da demonstração não entra na importação ou no catálogo da empresa", () => {
  function valid(value: typeof profile) {
    return [
      agentSnapshot.safeParse({ revision: 1, catalog: { profiles: [value], imports: [], routines: {} } }).success,
      agentRequest.safeParse({ revision: 1, change: { action: "import", confirmed: true,
        source: { type: "custom", profile: value, routines: [] } } }).success,
    ];
  }
  const model = { ...profile, templateId: "copy" };
  expect(valid(profile)).toEqual([true, true]);
  expect(valid(model)).toEqual([false, false]);
});
