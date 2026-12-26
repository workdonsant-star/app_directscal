import { averageAdherence, rollupHealth, type AdherenceActionPoint, type AdherenceHealth } from "@/lib/data/action-points-adherence-example";

/**
 * Rotinas fictícias vinculadas às ofertas da demo de Operações DR. Usam o mesmo formato e o mesmo cálculo de
 * Rotinas (execução relatada sobre ocorrências elegíveis). Relato não é verificação: validado é o que a revisão
 * confirmou. Não representam conversas reais do Slack.
 */
export type DemoDrOfferRoutine = AdherenceActionPoint & { offerId: string; owner: string };

const routine = (entry: Omit<DemoDrOfferRoutine, "checkIns" | "trend"> & Partial<Pick<DemoDrOfferRoutine, "trend">>): DemoDrOfferRoutine =>
  ({ trend: "estavel", checkIns: [], ...entry });

export const demoDrOfferRoutines: DemoDrOfferRoutine[] = [
  routine({
    id: "atlas-daily", offerId: "atlas", owner: "Diego Martins", name: "Daily de criativos", frequency: "Diária, de segunda a sexta",
    mode: "periodica", health: "consistente", trend: "subindo", lastCheckIn: "há 3 h", actualCounts: { eligible: 20, reported: 18, validated: 15 },
  }),
  routine({
    id: "atlas-metricas", offerId: "atlas", owner: "Rafael Nunes", name: "Revisão semanal de métricas do Tráfego", frequency: "Semanal",
    mode: "periodica", health: "atencao", lastCheckIn: "há 2 dias", actualCounts: { eligible: 4, reported: 3, validated: 2 },
  }),
  routine({
    id: "atlas-vsl", offerId: "atlas", owner: "Camila Rocha", name: "Checklist de entrega de VSL", frequency: "Por entrega",
    mode: "evento", health: "consistente", lastCheckIn: "ontem", actualCounts: { eligible: 3, reported: 3, validated: 3 },
  }),
  routine({
    id: "atlas-angulos", offerId: "atlas", owner: "Camila Rocha", name: "Validação de ângulos com o produtor", frequency: "Quinzenal",
    mode: "periodica", health: "risco", trend: "caindo", lastCheckIn: "há 9 dias", actualCounts: { eligible: 2, reported: 1, validated: 0 },
  }),
  routine({
    id: "horizonte-daily", offerId: "horizonte", owner: "Diego Martins", name: "Daily de criativos", frequency: "Diária, de segunda a sexta",
    mode: "periodica", health: "consistente", lastCheckIn: "há 5 h", actualCounts: { eligible: 20, reported: 17, validated: 14 },
  }),
  routine({
    id: "horizonte-prova", offerId: "horizonte", owner: "Camila Rocha", name: "Revisão de prova social", frequency: "Semanal",
    mode: "periodica", health: "atencao", lastCheckIn: "há 3 dias", actualCounts: { eligible: 4, reported: 3, validated: 2 },
  }),
  routine({
    id: "horizonte-webinar", offerId: "horizonte", owner: "Rafael Nunes", name: "Ensaio do webinar", frequency: "Semanal",
    mode: "periodica", health: "aguardando", lastCheckIn: "há 6 dias",
  }),
];

export type DemoDrOfferRoutineSummary = {
  routines: DemoDrOfferRoutine[];
  /** Ocorrências relatadas ÷ elegíveis, em %; nulo sem base. */
  reported: number | null;
  /** Ocorrências validadas na revisão ÷ elegíveis, em %; nulo sem base. */
  validated: number | null;
  /** Rotinas em Atenção ou Em risco. */
  needsAttention: number;
  /** Por responsável: quantas rotinas, execução relatada (%) e a situação consolidada (a pior entre elas). */
  byOwner: Record<string, { count: number; reported: number | null; health: AdherenceHealth }>;
};

export function buildDemoDrOfferRoutineSummary(offerId: string): DemoDrOfferRoutineSummary {
  const routines = demoDrOfferRoutines.filter((entry) => entry.offerId === offerId);
  const counts = routines.reduce((sum, { actualCounts }) => ({
    eligible: sum.eligible + (actualCounts?.eligible ?? 0),
    validated: sum.validated + (actualCounts?.validated ?? 0),
  }), { eligible: 0, validated: 0 });
  return {
    routines,
    reported: averageAdherence(routines),
    validated: counts.eligible ? Math.round((100 * counts.validated) / counts.eligible) : null,
    needsAttention: routines.filter(({ health }) => health === "atencao" || health === "risco").length,
    byOwner: Object.fromEntries([...new Set(routines.map(({ owner }) => owner))].map((owner) => {
      const own = routines.filter((entry) => entry.owner === owner);
      return [owner, { count: own.length, reported: averageAdherence(own), health: rollupHealth(own) }];
    })),
  };
}
