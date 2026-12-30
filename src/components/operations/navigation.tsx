"use client";

import { useCallback, createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { copywritingIcon } from "@/lib/asset-navigation-icons";
import type { WorkItem } from "@/lib/contracts/mappers";
import type { PipelineWorkspace } from "@/lib/contracts/work-pipelines";

export const workPath = "/operacoes/esteiras";
export const templates = [
  { id: "kickoff", title: "Ofertas", icon: "workflow", description: "Acompanhe o portfólio de ofertas, da preparação aos testes e à escala." },
  { id: "copywriting", title: "Copywriting", icon: copywritingIcon, description: "Escreva e revise textos de anúncios, roteiros e páginas de venda." },
  { id: "video", title: "Vídeo", icon: "clapperboard", description: "Acompanhe a gravação, a edição e a revisão dos vídeos." },
  { id: "devops", title: "DevOps", icon: "code-xml", description: "Organize a configuração técnica e a publicação das ofertas." },
  { id: "contingencia", title: "Contingência", icon: "life-buoy", description: "Prepare alternativas para manter as campanhas ativas em caso de interrupção." },
  { id: "trafego", title: "Tráfego", icon: "megaphone", description: "Acompanhe a publicação, os testes e os ajustes das campanhas." },
];

export function matchingTemplate(title?: string) {
  return templates.find(entry => entry.title.localeCompare(title ?? "", "pt-BR", { sensitivity: "base" }) === 0);
}

type Navigation = Pick<PipelineWorkspace, "pipelines" | "people" | "owner"> & Partial<Pick<PipelineWorkspace, "actorId">>;
type BoardPosition = { route: string; tab: string; scrollTop: number };
type Snapshot = PipelineWorkspace & { rows: WorkItem[] };
const NavigationContext = createContext<{
  workspace?: Navigation;
  publish: (value?: Navigation) => void;
  cached?: Snapshot;
  cachedAt?: number;
  position?: BoardPosition;
  savePosition: (value: BoardPosition) => void;
  remember: (value?: Snapshot) => void;
}>({ publish: () => {}, remember: () => {}, savePosition: () => {} });

export function PipelineNavigationProvider({ children }: { children: ReactNode }) {
  // O layout remonta este provedor ao mudar a conta ou a organização.
  const [workspace, setWorkspace] = useState<Navigation>();
  const [position, savePosition] = useState<BoardPosition>();
  const [entry, setEntry] = useState<{snapshot: Snapshot; at: number}>();
  const remember = useCallback((snapshot?: Snapshot) => {
    const at = Date.now();
    setEntry(old => !snapshot ? undefined : old?.snapshot === snapshot ? old : { snapshot, at });
  }, []);
  useEffect(() => {
    if (!entry) return;
    const timer = window.setTimeout(() => setEntry(old => old === entry ? undefined : old), 30000);
    return () => window.clearTimeout(timer);
  }, [entry]);
  const publish = useCallback((value?: Navigation) => {
    setWorkspace(value);
    if (!value) savePosition(undefined);
    setEntry(entry => {
      const previous = entry?.snapshot;
      if (!previous || !value || previous.owner !== value.owner ||
        (value.actorId && previous.actorId !== value.actorId)) return;
      if (previous.pipelines === value.pipelines) return entry;
      const roles = new Map(value.pipelines.map(board => [board.id, board.role]));
      return previous.pipelines.every(board => roles.get(board.id) === board.role) ? entry : undefined;
    });
  }, []);
  return <NavigationContext.Provider value={{ workspace, publish, position, savePosition, cached: entry?.snapshot, cachedAt: entry?.at, remember }}>{children}</NavigationContext.Provider>;
}

export function usePipelineNavigation() {
  return useContext(NavigationContext);
}
