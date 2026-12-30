import "server-only";
import {
  conversationCatalog, recoveryAllowed, recoveryStatus, conversationRemoved, conversationState, type ConversationRequest, type SourceVersion,
} from "@/lib/contracts/project-conversation";
import type { ProjectWorkResult } from "@/lib/contracts/project-work";
import { languageMessage, projectLanguage } from "@/lib/data/project-guidance";
import { executeProjectIntent } from "@/lib/data/project-intent";
import { readProjectWork } from "@/lib/data/project-work";
import { executeOrder, readOrderReceipt } from "@/lib/data/project-order";
import { checkWorkError, WorkError, type getWorkContext } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

type Context = Awaited<ReturnType<typeof getWorkContext>>;
type Found = Extract<ProjectWorkResult, { status: "found" }>;

async function conversations(context: Context, p_input: Json) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_conversation", { ...context, p_input });
  checkWorkError(error);
  return data;
}

export function changedSources(before: SourceVersion[] | null, current: SourceVersion[]) {
  if (!before) return [];
  const previous = new Map(before.map(row => [row.id, row]));
  return current.flatMap(row => {
    const old = previous.get(row.id);
    if (!old) return [{ id: row.id, fields: ["new"] }];
    const fields: string[] = [];
    if (old.deadline !== row.deadline) fields.push("deadline");
    if (old.assigneeId !== row.assigneeId) fields.push("assignee");
    if (old.stageId !== row.stageId) fields.push("stage");
    if (!fields.length && old.version !== row.version) fields.push("version");
    return fields.length ? [{ id: row.id, fields }] : [];
  });
}

function versions(work: Found) {
  return work.tasks.map(({ id, version, stageId, assigneeId, deadline }) => ({ id, version, stageId, assigneeId, deadline }));
}

export async function listConversations(context: Context) {
  return conversationCatalog.parse(await conversations(context, { action: "list" }));
}

export async function forgetConversation(context: Context, threadId: string) {
  return conversationRemoved.parse(await conversations(context, { action: "forget", threadId }));
}

async function currentTopic(context: Context, threadId?: string) {
  const { topics } = await listConversations(context);
  if (!threadId && topics.length !== 1) return null;
  const topic = threadId ? topics.find(item => item.threadId === threadId) : topics[0];
  if (!topic) throw new WorkError(403, "Conversa indisponível.");
  const work = await readProjectWork(context, { offerId: topic.offerId, batch: topic.batch ?? undefined });
  if (work.status !== "found" || (topic.batchId && !work.tasks.some(row => row.id === topic.batchId)))
    throw new WorkError(403, "Conversa indisponível.");
  return { topic, work };
}

export async function readConversation(context: Context, threadId: string) {
  const source = await currentTopic(context, threadId);
  if (!source) throw new WorkError(403, "Conversa indisponível.");
  const { history, previous } = conversationState.parse(await conversations(context, { action: "read", threadId }));
  const last = history.findLast(turn => turn.kind === "prepared");
  const receipt = last ? await readOrderReceipt(context, last.requestId, source.work) : null;
  return { history, threadId, work: source.work, receipt, changes: changedSources(previous, versions(source.work)) };
}

async function append(context: Context, requestId: string, work: Found, batchId: string | null,
  kind: "answered" | "simulated" | "prepared" | "refresh" | "open", threadId?: string) {
  const current = versions(work);
  const state = conversationState.parse(await conversations(context, {
    action: "append", requestId, threadId, offerId: work.offer.id, batchId, kind, readAt: work.readAt, versions: current,
  }));
  return { threadId: state.threadId, history: state.history, changes: changedSources(state.previous, current) };
}

export function isProjectFollowUp(message: string) {
  return /^(?:e agora|e o prazo|e a previsão|o que mudou|como está agora|e essa leva|qual o prazo agora|atualiz(?:e|ar))\s*[?.!]*$/iu.test(message.trim());
}

async function introduce(context: Context, work: Found, batchId: string | null, message?: string) {
  const batch = !!batchId || message !== undefined;
  const style = await projectLanguage(context, {
    pipelineId: work.offer.pipelineId, offerId: work.offer.id, batchId, taskType: batch ? "creative_batch" : null,
  });
  return languageMessage(style, message ?? "Consulta atualizada.", batch);
}

async function recovery(context: Context, p_input: Json) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("project_recovery", { ...context, p_input });
  checkWorkError(error);
  return data;
}

export async function readRecovery(context: Context) {
  return recoveryStatus.parse(await recovery(context, {}));
}

export async function continueConversation(context: Context, input: ConversationRequest, leaseId?: string) {
  const { requestId } = input;
  if (input.action === "resume") {
    if (leaseId) throw new WorkError(403, "Retome pelo painel.");
    recoveryAllowed.parse(await recovery(context, { requestId }));
    const order = await executeOrder(context, requestId);
    if (order.status === "clarification") return order;
    return { ...order, ...await append(context, requestId, order.work, null, "prepared") };
  }
  if (input.action === "refresh" || (input.action === "ask" && isProjectFollowUp(input.message))) {
    const source = await currentTopic(context, input.threadId);
    if (!source) return { requestId, status: "clarification" as const, message: "Qual oferta ou leva você quer consultar?" };
    const { topic, work } = source;
    const state = await append(context, requestId, work, topic.batchId, "refresh", topic.threadId);
    return { requestId, status: "answered" as const, message: await introduce(context, work, topic.batchId), work, ...state };
  }
  if (input.action === "open") {
    const work = await readProjectWork(context, { offerId: input.offerId, batch: input.batch });
    if (work.status !== "found") return { requestId, status: "clarification" as const, message: work.message };
    const batch = input.batch ? work.tasks.find(row => row.kind === "creative_batch" && row.batch === input.batch) : null;
    if (input.batch && !batch) throw new WorkError(403, "Leva indisponível.");
    return { requestId, status: "answered" as const, work, message: await introduce(context, work, batch?.id ?? null),
      ...await append(context, requestId, work, batch?.id ?? null, "open") };
  }
  if (/^e se (?:fizéssemos|criássemos|abríssemos) (?:uma|duas|três|quatro|cinco|[1-9]\d?) levas?\s*\??$/iu.test(input.message.trim())) {
    await listConversations(context);
    return { requestId, status: "simulated" as const,
      message: "Simulação sem criação. Qual oferta e quantos hooks e bodies por leva devo considerar?" };
  }
  const reply = await executeProjectIntent(context, { requestId, message: input.message, attachments: input.attachments });
  if (reply.status === "pending" || reply.status === "failed" || reply.status === "clarification" || reply.work?.status !== "found")
    return reply;
  if (reply.status === "prepared") {
    const order = await executeOrder(context, requestId, leaseId);
    if (order.status === "clarification") return order;
    return { ...order, message: await introduce(context, order.work, null, order.message), ...await append(context, requestId, order.work, null, "prepared") };
  }
  const batch = reply.batch ? reply.work.tasks.find(row => row.kind === "creative_batch" && row.batch === reply.batch) : null;
  if (reply.batch && !batch) throw new WorkError(403, "Leva indisponível.");
  return { ...reply, ...await append(context, requestId, reply.work, batch?.id ?? null, reply.status) };
}
