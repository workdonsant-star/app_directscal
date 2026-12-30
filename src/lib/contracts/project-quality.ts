import { z } from "zod";
import { executionId as id } from "@/lib/contracts/agent-operations";
import { orderReportTarget } from "@/lib/contracts/project-order";

const reason = z.string().trim().min(3).max(1200);
export const qualityReport = orderReportTarget.extend({ requestId: id, reason });
export const qualityFilter = z.union([z.strictObject({ actionId: id }), z.strictObject({ protocol: id }),
  z.strictObject({ mine: z.literal("1") })]);
const task = z.strictObject({ id, title: z.string(), version: z.int().positive() });
export const moveProgress = orderReportTarget.extend({ protocol: id, targetId: id, targetVersion: z.int().positive() });
export const correctionFilter = z.strictObject({ correction: id });
export const correctionState = z.discriminatedUnion("state", [
  z.strictObject({ source: task, state: z.literal("ready"), targets: task.array() }),
  z.strictObject({ source: task, state: z.literal("changed") }),
  z.strictObject({ source: task, state: z.literal("corrected"), protocol: id, target: task }),
]);
export type CorrectionState = z.infer<typeof correctionState>;
export const qualityReceipt = orderReportTarget.extend({
  title: z.string(), actionAt: z.iso.datetime({ offset: true }),
  protocol: id, agent: z.enum(["projetos", "rotinas"]), channel: z.enum(["panel", "slack"]),
  createdAt: z.iso.datetime({ offset: true }), state: z.enum(["open", "review", "closed"]),
  correction: task.extend({ at: z.iso.datetime({ offset: true }) }).nullish(),
  response: z.string().nullable(), respondedAt: z.iso.datetime({ offset: true }).nullable(),
});
export const qualityList = z.strictObject({ cases: qualityReceipt.array().max(50) });
export type QualityReceipt = z.infer<typeof qualityReceipt>;
export const qualityStates = { open: "Recebido", review: "Em análise", closed: "Encerrado" };
export function isQualityCommand(text: string) {
  return /^(?:reportar(?:\s+e\s+corrigir)?|(?:consultar|acompanhar|corrigir)\s+protocolo|consultar\s+corre(?:ç|c)(?:ã|a)o)\b/iu.test(text.trim());
}
export function parseQualityCommand(text: string) {
  const preview = /^consultar\s+corre(?:ç|c)(?:ã|a)o\s+([\da-f-]+)\.?$/iu.exec(text.trim());
  if (preview) {
    const action = id.safeParse(preview[1]);
    return action.success ? { operation: "preview" as const, actionId: action.data } : null;
  }
  const retry = /^corrigir\s+protocolo\s+([\da-f-]+)\s+para\s+([\da-f-]+)\s+v(\d+)\.?$/iu.exec(text.trim());
  if (retry) {
    const result = moveProgress.pick({ protocol: true, targetId: true, targetVersion: true }).safeParse({
      protocol: retry[1], targetId: retry[2], targetVersion: Number(retry[3]),
    });
    return result.success ? { operation: "retry" as const, ...result.data } : null;
  }
  const move = /^reportar\s+e\s+corrigir(?:\s+a(?:ç|c)(?:ã|a)o)?\s+([\da-f-]+)\s+v(\d+)\s+para\s+([\da-f-]+)\s+v(\d+)\s*[-—:]\s*([\s\S]+)$/iu.exec(text.trim());
  if (move) {
    const result = moveProgress.omit({ itemId: true, protocol: true }).extend({ reason }).safeParse({
      actionId: move[1], version: Number(move[2]), targetId: move[3], targetVersion: Number(move[4]), reason: move[5],
    });
    return result.success ? { operation: "correct" as const, ...result.data } : null;
  }
  const status = /^(?:consultar|acompanhar)\s+protocolo\s+([\da-f-]+)\.?$/iu.exec(text.trim());
  if (status) {
    const protocol = id.safeParse(status[1]);
    return protocol.success ? { operation: "read" as const, protocol: protocol.data } : null;
  }
  const report = /^reportar\s+a(?:ç|c)(?:ã|a)o\s+([\da-f-]+)\s+v(\d+)\s*[-—:]\s*([\s\S]+)$/iu.exec(text.trim());
  if (!report) return null;
  const result = qualityReport.omit({ requestId: true, itemId: true }).safeParse({
    actionId: report[1], version: Number(report[2]), reason: report[3],
  });
  return result.success ? { operation: "report" as const, ...result.data } : null;
}
