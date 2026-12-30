import { afterEach, expect, it, vi } from "vitest";
import { personalReportQuery, personalReports, type PersonalReports } from "@/lib/contracts/project-reports";
import { punctuality, reportMetrics, reportSummary, type PersonalTask } from "@/lib/project-reports";
import { openSlackDirectConversation, postSlackMessage } from "@/lib/integrations/slack";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllGlobals());
const id = () => crypto.randomUUID();
const period = { id: id(), kind: "month", start: "2027-01-01", end: "2027-01-31", timeZone: "America/Sao_Paulo" } as const;
const task: PersonalTask = { id: id(), title: "Descrição privada", pipelineId: id(), previous: false,
  deliveredAt: "2027-01-31T23:20:00-03:00", dueAt: "2027-02-01T02:20:00Z", adjustments: 2, reworked: true };
const data: PersonalReports = { periods: [period], selected: period.id, tasks: [
  task, { ...task, id: id(), dueAt: null, adjustments: 0, reworked: false },
  { ...task, id: id(), deliveredAt: null, adjustments: 1, reworked: false },
  { ...task, previous: true },
] };

it("exclui tarefas sem prazo da pontualidade e distingue ajustes, retrabalho e entregas", () => {
  expect(reportMetrics(data.tasks.filter(t => !t.previous))).toEqual({
    sample: 3, deliveries: 2, measured: 1, onTime: 1, adjustments: 3, reworked: 1,
  });
  expect(punctuality({ ...task, dueAt: "2027-02-01T02:19:59Z" })).toBe("Após o prazo");
  expect(reportSummary({ ...data, tasks: [] })).toContain("Sem entregas ou ajustes");
  expect(reportSummary({ ...data, tasks: [data.tasks[1]] })).toContain("Faltam prazos");
  expect(reportSummary({ ...data, tasks: [data.tasks[2]] })).toContain("Falta uma conclusão");
  expect(reportSummary({ ...data, tasks: [task] })).toContain("Faltam registros no período anterior");
});

it("rejeita destinatário livre, amostra repetida, campo particular e relatório trocado", () => {
  expect(personalReports.parse(data)).toEqual(data);
  expect(personalReportQuery.safeParse({ id: period.id, person: id() }).success).toBe(false);
  expect(personalReports.safeParse({ ...data, tasks: [task, task] }).success).toBe(false);
  expect(personalReports.safeParse({ ...data, tasks: [{ ...task, body: "Relato" }] }).success).toBe(false);
  expect(personalReports.safeParse({ ...data, selected: id() }).success).toBe(false);
});

it("confere a síntese e o link pessoal na DM simulada, sem título de tarefa nem divulgação no canal", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ ok: true, channel: { id: "D1", user: "U1", is_im: true } }))
    .mockResolvedValueOnce(Response.json({ ok: true, channel: "D1", ts: "101.01" }))
    .mockResolvedValueOnce(Response.json({ ok: true, channel: { id: "C1", user: "U1", is_im: false } }));
  vi.stubGlobal("fetch", fetcher);
  async function simulate() {
    const channel = await openSlackDirectConversation("fixture", "U1");
    const text = reportSummary(data) + " https://example.invalid/perfil?relatorio=" + data.selected;
    return postSlackMessage("fixture", { channel, text, clientMsgId: period.id });
  }
  expect(await simulate()).toEqual({ channel: "D1", ts: "101.01" });
  const message = JSON.parse(fetcher.mock.calls[1][1].body);
  expect(message).toMatchObject({ channel: "D1", client_msg_id: period.id, unfurl_links: false });
  for (const part of ["01/01/2027", "31/01/2027", "2 entregas", "1 de 1", "3 ajustes", "1 entrega com retrabalho",
    "período anterior", "/perfil?relatorio=" + period.id]) expect(message.text).toContain(part);
  expect(message.text).not.toContain(task.title);
  await expect(simulate()).rejects.toMatchObject({ code: "contexto_indisponivel" });
  expect(fetcher).toHaveBeenCalledTimes(3);
});
