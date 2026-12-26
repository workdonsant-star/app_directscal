import { methodCatalog, methodCommand, type MethodCatalog, type MethodCommand } from "@/lib/contracts/method-catalog";

const actor = "00000000-0000-4000-8000-000000000005";

export function changeDemoMethods(catalog: MethodCatalog | undefined, input: MethodCommand): MethodCatalog {
  const command = methodCommand.parse(input);
  const items = catalog?.items ?? [];
  const now = new Date().toISOString();
  const audit = { editedBy: actor, editedAt: now };
  if (command.action === "create") {
    const id = crypto.randomUUID();
    const created = { id, revision: 1, ...audit, draft: command.document, versions: [] };
    return methodCatalog.parse({ selected: id, items: [created, ...items] });
  }
  const item = items.find(row => row.id === command.id);
  if (!item || item.revision !== command.revision)
    throw new Error("O modelo mudou em outra aba. Copie suas alterações antes de recarregar.");
  const updated = { ...item, ...audit, revision: item.revision + 1 };
  if (command.action === "save") {
    updated.draft = command.document;
  } else {
    if (!item.draft) throw new Error("Salve o rascunho antes de publicar.");
    updated.versions = [{
      version: (item.versions[0]?.version ?? 0) + 1, document: item.draft, publishedBy: actor, publishedAt: now,
    }, ...item.versions];
    updated.draft = null;
  }
  return methodCatalog.parse({ selected: item.id, items: [updated, ...items.filter(row => row.id !== item.id)] });
}
