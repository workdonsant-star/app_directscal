import { activeRule, evaluateName, withNamingDefaults, type Rule, type Target, type Values } from "@/lib/contracts/nomenclature";
import type { WorkItem } from "@/lib/contracts/mappers";
import type { WorkCommands } from "@/lib/contracts/work-items";
import type { PipelineWorkspace } from "@/lib/contracts/work-pipelines";

type Create = Extract<WorkCommands[number], { action: "create" }>;

export function previewInlineOffer(draft: { title: string; code?: string; productId: string | null },
  rules: PipelineWorkspace["naming"]["rules"], rows: WorkItem[], inputs: Values = {}): { error?: string; title?: string; existing?: WorkItem } {
  const product = rows.find(row => row.id === draft.productId && row.kind === "product" && !row.archived);
  const rule = activeRule(rules, "offer");
  const result = rule ? evaluateName(rule, {
    custom: draft.title.trim(), product: product?.title ?? inputs.product?.trim() ?? "", productCode: product?.code ?? inputs.productCode?.trim() ?? "", offerCode: draft.code?.trim() ?? "",
  }) : { name: draft.title.trim() };
  if ("error" in result) return result;
  const title = result.name.replace(/\s+/g, " ");
  const matches = rows.filter(row => row.kind === "offer" && !row.archived &&
    row.title.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR") === title.toLocaleLowerCase("pt-BR"));
  if (matches.length > 1) return { error: "Há mais de uma oferta com esse nome. Selecione a oferta na lista." };
  return { title, existing: matches[0] };
}

export function linkedTaskValues(
  offer: { title: string; code?: string | null } | undefined,
  product: WorkItem | undefined,
  parent: WorkItem | undefined,
  owner: string | undefined,
): Values {
  return {
    ...(offer && { offer: offer.title }),
    ...(offer?.code && { offerCode: offer.code }),
    ...(product && { product: product.title }),
    ...(product?.code && { productCode: product.code }),
    ...(parent && { parent: parent.title }),
    ...(parent?.batch && { batch: String(parent.batch) }),
    ...(owner && { owner }),
  };
}

export function evaluateWorkName(rule: Rule, values: Values) {
  if (rule.target !== "vsl" && rule.target !== "creative" && rule.target !== "creative_batch") {
    return evaluateName(rule, values);
  }
  const data = { ...values, offerCode: values.offerCode?.trim() || values.offer || "" };
  const blocks = [...rule.blocks];
  const separator = /^[\s·|/.,:_–—-]+$/;
  // Um produto ausente também dispensa o separador que o acompanha.
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    if (block.kind !== "field" || (block.field !== "product" && block.field !== "productCode") || data[block.field]?.trim()) continue;
    const before = blocks[i - 1], after = blocks[i + 1];
    if (before?.kind === "literal" && separator.test(before.text)) {
      blocks.splice(i - 1, 2);
      i--;
    } else {
      blocks.splice(i, after?.kind === "literal" && separator.test(after.text) ? 2 : 1);
    }
  }
  if (!blocks.some(block => block.kind === "field")) return { error: "A regra usa apenas dados de produto indisponíveis." };
  return evaluateName({ ...rule, blocks }, data);
}

export function initialOfferProperties(
  board: Pick<PipelineWorkspace["pipelines"][number], "id" | "properties">, offerId: string, rows: WorkItem[],
) {
  const matching = rows.filter(row => row.kind === "task" && !row.parentId && !row.archived &&
    row.pipelineId === board.id && row.offerId === offerId)
    .sort((a,b) => Number(b.taskType === "mother") - Number(a.taskType === "mother") ||
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const inherited: WorkItem["properties"] = {};
  let remaining = 40;
  for (const field of board.properties) {
    if (!remaining) break;
    if (field.type !== "tags" && field.type !== "category") continue;
    const valid = new Set(field.options);
    const values = new Set<string>();
    const limit = field.type === "category" ? 1 : remaining;
    for (const row of matching) {
      for (const value of row.properties[field.id] ?? []) {
        if (valid.has(value)) values.add(value);
        if (values.size === limit) break;
      }
      if (values.size === limit) break;
    }
    if (values.size) inherited[field.id] = [...values];
    remaining -= values.size;
  }
  return inherited;
}

export function composeWork(command: Create, workspace: PipelineWorkspace, rows: WorkItem[]) {
  const { version: namingVersion } = workspace.naming;
  const rules = withNamingDefaults(workspace.naming.rules);
  const task = command.kind === "task" ? command : undefined;
  const draft = task?.newOffer ?? task?.brief?.newOffer;
  const resolved = draft && previewInlineOffer(draft, rules, rows, task?.namingValues);
  if (resolved?.error) throw new Error(resolved.error);
  const draftTitle = resolved?.title;
  const existing = resolved?.existing ?? rows.find(row => row.kind === "offer" && row.id === task?.offerId);
  const offerDraft = draft && draftTitle && !existing ? {
    action: "create", kind: "offer", pipelineId: command.pipelineId, stageId: command.stageId,
    title: draftTitle, code: draft.code, productId: draft.productId, description: "",
    assigneeId: null, priority: null, deadline: null, namingVersion,
  } : undefined;
  const offer = existing ?? offerDraft;
  const productId = command.kind === "offer" ? command.productId : offer?.productId;
  const product = rows.find(row => row.id === productId);
  const parent = rows.find(row => row.id === task?.parentId);
  const brief = task?.brief;
  const values: Values = {
    ...task?.namingValues,
    ...linkedTaskValues(offer, product, parent, workspace.people.find(p => p.id === command.assigneeId)?.name),
    custom: command.title,
    ...(command.kind === "offer" && { offerCode: command.code }),
    ...(brief && { batch: String(brief.batch) }),
    ad: task?.ad?.toString(), hook: task?.hook?.toString(),
  };
  function compose(type: Target | "operational", data: Values, fallback: string) {
    if (type === "creative" && !workspace.naming.rules.creative && !data.ad && !data.hook) return fallback;
    const rule = activeRule(rules, type);
    if (!rule) return fallback;
    const result = evaluateWorkName(rule, Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)));
    if ("error" in result) throw new Error(result.error);
    return result.name;
  }
  if (task?.manualTitle && parent?.taskType !== "creative_batch") {
    throw new Error("Escolha uma leva de criativos para adicionar a peça.");
  }
  const manualSubtask = task?.parentId && (task.taskType === "operational" || task.manualTitle);
  const title = command.kind === "product" || manualSubtask ? command.title : compose(task?.taskType ?? "offer", values, command.title);
  const board = workspace.pipelines.find(p => p.id === command.pipelineId);
  const offerId = existing?.id ?? task?.offerId;
  const properties = board && task?.taskType === "mother" && offerId && !task.parentId && !task.properties
    ? initialOfferProperties(board, offerId, rows) : command.properties;
  const result = { ...command, properties, title, namingVersion, namingValues: undefined };
  if ("manualTitle" in result) delete result.manualTitle;
  if (task?.newOffer) return { ...result, newOffer: undefined, offerId, offerDraft };
  if (!brief || !task) return result;
  const names = new Set<string>();
  const children = Array.from({ length: brief.hooks * brief.bodies }, (_, index) => {
    const ad = brief.firstAd + Math.floor(index / brief.hooks);
    const hook = 1 + index % brief.hooks;
    const name = compose("creative", { ...values, parent: title, ad: String(ad), hook: String(hook) },
      (offer?.code ?? title) + " AD" + String(ad).padStart(2, "0") + " H" + String(hook).padStart(2, "0"));
    if (name.length > 200 || names.has(name)) throw new Error("Confira o tamanho e a unicidade dos nomes da leva.");
    names.add(name);
    return { ...task, namingValues: undefined, offerId: existing?.id ?? task.offerId, brief: undefined, title: name, taskType: "creative", ad, hook, batch: brief.batch, namingVersion };
  });
  return { ...result, offerId: existing?.id ?? task.offerId, offerDraft, batch: brief.batch, children };
}
