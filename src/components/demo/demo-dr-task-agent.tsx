import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { specialistNames, type DemoTaskAgentWork } from "@/lib/data/demo/demo-specialists";
import { AgentMark } from "./agent-conversation";

export function DemoDrTaskAgent({ work, onOpen }: {
  work: DemoTaskAgentWork;
  onOpen?: (trigger: HTMLButtonElement) => void;
}) {
  const name = specialistNames[work.agent];
  const activity = `${work.action} ${work.subject}`;
  const mark = (
    <span className="relative inline-flex shrink-0" aria-hidden="true">
      <AgentMark agent={work.agent} />
      <span className="absolute right-0 bottom-0 size-1.5 rounded-full bg-chart-positive ring-1 ring-background" />
    </span>
  );

  if (!onOpen) {
    return (
      <div className="flex items-center gap-2 text-sm">
        {mark}
        <p><span className="font-medium">{name}</span> <span className="text-muted-foreground">· {activity}</span></p>
      </div>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger type="button" onClick={event => onOpen(event.currentTarget)}
        aria-label={`${name} · ${activity}. Abrir comentários`}
        className="relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-sm text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        {mark}{work.action}
      </TooltipTrigger>
      <TooltipContent className="flex-col items-start gap-0.5">
        <span className="font-medium">{name}</span>
        <span>{activity}</span>
      </TooltipContent>
    </Tooltip>
  );
}
