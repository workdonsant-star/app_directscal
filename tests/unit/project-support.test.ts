import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { caseReference, caseUpdate, queueFilter } from "@/lib/contracts/project-support";

const key = { organizationId: randomUUID(), protocol: randomUUID() };
const claim = { ...key, id: randomUUID(), action: "claim", previous: null, note: "Validar a versão" };
it("exige protocolo e empresa para abrir o detalhe", () => {
  expect(caseReference.parse(key)).toEqual(key);
  expect(caseReference.safeParse({ protocol: key.protocol }).success).toBe(false);
});
it("recusa a escolha do autor e o encerramento por agente", () => {
  expect(caseUpdate.parse(claim)).toEqual(claim);
  for (const extra of [{ actor: randomUUID() }, { previous: randomUUID() }, { agent: "projetos" }, { action: "auto" }])
    expect(caseUpdate.safeParse({ ...claim, ...extra }).success).toBe(false);
});
it("exige três campos separados no encerramento", () => {
  const close = { ...claim, action: "close", previous: randomUUID(), evidence: "Histórico da ação", response: "Análise realizada" };
  expect(caseUpdate.parse(close)).toEqual(close);
  for (const key of ["note","evidence","response","previous"]) expect(caseUpdate.safeParse({ ...close, [key]: "" }).success).toBe(false);
});
it("permite combinar os quatro filtros sem consultar notas livres", () => {
  const query = { organizationId: key.organizationId, agent: "projetos", state: "open", reviewer: "unassigned" };
  expect(queueFilter.parse(query)).toEqual({ ...query, page: 1 });
  expect(queueFilter.safeParse({ ...query, note: "privado" }).success).toBe(false);
});
