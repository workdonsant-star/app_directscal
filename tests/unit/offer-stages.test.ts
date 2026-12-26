import { describe, expect, it } from "vitest";
import { dailyStages } from "@/components/operations/stages";

const date = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();

describe("Histórico diário das esteiras", () => {
  it("mantém a oferta inteira e leva o estado anterior para o recorte da Visão geral", () => {
    const histories = [[
      {at:date(1),to:"A fazer" as const,archived:false},
      {at:date(14),to:"Em produção" as const,archived:false},
      {at:date(20),to:"Concluída" as const,archived:false},
    ]];
    const offer = dailyStages(histories,date(20),"offer");
    expect(offer).toHaveLength(20);
    expect(offer[0]).toEqual({at:date(2,0),counts:{"A fazer":1}});
    expect(offer.at(-1)).toEqual({at:date(20),counts:{"Concluída":1}});
    expect(dailyStages(histories,date(20),"overview")).toEqual(offer.slice(-14));
  });

  it("conta apenas o último estado de cada tarefa e respeita arquivamento, restauração e eventos futuros", () => {
    const series = dailyStages([[
      {at:date(1),to:"A fazer",archived:false},
      {at:date(1,14),to:"st-Revisar",archived:false},
      {at:date(2),to:"st-Revisar",archived:true},
      {at:date(3),to:"Em produção",archived:false},
      {at:date(3,16),to:"Concluída",archived:false},
    ],[{at:date(1),to:"st-Revisar",archived:false}],[]],date(3),"offer");
    expect(series.map(point=>point.counts)).toEqual([
      {"st-Revisar":2},{"st-Revisar":1},{"st-Revisar":1,"Em produção":1},
    ]);
    expect(dailyStages([],date(3),"offer")).toEqual([]);
    expect(dailyStages([[{at:date(4),to:"A fazer",archived:false}]],date(3),"offer")).toEqual([]);
  });
});
