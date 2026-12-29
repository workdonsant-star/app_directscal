"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { demoDrCurrentAuthor, useDemo } from "./demo-store";
import { initiatives, todayScenario } from "./today-data";
import { founderCommitments, founderDecision } from "./founder-today-data";
import type { DemoDelivery } from "./agent-models";
import type { DemoSpecialist } from "@/lib/contracts/local-agents";

function useScenario(home: boolean, selected: string | null) {
  const { state } = useDemo();
  const person = state.previewPersonId;
  const [panel, setPanel] = useState<"turn" | DemoSpecialist | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<DemoSpecialist, string>>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [levels, setLevels] = useState<Record<string, string>>({});
  const [deliveries, setDeliveries] = useState<Record<string, DemoDelivery>>({});
  const [reviews, setReviews] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<string[]>([]);
  // Os links dos agentes também apontam para iniciativas fora dos cinco combinados.
  const portfolioOnly = initiatives.some(row => row.id === selected) && !founderCommitments.some(row => row.id === selected);
  const founder = home && !person && !portfolioOnly;
  const { tasks, queue, pending, rows } = todayScenario(person, sent, answers, founder ? [founderDecision] : undefined);
  return {
    person,
    founder,
    name: demoDrCurrentAuthor(state),
    levels, setLevels, reviews, setReviews,
    deliveries, setDeliveries,
    open: panel === "turn",
    setOpen: (show: boolean) => setPanel(show ? "turn" : null),
    agent: person || panel === "turn" ? null : panel,
    setPanel,
    drafts,
    setDrafts,
    rows,
    decisionRows: founder ? founderCommitments : rows,
    tasks,
    queue,
    pending,
    answers,
    answer: (row: string, value: string) => setAnswers((prev) => ({ ...prev, [row]: value })),
    sent,
    deliver: (row: string) => setSent((prev) => (prev.includes(row) ? prev : [...prev, row])),
    reset: () => {
      setLevels({});
      setDeliveries({});
      setReviews({});
      setAnswers({});
      setSent([]);
      setPanel(null);
      setDrafts({});
    },
  };
}
const Context = createContext<ReturnType<typeof useScenario> | null>(null);
export function TodayProvider({ children, home = false, selected = null }: { children: ReactNode; home?: boolean; selected?: string | null }) {
  return <Context.Provider value={useScenario(home, selected)}>{children}</Context.Provider>;
}
export function useToday() {
  const value = useContext(Context);
  if (!value) throw Error("Hoje requer o contexto da demo.");
  return value;
}
