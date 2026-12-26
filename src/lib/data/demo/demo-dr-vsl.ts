import {
  demoDrTagPropertiesSchema, demoDrTaskFieldsSchema,
  type DemoDrTagProperty, type DemoDrTaskFields, type DemoDrPipelineId,
} from "./demo-dr-operations";
import { demoDrTaskProperties, type DemoState } from "./demo-state";
import { propertyKey, updatePropertyCatalog } from "./demo-dr-property-sharing";

// Mantém campos homônimos incompatíveis e reaproveita o nome alternativo nos próximos envios.
function matchProperty(catalog: DemoDrTagProperty[], source: DemoDrTagProperty, used: Set<string>, origin = "VSL") {
  for (let index = 0; ; index++) {
    const suffix = index === 0 ? "" : index === 1 ? ` (${origin})` : ` (${origin} ${index})`;
    const name = source.name.slice(0, 40 - suffix.length).trimEnd() + suffix;
    const existing = catalog.find(field => propertyKey(field.name) === propertyKey(name));
    if (existing) {
      if (existing.type === source.type && !used.has(existing.id)) return existing;
      continue;
    }
    const id = catalog.some(field => field.id === source.id) ? `prop-${crypto.randomUUID()}` : source.id;
    const created: DemoDrTagProperty = { ...source, importedFromVsl: true, id, name, options: [] };
    catalog.push(created);
    return created;
  }
}

function matchOption(target: DemoDrTagProperty, source: DemoDrTagProperty, option: DemoDrTagProperty["options"][number], optionIds: Set<string>) {
  let matched = target.options.find(entry => propertyKey(entry.label) === propertyKey(option.label));
  if (!matched) {
    const id = optionIds.has(option.id) ? `opt-${crypto.randomUUID()}` : option.id;
    matched = { ...option, importedFromVsl: true, id, color: option.color ?? source.color };
    target.options.push(matched);
    optionIds.add(id);
  }
  return matched;
}

// Os cartões antigos guardavam o ID de Copywriting, sem a opção no catálogo de Vídeo.
export function resolveVideoProducts(state: DemoState, newCards?: Set<string>): DemoState {
  const pending = newCards ? [...newCards] : state.drCreatedTasks?.filter(task => task.pipeline === "video" && task.editingSourceId?.includes("~") &&
    !state.drTaskDetails?.[task.id]?.videoProductResolved).map(task => task.id);
  if (!pending?.length || state.drDeletedPipelineIds?.includes("video")) return state;
  const isProduct = (field: DemoDrTagProperty) => (field.id === "produto" || propertyKey(field.name) === "produto") &&
    (field.type === "category" || field.type === "tags");
  const source = demoDrTaskProperties(state, "copywriting").find(isProduct);
  if (!source?.options.length) return state;
  const catalog = [...demoDrTaskProperties(state, "video")];
  const existing = catalog.find(isProduct);
  const optionIds = new Set(catalog.flatMap(field => field.options.map(option => option.id)));
  const knownIds = new Set(optionIds);
  const details = { ...state.drTaskDetails };
  let target: DemoDrTagProperty | undefined;
  for (const id of pending) {
    const tags = details[id]?.tags;
    if (!tags?.length) continue;
    // Na restauração, só corrija IDs órfãos. Nunca substitua um produto já escolhido em Vídeo.
    if (!newCards && existing?.options.some(option => tags.includes(option.id))) continue;
    const selected = source.options.filter(option => tags.includes(option.id) && (newCards || !knownIds.has(option.id)));
    if (!selected.length) continue;
    if (!target) {
      const field = existing ?? matchProperty(catalog, source, new Set(), "Copywriting");
      target = { ...field, options: [...field.options] };
      catalog[catalog.indexOf(field)] = target;
    }
    const mapped = new Map(selected.map(option => [option.id, matchOption(target!, source, option, optionIds).id]));
    details[id] = { ...details[id], tags: [...new Set(tags.map(tag => mapped.get(tag) ?? tag))], videoProductResolved: true };
  }
  if (!target) return state;
  const next = optionIds.size === knownIds.size ? state : updatePropertyCatalog(state, "video", demoDrTagPropertiesSchema.parse(catalog));
  return { ...next, drTaskDetails: details };
}

export function videoVslProperties(state: DemoState, pipeline: DemoDrPipelineId, values: Partial<DemoDrTaskFields>) {
  const catalog = demoDrTaskProperties(state, "video").map(field => ({ ...field, options: [...field.options] }));
  const used = new Set<string>();
  // Tags e categorias usam uma única lista de IDs de opções por tarefa.
  const optionIds = new Set(catalog.flatMap(field => field.options.map(option => option.id)));
  const tags: string[] = [];
  const people: DemoDrTaskFields["people"] = {};
  const urls: DemoDrTaskFields["urls"] = {};
  const files: DemoDrTaskFields["files"] = {};
  for (const source of demoDrTaskProperties(state, pipeline)) {
    const target = matchProperty(catalog, source, used);
    used.add(target.id);
    if (source.type === "person" && values.people?.[source.id]) people[target.id] = values.people[source.id];
    if (source.type === "url" && values.urls?.[source.id]) urls[target.id] = values.urls[source.id];
    if (source.type === "file" && values.files?.[source.id]) files[target.id] = values.files[source.id];
    for (const option of source.options) {
      const matched = matchOption(target, source, option, optionIds);
      if (values.tags?.includes(option.id)) tags.push(matched.id);
    }
  }
  return {
    catalog: demoDrTagPropertiesSchema.parse(catalog),
    fields: demoDrTaskFieldsSchema.pick({ tags: true, people: true, urls: true, files: true }).parse({ tags, people, urls, files }),
  };
}
