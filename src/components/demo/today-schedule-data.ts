import { production } from "./today-data";

export const monthCapacity = 104;

export const week = [
  [17, "Hoje"], [18, "Sexta"], [19, "Sábado"], [20, "Domingo"], [21, "Segunda"], [22, "Terça"], [23, "Quarta"],
] as const;

// Soma o excedente por tipo: 17 criativos, uma página e uma VSL.
export const postponement = [
  { row: "m30", offer: "Atlas Essencial", work: "Leva 5", amount: 6, unit: "criativos", reason: "O resultado da Leva 4 sai em 20 de dezembro." },
  { row: "m10", offer: "Memória Ativa", work: "Leva 6", amount: 4, unit: "criativos", reason: "Os roteiros ainda não começaram." },
  { row: "m14", offer: "Oratória Clara", work: "Primeiro teste", amount: 4, unit: "criativos", reason: "O briefing ainda não saiu." },
  { row: "m12", offer: "Excel Prático", work: "Leva 4", amount: 3, unit: "criativos", reason: "Só um dos quatro roteiros está escrito." },
  { row: "m13", offer: "Yoga Diária", work: "Página de captura", amount: 1, unit: "página", reason: "A copy ainda está em produção." },
  { row: "m11", offer: "Pet Calmo", work: "VSL nova", amount: 1, unit: "VSL", reason: "O roteiro ainda está em revisão." },
];

export function monthProduction(adjusted = false): Record<string, number[][]> {
  if (!adjusted) return production;
  const units = ["criativos", "página", "VSL"];
  return Object.fromEntries(Object.entries(production).map(([offer, values]) => [offer, values.map(([made, plan], i) => {
    const moved = postponement.find((item) => item.offer === offer && item.unit === units[i])?.amount ?? 0;
    return [made, plan - moved];
  })]));
}

export function monthTotals(adjusted = false) {
  return Object.values(monthProduction(adjusted)).flat().reduce(
    (total, [made, plan]) => ({ made: total.made + made, plan: total.plan + plan }),
    { made: 0, plan: 0 },
  );
}
