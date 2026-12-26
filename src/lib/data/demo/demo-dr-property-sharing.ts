import {
  demoDrPipelineIds, demoDrPropertyLimit, demoDrPropertySharesSchema, demoDrTagPropertiesSchema, manualPropertyCount,
  type DemoDrPipelineId, type DemoDrPropertyShare, type DemoDrTagProperty,
} from "./demo-dr-operations";
import { demoDrPipelineSettings, demoDrTaskProperties, type DemoState } from "./demo-state";

export function propertyPipelines(state: DemoState): DemoDrPipelineId[] {
  return demoDrPipelineIds(state.drBoardViews, state.drDeletedPipelineIds).filter(id => id !== "kickoff");
}

export function propertyKey(value: string) {
  return value.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
}

function writeCatalog(state: DemoState, pipeline: DemoDrPipelineId, fields: DemoDrTagProperty[]): DemoState {
  const settings = { ...demoDrPipelineSettings(state, pipeline), taskDefaultsApplied: true, drTagProperties: fields };
  return { ...state, drPipelineSettings: { ...state.drPipelineSettings, [pipeline]: settings } };
}

// Os catálogos locais preservam os valores por ID quando uma autorização é retirada.
export function updatePropertyCatalog(state: DemoState, pipeline: DemoDrPipelineId, fields: DemoDrTagProperty[]): DemoState {
  if (!demoDrTagPropertiesSchema.safeParse(fields).success) return state;
  const before = demoDrTaskProperties(state, pipeline);
  let next = writeCatalog(state, pipeline, fields);
  const shares = state.drPropertyShares;
  if (!shares?.length) return next;
  const retained: DemoDrPropertyShare[] = [];
  for (const share of shares) {
    if (share.source === pipeline && !fields.some(field => field.id === share.propertyId)) continue;
    if (share.target === pipeline && share.linked && !fields.some(field => field.id === share.propertyId)) {
      retained.push({ ...share, linked: false });
      continue;
    }
    retained.push(share);
  }
  for (const field of fields) {
    if (before.find(item => item.id === field.id) === field) continue;
    const links = retained.filter(share => share.linked && share.propertyId === field.id);
    const source = links.find(share => share.target === pipeline)?.source ?? pipeline;
    const targets = links.filter(share => share.source === source).map(share => share.target);
    if (!targets.length) continue;
    for (const id of [source, ...targets]) {
      if (id === pipeline) continue;
      const catalog = demoDrTaskProperties(next, id);
      if (catalog.some(item => item.id !== field.id && propertyKey(item.name) === propertyKey(field.name))) return state;
      const updated = catalog.map(item => item.id === field.id ? { ...field, importedFromVsl: item.importedFromVsl } : item);
      if (!demoDrTagPropertiesSchema.safeParse(updated).success) return state;
      next = writeCatalog(next, id, updated);
    }
  }
  return { ...next, drPropertyShares: retained };
}

export function authorizeProperty(state: DemoState, source: DemoDrPipelineId, propertyId: string, targets: DemoDrPipelineId[]) {
  const active = propertyPipelines(state);
  if (!active.includes(source) || targets.some(id => !active.includes(id)) ||
      !demoDrTaskProperties(state, source).some(field => field.id === propertyId)) return state;
  const shares = state.drPropertyShares ?? [];
  const other = shares.filter(item => item.source !== source || item.propertyId !== propertyId);
  const parsed = demoDrPropertySharesSchema.safeParse([...other, ...targets.map(target =>
    shares.find(item => item.source === source && item.propertyId === propertyId && item.target === target)
      ?? { source, propertyId, target, linked: false })]);
  return parsed.success ? { ...state, drPropertyShares: parsed.data } : state;
}

export function propertyConflict(catalog: DemoDrTagProperty[], field: DemoDrTagProperty) {
  const existing = catalog.find(item => item.id === field.id);
  if (catalog.some(item => item.id !== field.id && propertyKey(item.name) === propertyKey(field.name))) return "Nome já usado nesta esteira";
  if (existing && (existing.type !== field.type || existing.name !== field.name ||
    existing.options.some(option => !field.options.some(item => item.id === option.id && item.label === option.label &&
      (item.color ?? field.color) === (option.color ?? existing.color))))) {
    return "Configuração local diferente";
  }
  if (!existing && manualPropertyCount(catalog) >= demoDrPropertyLimit) return "Limite de campos atingido";
  return "";
}

export function linkSharedProperty(state: DemoState, source: DemoDrPipelineId, target: DemoDrPipelineId, propertyId: string) {
  const shares = state.drPropertyShares ?? [];
  const permission = shares.find(item => item.source === source && item.target === target && item.propertyId === propertyId);
  const active = propertyPipelines(state);
  if (!permission || permission.linked || !active.includes(source) || !active.includes(target)) return state;
  const field = demoDrTaskProperties(state, source).find(item => item.id === propertyId);
  const catalog = demoDrTaskProperties(state, target);
  if (!field || propertyConflict(catalog, field)) return state;
  const links = demoDrPropertySharesSchema.safeParse(shares.map(item => item === permission ? { ...item, linked: true } : item));
  if (!links.success) return state;
  const local = catalog.find(item => item.id === field.id);
  const linked = { ...field, importedFromVsl: local?.importedFromVsl };
  const fields = local ? catalog.map(item => item === local ? linked : item) : [...catalog, linked];
  return writeCatalog({ ...state, drPropertyShares: links.data }, target, fields);
}
