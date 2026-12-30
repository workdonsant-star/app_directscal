import { z } from "zod";
import { executionId as id } from "@/lib/contracts/agent-operations";
import { orderReportTarget } from "@/lib/contracts/project-order";

const reason = z.string().trim().min(3).max(1200);
export const qualityReport = orderReportTarget.extend({ requestId: id, reason });
export const qualityFilter = z.union([z.strictObject({ actionId: id }), z.strictObject({ protocol: id }),
  z.strictObject({ mine: z.literal("1") })]);
export const qualityReceipt = orderReportTarget.extend({
  title: z.string(), actionAt: z.iso.datetime({ offset: true }),
  protocol: id, agent: z.enum(["projetos", "rotinas"]), channel: z.enum(["panel", "slack"]),
  createdAt: z.iso.datetime({ offset: true }), state: z.enum(["open", "review", "closed"]),
  response: z.string().nullable(), respondedAt: z.iso.datetime({ offset: true }).nullable(),
});
export const qualityList = z.strictObject({ cases: qualityReceipt.array().max(50) });
export type QualityReceipt = z.infer<typeof qualityReceipt>;
export const qualityStates = { open: "Recebido", review: "Em análise", closed: "Encerrado" };
export function isQualityCommand(text: string) {
  return /^(?:reportar(?:\s+e\s+corrigir)?|(?:consultar|acompanhar)\s+protocolo)\b/iu.test(text.trim());
}
export function parseQualityCommand(text: string) {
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
