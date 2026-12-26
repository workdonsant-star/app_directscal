import { Fragment } from "react";
import { MousePointer2, ScanEye, UserRound, CircleHelp } from "lucide-react";
import { assessStage, type ProcessStage } from "@/lib/contracts/process-map";
import { cn } from "@/lib/utils";

const laneHeight = 142;
const styles = {
  "Automatizável com IA": { icon: MousePointer2, title: "IA · Cursor", color: "border-primary bg-document-info text-document-info-foreground" },
  "IA com revisão": { icon: ScanEye, title: "IA com revisão", color: "border-foreground/30 bg-card" },
  "Execução humana": { icon: UserRound, title: "Manual", color: "border-foreground/30 bg-card" },
  "A avaliar": { icon: CircleHelp, title: "A avaliar", color: "border-dashed border-foreground/40 bg-card" },
};

export function cursorExample(stage: ProcessStage) {
  return `Crie um script que leia “${stage.input || "a entrada da etapa"}”, valide os campos obrigatórios e gere “${stage.output || "a entrega esperada"}”. Se faltar algum campo, liste as pendências antes de gerar a entrega.`;
}

export function ProcessFlow({ stages, onEdit }: {
  stages: ProcessStage[];
  onEdit: (stage: ProcessStage) => void;
}) {
  const owners = [...new Set(stages.map(stage => stage.owner || "Sem responsável"))];
  const nodes: {
    stage: ProcessStage;
    x: number;
    y: number;
    end: number;
    label: keyof typeof styles;
    approval: boolean;
  }[] = [];
  let offset = 184;
  for (const stage of stages) {
    const lane = owners.indexOf(stage.owner || "Sem responsável");
    const label = assessStage(stage).label as keyof typeof styles;
    const approval = stage.review === true;
    const x = offset + 72;
    const y = lane * laneHeight + 86;
    const end = x + 72 + (approval ? 124 : 0);
    offset = end + 56;
    nodes.push({ stage, x, y, end, label, approval });
  }
  const width = Math.max(760, offset + 12);
  const height = owners.length * laneHeight;
  const pct = (value: number) => `${value / width * 100}%`;
  const first = nodes[0];
  const showExample = first.label === "Automatizável com IA" && width >= 900 &&
    nodes.slice(1).every(node => node.y !== first.y);

  return (
    <div className="max-w-full overflow-x-auto rounded-md border" role="region" aria-label="Fluxograma por responsável" tabIndex={0}>
      <div className="relative isolate" style={{ height, minWidth: Math.round(width * 0.8), maxWidth: width * 1.5 }}>
        {owners.map((owner, index) => (
          <div key={owner} className="absolute inset-x-0 border-border even:bg-muted/20 [&:not(:first-child)]:border-t"
            style={{ top: index * laneHeight, height: laneHeight }}>
            <div className="flex h-full items-center border-r bg-muted px-2 text-xs font-medium" style={{ width: pct(128) }}>
              <span className="line-clamp-5 wrap-anywhere" title={owner}>{owner}</span>
            </div>
          </div>
        ))}
        <svg aria-hidden="true" className="absolute inset-0 size-full text-muted-foreground"
          viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" fill="none" stroke="currentColor" strokeWidth="1.4">
          <defs>
            <marker id="flow-arrow" markerWidth="6" markerHeight="6" refX="5.7" refY="3" orient="auto">
              <path d="M0 0 6 3 0 6Z" fill="currentColor" stroke="none" />
            </marker>
          </defs>
          <path d={`M163 ${first.y} H184`} markerEnd="url(#flow-arrow)" />
          {nodes.map(({ stage, x, y, end, approval }, index) => {
            const next = nodes[index + 1];
            const center = end - 49;
            return (
              <g key={stage.id}>
                {approval && (
                  <>
                    <path d={`M${x + 72} ${y} h26`} markerEnd="url(#flow-arrow)" />
                    <path className="fill-muted" d={`M${center} ${y - 34} l49 34 -49 34 -49 -34Z`} />
                    <path strokeDasharray="4 3" d={`M${center} ${y - 34} V${y - 59} H${x} V${y - 35}`} markerEnd="url(#flow-arrow)" />
                  </>
                )}
                <path markerEnd="url(#flow-arrow)" d={next
                  ? `M${end} ${y} h28 V${next.y} h28`
                  : `M${end} ${y} h31`} />
              </g>
            );
          })}
        </svg>
        <span className="absolute -translate-x-1/2 -translate-y-1/2 text-center text-xs" style={{ left: pct(155), top: first.y }}>
          <span className="mx-auto block size-3.5 rounded-full bg-foreground" />
          <span className="absolute left-1/2 mt-2 -translate-x-1/2">Início</span>
        </span>
        {nodes.map(({ stage, x, y, end, label, approval }, index) => {
          const { icon: Icon, title, color } = styles[label];
          return (
            <Fragment key={stage.id}>
              <button type="button" onClick={() => onEdit(stage)}
                title={`${stage.name} · ${label}\n${stage.input} → ${stage.output}`}
                aria-label={`${index + 1}. ${stage.name}, ${stage.owner || "Sem responsável"}, ${label}`}
                className={cn("absolute flex h-[70px] cursor-pointer flex-col items-center justify-center gap-1 rounded-md border px-1 text-center hover:ring-1 focus-visible:ring-2 focus-visible:ring-ring", color)}
                style={{ left: pct(x - 72), width: pct(144), top: y - 35 }}>
                <span className="flex items-center gap-1 text-xs"><Icon className="size-3.5" />{title}</span>
                <span className="line-clamp-2 text-sm leading-4 font-medium wrap-anywhere">{stage.name}</span>
              </button>
              {approval && (
                <>
                  <span className="absolute -translate-x-1/2 -translate-y-1/2 text-xs font-medium" style={{ left: pct(end - 49), top: y }}>Aprovar?</span>
                  <span className="absolute -translate-x-1/2 bg-background px-1 text-xs text-muted-foreground" style={{ left: pct(x + 62), top: y - 67 }}>Não · revisar</span>
                  <span className="absolute text-xs text-muted-foreground" style={{ left: pct(end), top: y - 22 }}>Sim</span>
                </>
              )}
              {index === nodes.length - 1 && (
                <span className="absolute -translate-x-1/2 -translate-y-1/2 text-center text-xs" style={{ left: pct(end + 42), top: y }}>
                  <span className="mx-auto block size-4 rounded-full border-2 border-foreground bg-foreground p-0.5 bg-clip-content" />
                  <span className="absolute left-1/2 mt-2 -translate-x-1/2">Fim</span>
                </span>
              )}
            </Fragment>
          );
        })}
        {showExample && (
          <aside className="absolute right-6 max-w-lg border-l-2 border-primary pl-4 text-sm" style={{ left: pct(420), top: 30 }}>
            <strong className="font-medium">Automatizável com IA · Exemplo para o Cursor</strong>
            <p className="mt-1 line-clamp-3 text-muted-foreground">{cursorExample(first.stage)}</p>
          </aside>
        )}
      </div>
    </div>
  );
}
