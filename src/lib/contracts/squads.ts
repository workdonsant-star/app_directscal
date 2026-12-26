import { z } from "zod";

const id = z.string().trim().min(1);
const position = z.object({ x: z.number(), y: z.number() });
const group = z.object({ id, position: position.optional(), name: z.string().trim().min(1).max(64) });
const unit = group.extend({ tribeId: id });
const assignment = z.object({ personId: id, squadId: id, chapterId: id.nullable() });

export const squadBoardSchema = z
  .object({
    tribes: z.array(
      group.extend({ size: z.object({ width: z.number().min(300), height: z.number().min(180) }).optional() }),
    ),
    squads: z.array(unit.extend({ charter: z.string().trim().max(2000) })),
    chapters: z.array(unit.omit({ position: true })),
    guilds: z.array(group.omit({ position: true }).extend({ people: z.array(id) })),
    assignments: z.array(assignment),
  })
  .refine((board) => {
    const groups = [...board.tribes, ...board.squads, ...board.chapters, ...board.guilds];
    const people = new Set(board.assignments.map((a) => a.personId));
    return (
      new Set(groups.map((g) => g.id)).size === groups.length &&
      people.size === board.assignments.length &&
      [...board.squads, ...board.chapters].every((g) => board.tribes.some((t) => t.id === g.tribeId)) &&
      board.assignments.every((a) => {
        const squad = board.squads.find((s) => s.id === a.squadId);
        return (
          squad &&
          (!a.chapterId || board.chapters.some((c) => c.id === a.chapterId && c.tribeId === squad.tribeId))
        );
      }) &&
      board.guilds.every((g) => new Set(g.people).size === g.people.length && g.people.every((p) => people.has(p)))
    );
  }, "Verifique os vínculos entre pessoas, squads e tribos.");

export type SquadBoardData = z.infer<typeof squadBoardSchema>;
export const emptyBoard: SquadBoardData = { tribes: [], squads: [], chapters: [], guilds: [], assignments: [] };

export function placePerson(
  board: SquadBoardData,
  personId: string,
  squadId: string | null,
  chapterId: string | null,
) {
  const assignments = board.assignments.filter((a) => a.personId !== personId);
  if (squadId) assignments.push({ personId, squadId, chapterId });
  return {
    ...board,
    assignments,
    guilds: squadId
      ? board.guilds
      : board.guilds.map((g) => ({ ...g, people: g.people.filter((p) => p !== personId) })),
  };
}

export type Point = z.infer<typeof position>;
export type SquadGroup = "tribes" | "squads" | "chapters" | "guilds";

export function layoutSquads(board: SquadBoardData): SquadBoardData {
  let left = 0;
  const squads: SquadBoardData["squads"] = [];

  const tribes = board.tribes.map((t) => {
    const teams = board.squads.filter((s) => s.tribeId === t.id);

    const rows = Math.max(2, ...teams.map((s) => board.assignments.filter((a) => a.squadId === s.id).length));
    const bottom = 246 + rows * 52;
    const position = t.position ?? { x: left, y: 0 };
    const size = t.size ?? {
      width: 44 + Math.max(2, teams.length) * 300,
      height: bottom,
    };
    teams.forEach((s, i) =>
      squads.push({ ...s, position: s.position ?? { x: position.x + 32 + i * 300, y: position.y + 80 } }),
    );
    left = Math.max(left, position.x + size.width + 64);
    return { ...t, position, size };
  });
  return { ...board, tribes, squads };
}

export function shiftGroup(board: SquadBoardData, kind: SquadGroup, id: string, delta: Point) {
  const next = layoutSquads(board);
  for (const key of ["tribes", "squads"] as const) {
    for (const item of next[key]) {
      if (item.position && (item.id === id || (kind === "tribes" && "tribeId" in item && item.tribeId === id))) {
        item.position = { x: item.position.x + delta.x, y: item.position.y + delta.y };
      }
    }
  }
  return next;
}

export function setChapterMembers(board: SquadBoardData, chapterId: string, people: string[]) {
  const selected = new Set(people);
  return {
    ...board,
    assignments: board.assignments.map((a) => {
      if (selected.has(a.personId)) return { ...a, chapterId };
      return a.chapterId === chapterId ? { ...a, chapterId: null } : a;
    }),
  };
}

export const squadSnapshot = z.strictObject({
  revision: z.int().nonnegative(),
  board: squadBoardSchema,
});
export type SquadSnapshot = z.infer<typeof squadSnapshot>;
