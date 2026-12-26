"use client";

import { AppPage } from "@/components/app-page";
import { demoDrResolvedTasks } from "@/lib/data/demo/demo-dr-offer-summary";
import { DemoDrBoard } from "./demo-dr-board";
import { DemoDrBoardViewProvider } from "./demo-dr-board-settings";
import { useDemo } from "./demo-store";

export function DemoDrReadyAds({ localOrigin }: { localOrigin?: string }) {
  const { state } = useDemo();
  return (
    <AppPage className="min-w-0 gap-7">
      <DemoDrBoardViewProvider scope="all" readyAds>
        <DemoDrBoard localMetaOrigin={localOrigin} tasks={demoDrResolvedTasks(state)} onOfferChange={() => {}} />
      </DemoDrBoardViewProvider>
    </AppPage>
  );
}
