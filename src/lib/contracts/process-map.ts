import { z } from "zod";

const name = z.string().trim().min(1).max(120);
const answer = z.boolean().nullable();
const stageSchema = z.object({
  id: z.string().min(1),
  name,
  owner: z.string().trim().max(100),
  input: z.string().trim().max(240),
  output: z.string().trim().max(240),
  reviewed: z.boolean().optional(),
  returns: z.int().min(0).max(1000000).optional(),
  proposal: z.string().trim().max(240).optional(),
  excerpt: z.string().max(6000).optional(),
  monthlyRuns: z.number().int().positive().max(1000000).optional(),
  currentMinutes: z.number().int().positive().max(100000).optional(),
  projectedMinutes: z.number().int().nonnegative().max(100000).optional(),
  allowed: answer,
  digital: answer,
  repeatable: answer,
  verifiable: answer,
  review: answer,
});

function uniqueIds(items: { id: string }[]) {
  return new Set(items.map((item) => item.id)).size === items.length;
}

export const processMapsSchema = z
  .array(
    z.object({
      id: z.string().min(1),
      name,
      description: z.string().trim().max(400).optional(),
      meeting: z.string().min(1).max(500).optional(),
      sector: name.optional(),
      transcript: z.string().trim().min(1).max(60000).optional(),
      stages: z.array(stageSchema).min(1).refine(uniqueIds),
    }),
  )
  .refine(uniqueIds);

export type ProcessMap = z.infer<typeof processMapsSchema>[number];
export type ProcessStage = ProcessMap["stages"][number];

export function newStage(name = ""): ProcessStage {
  return {
    id: crypto.randomUUID(),
    name,
    owner: "",
    input: "",
    output: "",
    allowed: null,
    digital: null,
    repeatable: null,
    verifiable: null,
    review: null,
  };
}

export function assessStage(stage: ProcessStage) {
  if (stage.reviewed === false) return { label: "A avaliar", reason: "Confira a fala, o responsável e os dados antes de concluir a revisão." };
  if (stage.allowed === false)
    return { label: "Execução humana", reason: "O uso de IA não foi autorizado para estes dados." };
  if (stage.digital === false)
    return { label: "Execução humana", reason: "A execução exige uma ação presencial ou física." };
  if ([stage.allowed, stage.digital, stage.repeatable, stage.verifiable, stage.review].includes(null))
    return { label: "A avaliar", reason: "Responda às perguntas da etapa para receber uma recomendação." };
  if (stage.review)
    return {
      label: "IA com revisão",
      reason: "A IA pode preparar o trabalho. Uma pessoa precisa aprovar a entrega.",
    };
  if (!stage.verifiable)
    return {
      label: "IA com revisão",
      reason: "Uma pessoa precisa conferir o resultado sem uma validação automática.",
    };
  if (!stage.repeatable)
    return { label: "IA com revisão", reason: "O trabalho varia a cada caso e exige julgamento humano." };
  return {
    label: "Automatizável com IA",
    reason: "A tarefa se repete e o resultado pode ser verificado automaticamente.",
  };
}

export function processImpact(stages: ProcessStage[]) {
  const rows = stages.map(stage => {
    const assessment = assessStage(stage);
    const { monthlyRuns, currentMinutes } = stage;
    const projected = assessment.label === "Execução humana" ? currentMinutes
      : assessment.label === "A avaliar" ? undefined : stage.projectedMinutes;
    const current = monthlyRuns && currentMinutes ? monthlyRuns * currentMinutes : null;
    const saved = current !== null && monthlyRuns && projected !== undefined
      ? current - monthlyRuns * projected : null;
    return { stage, ...assessment, current, projected, saved };
  });
  const measured = rows.filter(row => row.saved !== null);
  const saved = measured.reduce((sum, row) => sum + (row.saved ?? 0), 0);
  const current = measured.reduce((sum, row) => sum + (row.current ?? 0), 0);
  return { rows, saved, current, count: measured.length, partial: measured.length !== rows.length };
}

// Protótipo local. Só interpreta declarações explícitas no formato da entrevista guiada.
export function interviewStages(transcript: string): ProcessStage[] {
  return transcript.split(/\r?\n/).flatMap((line, index) => {
    const excerpt = line.trim();
    if (!excerpt || /^(entrevistador[a]?|pergunta)\s*:/i.test(excerpt) || excerpt.endsWith("?")) return [];
    const [, owner, speech] = excerpt.match(/^([^:]{1,100}):\s*(.+)$/) ?? ["", "", excerpt];
    const parts = speech.split(/[.!?]\s*/).map(part => part.trim());
    const title = parts[0].replace(/^minha etapa é /i, "").slice(0, 120).trim();
    if (!title) return [];
    const statements = parts.map(part => part.toLowerCase());
    const answerFor = (yes: string, no: string) =>
      statements.includes(no) ? false : statements.includes(yes) ? true : null;
    const numberFor = (pattern: RegExp) => {
      const value = statements.map(part => part.match(pattern)?.[1]).find(Boolean);
      return value === undefined ? undefined : Number(value);
    };
    return [{
      id: "line-" + index,
      name: title[0].toUpperCase() + title.slice(1),
      owner: owner.trim(), excerpt,
      proposal: parts.find(part => /^proponho /i.test(part))?.slice(9),
      input: parts.find(part => /^recebo /i.test(part))?.slice(7) ?? "",
      output: parts.find(part => /^entrego /i.test(part))?.slice(8) ?? "",
      monthlyRuns: numberFor(/^faço (\d+) vezes por mês$/),
      currentMinutes: numberFor(/^hoje levo (\d+) minutos?$/),
      projectedMinutes: numberFor(/^com ia estimo (\d+) minutos?$/),
      allowed: answerFor("posso usar ia", "não posso usar ia"),
      digital: answerFor("é tudo digital", "exige presença física"),
      repeatable: answerFor("sigo um padrão", "varia a cada entrega"),
      verifiable: answerFor("a validação é automática", "a validação é manual"),
      review: statements.includes("exige aprovação") ? true : statements.includes("dispensa aprovação") ? false : null,
    }];
  });
}
