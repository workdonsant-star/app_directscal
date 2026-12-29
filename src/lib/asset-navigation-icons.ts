import names from "@/lib/lucide-icon-names.json";

export const lucideIconNames: readonly string[] = names;
const knownIcons = new Set(lucideIconNames);

export const copywritingIcon = "text-initial";
// O contrato mantém os nomes antigos para ler preferências e comparar a versão anterior.
const retiredBoardIcons = new Set(["pen-line", "edit-3", "pencil-line", "pen", "edit-2", "pencil"]);
export const boardIconNames = lucideIconNames.filter(name => !retiredBoardIcons.has(name));

export function resolveBoardIconName(name: string): string {
  return retiredBoardIcons.has(name) ? copywritingIcon : name;
}

const legacyIcons: Record<string, string> = {
  people: "users", governance: "scale", culture: "heart-handshake",
  communication: "message-square-text", book: "book-open", document: "file-text",
  business: "briefcase-business", process: "workflow", growth: "sprout", performance: "zap",
};
export function resolveAssetIconName(name: string): string {
  return name.startsWith("lucide:") ? name.slice(7) : legacyIcons[name] ?? name;
}
export function isAssetIconName(name: string): boolean {
  return knownIcons.has(resolveAssetIconName(name));
}
