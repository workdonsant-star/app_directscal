import { aiProviders, emptyAssignments, replaceEngines } from "@/lib/contracts/ai-catalog";
import type { DemoAiAssignments, DemoAiEngine, DemoState } from "./demo-state";

export const demoAiProviders = aiProviders;
export const emptyDemoAiAssignments = emptyAssignments;

function keepAvailableAssignments(assignments: DemoAiAssignments, engines: DemoAiEngine[]) {
  return replaceEngines({ engines, assignments }, engines).assignments;
}

export function saveDemoAiEngine(state: DemoState, engine: DemoAiEngine): DemoState {
  const engines = [...(state.adminAiEngines ?? []).filter(item => item.id !== engine.id), engine];
  return { ...state, adminAiEngines: engines, adminAiAssignments: keepAvailableAssignments(state.adminAiAssignments ?? emptyDemoAiAssignments, engines) };
}

export function removeDemoAiEngine(state: DemoState, id: string): DemoState {
  const engines = (state.adminAiEngines ?? []).filter(item => item.id !== id);
  return { ...state, adminAiEngines: engines, adminAiAssignments: keepAvailableAssignments(state.adminAiAssignments ?? emptyDemoAiAssignments, engines) };
}

export function assignDemoAiEngine(state: DemoState, role: keyof DemoAiAssignments, id: string | null): DemoState {
  if (id && !(state.adminAiEngines ?? []).some(engine => engine.id === id && engine.enabled)) return state;
  return { ...state, adminAiAssignments: { ...(state.adminAiAssignments ?? emptyDemoAiAssignments), [role]: id } };
}
