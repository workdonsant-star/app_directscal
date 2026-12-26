"use client";

import { useEffect } from "react";
import { updateDemo } from "./demo-store";
import { applyDemoTaskFollowupTest, demoTaskFollowupTestReceiptSchema } from "@/lib/data/demo/demo-task-followup-test";

export function useDemoFollowup() {
 useEffect(() => {
  if (process.env.NODE_ENV !== "development" || process.env.NEXT_PUBLIC_SYMBACH_TASK_FOLLOWUP_TEST !== "1" || !["localhost", "127.0.0.1"].includes(location.hostname)) return;
  let stopped = false;
  async function receive() {
   try {
    const response = await fetch("/api/internal/demo-task-followup", { cache: "no-store" });
    if (response.status !== 200 || stopped) return;
    const receipt = demoTaskFollowupTestReceiptSchema.safeParse(await response.json());
    if (receipt.success && !stopped) {
     stopped = true;
     updateDemo(current => applyDemoTaskFollowupTest(current, receipt.data));
    }
   } catch { /* Retry while the isolated test is active. */ }
  }
  void receive();
  const timer = window.setInterval(() => { if (!stopped) void receive(); }, 2500);
  return () => { stopped = true; window.clearInterval(timer); };
 }, []);
}
