import { attachmentList } from "@/lib/contracts/work-attachments";
import type { WorkItem } from "@/lib/contracts/mappers";
import type { PipelineWorkspace } from "@/lib/contracts/work-pipelines";

export class OperationError extends Error {}
export class UnconfirmedCreation extends OperationError {}
export class AccessDenied extends OperationError {}

export async function request<T>(path: string, method = "GET", body?: unknown, headers?: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const payload = JSON.stringify(body);
  // Uma navegação pode ocorrer assim que a prévia aparece. O navegador limita keepalive a 64 KiB.
  const keepalive = path === "items" && (method === "POST" || method === "PATCH") && new TextEncoder().encode(payload).length < 64 * 1024;
  const response = await fetch("/api/operations/" + path, {
    method, keepalive, signal, cache: "no-store", headers: { ...headers, "Content-Type": "application/json" }, body: payload,
  });
  if (path === "items" && method === "POST" && response.status >= 500)
    throw new UnconfirmedCreation("Não foi possível confirmar a criação.");
  if (path === "items" && response.status === 409 && Array.isArray(body) && body[0]?.action === "delete") {
    if (body.length > 1) throw new OperationError("Nenhuma tarefa foi excluída. Recarregue a lista e confira se há alterações recentes ou contatos de projeto vinculados.");
    throw new OperationError("Não foi possível excluir. Recarregue a tarefa e confira se há alterações recentes ou contatos de projeto vinculados.");
  }
  await checkResponse(response);
  if (method !== "GET" && typeof window !== "undefined") window.dispatchEvent(new Event("symbach:project-changed"));
  return response.json();
}

export async function checkResponse(response: Response) {
  if (response.ok) return;
  const result = await response.json().catch(() => ({ message: "Falha na comunicação. Atualize a esteira." }));
  if (response.status === 401 || response.status === 403) throw new AccessDenied(result.message);
  throw new OperationError(result.message || "Serviço de operações indisponível. Tente novamente.");
}

export async function loadData(signal?: AbortSignal): Promise<PipelineWorkspace & { rows: WorkItem[] }> {
  return request("pipelines?include=items", "GET", undefined, undefined, signal);
}

export async function uploadAttachments(itemId: string, upload: File | {fieldId: string; form: FormData}) {
  const field = "fieldId" in upload;
  const query = new URLSearchParams({itemId});
  if (field) query.set("fieldId", upload.fieldId);
  const unconfirmed = new OperationError(
    "Não foi possível confirmar o envio. Reabra a tarefa e confira os arquivos antes de enviar novamente.",
  );
  const response = await fetch("/api/operations/attachments?" + query, {
    method: "POST",
    headers: field ? {"X-Symbach-Field": "1"} :
      {"Content-Type": upload.type, "X-File-Name": encodeURIComponent(upload.name)},
    body: field ? upload.form : upload,
  }).catch(() => { throw unconfirmed; });
  if (response.status >= 500) throw unconfirmed;
  if (field && response.status === 409)
    throw new OperationError("Confira se a tarefa está ativa e se o campo ainda tem espaço. Recarregue antes de tentar novamente.");
  await checkResponse(response);
  const files = attachmentList.safeParse(await response.json().catch(() => null));
  if (response.status !== 201 || !files.success) throw unconfirmed;
  const sent = field ? upload.form.getAll("files").length : 1;
  if (field ? files.data.length < sent : files.data.length !== 1) throw unconfirmed;
  return files.data;
}
