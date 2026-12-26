import { activeRule, evaluateName, requiredFields, type Rules, type Values } from "@/lib/contracts/nomenclature";
import { previewInlineOffer } from "@/lib/contracts/work-generation";
import type { WorkItem } from "@/lib/contracts/mappers";
import type { Person, Pipeline } from "./controls";

export function sourceOptions(rows: WorkItem[], pipelines: Pipeline[], include: boolean) {
  const directory = new Map(rows.map(row => [row.id, row]));
  const traffic = new Set(pipelines.filter(p => p.title.localeCompare("Tráfego","pt-BR",{ sensitivity:"base" }) === 0).map(p => p.id));
  function sourceLabel(row: WorkItem) {
    const offer = row.offerId && directory.get(row.offerId);
    return offer ? row.title + " · " + offer.title : row.title;
  }
  const sources = include ? rows.filter(row => row.kind === "task" && !row.archived &&
    row.transfer?.side !== "video" && (!row.parentId || !directory.get(row.parentId)?.archived) &&
    (row.taskType === "creative" || (traffic.has(row.pipelineId) && row.taskType === "operational")))
    .map(row => ({ id: row.id, title: sourceLabel(row) })) : [];
  return { sources, directory, sourceLabel };
}

export type TaskDraft = {
  title: string; taskType: "operational" | "vsl" | "creative_batch"; assigneeId: string;
  offerId: string; offerName: string; code: string; productId: string; inputs: Values;
  sourceId: string | null; briefInput: BriefInput;
};

export type BriefInput = {batch:string | null; firstAd:string | null; bodies:string; hooks:string};

export function previewTask({ operational, vsl, inputs, generate, creatingOffer, rows, people, rules, offerName, code, productId, offerId, title, assigneeId, briefInput }: {
  operational?: boolean; vsl: boolean; inputs: Values; generate: boolean; creatingOffer: boolean; rows: WorkItem[]; people: Person[]; rules: Rules;
  offerName: string; code: string; productId: string; offerId: string; title: string; assigneeId: string; briefInput: BriefInput;
}) {
  const offerRule = activeRule(rules, "offer");
  const needsName = !offerRule || requiredFields(offerRule).includes("custom");
  const preview = creatingOffer ? previewInlineOffer({title:offerName, code, productId:productId || null}, rules, rows, inputs) : undefined;
  const existingOffer = preview?.existing;
  let lastBatch = 0;
  let lastAd = 0;
  if (generate && offerId) {
    for (const row of rows) {
      if (row.offerId !== (existingOffer?.id ?? offerId)) continue;
      lastBatch = Math.max(lastBatch, row.batch ?? 0);
      lastAd = Math.max(lastAd, row.ad ?? 0);
    }
  }
  const brief = {
    ...briefInput,
    batch: briefInput.batch ?? String(lastBatch + 1),
    firstAd: briefInput.firstAd ?? String(lastAd + 1),
  };
  const total = Number(brief.hooks) * Number(brief.bodies);
  const selectedOffer = existingOffer ?? rows.find(row => row.id === offerId);
  const product = rows.find(row => row.id === (selectedOffer ? selectedOffer.productId : productId));
  const rule = operational ? activeRule(rules,"operational") : vsl ? activeRule(rules, "vsl") : generate ? activeRule(rules, "creative_batch") : undefined;
  const required = new Set([...requiredFields(rule), ...requiredFields(generate ? activeRule(rules,"creative") : undefined)]);
  const linked = {
    offerCode: selectedOffer ? selectedOffer.code : creatingOffer ? code.trim() : null,
    product: product?.title, productCode: product?.code,
  };
  const missing = (["offerCode","product","productCode"] as const).filter(key =>
    !!offerId && required.has(key) && !linked[key] && !(creatingOffer && key === "offerCode" && !existingOffer));
  if (creatingOffer && offerRule) {
    const draftProduct = rows.find(row => row.id === productId);
    const offerFields = requiredFields(offerRule);
    if (!draftProduct && offerFields.includes("product") && !missing.includes("product")) missing.push("product");
    if (!draftProduct?.code && offerFields.includes("productCode") && !missing.includes("productCode")) missing.push("productCode");
  }
  const namingValues = Object.fromEntries(missing.map(key => [key,inputs[key]?.trim() ?? ""]));
  const taskPreview = rule && (offerId || operational) ? evaluateName(rule, {
    custom: title.trim(), offer: selectedOffer?.title ?? preview?.title ?? "",
    owner: people.find(p => p.id === assigneeId)?.name ?? "",
    offerCode: linked.offerCode || namingValues.offerCode || "",
    product: linked.product ?? namingValues.product ?? "", productCode: linked.productCode ?? namingValues.productCode ?? "",
    batch: brief.batch,
  }) : undefined;
  const generatedTitle = taskPreview && "name" in taskPreview ? taskPreview.name : "";
  const incomplete = (!!rule && !generatedTitle) || missing.some(key => !namingValues[key]) ||
    (required.has("custom") && !title.trim()) || (required.has("offerCode") && !linked.offerCode && !namingValues.offerCode);
  return { rule, required, offerRule, needsName, preview, existingOffer, brief, total, taskPreview, generatedTitle, missing, namingValues, incomplete };
}
