"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ProjectOverview } from "@/components/initiatives/project-overview";
import type { ExecutiveCardMetric } from "@/components/omdx/overview-executive-cards";
import {
  DEMO_TODAY,
  demoOnTimeBaseline,
  demoProjects,
  demoProjectsSummary,
  demoWeekDeliveries,
} from "@/lib/data/demo/demo-projects";

export function DemoProjects() {
  const summary = demoProjectsSummary();
  const metrics: ExecutiveCardMetric[] = [
    {
      title: "No prazo",
      value: `${summary.onTimePct}%`,
      classification: "Atenção",
      description: "Projetos rodando sem atraso projetado.",
      caption: `${summary.onTime} de ${summary.running} · ${demoOnTimeBaseline}% no fim do setup`,
    },
    {
      title: "Entregas da semana",
      value: `${demoWeekDeliveries.done} / ${demoWeekDeliveries.planned}`,
      classification: "Atenção",
      description: "Etapas entregues sobre as previstas até sexta.",
      caption: `${demoWeekDeliveries.planned - demoWeekDeliveries.done} vencem até sexta`,
    },
    {
      title: "Bloqueios abertos",
      value: String(summary.blocked),
      classification: "Crítico",
      description: "Projetos parados aguardando outra área.",
      caption: summary.blocked ? `Mais antigo há ${summary.oldestBlockDays} dias` : "Nenhum bloqueio",
    },
    {
      title: "Atraso médio",
      value: `${summary.averageDelay.toLocaleString("pt-BR")} dias`,
      classification: "Atenção",
      description: "Média de atraso dos projetos atrasados.",
      caption: "Nos projetos atrasados",
    },
  ];

  return (
    <ProjectOverview
      items={demoProjects}
      today={DEMO_TODAY}
      metrics={metrics}
      actions={(project) =>
        project.status === "rodando" ? (
          <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
            <Button size="sm" nativeButton={false} render={<Link href="/demo/projetos" />}>
              Definir novo prazo
            </Button>
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/demo/agente" />}>
              Falar com {project.owner.name.split(" ")[0]}
            </Button>
          </div>
        ) : null
      }
    />
  );
}
