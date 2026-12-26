import "server-only";
import { editorialRows, type EditorialCommand } from "@/lib/contracts/editorial-generation";

import { methodCatalog, type MethodCommand } from "@/lib/contracts/method-catalog";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export class MethodError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function loadMethods(actor: string, command?: MethodCommand) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("method_catalog", { p_actor: actor, p_input: command ?? { action: "list" } });
  if (error?.code === "PT403") throw new MethodError(403, "Acesso restrito à DirectScal.");
  if (error?.code === "PT404") throw new MethodError(404, "Modelo não encontrado.");
  if (error?.code === "PT409") throw new MethodError(409, "A revisão mudou. Copie suas alterações antes de recarregar.");
  if (error) throw new MethodError(503, "Biblioteca indisponível.");
  return methodCatalog.parse(data);
}

export async function loadEditorialRows(actor: string, command?: EditorialCommand) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("editorial_generation", { p_actor: actor, p_input: command ?? { action: "list" } });
  if (error?.code === "PT403") throw new MethodError(403, "Acesso restrito à DirectScal.");
  if (error?.code === "PT404") throw new MethodError(404, "Intervenção ou modelo indisponível.");
  if (error?.code === "PT409") throw new MethodError(409, "O documento mudou. Atualize a lista.");
  if (error?.code === "PT400") throw new MethodError(400, "Use um modelo com até 80 caracteres na categoria e 1.999 blocos.");
  if (error) throw new MethodError(503, "Não foi possível consultar os documentos.");
  return editorialRows.parse(data);
}
