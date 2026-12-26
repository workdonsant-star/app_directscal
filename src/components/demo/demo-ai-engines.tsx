"use client";

import { AiCatalogWorkspace } from "@/components/admin/ai-catalog-workspace";
import { emptyAssignments, type Catalog } from "@/lib/contracts/ai-catalog";
import { updateDemoPublication, useDemo } from "./demo-store";

export function DemoAiEngines() {
  const { state } = useDemo();
  const catalog = {
    engines: state.adminAiEngines ?? [],
    assignments: state.adminAiAssignments ?? emptyAssignments,
  };
  async function save(next: Catalog) {
    await updateDemoPublication((current) => {
      if (
        JSON.stringify(current.adminAiEngines ?? []) !== JSON.stringify(catalog.engines) ||
        JSON.stringify(current.adminAiAssignments ?? emptyAssignments) !== JSON.stringify(catalog.assignments)
      ) {
        throw new Error("O catálogo mudou. Recarregue antes de editar.");
      }
      return { ...current, adminAiEngines: next.engines, adminAiAssignments: next.assignments };
    });
  }
  return <AiCatalogWorkspace demo catalog={catalog} save={save} />;
}
