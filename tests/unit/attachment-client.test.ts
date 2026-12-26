import { afterEach, expect, it, vi } from "vitest";
import { AccessDenied, uploadAttachments } from "@/components/operations/client";

const itemId = crypto.randomUUID();
const fieldId = crypto.randomUUID();
const file = new File(["Roteiro"], "Roteiro.txt", {type:"text/plain"});

afterEach(() => vi.unstubAllGlobals());

it.each([401,403])("mantém a recusa de acesso ao anexar no campo (%i)", async status => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({message:"Acesso suspenso."}, {status})));
  await expect(uploadAttachments(itemId, {fieldId,form:new FormData()})).rejects.toBeInstanceOf(AccessDenied);
});

it.each([
  ["sem resposta", () => Promise.reject(new TypeError("Falha de conexão"))],
  ["sem linha", () => Response.json([], {status:201})],
  ["com JSON ilegível", () => new Response("interrompido", {status:201})],
  ["sem metadados válidos", () => Response.json([{id:fieldId}], {status:201})],
  ["com falha no serviço", () => Response.json({message:"erro interno"}, {status:503})],
] as const)("não confirma nem repete o envio %s", async (_name, result) => {
  const send = vi.fn(async () => result());
  vi.stubGlobal("fetch", send);
  await expect(uploadAttachments(itemId, file)).rejects.toThrow("Reabra a tarefa");
  expect(send).toHaveBeenCalledTimes(1);
});

it("recusa recibo de campo com menos arquivos que o envio", async () => {
  const form = new FormData();
  form.append("files", file);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([], {status:201})));
  await expect(uploadAttachments(itemId, {fieldId,form})).rejects.toThrow("Reabra a tarefa");
});

it("permite a lista vazia após limpar um campo e recusa conflito de versão", async () => {
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json([], {status:201}))
    .mockResolvedValueOnce(Response.json({message:"Conflito"}, {status:409}));
  vi.stubGlobal("fetch", send);
  const batch = {fieldId,form:new FormData()};
  batch.form.set("batch",JSON.stringify({mode:"replace", targets:[{id:itemId,expected:[crypto.randomUUID()]}]}));
  await expect(uploadAttachments(itemId,batch)).resolves.toEqual([]);
  await expect(uploadAttachments(itemId,batch)).rejects.toThrow("Confira se a tarefa está ativa");
});
