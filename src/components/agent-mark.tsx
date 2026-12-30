import { BoardIcon } from "@/components/board-icon";
import { cn } from "@/lib/utils";
import styles from "./workspace-navigation.module.css";

const icons = {
  projetos: { icon: "layers", color: "blue" },
  operacoes: { icon: "chart-no-axes-combined", color: "teal" },
  processos: { icon: "book-open", color: "purple" },
} as const;

export function AgentMark({ agent, large }: { agent: keyof typeof icons; large?: boolean }) {
  return (
    <BoardIcon
      offer={icons[agent]}
      className={cn(styles.agentMark, "rounded-full bg-current/15 dark:bg-current/20", large ? "size-8 p-[7px]" : "size-5.5! p-1")}
    />
  );
}
