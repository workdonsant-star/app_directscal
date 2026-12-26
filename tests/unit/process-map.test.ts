import { describe, expect, it } from "vitest";
import { interviewStages, processImpact, assessStage, newStage, processMapsSchema } from "@/lib/contracts/process-map";
import { createDemoState, restoreDemoState } from "@/lib/data/demo/demo-state";

const stage = {
  ...newStage("Preparar relatório"),
  allowed: true,
  digital: true,
  repeatable: true,
  verifiable: true,
  review: false,
};
const map = { id: "p", name: "Relatórios", stages: [stage] };

describe("Mapa de processos", () => {
  it("só recomenda automação com todos os critérios favoráveis", () => {
    expect(assessStage(stage).label).toBe("Automatizável com IA");
    for (const key of ["allowed", "digital", "repeatable", "verifiable", "review"]) {
      expect(assessStage({ ...stage, [key]: null }).label).toBe("A avaliar");
    }
    for (const change of [{ review: true }, { repeatable: false }, { verifiable: false }]) {
      expect(assessStage({ ...stage, ...change }).label).toBe("IA com revisão");
    }
  });
  it("prioriza restrições mesmo com respostas pendentes", () => {
    for (const change of [{ allowed: false }, { digital: false }]) {
      expect(assessStage({ ...stage, review: null, ...change }).label).toBe("Execução humana");
    }
  });
  it("rejeita etapas vazias e identificadores repetidos", () => {
    for (const stages of [[], [stage, stage], [newStage(" ")]]) {
      expect(processMapsSchema.safeParse([{ ...map, stages }]).success).toBe(false);
    }
    expect(processMapsSchema.safeParse([map, map]).success).toBe(false);
  });
  it("restaura mapas da demo e preserva a exclusão do último", () => {
    for (const processMaps of [[map], []]) {
      expect(restoreDemoState(JSON.stringify({ ...createDemoState(), processMaps })).processMaps).toEqual(
        processMaps,
      );
    }
  });
});

describe("Diagnóstico da entrevista", () => {
  const excerpt = "Operação: Minha etapa é conferir dados. Faço 60 vezes por mês. Hoje levo 20 minutos. Com IA estimo 5 minutos. Posso usar IA. É tudo digital. Sigo um padrão. A validação é automática. Dispensa aprovação.";
  const [parsed] = interviewStages("Entrevistadora: Como funciona?\n" + excerpt);
  it("mantém a fala e calcula o ganho em minutos mensais", () => {
    expect(parsed).toMatchObject({ name: "Conferir dados", owner: "Operação", excerpt });
    expect(processImpact([parsed])).toMatchObject({ current: 1200, saved: 900, partial: false });
  });
  it("preserva o trabalho humano e exclui etapas sem estimativa", () => {
    const impact = processImpact([parsed, { ...parsed, digital: false }, { ...parsed, allowed: null }, stage]);
    expect(impact).toMatchObject({ current: 2400, saved: 900, count: 2, partial: true });
    expect(impact.rows.map(row => row.saved)).toEqual([900, 0, null, null]);
  });
  it("não presume autorização e mantém projeções negativas", () => {
    expect(assessStage(interviewStages("Operação: Conferir dados.")[0]).label).toBe("A avaliar");
    expect(processImpact([{ ...parsed, review: true, projectedMinutes: 25 }]).saved).toBe(-300);
    expect(interviewStages("Entrevistador: Qual a atividade?")).toEqual([]);
  });
  it("recusa frequência zero e tempo negativo", () => {
    for (const invalid of [{ monthlyRuns: 0 }, { projectedMinutes: -1 }]) {
      expect(processMapsSchema.safeParse([{ ...map, stages: [{ ...parsed, ...invalid }] }]).success).toBe(false);
    }
  });
});
