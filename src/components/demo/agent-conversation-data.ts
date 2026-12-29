import { demoExchange, type DemoExchange, type DemoSpecialist } from "@/lib/contracts/local-agents";
import { answerDemoQuestion, demoAssets, demoBoard, normalizeDemoText } from "@/lib/data/demo/demo-data";
import type { DemoState } from "@/lib/data/demo/demo-state";
import { demoHref } from "@/lib/data/demo/demo-routes";
import { getManagementAssetCitationHref } from "@/lib/data/management-asset-routes";
import { blockToPlainText } from "@/lib/data/rich-text";
import { todaySummary, type Initiative } from "./today-data";

export { specialistNames } from "@/lib/data/demo/demo-specialists";

export const suggestedQuestions = {
  projetos: "Como está a Leva 3 da Horizonte Pro?",
  operacoes: "Como foi a daily de hoje?",
  processos: "Como registrar as decisões e os próximos passos da reunião?",
} satisfies Record<DemoSpecialist, string>;

const routines = demoBoard.categories.flatMap(category => category.actionPoints);
const daily = routines.find(item => item.id === "ap-001")!;

type Reference = { label: string; href: string };
export type ConversationEvent = {
  id: string;
  when: string;
  person?: string;
  text: string;
  action?: Reference;
};

function initiativeLink(row: Initiative) {
  return { label: row.offer + " · " + row.title, href: "/demo?iniciativa=" + encodeURIComponent(row.id) };
}

const routinesLink = { label: "Rotinas", href: "/demo/action-points" };
const meetingSection = "Registro e acompanhamento";

function meetingInstructions(assets: typeof demoAssets) {
  const asset = assets.find(item => item.id === demoBoard.categories[0].id);
  if (!asset) return;
  const blocks = asset.content.content;
  const heading = blocks.findIndex(block => block.type === "heading" && blockToPlainText(block).trim() === meetingSection);
  const paragraph = blocks[heading + 1];
  if (heading < 0 || paragraph?.type !== "paragraph") return;
  const reply = blockToPlainText(paragraph).trim().slice(0, 1800);
  if (reply) return { reply, asset: asset.id, section: meetingSection };
}

function publishedSource(assets: typeof demoAssets, id?: string, section?: string) {
  const asset = assets.find(item => item.id === id);
  if (!asset) return;
  return {
    label: asset.title,
    href: demoHref(getManagementAssetCitationHref(asset.type, asset.id, asset.title, section ?? asset.title)),
  };
}

// Exemplos da apresentação. As mensagens novas são guardadas separadamente.
export function initialEvents(agent: DemoSpecialist, rows: Initiative[], assets: typeof demoAssets): ConversationEvent[] {
  if (agent === "operacoes") {
    return [
      ...daily.checkIns.slice(0, 2).map((event, index) => ({
        id: "daily-" + index, when: event.when, text: event.message,
        person: event.fromLeader ? event.author : undefined,
      })),
      { id: "daily", when: daily.lastCheckIn, text: "Registrei o relato da liderança na rotina da equipe.", action: routinesLink },
    ];
  }
  if (agent === "processos") {
    const instructions = meetingInstructions(assets);
    const source = instructions && publishedSource(assets, instructions.asset, instructions.section);
    if (!source) return [];
    return [
      { id: "registro", when: "17 dez · 10:28", person: "Camila Rocha", text: "O que precisamos registrar no fim da reunião?" },
      { id: "orientacao", when: "17 dez · 10:30", text: "Anote a data, os participantes, a decisão, o responsável e o próximo passo." },
      { id: "fonte", when: "17 dez · 10:30", text: "Indiquei a seção “Registro e acompanhamento” para a Camila.", action: source },
    ];
  }
  const videos = rows.find(row => row.id === "leva3");
  const vsl = rows.find(row => row.id === "vsl");
  if (!videos || !vsl) return [];
  return [
    { id: "audio", when: "17 dez · 09:40", text: "Diego, os três áudios chegaram. Quando você consegue entregar os vídeos da Horizonte Pro?" },
    { id: "previsao", when: "17 dez · 09:45", person: "Diego Martins", text: "Consigo terminar a edição amanhã, até as 15h." },
    { id: "agenda", when: "17 dez · 09:46", text: "Reservei a manhã de amanhã para a edição dos três vídeos.", action: initiativeLink(videos) },
    { id: "provas", when: "17 dez · 11:40", text: "Encontrei duas fontes para as provas do roteiro e enviei para a Camila conferir.", action: initiativeLink(vsl) },
  ];
}

type Reply = Omit<DemoExchange, "id" | "at" | "question">;

function answer(agent: DemoSpecialist, question: string, rows: Initiative[], state: DemoState): Reply {
  const query = normalizeDemoText(question);
  if (/\b(envie|agende|mande|publique|aprove|exclua|altere|cancele|mude)\b/.test(query)) {
    return { reply: "Nesta demo posso consultar exemplos e explicar o que aconteceu. Nenhuma alteração foi feita ou mensagem enviada à equipe." };
  }
  if (agent === "processos") {
    const assets = state.assets ?? demoAssets;
    if (/registr|anot/.test(query) && /reuniao|daily/.test(query)) {
      const instructions = meetingInstructions(assets);
      if (instructions) return instructions;
    }
    const result = answerDemoQuestion(question, assets);
    return { reply: result.text, asset: result.assetId ?? undefined, section: result.section };
  }
  if (agent === "operacoes") {
    if (/daily|diaria/.test(query)) {
      const report = daily.checkIns.find(event => event.fromLeader);
      if (report) return { overview: "rotinas", reply: report.author + " relatou na daily de hoje “" + report.message + "”" };
    }
    if (/rotina|lideranca/.test(query)) {
      const leaders = new Set(demoBoard.categories.flatMap(category => category.leader ? [category.leader.name] : []));
      return { overview: "rotinas", reply: `Há ${routines.length} rotinas de ${leaders.size} lideranças no acompanhamento. Em Rotinas você pode conferir os relatos de cada liderança.` };
    }
    const summary = todaySummary(rows);
    return { overview: "hoje", reply: `Das ${rows.length} iniciativas de Hoje, ${summary.finished} foram concluídas, ${summary.running} estão em andamento e ${summary.late} estão atrasadas.` };
  }
  const matches = rows.filter(row => query.includes(normalizeDemoText(row.offer)));
  const options = matches.length ? matches : rows;
  const previous = state.agentThreads?.projetos?.at(-1)?.initiative;
  const row = options.find(item => query.includes(normalizeDemoText(item.title)))
    ?? options.find(item => item.id === "leva3" && /\bleva 3\b|\baudios?\b|narracao/.test(query))
    ?? options.find(item => item.id === "vsl" && /\bvsl\b/.test(query))
    ?? (matches.length === 1 ? matches[0] : undefined)
    ?? (!matches.length && /prazo|quando|previsao|proxim[ao]|responsavel/.test(query) ? rows.find(item => item.id === previous) : undefined);
  if (row) {
    const next = row.facts?.[2] ?? (row.status === "fim" ? "Concluída." : "Entrega prevista para " + row.due.toLowerCase() + ".");
    return { reply: `${row.offer} · ${row.title}\n${row.note} ${next}`, initiative: row.id };
  }
  if (matches.length) return { overview: "hoje", reply: matches.map(item => item.title + " · " + item.note).join("\n") };
  if (/atras|risco|bloque/.test(query)) {
    const late = rows.filter(item => item.status === "late");
    return { overview: "hoje", reply: late.map(item => item.offer + " · " + item.title + ". " + item.note).join("\n\n") || "Nenhuma iniciativa em atraso." };
  }
  return { reply: "Qual oferta ou iniciativa você quer acompanhar? Posso consultar a Leva 3 da Horizonte Pro, a VSL da Atlas Essencial ou os atrasos de Hoje." };
}

export function recordExchange(state: DemoState, agent: DemoSpecialist, question: string, rows: Initiative[]): DemoState {
  if (state.previewPersonId) return state;
  const entry = demoExchange.parse({
    id: crypto.randomUUID(), at: new Date().toISOString(), question,
    ...answer(agent, question, rows, state),
  });
  const history = state.agentThreads?.[agent] ?? [];
  return { ...state, agentThreads: { ...state.agentThreads, [agent]: [...history.slice(-49), entry] } };
}

const time = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function eventsForExchange(entry: DemoExchange, name: string, rows: Initiative[], assets: typeof demoAssets): ConversationEvent[] {
  const when = time.format(new Date(entry.at));
  const events: ConversationEvent[] = [
    { id: entry.id, when, person: name, text: entry.question },
    { id: entry.id + "-reply", when, text: entry.reply },
  ];
  const initiative = rows.find(item => item.id === entry.initiative);
  const asset = publishedSource(assets, entry.asset, entry.section);
  if (initiative) {
    events.push({ id: entry.id + "-source", when, text: "Consultei o andamento da iniciativa.", action: initiativeLink(initiative) });
  } else if (asset) {
    events.push({ id: entry.id + "-source", when, text: `Consultei a seção “${entry.section}”.`, action: asset });
  } else if (entry.overview) {
    const overview = entry.overview === "hoje";
    events.push({ id: entry.id + "-source", when, text: overview ? "Conferi a produção nas ofertas." : "Consultei os registros de acompanhamento.", action: overview ? { label: "Hoje", href: "/demo" } : routinesLink });
  }
  return events;
}
