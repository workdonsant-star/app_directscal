import { evolutionSchema, type Evolution } from "@/lib/contracts/demo-evolution";
import { demoDrCurrentAuthor, refreshDemoState, updateDemoPublication as updateDemoExclusive } from "./demo-store";
import { initialEvolution } from "./demo-evolution-model";
export function currentManagerAccess(expected: Evolution["accessRevision"]) {
  const state = refreshDemoState();
  const data = state.evolution ?? initialEvolution;
  if (state.previewPersonId || !data.access || data.accessRevision !== expected) return;
  return data;
}

export function saveEvolution(change: (data: Evolution, author: string) => Partial<Evolution>) {
  return updateDemoExclusive((state) => {
    if (state.previewPersonId) return state;
    const data = state.evolution ?? initialEvolution;
    const patch = change(data, demoDrCurrentAuthor(state));
    if (!Object.keys(patch).length) return state;
    return {
      ...state,
      evolution: evolutionSchema.parse({ ...data, ...patch }),
    };
  });
}
export { Picker, Grid, Detail } from "../evolution-ui";
