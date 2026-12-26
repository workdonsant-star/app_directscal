"use client";

import { PerformancePanel } from "@/components/performance-panel";
import { demoDrHref, type DemoDrPipelineId } from "@/lib/data/demo/demo-dr-operations";
import {
  buildDemoDrAllocation, buildDemoDrStatusFlow, demoDrResolvedTasks, demoDrStatusHistory,
} from "@/lib/data/demo/demo-dr-offer-summary";
import { demoDrPipelineSettings } from "@/lib/data/demo/demo-state";
import { useDemoDrNow } from "./demo-dr-lead-time";
import { demoDrOfferChartClass, demoDrStatusViews } from "./demo-dr-statuses";
import { updateDemo, useDemo } from "./demo-store";

const board = (pipeline: DemoDrPipelineId) => demoDrHref("esteiras", undefined, undefined, pipeline);

export function DemoPerformance() {
  const { state } = useDemo();
  const now = useDemoDrNow();
  if (now === null) return <div className="h-96 rounded-xl bg-card" aria-label="Carregando indicadores" />;
  const date = new Date(now);
  const month = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0")].join("-");
  const capacity = state.testCapacity?.[month] ?? (month === "2026-12" ? { offers: 3, creatives: 16 } : {});
  const allocation = buildDemoDrAllocation(state, now, month);
  const tasks = demoDrResolvedTasks(state).filter(task => !state.drArchivedTaskIds?.includes(task.id)
    && !state.drDeletedPipelineIds?.includes(task.pipeline));
  const production = tasks.filter(task => task.pipeline === "copywriting" || task.pipeline === "video");
  const traffic = tasks.filter(task => task.pipeline === "trafego" && (task.creative || state.drCreatedTasks?.some(created => created.id === task.id && created.taskType !== "operational")));
  return <PerformancePanel {...{ now, month, capacity, traffic, production, board }}
    saveCapacity={value => updateDemo(current => ({
      ...current, testCapacity: { ...current.testCapacity, [month]: value },
    }))}
    history={id => demoDrStatusHistory(state, id)}
    cost={id => {
      const entry = allocation.byOffer.get(id);
      return allocation.structure && entry?.count ? entry.cents : undefined;
    }}
    flow={(ids, ads) => ({
      series: buildDemoDrStatusFlow(state, ids, now).slice(-14),
      statuses: demoDrStatusViews(demoDrPipelineSettings(state, ads ? "trafego" : "copywriting"))
        .filter(status => !status.deleted).map(({ id, name }) => ({
          id, name, colorClass: demoDrOfferChartClass(ads ? "creative" : "production", id),
        })),
    })}
  />;
}
