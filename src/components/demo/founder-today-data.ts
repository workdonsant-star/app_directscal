import { z } from "zod";
import type { Initiative } from "./today-data";

// Recorte ilustrativo de hoje.html. Os volumes do mês incluem entregas anteriores.
const score = z.tuple([z.int().nonnegative(), z.int().positive()]);
const monthlyGoals = z.strictObject({
  tests: score,
  creatives: score,
  pages: score,
});

export const founderDecisionId = "fundador-rota";
export const founderDecision = {
  row: founderDecisionId,
  createdAt: "2026-12-17T11:15:00-03:00",
  title: "Aprovar o limite de R$ 1.200 para o primeiro teste da Rota Leve?",
  sum: "O time propõe testar quatro criativos em 22 de dezembro.",
  source: "O time propõe testar quatro criativos em 22 de dezembro",
  effect: "O teste só começa depois da aprovação do limite.",
  ok: "Aprovar limite",
  done: "Limite de R$ 1.200 aprovado.",
};
const goalLabels = {
  tests: "Testes iniciados",
  creatives: "Criativos publicados",
  pages: "Páginas publicadas",
} as const;

type Commitment = Omit<Initiative, "offer"> & {
  facts: [string, string, string];
  event?: { time: string; text: string };
};

type Offer = {
  name: string;
  summary: [string, string];
  approvedSummary?: string;
  goals: z.infer<typeof monthlyGoals>;
  commitments: Commitment[];
};

export const founderOffers: Offer[] = [
  {
    name: "Horizonte Pro",
    summary: [
      "Recebi as narrações que faltavam às 9h40 e já reservei a edição com o Diego.",
      "Ele entrega os vídeos amanhã às 15h. O teste da Horizonte Pro passou do dia 18 para o dia 19.",
    ],
    goals: monthlyGoals.parse({ tests: [2, 3], creatives: [36, 42], pages: [2, 3] }),
    commitments: [
      {
        id: "leva3", title: "Leva 3 de criativos", status: "late",
        stages: ["Copy", "Edição", "Revisão", "No ar"], step: 1,
        note: "Em atraso · faltou a narração", due: "Amanhã, 15h",
        facts: [
          "Três dos seis vídeos ficaram sem narração. A entrega estava prevista para ontem.",
          "O Symbach cobrou o locutor, recebeu os áudios às 9h40 e reservou a edição com Diego.",
          "Diego entrega os vídeos amanhã às 15h. O teste passa de 18 para 19 de dezembro.",
        ],
        event: { time: "09:40", text: "O Symbach recebeu as narrações da Horizonte Pro e reservou a edição com Diego." },
      },
      {
        id: "pagina", title: "Página de vendas", status: "fim",
        stages: ["Copy", "Montagem", "Revisão", "No ar"], step: 4,
        note: "Publicada", due: "Hoje, 10h12",
        facts: [
          "A equipe publicou a página de vendas da Horizonte Pro às 10h12.",
          "A equipe conferiu o link de compra.",
          "A página está pronta para receber o tráfego do teste de 19 de dezembro.",
        ],
        event: { time: "10:12", text: "A equipe publicou a página de vendas da Horizonte Pro." },
      },
    ],
  },
  {
    name: "Atlas Essencial",
    summary: [
      "Os oito criativos da Atlas Essencial já estão no ar. Avisei a equipe de tráfego.",
      "Também encontrei as duas fontes que faltavam no roteiro e enviei para a Camila. A gravação da nova VSL continua marcada para o dia 19.",
    ],
    goals: monthlyGoals.parse({ tests: [4, 4], creatives: [64, 68], pages: [3, 3] }),
    commitments: [
      {
        id: "leva4", title: "Leva 4 de criativos", status: "fim",
        stages: ["Copy", "Edição", "Revisão", "No ar"], step: 4,
        note: "8 de 8 publicados", due: "Hoje, 11h42",
        facts: [
          "Dois criativos voltaram da revisão. A equipe corrigiu os dois nesta manhã.",
          "O Symbach reuniu os links e avisou a equipe de tráfego. Os oito criativos estão no ar.",
          "O teste termina em 20 de dezembro.",
        ],
        event: { time: "11:42", text: "Os oito criativos da Atlas Essencial entraram em teste." },
      },
      {
        id: "vsl", title: "Nova VSL", status: "run",
        stages: ["Roteiro", "Revisão", "Gravação", "Edição"], step: 1,
        note: "Camila confere duas fontes", due: "23 dez",
        facts: [
          "Duas afirmações do roteiro estavam sem referência.",
          "O Symbach localizou as fontes e enviou as duas para Camila.",
          "Camila valida as referências hoje. A gravação segue marcada para 19 de dezembro.",
        ],
      },
    ],
  },
  {
    name: "Rota Leve",
    summary: [
      "Já distribuí os quatro roteiros da Rota Leve. A equipe entrega amanhã.",
      "Para começar o teste no dia 22, preciso da sua aprovação para o limite de R$ 1.200.",
    ],
    approvedSummary: "Anotei o limite de R$ 1.200 que você aprovou. O teste continua previsto para o dia 22.",
    goals: monthlyGoals.parse({ tests: [2, 3], creatives: [42, 50], pages: [2, 2] }),
    commitments: [
      {
        id: founderDecisionId, title: "Primeiro teste", status: "run",
        stages: ["Copy", "Edição", "Revisão", "No ar"], step: 0,
        note: "4 roteiros em produção", due: "22 dez",
        facts: [
          "A equipe prepara quatro criativos para o primeiro teste da Rota Leve.",
          "O Symbach preparou os briefings e distribuiu os roteiros.",
          "A edição começa amanhã, depois da entrega dos roteiros. O teste depende da aprovação do limite em Sua vez.",
        ],
        event: { time: "08:35", text: "O Symbach distribuiu os quatro roteiros da Rota Leve." },
      },
    ],
  },
];

export const founderCommitments = founderOffers.flatMap(({ name, commitments }) =>
  commitments.map(item => ({ ...item, offer: name })),
);

export function founderOverview(offer: string, approved: boolean) {
  const selected = founderOffers.find(item => item.name === offer);
  const offers = selected ? [selected] : founderOffers;
  const commitments = selected ? founderCommitments.filter(row => row.offer === selected.name) : founderCommitments;
  const rows = commitments.map(row => {
    if (row.id !== founderDecisionId || !approved) return row;
    return {
      ...row,
      note: "4 roteiros em produção · limite aprovado",
      facts: [row.facts[0], row.facts[1], "Com o limite de R$ 1.200 aprovado na simulação, a equipe segue para a edição amanhã. O teste continua previsto para 22 de dezembro."],
    };
  });
  const scores = (Object.keys(goalLabels) as (keyof typeof goalLabels)[]).map(key => ({
    label: goalLabels[key],
    value: offers.reduce((sum, item) => sum + item.goals[key][0], 0),
    target: offers.reduce((sum, item) => sum + item.goals[key][1], 0),
  }));
  const events = rows.flatMap(row => row.event ? [row.event] : []).sort((a, b) => b.time.localeCompare(a.time));
  const summary = selected?.summary ?? [
    "Os oito criativos da Atlas Essencial já estão no ar.",
    "O teste da Horizonte Pro passou do dia 18 para o dia 19. Já recebi as narrações que faltavam. O Diego entrega os vídeos amanhã às 15h.",
  ];
  return {
    summary: approved && selected?.approvedSummary ? [summary[0], selected.approvedSummary] : summary,
    rows, scores, events,
  };
}
