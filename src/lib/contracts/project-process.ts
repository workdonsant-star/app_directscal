import { z } from "zod";
import { managementAssetTypeSchema } from "@/lib/contracts/management-assets";
import { progressStatement } from "@/lib/contracts/project-slack-progress";

export const processVersions = z.union([
  z.strictObject({ protected: z.boolean(), versions: z.array(z.uuid()).max(8) }),
  z.strictObject({ state: z.literal("ignored") }),
]);

export const processAnswer = z.discriminatedUnion("state", [
  z.strictObject({ state: z.enum(["legacy", "ignored", "missing"]) }),
  z.strictObject({ state: z.literal("source"), source: z.strictObject({
    assetId: z.uuid(), versionId: z.uuid(), chunkId: z.uuid(), assetType: managementAssetTypeSchema,
    title: z.string().min(1), content: z.string().min(1), headingPath: z.string(),
    versionNumber: z.string().min(1), publishedAt: z.iso.datetime({ offset: true }),
  }) }),
]);

// Não envie ao Especialista o relato anterior, o histórico ou pedidos de decisão e status.
export function processQuestion(raw: string) {
  const text = raw.trim();
  const progress = progressStatement(text);
  const question = (progress ? text.slice(progress.length) : text).trim();
  if (question.length > 1900 || !/^[^?!\n]+\?$/u.test(question)) return null;
  if (/^como (?:está|esta|estão|estao|anda|andam|vai|vão|ficou|ficaram|foi|foram|ficaria|será|seria|estamos)(?=\s|\?)/iu.test(question))
    return null;
  if (!/^(?:como (?:eu )?\p{L}+|qual (?:é )?o (?:procedimento|processo|passo a passo|padrão)|quais (?:são )?(?:as etapas|os passos)|onde (?:salvo|envio|registro|publico|anexo))(?=\s|\?)/iu.test(question))
    return null;
  return { question, progress };
}
