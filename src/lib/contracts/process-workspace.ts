import { z } from "zod";
import { interviewStages, processMapsSchema, type ProcessMap } from "./process-map";

const revision = z.int().nonnegative();
const timestamp = z.iso.datetime({ offset: true });
const source = z.string().trim().min(1).max(500);
const maps = processMapsSchema.refine(items => {
  const transcripts = items.flatMap(item => item.transcript ? [item.transcript] : []);
  return items.length <= 100 && new Set(transcripts).size === transcripts.length &&
    items.every(item => (!item.meeting || item.transcript) && item.stages.length <= 500 &&
      item.stages.every(stage => !stage.excerpt || (item.transcript?.split(/\r?\n/).some(line => line.trim() === stage.excerpt)
        && stage.reviewed !== undefined && (!stage.reviewed || !!stage.owner))));
});
const evidence = z.strictObject({
  start: z.iso.date(), end: z.iso.date(), intervention: z.iso.date().nullable(),
  indicator: source, value: z.number().finite().nullable(), unit: z.string().trim().min(1).max(50),
  quality: z.enum(["medido", "reconstruído", "incompleto"]),
  maturity: z.string().trim().max(1000), observation: z.string().trim().max(1000),
  record: z.string().trim().max(1000), gaps: z.string().trim().max(1000),
}).refine(input => input.start <= input.end && !!(input.maturity || input.observation || input.record)
  && (input.value !== null || input.quality === "incompleto")
  && (input.quality === "medido" || !!input.gaps));

const intervention = z.strictObject({ diagnosisId: z.uuid(), proposal: source.min(10), reference: source });
export const processCommand = z.discriminatedUnion("action", [
  intervention.extend({ action: z.literal("release"), revision }),
  z.strictObject({ action: z.literal("save"), revision, maps }),
  z.strictObject({ action: z.literal("diagnose"), revision, processId: source, evidence }),
]);
export const processSource = z.strictObject({ source });
export const processText = z.strictObject({ content: z.string().trim().min(1).max(60000) });
export const processWorkspace = z.strictObject({
  revision, maps, interventions: z.array(intervention),
  meetings: z.array(z.strictObject({ source, title: z.string(), startedAt: timestamp })),
  diagnoses: z.array(z.strictObject({ id: z.uuid(), version: z.int().positive(), recordedAt: timestamp,
    snapshot: processMapsSchema.element, evidence })),
});
export type ProcessWorkspaceData = z.infer<typeof processWorkspace>;
export type ProcessEvidence = z.infer<typeof evidence>;
export type ProcessCommand = z.infer<typeof processCommand>;

export function reviewInterview(text: string) {
  return interviewStages(text).map(stage => {
    const returns = stage.excerpt?.match(/(\d+) devoluç(?:ão|ões) por mês/i)?.[1];
    return { ...stage, owner: "", reviewed: false, returns: returns ? Number(returns) : undefined };
  });
}

export function reviewQuestions(map: ProcessMap) {
  const issues: string[] = [];
  for (const stage of map.stages) {
    if (!stage.owner || stage.reviewed === false) issues.push("Quem responde por “" + stage.name + "”? Confira a fala.");
    if (!stage.input || !stage.output) issues.push("Quais são a entrada e a entrega de “" + stage.name + "”?");
    if (!stage.currentMinutes || !stage.monthlyRuns || stage.returns === undefined)
      issues.push("Confirme tempo, volume e devoluções de “" + stage.name + "”.");
    if (map.stages.some(other => other.id !== stage.id && other.name.toLowerCase() === stage.name.toLowerCase() &&
      (other.currentMinutes !== stage.currentMinutes || other.monthlyRuns !== stage.monthlyRuns || other.owner !== stage.owner)))
      issues.push("Há relatos divergentes sobre “" + stage.name + "”. Compare os trechos antes de consolidar.");
  }
  return [...new Set(issues)];
}
