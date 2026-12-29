"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FounderToday } from "./founder-today";
import { Today } from "./today";
import { useToday } from "./today-context";
import { OperationsOverview } from "@/components/operations-overview";
import { buildDemoUsage, demoBoard } from "@/lib/data/demo/demo-data";
import { DemoPerformance } from "./demo-performance";
import { PeopleResults } from "./work-results";

export function DemoOverview() {
  return <Suspense><OverviewContent /></Suspense>;
}

function OverviewContent() {
  const params = useSearchParams();
  const { person, founder } = useToday();
  if (founder) return <FounderToday />;
  const panel = params.get("painel");
  const selected = params.get("iniciativa");
  if (person || panel !== "analytics") return <Today key={JSON.stringify([person, selected, panel])} selected={selected} work={!!person && panel === "trabalho"} />;
  return (
    <OperationsOverview
      greeting="Analytics"
      people={<PeopleResults />}
      board={demoBoard}
      usage={buildDemoUsage()}
      routinesHref="/demo/action-points"
      illustrative
    >
      <DemoPerformance />
    </OperationsOverview>
  );
}
