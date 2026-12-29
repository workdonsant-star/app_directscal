"use client";
import { Button } from "@/components/ui/button";
import { useToday } from "./today-context";
import { founderDecisionId } from "./founder-today-data";
import type { managerQueue } from "./today-data";

export function TodayDecisionActions({ decision }: { decision: (typeof managerQueue)[number] }) {
  const { answer } = useToday();
  return (
    <div className="flex flex-wrap gap-1.5">
      {decision.row === "rota" ? ["4.500", "3.000", "6.000"].map((amount, i) => (
        <Button key={amount} size="sm" variant={i ? "secondary" : "default"}
          onClick={() => answer(decision.row, "Teto definido em R$ " + amount)}>
          R$ {amount}
        </Button>
      )) : (
        <>
          <Button size="sm" onClick={() => answer(decision.row, decision.done)}>{decision.ok}</Button>
          {decision.row !== founderDecisionId && (
            <Button size="sm" variant="secondary" onClick={() => answer(decision.row, "Revisão solicitada")}>
              Pedir revisão
            </Button>
          )}
        </>
      )}
    </div>
  );
}
