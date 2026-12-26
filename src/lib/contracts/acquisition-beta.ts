import { z } from "zod";
import type { AcquisitionFormField } from "@/lib/contracts/admin";

const focus = z.enum(["Copy e Vídeo", "Revisão de criativos", "Rotinas de gestão", "Outro processo"]);
const availability = z.enum(["Manhã", "Tarde", "Combinar com a equipe"]);
export const betaQualification = z.object({ foco_beta: focus, periodo_preferido: availability });
export const betaFields: AcquisitionFormField[] = [
  { id: "foco_beta", label: "Qual fluxo pretende testar?", options: focus.options, order: 0,
    type: "select", required: true, placeholder: null },
  { id: "periodo_preferido", label: "Preferência para a conversa (Brasília)", options: availability.options,
    order: 1, type: "select", required: true, placeholder: null },
];

export function qualifyBeta(fields: AcquisitionFormField[]) {
  const base = fields.filter(field => !betaFields.some(extra => extra.id === field.id));
  return [...base, ...betaFields].map((field, order) => ({ ...field, order }));
}
