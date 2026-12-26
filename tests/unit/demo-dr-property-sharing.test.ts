import { expect, test } from "vitest";
import { createDemoState, deleteDemoDrPipeline, demoDrTaskProperties, restoreDemoState } from "@/lib/data/demo/demo-state";
import { authorizeProperty, linkSharedProperty, updatePropertyCatalog } from "@/lib/data/demo/demo-dr-property-sharing";

test("Canal exige autorização e vínculo, sem duplicar o campo padrão", () => {
  const initial = createDemoState();
  const link = (s: typeof initial) => linkSharedProperty(s, "copywriting", "video", "canal");
  expect(link(initial)).toBe(initial);
  const granted = authorizeProperty(initial, "copywriting", "canal", ["video", "devops"]);
  const linked = restoreDemoState(JSON.stringify(link(granted)));
  expect(linked.drPropertyShares?.[0].linked).toBe(true);
  expect(authorizeProperty(linked, "video", "canal", ["devops"])).toBe(linked);
  const catalog = demoDrTaskProperties(linked, "video");
  expect(catalog.filter(p => p.id === "canal")).toHaveLength(1);
  const updated = updatePropertyCatalog(linked, "video", catalog.map(p => p.id === "canal" ? { ...p, name: "Origem" } : p));
  expect(demoDrTaskProperties(updated, "copywriting").find(p => p.id === "canal")?.name).toBe("Origem");
  expect(demoDrTaskProperties(updated, "devops").find(p => p.id === "canal")?.name).toBe("Canal");
  const detached = deleteDemoDrPipeline(updated, "copywriting");
  expect(detached.drPropertyShares).toEqual([]);
  expect(demoDrTaskProperties(detached, "video").find(p => p.id === "canal")?.name).toBe("Origem");
});

test("preserva opções locais incompatíveis e rejeita autorizações inválidas", () => {
  const initial = createDemoState();
  expect(authorizeProperty(initial, "copywriting", "canal", ["copywriting"])).toBe(initial);
  expect(authorizeProperty(initial, "copywriting", "canal", ["kickoff"])).toBe(initial);
  const granted = authorizeProperty(initial, "copywriting", "canal", ["video"]);
  const local = updatePropertyCatalog(granted, "video", demoDrTaskProperties(granted, "video").map(p =>
    p.id === "canal" ? { ...p, options: [...p.options, { id: "local", label: "Local" }] } : p));
  expect(linkSharedProperty(local, "copywriting", "video", "canal")).toBe(local);
});
