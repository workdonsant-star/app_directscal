import { expect, it } from "vitest";
import { betaQualification, qualifyBeta } from "@/lib/contracts/acquisition-beta";

it("mantém os campos da campanha em ordem e acrescenta a qualificação uma vez", () => {
  const field = { id: "nome", label: "Nome", options: null, required: true, order: 100, type: "text" as const, placeholder: null };
  const fields = qualifyBeta([field]);
  expect(qualifyBeta(fields)).toEqual(fields);
  expect(fields.map(f => f.id)).toEqual(["nome", "foco_beta", "periodo_preferido"]);
  expect(fields.map(f => f.order)).toEqual([0, 1, 2]);
  expect(field.order).toBe(100);
});

it("exige as duas respostas e não aceita uma reserva arbitrária", () => {
  const qualification = { foco_beta: "Copy e Vídeo", periodo_preferido: "Tarde" };
  expect(betaQualification.parse(qualification)).toEqual(qualification);
  expect(betaQualification.safeParse({ ...qualification, periodo_preferido: "Confirmado" }).success).toBe(false);
  expect(betaQualification.safeParse({ ...qualification, foco_beta: "" }).success).toBe(false);
});
