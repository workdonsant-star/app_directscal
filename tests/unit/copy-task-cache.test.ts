import { afterEach, expect, it, vi } from "vitest";
import { CopyTaskCache, MissingTask } from "@/components/operations/copy-task-cache";
import type { WorkItem } from "@/lib/contracts/mappers";

const row = { id: "A", pipelineId: "copy", version: 1 } as WorkItem;
const read = vi.fn();
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  read.mockReset();
});

it("compartilha a leitura, conserva A-B-A e expira sem compartilhar entre quadros", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", read.mockImplementation(async () => Response.json([])));
  const cache = new CopyTaskCache(vi.fn());
  const first = cache.read(row, "anexos");
  expect(cache.read(row, "anexos")).toBe(first);
  await first;
  await cache.read({ ...row, id: "B" }, "anexos");
  expect(cache.peek(row.id)?.anexos).toEqual([]);
  expect(new CopyTaskCache(vi.fn()).peek(row.id)).toBeUndefined();
  expect(read).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(30000);
  expect(cache.peek(row.id)).toBeUndefined();
});

it("impede uma leitura antiga de desfazer a confirmação mesmo se o transporte ignorar o aborto", async () => {
  vi.stubGlobal("fetch", read.mockResolvedValue(Response.json([{ id: "removido" }])));
  const cache = new CopyTaskCache(vi.fn());
  const pending = cache.read(row, "anexos");
  cache.invalidate(row.id, "anexos");
  cache.confirm(row.id, "anexos", []);
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(cache.peek(row.id)?.anexos).toEqual([]);
});

it.each([401, 403])("descarta todas as tarefas ao receber %i", async status => {
  vi.stubGlobal("fetch", read.mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ message: "Acesso negado" }, { status })));
  const denied = vi.fn();
  const cache = new CopyTaskCache(denied);
  await cache.read(row, "anexos");
  await expect(cache.read({ ...row, id: "B" }, "comentários")).rejects.toThrow();
  expect(denied).toHaveBeenCalledOnce();
  expect(cache.peek(row.id)).toBeUndefined();
});

it("mantém o conteúdo após erro transitório e descarta a tarefa se a esteira divergir", async () => {
  vi.stubGlobal("fetch", read.mockResolvedValueOnce(Response.json([row]))
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json([{ ...row, pipelineId: "video" }])));
  const cache = new CopyTaskCache(vi.fn());
  await cache.read(row, "detalhes");
  await expect(cache.read(row, "detalhes")).rejects.toThrow();
  expect(cache.peek(row.id)?.detalhes).toEqual(row);
  await expect(cache.read(row, "detalhes")).rejects.toBeInstanceOf(MissingTask);
  expect(cache.peek(row.id)).toBeUndefined();
});

it("espera a conversa e os anexos juntos, sem repetir a parte já disponível", async () => {
  const response = Promise.withResolvers<Response>();
  vi.stubGlobal("fetch", read.mockResolvedValueOnce(Response.json([])).mockReturnValueOnce(response.promise));
  const cache = new CopyTaskCache(vi.fn());
  await cache.read(row, "anexos");
  const opening = cache.prepare(row);
  expect(read).toHaveBeenCalledTimes(2);
  response.resolve(Response.json({ checks: [], comments: [] }));
  await expect(opening).resolves.toMatchObject({
    thread: { status: "fulfilled", value: { checks: [], comments: [] } },
    files: { status: "fulfilled", value: [] },
  });
});

it("renova o acesso apenas para uma leitura completa do mesmo quadro", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", read.mockImplementation(async () => Response.json([])));
  const cache = new CopyTaskCache(vi.fn());
  await cache.prepare(row);
  await cache.read({ ...row, id: "B" }, "anexos");
  vi.advanceTimersByTime(20000);
  cache.renewAccess();
  vi.advanceTimersByTime(15000);
  expect(cache.peek("A")?.anexos).toEqual([]);
  expect(cache.peek("B")).toBeUndefined();
  cache.clear();
  expect(cache.peek("A")).toBeUndefined();
});

it("preserva tarefas inalteradas e descarta versões novas e tarefas que saíram do quadro", async () => {
  vi.stubGlobal("fetch", read.mockImplementation(async () => Response.json([])));
  const cache = new CopyTaskCache(vi.fn());
  for (const id of ["A", "B", "C"]) await cache.prepare({ ...row, id });
  cache.reconcile([row, { ...row, id: "B", version: 2 }]);
  expect(cache.peek("A")?.anexos).toEqual([]);
  expect(cache.peek("B")).toBeUndefined();
  expect(cache.peek("C")).toBeUndefined();
});

it("preserva leituras independentes durante a edição e invalida o histórico anterior", async () => {
  vi.stubGlobal("fetch", read.mockResolvedValueOnce(Response.json([row]))
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ comments: [] })));
  const cache = new CopyTaskCache(vi.fn());
  const history = cache.read(row, "detalhes");
  const files = cache.read(row, "anexos");
  const thread = cache.read(row, "comentários");
  const updated = { ...row, version: 2 };
  cache.confirmEdit(updated);
  cache.reconcile([updated]);
  await expect(history).rejects.toMatchObject({ name: "AbortError" });
  await Promise.all([files, thread]);
  expect(cache.peek(row.id)).toEqual({ anexos: [], comentários: { comments: [] } });
  cache.confirmEdit({ ...row, version: 4 });
  expect(cache.peek(row.id)).toBeUndefined();
});
