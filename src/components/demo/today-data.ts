// Cenário de 17 de dezembro do estudo em docs/prototipos/symbach-ui.
export type Initiative = {
  id: string;
  offer: string;
  title: string;
  status: "fim" | "run" | "late";
  step: number;
  stages: string[];
  note: string;
  due: string;
  dateAtRisk?: boolean;
  facts?: string[];
};
// Somente as ofertas sem cadastro em Ofertas têm uma etapa fixa no cenário.
export const scenarioPhases: Record<string, "Em produção" | "Em revisão" | "Concluída" | "Ajuste"> = {
  "Rota Leve": "Em produção",
  "Sono Fundo": "Em revisão",
  "Violão em Casa": "Em produção",
  "Casa em Ordem": "Em produção",
  "Corrida 5K": "Em revisão",
  "Inglês de Viagem": "Em revisão",
  "Horta Urbana": "Em produção",
  "Foco Total": "Em revisão",
  "Postura Livre": "Em produção",
  "Pão Artesanal": "Em revisão",
  "Aquarela Livre": "Em produção",
  "Memória Ativa": "Em produção",
  "Pet Calmo": "Em revisão",
  "Excel Prático": "Em produção",
  "Yoga Diária": "Em revisão",
  "Oratória Clara": "Em produção",
  "Mesa Posta": "Em revisão",
  "Viagem Barata": "Concluída",
  "Costura Fácil": "Em revisão",
  "Fotografia Móvel": "Concluída",
  "Renda no Bairro": "Ajuste",
};

export const initiatives: Initiative[] = [
  {
    id: "leva4",
    offer: "Atlas Essencial",
    title: "Leva 4 de criativos",
    status: "fim",
    step: 4,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Os oito criativos estão no ar.",
    due: "Hoje",
    facts: [
      "A leva foi concluída no dia combinado. Dois criativos voltaram da revisão e foram corrigidos na mesma manhã.",
      "O Symbach conferiu os nomes dos arquivos, reuniu os links e avisou o tráfego.",
      "O teste roda por três dias. O resultado aparece aqui em 20 de dezembro.",
    ],
  },
  {
    id: "leva3",
    offer: "Horizonte Pro",
    title: "Leva 3 de criativos",
    status: "late",
    step: 1,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Três vídeos sem narração. O áudio chegou hoje.",
    due: "Amanhã",
    facts: [
      "A leva venceu ontem. Três dos seis vídeos estavam sem a narração, que é gravada por um locutor externo.",
      "O Symbach cobrou o locutor, recebeu os áudios às 09:40 e encaixou a edição na agenda de Diego.",
      "Diego entrega os três vídeos amanhã, às 15:00. O teste começa um dia depois do previsto.",
    ],
  },
  {
    id: "vsl",
    offer: "Atlas Essencial",
    title: "VSL nova",
    status: "run",
    step: 0,
    stages: ["Roteiro", "Revisão", "Gravação", "Edição", "No ar"],
    note: "Camila confirma hoje a fonte de duas provas.",
    due: "23 dez",
    facts: [
      "Durante a revisão, o Symbach viu que duas provas do roteiro não tinham fonte e devolveu a tarefa para ajuste.",
      "O Symbach encontrou uma fonte para cada prova. Camila só precisa confirmar.",
      "A gravação continua marcada para 19 de dezembro.",
    ],
  },
  {
    id: "rota",
    offer: "Rota Leve",
    title: "Primeiro teste",
    status: "run",
    step: 0,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Roteiros em produção. Falta o teto de gasto.",
    due: "22 dez",
    facts: [
      "A oferta foi aprovada na segunda. Quatro criativos vão mostrar se ela merece uma leva completa.",
      "O Symbach montou os briefings a partir da pesquisa e distribuiu os roteiros.",
      "Os roteiros ficam prontos amanhã. O teste está marcado para 22 de dezembro.",
    ],
  },
  {
    id: "pagina",
    offer: "Horizonte Pro",
    title: "Nova página de vendas",
    status: "fim",
    step: 4,
    stages: ["Copy", "Página", "Teste", "Resultado"],
    note: "Conversão de 2,8%, antes 2,1%.",
    due: "Ontem",
    facts: [
      "A nova versão, com a prova no início, converteu 2,8%. A anterior converteu 2,1%.",
      "O Symbach acompanhou o teste até o volume combinado e avisou a equipe do resultado.",
      "A nova página já recebe todo o tráfego. O aprendizado foi salvo na Memória.",
    ],
  },
  {
    id: "m0",
    dateAtRisk: true,
    offer: "Sono Fundo",
    title: "Leva 7 de criativos",
    status: "late",
    step: 2,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "A revisão devolveu dois criativos por promessa sem prova.",
    due: "18 dez",
    facts: [
      "Dois criativos voltaram da revisão porque a promessa não tinha comprovação.",
      "A equipe concluiu os textos e os vídeos da leva.",
      "Anexar a comprovação ou revisar a promessa antes de reenviar as duas peças.",
    ],
  },
  {
    id: "m1",
    offer: "Violão em Casa",
    title: "VSL curta",
    status: "late",
    step: 2,
    stages: ["Roteiro", "Revisão", "Gravação", "Edição", "No ar"],
    note: "O apresentador remarcou a gravação para sexta.",
    due: "20 dez",
    facts: [
      "O apresentador remarcou a gravação para sexta, 18 de dezembro.",
      "O roteiro passou pela revisão em 12 de dezembro.",
      "A edição está prevista para o dia 19 e a publicação para o dia 20.",
    ],
  },
  {
    id: "m2",
    offer: "Casa em Ordem",
    title: "Leva 5 de criativos",
    status: "run",
    step: 3,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Cinco criativos aprovados. Sobem às 18:00.",
    due: "Hoje",
  },
  {
    id: "m3",
    offer: "Corrida 5K",
    title: "Leva 2 de criativos",
    status: "run",
    step: 1,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Quatro de seis vídeos editados.",
    due: "18 dez",
  },
  {
    id: "m4",
    offer: "Inglês de Viagem",
    title: "Página de captura",
    status: "run",
    step: 2,
    stages: ["Copy", "Página", "Teste", "Resultado"],
    note: "Em teste, com 62% do volume combinado.",
    due: "18 dez",
  },
  {
    id: "m5",
    offer: "Horta Urbana",
    title: "Leva 1 de criativos",
    status: "run",
    step: 2,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Seis criativos em revisão com Diego.",
    due: "18 dez",
  },
  {
    id: "m6",
    offer: "Foco Total",
    title: "VSL nova",
    status: "run",
    step: 3,
    stages: ["Roteiro", "Revisão", "Gravação", "Edição", "No ar"],
    note: "Primeiro corte pronto.",
    due: "19 dez",
  },
  {
    id: "m7",
    offer: "Postura Livre",
    title: "Leva 3 de criativos",
    status: "run",
    step: 1,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Dois de cinco vídeos editados.",
    due: "19 dez",
  },
  {
    id: "m8",
    offer: "Pão Artesanal",
    title: "Página de vendas",
    status: "run",
    step: 1,
    stages: ["Copy", "Página", "Teste", "Resultado"],
    note: "Página em montagem.",
    due: "21 dez",
  },
  {
    id: "m9",
    offer: "Aquarela Livre",
    title: "Leva 2 de criativos",
    status: "run",
    step: 0,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Três de seis roteiros escritos.",
    due: "21 dez",
  },
  {
    id: "m10",
    offer: "Memória Ativa",
    title: "Leva 6 de criativos",
    status: "run",
    step: 0,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Briefing aprovado. Roteiros começam hoje.",
    due: "22 dez",
  },
  {
    id: "m11",
    offer: "Pet Calmo",
    title: "VSL nova",
    status: "run",
    step: 1,
    stages: ["Roteiro", "Revisão", "Gravação", "Edição", "No ar"],
    note: "Roteiro em revisão.",
    due: "23 dez",
  },
  {
    id: "m12",
    offer: "Excel Prático",
    title: "Leva 4 de criativos",
    status: "run",
    step: 0,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Um de quatro roteiros escrito.",
    due: "23 dez",
  },
  {
    id: "m13",
    offer: "Yoga Diária",
    title: "Página de captura",
    status: "run",
    step: 0,
    stages: ["Copy", "Página", "Teste", "Resultado"],
    note: "Copy em produção.",
    due: "23 dez",
  },
  {
    id: "m14",
    offer: "Oratória Clara",
    title: "Primeiro teste",
    status: "run",
    step: 0,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Pesquisa reunida. Briefing sai amanhã.",
    due: "23 dez",
  },
  {
    id: "m15",
    offer: "Mesa Posta",
    title: "Leva 3 de criativos",
    status: "fim",
    step: 4,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Os seis criativos estão no ar.",
    due: "Hoje",
  },
  {
    id: "m16",
    offer: "Viagem Barata",
    title: "Página de vendas",
    status: "fim",
    step: 4,
    stages: ["Copy", "Página", "Teste", "Resultado"],
    note: "A versão atual venceu e foi mantida.",
    due: "Ontem",
  },
  {
    id: "m17",
    offer: "Costura Fácil",
    title: "VSL curta",
    status: "fim",
    step: 5,
    stages: ["Roteiro", "Revisão", "Gravação", "Edição", "No ar"],
    note: "No ar desde ontem, às 16:00.",
    due: "Ontem",
  },
  {
    id: "m18",
    offer: "Fotografia Móvel",
    title: "Leva 2 de criativos",
    status: "fim",
    step: 4,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Um de cinco criativos foi validado.",
    due: "15 dez",
  },
  {
    id: "m19",
    offer: "Renda no Bairro",
    title: "Leva 1 de criativos",
    status: "fim",
    step: 4,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Teste encerrado sem criativo validado.",
    due: "15 dez",
  },
  {
    id: "m20",
    offer: "Atlas Essencial",
    title: "Leva 3 de criativos",
    status: "fim",
    step: 4,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Um de seis criativos foi validado.",
    due: "9 dez",
  },
  {
    id: "m21",
    offer: "Horizonte Pro",
    title: "Leva 2 de criativos",
    status: "fim",
    step: 4,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Dois de seis criativos foram validados.",
    due: "9 dez",
  },
  {
    id: "m22",
    offer: "Sono Fundo",
    title: "Leva 6 de criativos",
    status: "fim",
    step: 4,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Um de três criativos foi validado.",
    due: "9 dez",
  },
  {
    id: "m23",
    offer: "Corrida 5K",
    title: "Leva 1 de criativos",
    status: "fim",
    step: 4,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Um de cinco criativos foi validado.",
    due: "9 dez",
  },
  {
    id: "m24",
    offer: "Postura Livre",
    title: "Leva 2 de criativos",
    status: "fim",
    step: 4,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Teste encerrado sem criativo validado.",
    due: "9 dez",
  },
  {
    id: "m25",
    offer: "Inglês de Viagem",
    title: "Página de vendas",
    status: "fim",
    step: 4,
    stages: ["Copy", "Página", "Teste", "Resultado"],
    note: "A nova versão venceu o teste.",
    due: "9 dez",
  },
  {
    id: "m26",
    offer: "Pão Artesanal",
    title: "Página de captura",
    status: "fim",
    step: 4,
    stages: ["Copy", "Página", "Teste", "Resultado"],
    note: "A versão atual foi mantida.",
    due: "9 dez",
  },
  {
    id: "m27",
    offer: "Yoga Diária",
    title: "Página de vendas",
    status: "fim",
    step: 4,
    stages: ["Copy", "Página", "Teste", "Resultado"],
    note: "A nova versão venceu o teste.",
    due: "9 dez",
  },
  {
    id: "m28",
    offer: "Foco Total",
    title: "VSL curta",
    status: "fim",
    step: 5,
    stages: ["Roteiro", "Revisão", "Gravação", "Edição", "No ar"],
    note: "No ar desde 9 de dezembro.",
    due: "9 dez",
  },
  {
    id: "m29",
    offer: "Pet Calmo",
    title: "VSL curta",
    status: "fim",
    step: 5,
    stages: ["Roteiro", "Revisão", "Gravação", "Edição", "No ar"],
    note: "No ar desde 9 de dezembro.",
    due: "9 dez",
  },
  {
    id: "m30",
    offer: "Atlas Essencial",
    title: "Leva 5 de criativos",
    status: "run",
    step: 0,
    stages: ["Copy", "Vídeo", "Revisão", "No ar"],
    note: "Hooks em produção.",
    due: "22 dez",
  },
  {
    id: "m31",
    offer: "Horizonte Pro",
    title: "Advertorial",
    status: "run",
    step: 0,
    stages: ["Copy", "Página", "Teste", "Resultado"],
    note: "Briefing em revisão.",
    due: "23 dez",
  },
];
export const production: Record<string, number[][]> = {
  "Atlas Essencial": [
    [14, 20],
    [0, 0],
    [0, 1],
  ],
  "Horizonte Pro": [
    [6, 12],
    [1, 2],
    [0, 0],
  ],
  "Rota Leve": [
    [0, 4],
    [0, 0],
    [0, 0],
  ],
  "Sono Fundo": [
    [3, 7],
    [0, 0],
    [0, 0],
  ],
  "Violão em Casa": [
    [0, 0],
    [0, 0],
    [0, 1],
  ],
  "Casa em Ordem": [
    [0, 5],
    [0, 0],
    [0, 0],
  ],
  "Corrida 5K": [
    [5, 11],
    [0, 0],
    [0, 0],
  ],
  "Inglês de Viagem": [
    [0, 0],
    [1, 2],
    [0, 0],
  ],
  "Horta Urbana": [
    [0, 6],
    [0, 0],
    [0, 0],
  ],
  "Foco Total": [
    [0, 0],
    [0, 0],
    [1, 2],
  ],
  "Postura Livre": [
    [4, 9],
    [0, 0],
    [0, 0],
  ],
  "Pão Artesanal": [
    [0, 0],
    [1, 2],
    [0, 0],
  ],
  "Aquarela Livre": [
    [0, 6],
    [0, 0],
    [0, 0],
  ],
  "Memória Ativa": [
    [0, 4],
    [0, 0],
    [0, 0],
  ],
  "Pet Calmo": [
    [0, 0],
    [0, 0],
    [1, 2],
  ],
  "Excel Prático": [
    [0, 4],
    [0, 0],
    [0, 0],
  ],
  "Yoga Diária": [
    [0, 0],
    [1, 2],
    [0, 0],
  ],
  "Oratória Clara": [
    [0, 4],
    [0, 0],
    [0, 0],
  ],
  "Mesa Posta": [
    [6, 6],
    [0, 0],
    [0, 0],
  ],
  "Viagem Barata": [
    [0, 0],
    [1, 1],
    [0, 0],
  ],
  "Costura Fácil": [
    [0, 0],
    [0, 0],
    [1, 1],
  ],
  "Fotografia Móvel": [
    [5, 5],
    [0, 0],
    [0, 0],
  ],
  "Renda no Bairro": [
    [4, 4],
    [0, 0],
    [0, 0],
  ],
};
export const managerQueue = [
  {
    row: "m2",
    createdAt: "2026-12-17T13:40:00-03:00",
    title: "Liberar R$ 3.000 para a Leva 5 subir hoje?",
    sum: "Os cinco criativos já passaram pela revisão.",
    source: "A Leva 4 usou R$ 3.000 e validou um criativo",
    effect: "Se aprovar, a leva sobe às 18h. O Symbach avisa quando o gasto atingir 80% do limite.",
    ok: "Liberar",
    done: "Gasto da Leva 5 liberado",
  },
  {
    row: "rota",
    createdAt: "2026-12-17T11:15:00-03:00",
    title: "Qual o teto do primeiro teste da Rota Leve?",
    sum: "O teste começa em 22 de dezembro com quatro criativos.",
    source: "Primeiros testes de Atlas Essencial e Horizonte Pro: média de R$ 4.500",
    effect:
      "O Symbach registra o teto na iniciativa e avisa quando o gasto atingir 80% do limite.",
    ok: "Aprovar R$ 4.500",
    done: "Teto definido",
  },
];

type Priority = { row: string; title: string; reason: string; material: string; minutes: number; late?: boolean };
export const priorities: Record<string, Priority[]> = {
  "demo-camila": [
    {
      row: "m9",
      title: "Ajustar dois hooks",
      reason: "Venceu ontem. Diego precisa dos hooks para fechar a leva.",
      material:
        "Sugestões do Symbach para substituir as promessas sem prova — “Três erros que deixam a aquarela sem vida” e “Sua primeira aquarela em uma tarde”.",
      minutes: 50,
      late: true,
    },
    {
      row: "vsl",
      title: "Incluir as fontes da VSL",
      reason: "A gravação depende das duas referências.",
      material:
        "Três gastos esquecidos por família — Pesquisa com clientes, novembro, p. 4. Menos de dez minutos por semana — Teste de uso, 12 dez.",
      minutes: 40,
    },
    {
      row: "m30",
      title: "Escrever cinco hooks",
      reason: "A primeira versão vence hoje.",
      material: "Briefing de Atlas Essencial — explorar gastos esquecidos e a rotina de fechamento do mês.",
      minutes: 90,
    },
  ],
  "demo-diego": [
    {
      row: "leva3",
      title: "Finalizar três vídeos",
      reason: "A narração chegou depois do prazo.",
      material:
        "O Symbach reuniu os três áudios recebidos às 09:40. Conferir a sincronização e as legendas antes da revisão.",
      minutes: 80,
      late: true,
    },
    {
      row: "m5",
      title: "Revisar seis criativos",
      reason: "Tráfego espera a revisão.",
      material: "Conferir provas, nomes de arquivos e legendas da primeira leva.",
      minutes: 45,
    },
  ],
  "demo-rafael": [
    {
      row: "rota",
      title: "Preparar quatro roteiros",
      reason: "A edição começa amanhã.",
      material:
        "O Symbach separou quatro ângulos da pesquisa — peso extra, meio do caminho, só o essencial e sem pressa.",
      minutes: 90,
    },
    {
      row: "m10",
      title: "Revisar o briefing",
      reason: "O briefing vence hoje.",
      material: "Conferir o público e as referências para a sexta leva de criativos.",
      minutes: 25,
    },
  ],
};
export const teamQueue: Record<string, typeof managerQueue> = {
  "demo-camila": [
    {
      row: "m30",
      createdAt: "2026-12-17T10:20:00-03:00",
      title: "Usar gastos esquecidos como ângulo?",
      sum: "Diego precisa do ângulo para preparar a edição.",
      source: "Briefing de Atlas Essencial, leva 5",
      effect: "O ângulo entra no roteiro dos cinco hooks.",
      ok: "Usar este ângulo",
      done: "Ângulo confirmado",
    },
  ],
  "demo-diego": [
    {
      row: "leva3",
      createdAt: "2026-12-17T09:46:00-03:00",
      title: "Reservar a manhã para a edição?",
      sum: "A narração já está disponível.",
      source: "Agenda de edição de Horizonte Pro",
      effect: "A conferência passa para sexta.",
      ok: "Reservar",
      done: "Horário reservado",
    },
  ],
  "demo-rafael": [
    {
      row: "m10",
      createdAt: "2026-12-17T09:10:00-03:00",
      title: "Usar a pesquisa de novembro?",
      sum: "A pesquisa mais recente já foi revisada.",
      source: "Memória de dezembro",
      effect: "A pesquisa substitui a de outubro no briefing.",
      ok: "Confirmar",
      done: "Pesquisa confirmada",
    },
  ],
};
// O cenário de 17 de dezembro usa prazos relativos e datas do mesmo mês.
export function deliveryDay({ due }: Initiative) {
  const [day] = due.split(",");
  if (day === "Hoje") return 17;
  if (day === "Amanhã") return 18;
  if (day === "Ontem") return 16;
  return Number.parseInt(due, 10);
}

export function todaySummary(rows: Initiative[]) {
  const finished = rows.filter((r) => r.status === "fim").length;
  const late = rows.filter((r) => r.status === "late").length;
  const running = rows.length - finished - late;
  const due = finished + late + rows.filter((r) => r.status === "run" && r.due === "Hoje").length;
  return { finished, late, running, due };
}

export function todayScenario(person: string | undefined, sent: string[], answers: Record<string, string>, ownerQueue = managerQueue) {
  const tasks = person ? (priorities[person] ?? []) : [];
  const queue = person ? (teamQueue[person] ?? []) : ownerQueue;
  const pending = queue.filter((q) => !answers[q.row]);
  const rows = initiatives
    .filter(
      (r) =>
        !person ||
        tasks.some((t) => t.row === r.id) ||
        (person === "demo-camila" && ["m4", "m13", "m31", "m11"].includes(r.id)),
    )
    .map((r) => {
      const delivered = sent.includes(r.id);
      const answer = answers[r.id];
      const note = delivered
        ? r.id === "vsl"
          ? "Camila incluiu as fontes. Diego recebeu o roteiro."
          : "Material entregue para a próxima etapa."
        : r.note;
      return {
        ...r,
        step: r.step + Number(delivered),
        status: delivered ? ("run" as const) : r.status,
        note: answer ? answer + (delivered ? ". " + note : ".") : note,
        facts: delivered || answer ? undefined : r.facts,
      };
    });
  return { tasks, queue, pending, rows };
}
