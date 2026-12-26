import { OperationsOverview } from "@/components/operations-overview";
import { buildDemoUsage, demoBoard } from "@/lib/data/demo/demo-data";
import { DemoHeaderControls } from "./demo-shell";
import { DemoPerformance } from "./demo-performance";
import { DemoGreeting } from "./demo-greeting";

export function DemoOverview() {
  return (
    <OperationsOverview
      greeting={<DemoGreeting />}
      board={demoBoard}
      usage={buildDemoUsage()}
      routinesHref="/demo/action-points"
      coverControls={<DemoHeaderControls />}
      illustrative
    >
      <DemoPerformance />
    </OperationsOverview>
  );
}
