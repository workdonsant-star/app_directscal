import { z } from "zod";

export const objects = {
  offer: "Oferta", mother: "Tarefa mãe", creative_batch: "Leva de criativos",
  vsl: "Tarefa de VSL", creative: "Nome de criativos",
};
export const fields = {
  offerCode: "Sigla da oferta", productCode: "Sigla do produto", custom: "Nome personalizado",
  product: "Produto", offer: "Nome da oferta", owner: "Responsável", parent: "Tarefa mãe",
  batch: "Número da leva", ad: "Número do anúncio", hook: "Número do hook",
};
export type Target = keyof typeof objects;
export type Field = keyof typeof fields;
const targetSchema = z.enum(objectsKeys(objects));
const fieldSchema = z.enum(objectsKeys(fields));
function objectsKeys<T extends Record<string, string>>(values: T) {
  return Object.keys(values) as [keyof T & string, ...(keyof T & string)[]];
}

const shared: Field[] = ["offerCode", "productCode", "product", "custom"];
const task: Field[] = [...shared, "offer", "owner"];
export const available: Record<Target, Field[]> = {
  offer: shared, mother: task, vsl: task, creative_batch: [...task, "batch"],
  creative: [...task, "parent", "batch", "ad", "hook"],
};
export function numeric(field: Field) {
  return field === "batch" || field === "ad" || field === "hook";
}

const blockSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("literal"), text: z.string().min(1).max(60) }),
  z.object({ kind: z.literal("field"), field: fieldSchema, format: z.enum(["original", "upper", "lower"]), width: z.number().int().min(1).max(6) }),
]);
export type Block = z.infer<typeof blockSchema>;
export const ruleSchema = z.object({
  target: targetSchema, active: z.boolean(), blocks: z.array(blockSchema).min(1).max(24),
}).refine(rule => rule.blocks.some(block => block.kind === "field") &&
  rule.blocks.every(block => block.kind === "literal" || available[rule.target].includes(block.field)));
export type Rule = z.infer<typeof ruleSchema>;
export const rulesSchema = z.partialRecord(targetSchema, ruleSchema)
  .refine(rules => Object.entries(rules).every(([key, rule]) => key === rule.target));
export type Rules = z.infer<typeof rulesSchema>;
export const valuesSchema = z.partialRecord(fieldSchema, z.string().max(160));
export type Values = z.infer<typeof valuesSchema>;
export const resultSchema = z.union([
  z.object({ name: z.string().min(1).max(160) }), z.object({ error: z.string().min(1) }),
]);

export function fieldBlock(field: Field): Block {
  return { kind: "field", field, format: "original", width: numeric(field) ? 2 : 1 };
}
export function literal(text: string): Block {
  return { kind: "literal", text };
}
export function example(target: Target): Rule {
  const blocks = {
    offer: [fieldBlock("offerCode"), literal(" - "), fieldBlock("productCode"), literal(" - "), fieldBlock("custom")],
    mother: [fieldBlock("offer"), literal(" - "), fieldBlock("custom")],
    creative_batch: [literal("["), fieldBlock("offerCode"), literal("] [Leva "), fieldBlock("batch"), literal("]")],
    vsl: [fieldBlock("offerCode"), literal(" - "), fieldBlock("product"), literal(" - "), fieldBlock("custom")],
    creative: [fieldBlock("offerCode"), literal("AD"), fieldBlock("ad"), literal("H"), fieldBlock("hook")],
  };
  return { target, blocks: blocks[target], active: false };
}

export function withNamingDefaults(rules: Rules) {
  return {
    ...rules,
    vsl: rules.vsl ?? { ...example("vsl"), active: true },
    creative: rules.creative ?? { ...example("creative"), active: true },
  };
}

export function requiredFields(rule?: Rule) {
  return [...new Set(rule?.blocks.flatMap(block => block.kind === "field" ? [block.field] : []))];
}

export function evaluateName(rule: Rule, values: Values): z.infer<typeof resultSchema> {
  if (!ruleSchema.safeParse(rule).success) return { error: "Inclua um campo válido e preencha os textos fixos." };
  if (!valuesSchema.safeParse(values).success) return { error: "Confira os valores informados." };
  const missing = requiredFields(rule).filter(field => !values[field]?.trim());
  if (missing.length) return { error: "Preencha " + missing.map(field => fields[field]).join(", ") + "." };
  let name = "";
  for (const block of rule.blocks) {
    if (block.kind === "literal") {
      name += block.text;
      continue;
    }
    const value = values[block.field]!.trim();
    if (numeric(block.field)) {
      if (!/^\d{1,9}$/.test(value) || Number(value) < 1) return { error: fields[block.field] + " deve ser um inteiro positivo de até 9 dígitos." };
      name += String(Number(value)).padStart(block.width, "0");
    } else if (block.format === "upper") name += value.toLocaleUpperCase("pt-BR");
    else if (block.format === "lower") name += value.toLocaleLowerCase("pt-BR");
    else name += value;
  }
  const limit = rule.target === "offer" ? 60 : 160;
  name = name.trim();
  if (rule.target === "offer") name = name.replace(/\s+/g, " ");
  return name.length > limit ? { error: "O nome excede " + limit + " caracteres." } : { name };
}

export function linkedOffer(offer?: { name: string; product: string; offerCode?: string; productCode?: string }): Values {
  if (!offer) return {};
  return {
    offer: offer.name,
    ...(offer.offerCode && { offerCode: offer.offerCode }),
    ...(offer.productCode && { productCode: offer.productCode }),
    ...(offer.product && { product: offer.product }),
  };
}

export function activeRule(rules: Rules | undefined, target: Target | "operational") {
  const rule = rules?.[target === "operational" ? "mother" : target];
  return rule?.active ? rule : undefined;
}

export function taskNamingRequirements(rules: Rules | undefined, type: Target | "operational") {
  const required = requiredFields(activeRule(rules, type));
  return {
    offer: type !== "operational" || required.some(field => ["offer", "offerCode", "product", "productCode"].includes(field)),
    owner: type !== "operational" || required.includes("owner"),
  };
}
