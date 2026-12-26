import { describe, expect, it } from "vitest";
import { evolutionData, evolutionSources, evolutionWrite, nextEntry, type EvolutionData, type Measurement } from "@/lib/contracts/company-evolution";
import { buildAnalyticsExampleReports } from "@/lib/data/analytics-example";
import { evolutionCollections } from "@/lib/data/collection-comparison";
import { compareMonths, contexts, monthlyDecisions, reassessment } from "@/lib/data/evolution-months";

const base = "2026-10";
const end = "2026-11";
function workspace(): EvolutionData {
  return evolutionData.parse({
    guideSimulatedAt: null, people: [], offers: [], revision: 0, history: [],
    periods: [
      { month: base, process: "Copy", volume: 40, dated: 20, ontime: 16, reworked: 0, hours: 48 },
      { month: end, process: "Copy", volume: 50, dated: 50, ontime: 45, reworked: 8, hours: 42 },
    ],
  });
}
function add(data: EvolutionData, month: string, metric: Measurement["metric"], value: number | null) {
  data.history.push({at:"2026-12-01T00:00:00Z",mine:true,revision:++data.revision,
    entry:{action:"reference",month,process:"Copy",metric,value,source:"Registro da equipe",limit:"",
      grade:value === null ? "Indisponível" : "B · Reconstruído",sample:value === null ? 0 : 10}});
}

describe("Resultados da evolução", () => {
  it("separa esforço de lead time, mantém a amostra de prazo e exclui a projeção", () => {
    const data = workspace();
    add(data, base, "Projeção de economia", 999);
    add(data, base, "Esforço", 100);
    add(data, end, "Esforço", 150);
    const rows = compareMonths(data,"Copy",base,end,contexts[0]);
    expect(rows).toHaveLength(6);
    expect(rows[0].change).toBe("+25%");
    expect(rows[1].old.denominator).toBe("16 de 20 peças");
    expect(rows[1].change).toBe("+12,5%");
    expect(rows[2].change).toBe("Base zero");
    expect(rows[5].change).toBe("-16,67%");
    expect(rows[5].old.denominator).toBe("40 peças / 100 h");
    expect(rows[4].old.value).toBe(48);
    expect(compareMonths(data,"Vídeo",base,end,contexts[0])[0].change).toBe("Dados ausentes");
    for (const context of [contexts[1],contexts[2]]) {
      expect(compareMonths(data,"Copy",base,end,context)[5].change).toBe(context);
    }
    add(data, end, "Esforço", 0);
    expect(compareMonths(data,"Copy",base,end,contexts[0])[5].change).toBe("Dados ausentes");
  });
  it("aplica somente a última revisão e evita inferir peças fracionárias", () => {
    const data = workspace();
    add(data, base, "No prazo", 72.4);
    add(data, base, "Volume", 80);
    add(data, base, "Volume", null);
    const rows = compareMonths(data,"Copy",base,end,contexts[0]);
    expect(rows[1].old.denominator).toBe("Amostra de 10");
    expect(rows[0].old.value).toBeNull();
    expect(rows[0].change).toBe("Dados ausentes");
    expect(rows[1].change).toBe("Dados ausentes");
    expect(rows[2].change).toBe("Dados ausentes");
  });
  it("simula base zero e ausência de horas sem alterar as medições persistidas", () => {
    const data = workspace();
    add(data, base, "Retrabalho", 10);
    add(data, base, "Esforço", 100);
    add(data, end, "Esforço", 150);
    const original = structuredClone(data);
    const zero = compareMonths(data,"Copy",base,end,"Base zero");
    expect(zero[2].change).toBe("Base zero");
    expect(zero[2].old.source).toBe("Simulação");
    const missing = compareMonths(data,"Copy",base,end,"Dados ausentes");
    expect(missing[3].current.value).toBeNull();
    expect(missing[5].change).toBe("Dados ausentes");
    expect(missing[0].change).toBe("+25%");
    expect(compareMonths(data,"Copy",base,end,contexts[0])[2].change).toBe("+60%");
    expect(data).toEqual(original);
  });
  it("atribui a decisão ao mês de Brasília e não inclui revisão como decisão", () => {
    const data = workspace();
    add(data,base,"Volume",40);
    data.history.push({at:"2026-11-01T01:00:00Z",mine:true,revision:2,
      entry:{action:"decision",issue:"Relato isolado",method:null,evidence:"Ata",result:"Esclarecimento solicitado"}});
    expect(monthlyDecisions(data,base).map(d=>d.evidence)).toEqual(["Ata"]);
    expect(monthlyDecisions(data,end)).toEqual([]);
  });
});

describe("Reavaliação de maturidade", () => {
  function pair() {
    const [a,b] = buildAnalyticsExampleReports();
    a.diagnostic.closedAt = "2026-11-01T02:30:00Z";
    b.diagnostic.closedAt = "2026-11-17T12:00:00Z";
    return [a,b];
  }
  it("expõe só a última coleta encerrada do mês, da organização autorizada, sem perguntas", () => {
    const [a,b] = pair();
    const [old,foreign] = pair();
    old.diagnostic.closedAt="2026-10-01T14:00:00Z";
    foreign.diagnostic.organizationId="outra";
    foreign.diagnostic.closedAt="2026-11-29T14:00:00Z";
    const records=evolutionCollections([old,a,b,foreign],a.diagnostic.organizationId);
    const {collections}=evolutionSources.parse({collections:records,publications:[]});
    expect(records.map(c=>c.month)).toEqual([end,base]);
    expect(records.map(c=>c.id)).toEqual([b.diagnostic.id,a.diagnostic.id]);
    expect(records[0]).not.toHaveProperty("dimensions");
    expect(reassessment(collections,base,end,contexts[0]).before?.score).toBe(a.generalScore);
    expect(reassessment(collections,base,end,contexts[3]).warning).toBe("Outro instrumento");
    b.diagnostic.status="ativo";
    expect(evolutionCollections([a,b],a.diagnostic.organizationId)).toHaveLength(1);
  });
  it("bloqueia instrumento ou grupos diferentes, fontes ausentes e módulo desativado", () => {
    const [a,b] = pair();
    const read=()=>reassessment(evolutionCollections([a,b],a.diagnostic.organizationId),base,end,contexts[0]);
    b.responses.operacao=0;
    expect(read().warning).toBe("Outros grupos");
    b.dimensions[0].questions[0].text="Nova pergunta";
    expect(read().warning).toBe("Outro instrumento");
    for(const source of [null,"disabled" as const,[]]) {
      expect(reassessment(source,base,end,contexts[0]).before).toBeUndefined();
    }
  });
});

describe("Autorização por etapa", () => {
  it("limita a validade, o autor e o uso da permissão e exige nova autorização após negar", () => {
    const data = workspace();
    const now = Date.parse("2026-12-01T00:00:00Z");
    function record(command: unknown) {
      const input = evolutionWrite.parse({ revision: data.revision, command });
      if (input.command.action === "publishGuide") throw new Error("Comando fora do plano");
      const entry = nextEntry(data, input.command, now);
      if (!entry) throw new Error("Transição recusada");
      data.history.push({ at: new Date(now).toISOString(), mine: true, revision: ++data.revision, entry });
      return entry;
    }
    record({ action: "start", offer: crypto.randomUUID(), recipient: crypto.randomUUID(), budget: 4 });
    expect(() => record({ action: "grant", seconds: 901 })).toThrow();
    record({ action: "grant", seconds: 900 });
    const execute = (elapsed = 0) => nextEntry(data, { action: "execute" }, now + elapsed);
    expect(execute(899999)).toMatchObject({ step: 1, spent: 1, expires: null });
    expect(execute(900000)).toBeNull();
    data.history[1].mine = false;
    expect(execute()).toBeNull();
    data.history[1].mine = true;
    expect(record({ action: "deny" })).toMatchObject({ status: "Pausado", expires: null });
    expect(nextEntry(data, { action: "grant", seconds: 900 }, now)).toBeNull();
    record({ action: "resume" });
    expect(execute()).toBeNull();
    record({ action: "grant", seconds: 300 });
    record({ action: "execute" });
    expect(execute()).toBeNull();
  });
});
