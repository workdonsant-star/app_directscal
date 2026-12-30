"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { overviewSchema } from "@/lib/contracts/work-overview";
import { Button } from "@/components/ui/button";
import { request } from "./client";

export function OperationsBrief({ close }: { close: () => void }) {
  const [overview, set] = useState<ReturnType<typeof overviewSchema.parse> | null>();
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const date = new Date();
    const month = date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
    let current = true;
    request("overview?month=" + month).then(value => {
      if (current) set(overviewSchema.parse(value));
    }).catch(() => { if (current) set(null); });
    return () => { current = false; };
  }, [revision]);
  const stages = new Map<string, number>();
  for (const task of overview?.tasks ?? []) {
    const latest = task.events.at(-1);
    if (!latest || latest.archived || latest.completed) continue;
    stages.set(task.pipeline, (stages.get(task.pipeline) ?? 0) + 1);
  }
  return <div className="space-y-5 overflow-y-auto text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-medium">Tarefas em aberto</h3>
      <Button variant="ghost" size="sm" onClick={() => { set(undefined); refresh(n => n + 1); }}>Atualizar</Button>
    </div>
    {overview === null ? <p role="alert">Não foi possível carregar a operação.</p> : !overview ? <p role="status">Consultando esteiras…</p>
      : stages.size ? <dl className="space-y-3">{Array.from(stages, ([name, count]) =>
        <div key={name} className="flex justify-between gap-2"><dt>{name}</dt><dd className="font-semibold tabular-nums">{count}</dd></div>)}</dl>
      : <p>Nenhuma tarefa em aberto.</p>}
    {[
      ["Ver Analytics","/inicio?painel=analytics"], ["Acompanhar rotinas","/action-points"], ["Consultar custos","/configuracoes/custos"],
    ].map(([title, href]) => <Link key={href} className="flex items-center justify-between gap-2 hover:underline" href={href} onClick={close}>
      {title}<ArrowUpRight className="size-4" />
    </Link>)}
  </div>;
}
