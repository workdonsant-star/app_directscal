import "server-only";

import { orderPreparation, orderReceipt, orderRecord, slackOrderInput } from "@/lib/contracts/project-order";
import type { ProjectWorkResult } from "@/lib/contracts/project-work";
import { distributeProjectWork } from "@/lib/data/project-distribution";
import { readProjectWork } from "@/lib/data/project-work";
import { writeProjectBatches } from "@/lib/data/work-items";
import { checkWorkError, type getWorkContext, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

type Context = Awaited<ReturnType<typeof getWorkContext>>;
type Found = Extract<ProjectWorkResult, { status: "found" }>;
const missing = {
  board: "Qual esteira de Copywriting deve receber as levas? Confira o nome e o acesso à esteira.",
  stage: "Qual etapa de Copywriting está aberta para receber as levas?",
  assignee: "Quem deve escrever as peças? A liderança precisa indicar uma pessoa disponível ou registrar uma preferência para a oferta.",
  limit: "Quantas levas você quer neste pedido? O limite é de cem por vez.",
};

async function order(context: { p_org: string; p_actor: string | null }, p_input: Json) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_order", { ...context, p_input });
  checkWorkError(error);
  return data;
}

export async function slackOrderSender(org: string, requestId: string, leaseId: string) {
  return slackOrderInput.parse(await order({ p_org: org, p_actor: null }, { action: "slack", requestId, leaseId }));
}

export async function readOrderReceipt(context: Context, requestId: string, current?: Found) {
  const data = await order(context, { action: "read", requestId });
  if (!data) return null;
  const { batches, commands, ...metadata } = orderRecord.parse(data);
  if (commands || metadata.requestId !== requestId) throw new WorkError(503, "Recibo indisponível.");
  const work = current?.offer.id === metadata.offerId ? current : await readProjectWork(context, { offerId: metadata.offerId });
  if (work.status !== "found") throw new WorkError(403, "Oferta indisponível.");
  const visible = new Map(work.tasks.map(row => [row.id, row]));
  const next = batches.find(b => !b.items)?.position ?? null;
  const pending = next ? ["Retomar a partir da posição " + next + "."] : [];
  function link({ id, version }: { id: string; version: number }) {
    const task = visible.get(id);
    return task ? { id, version, title: task.title, href: task.href } : null;
  }
  const result = [];
  for (const { position, batch, firstAd, items, decisionId } of batches) {
    if (!items || !decisionId) continue;
    const decision = await distributeProjectWork(context, { action: "read", requestId: decisionId });
    if (decision.state === "availability") throw new WorkError(503, "Decisão indisponível.");
    const assignee = decision.candidates.find(person => person.personId === decision.selectedId)?.name ?? null;
    const [mother, ...children] = items;
    const parent = link(mother);
    const pieces = children.map(link).filter(piece => piece !== null);
    if (!parent || pieces.length !== children.length) pending.push("Há fontes indisponíveis na leva " + batch + ".");
    if (parent && !visible.get(parent.id)?.deadline) pending.push("Definir o prazo da leva " + batch + ".");
    const reportTarget = parent ? { actionId: decisionId, itemId: parent.id, version: parent.version } : null;
    result.push({ position, batch, firstAd, decisionId, parent, pieces, assignee, reportTarget, explanation: decision.explanation });
  }
  return orderReceipt.parse({ ...metadata, state: next ? "partial" : "completed", next, pending, batches: result });
}

export async function executeOrder(context: Context, requestId: string, leaseId?: string) {
  const prepared = orderPreparation.parse(await order(context, { action: "prepare", requestId, leaseId }));
  if ("reason" in prepared) return { status: "clarification" as const, message: missing[prepared.reason], requestId };
  if (!prepared.commands || prepared.requestId !== requestId) throw new WorkError(409, "Pedido divergente.");
  await writeProjectBatches(context, requestId, prepared.commands, true);
  const work = await readProjectWork(context, { offerId: prepared.offerId });
  if (work.status !== "found") throw new WorkError(403, "Oferta indisponível.");
  const receipt = await readOrderReceipt(context, requestId, work);
  if (!receipt) throw new WorkError(503, "Recibo indisponível.");
  const count = receipt.batches.length;
  const message = (count === 1 ? "Uma leva criada." : count + " levas criadas.") +
    (receipt.next ? " A criação parou na posição " + receipt.next + ". Retome o mesmo pedido." : "");
  return { status: receipt.state, requestId, work, receipt, message };
}
