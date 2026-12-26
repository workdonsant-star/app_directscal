import { useId } from "react";
import type { SquadBoardData } from "@/lib/contracts/squads";

export function squadOverlays(board: SquadBoardData) {
  const rows = board.squads
    .flatMap((s) =>
      board.assignments
        .filter((a) => a.squadId === s.id)
        .map((a, index) => ({
          ...a,
          x: s.position!.x,
          y: s.position!.y + 95 + 52 * index,
        })),
    )
    .sort((a, b) => a.x - b.x || a.y - b.y);
  return [
    ...board.chapters.map((c) => ({
      ...c,
      kind: "chapters" as const,
      rows: rows.filter((a) => a.chapterId === c.id),
    })),
    ...board.guilds.map((g) => ({
      ...g,
      kind: "guilds" as const,
      rows: rows.filter((a) => g.people.includes(a.personId)),
    })),
  ];
}

type Overlay = ReturnType<typeof squadOverlays>[number];

// A máscara recorta o interior da união e evita traços internos entre participantes vizinhos.
export function SquadOverlay({ group, highlight }: { group: Overlay; highlight: boolean }) {
  const mask = useId();
  const guild = group.kind === "guilds";
  const inset = guild ? 5 : 12;
  const radius = guild ? 24 : 20;
  const color = guild ? "var(--chart-1)" : "var(--chart-3)";
  const boxes = group.rows.map(({ x, y }) => ({
    x: x + inset,
    y: y - radius,
    width: 280 - 2 * inset,
    height: radius * 2,
    rx: radius,
  }));
  for (const row of group.rows) {
    const neighbor = group.rows.find(
      (r) => r.x - row.x >= 280 && r.x - row.x <= 360 && Math.abs(r.y - row.y) <= 54,
    );
    if (!neighbor) continue;
    const start = row.x + 240,
      end = neighbor.x + 40,
      mid = (start + end) / 2;
    if (row.y === neighbor.y) {
      boxes.push({ x: start, y: row.y - radius, width: end - start, height: radius * 2, rx: 0 });
    } else {
      const gap = Math.min(10, (neighbor.x - row.x - 260) / 2);
      boxes.push(
        { x: start, y: row.y - radius, width: mid + gap - start, height: 2 * radius, rx: 8 },
        { x: mid - gap, y: neighbor.y - radius, width: end - mid + gap, height: 2 * radius, rx: 8 },
        {
          x: mid - gap,
          y: Math.min(row.y, neighbor.y) - 12,
          width: gap * 2,
          height: Math.abs(row.y - neighbor.y) + 24,
          rx: 6,
        },
      );
    }
  }
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)) - 6,
    y = Math.min(...boxes.map((b) => b.y)) - 6;
  const width = Math.max(...boxes.map((b) => b.x + b.width)) - x + 6,
    height = Math.max(...boxes.map((b) => b.y + b.height)) - y + 6;
  return (
    <svg
      aria-hidden
      data-overlay={group.kind}
      className="pointer-events-none absolute z-10"
      style={{ left: x, top: y, width, height }}
      viewBox={[x, y, width, height].join(" ")}
    >
      <mask id={mask} maskUnits="userSpaceOnUse" x={x} y={y} width={width} height={height}>
        <rect x={x} y={y} width={width} height={height} fill="white" />
        {boxes.map((box, i) => (
          <rect key={i} {...box} fill="black" />
        ))}
      </mask>
      <g mask={"url(#" + mask + ")"} stroke={color} strokeWidth={highlight ? 5 : 3} fill="none">
        {boxes.map((box, i) => (
          <rect key={i} {...box} />
        ))}
      </g>
    </svg>
  );
}
