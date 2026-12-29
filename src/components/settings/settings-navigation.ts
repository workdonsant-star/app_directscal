import { Blocks, Building2, Users, Wallet } from "lucide-react";

export const integrationPath = "/configuracoes?secao=integracoes";

export function settingsSection(section?: string | null, slackResult?: string | null) {
  switch (section) {
    case "empresa":
    case "integracoes":
    case "slack":
    case "meet":
    case "meta":
      return section;
    default:
      return slackResult ? "slack" : "setores";
  }
}

export function organizationLinks(path: string, section: ReturnType<typeof settingsSection>) {
  const root = path === "/configuracoes";
  return [
    { title: "Setores e lideranças", url: "/configuracoes", icon: Users, isActive: root && section === "setores" },
    { title: "Empresa", url: "/configuracoes?secao=empresa", icon: Building2, isActive: root && section === "empresa" },
    { title: "Integrações", url: integrationPath, icon: Blocks, isActive: root && section !== "setores" && section !== "empresa" },
  ];
}

export const costsLink = { title: "Custos e produtividade", url: "/configuracoes/custos", icon: Wallet };

export function integrationBreadcrumb(name: string) {
  return [{ label: "Integrações", href: integrationPath }, { label: name }];
}
