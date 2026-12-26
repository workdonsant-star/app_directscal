import Link from "next/link";
import { X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export const performanceAlerts = [
  { id: "analise", pipeline: "trafego", status: "Em revisão", title: "Testes em análise" },
  { id: "fila", pipeline: "trafego", status: "A fazer", title: "Fila de testes" },
  { id: "ajustes", pipeline: "copywriting", status: "Ajuste", title: "Ajustes em copy" },
] as const;

export function performanceAlert(pipeline: string | undefined, id: string | null) {
  return performanceAlerts.find(alert => alert.pipeline === pipeline && alert.id === id);
}

export function ClearPerformanceAlert({ title, href }: { title: string; href: string }) {
  return <Link href={href} className={buttonVariants({ variant:"outline", size:"sm" })}
    aria-label={`Limpar alerta: ${title}`}>{title}<X aria-hidden="true" /></Link>;
}
