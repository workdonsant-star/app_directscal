"use client";

import type { ReactNode } from "react";
import { BoardCover } from "@/components/board-cover";
import { demoDrBoardDescriptions, demoDrBoardIdentity, type DemoDrBoardScope } from "@/lib/data/demo/demo-dr-operations";
import { DemoHeaderControls } from "./demo-shell";
import { useDemoDrBoardView } from "./demo-dr-board-settings";
import { useDemo } from "./demo-store";

// Cabeçalho da esteira, sem topbar: a capa ocupa o topo, com o título, a descrição editável e as abas abaixo.
// `actions` fica no extremo direito da linha das abas.
export function DemoDrBoardCover({ scope, children, actions }: {
  scope: DemoDrBoardScope;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const { readyAds, saveBoard, board: { cover, coverImage, description } } = useDemoDrBoardView();
  const { state } = useDemo();
  const identity = demoDrBoardIdentity(scope, state.drBoardViews);
  return <BoardCover title={readyAds ? "Ads prontos" : identity.name} cover={cover} coverImage={coverImage}
    description={readyAds ? "Gerencie os criativos prontos e acompanhe o desempenho dos anúncios." : description ?? demoDrBoardDescriptions[scope] ?? ""}
    save={readyAds ? undefined : saveBoard} leading={readyAds ? <DemoHeaderControls /> : undefined} actions={actions}>
    {children}
  </BoardCover>;
}
