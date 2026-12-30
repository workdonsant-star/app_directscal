import { expect, it } from "vitest";
import { teamUpdate, teamWork, type TeamTask, type TeamWork } from "@/lib/contracts/project-team";
import { findTasks, taskLink, teamQueue } from "@/lib/project-team";

const id = () => crypto.randomUUID();
const task: TeamTask = {
  id: id(), version: 1, boardVersion: 1, title: "Narração", priority: "Alta", done: false, mine: true,
  blocked: true, stage: "Gravação", batch: null, ad: null, hook: null, code: "VSL-27", pipelineId: id(),
  pipeline: "Vídeo", deadline: "2027-01-05", dueTime: "09:30",
};
const data: TeamWork = {
  timeZone: "America/Sao_Paulo", readAt: "2027-01-05T13:00:00Z", canWrite: true,
  tasks: [{ ...task, id: id(), deadline: null, dueTime: null, blocked: false, priority: "Baixa" },
    { ...task, id: id(), dueTime: null, blocked: false, priority: "Urgente" },
    { ...task, id: id(), title: "Roteiro", mine: false, code: null, ad: 5, hook: 1 },
    { ...task, id: id(), done: true }, task],
};
it("ordena só o trabalho próprio e mantém uma ocorrência por tarefa em filtros sobrepostos", () => {
  expect(teamQueue(data, "Todas").map(row => row.task)).toEqual([task, data.tasks[1], data.tasks[0]]);
  expect(teamQueue(data, "Atrasadas")[0].task).toBe(task);
  expect(teamQueue(data, "Próximas")).toHaveLength(1);
  expect(teamQueue(data, "Sem prazo")).toHaveLength(1);
  expect(teamQueue(data, "Bloqueadas")).toHaveLength(1);
  expect(teamQueue({ ...data, timeZone: "America/Manaus" }, "Atrasadas")).toHaveLength(0);
  expect(teamWork.safeParse({ ...data, tasks: [task, task] }).success).toBe(false);
});
it("busca no conjunto autorizado, inclusive fora da fila e com variações de acento e pontuação", () => {
  expect(findTasks(data.tasks, "ad05-h01")).toEqual([data.tasks[2]]);
  expect(findTasks(data.tasks, "narracao")).toEqual(findTasks(data.tasks, "VSL27"));
  expect(findTasks(data.tasks, task.id)).toEqual([task]);
  expect(taskLink(task)).toBe("/operacoes/esteiras?esteira=" + task.pipelineId + "&tarefa=" + task.id);
});
it("vincula o envio à versão e ao pedido e exige evidência HTTPS para revisão", () => {
  const input = { id: task.id, version: 1, boardVersion: 1, requestId: id(), action: "deliver" };
  for (const text of ["", "http://example.org", "https://a:b@example.org", "https://exemplo .org"]) {
    expect(teamUpdate.safeParse({ ...input, text }).success).toBe(false);
  }
  expect(teamUpdate.safeParse({ ...input, text: "https://example.org/arte" }).success).toBe(true);
  expect(teamUpdate.safeParse({ ...input, action: "help", text: "Preciso de revisão", actor: id() }).success).toBe(false);
});
