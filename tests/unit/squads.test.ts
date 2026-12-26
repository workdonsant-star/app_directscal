import { expect, it } from "vitest";
import {
  emptyBoard,
  setChapterMembers,
  layoutSquads,
  shiftGroup,
  placePerson,
  squadBoardSchema,
} from "@/lib/contracts/squads";

const board = squadBoardSchema.parse({
  ...emptyBoard,
  tribes: [
    { id: "a", name: "Produto" },
    { id: "b", name: "Comercial" },
  ],
  squads: [
    { id: "s1", tribeId: "a", name: "Ativação", charter: "Aumentar o uso" },
    { id: "s2", tribeId: "b", name: "Vendas", charter: "" },
  ],
  chapters: [{ id: "c", tribeId: "a", name: "Design" }],
  assignments: [{ personId: "p", squadId: "s1", chapterId: "c" }],
  guilds: [{ id: "g", name: "Pesquisa", people: ["p"] }],
});

it("preserva guildas ao trocar de tribo e desfaz vínculos ao retirar a pessoa", () => {
  const moved = squadBoardSchema.parse(placePerson(board, "p", "s2", null));
  expect(moved.assignments).toEqual([{ personId: "p", squadId: "s2", chapterId: null }]);
  expect(moved.guilds).toEqual(board.guilds);
  expect(placePerson(moved, "p", null, null).guilds[0].people).toEqual([]);
});

it("recusa chapter de outra tribo, vínculos órfãos e alocação duplicada", () => {
  for (const invalid of [
    placePerson(board, "p", "s2", "c"),
    { ...board, tribes: [] },
    { ...board, assignments: [] },
    { ...board, assignments: [...board.assignments, ...board.assignments] },
  ])
    expect(squadBoardSchema.safeParse(invalid).success).toBe(false);
});

it("posiciona quadros antigos e move só os componentes da tribo", () => {
  const initial = layoutSquads(board);
  const moved = shiftGroup(initial, "tribes", "a", { x: -80, y: 40 });
  expect(moved.tribes[0].position).toEqual({ x: -80, y: 40 });
  expect(moved.squads[0].position).toEqual({ x: -48, y: 120 });
  expect(moved.chapters).toEqual(initial.chapters);
  expect(moved.squads[1]).toEqual(initial.squads[1]);
  expect(moved.guilds).toEqual(initial.guilds);
  expect(initial.tribes[0].position).toEqual({ x: 0, y: 0 });
  expect(squadBoardSchema.parse(JSON.parse(JSON.stringify(moved)))).toEqual(moved);
});

it("troca o chapter sem mudar squad ou guildas e permite desmarcar participantes", () => {
  const initial = { ...board, chapters: [...board.chapters, { id: "d", tribeId: "a", name: "Conteúdo" }] };
  const moved = squadBoardSchema.parse(setChapterMembers(initial, "d", ["p"]));
  expect(moved.assignments).toEqual([{ personId: "p", squadId: "s1", chapterId: "d" }]);
  expect(moved.guilds).toEqual(initial.guilds);
  expect(setChapterMembers(moved, "d", []).assignments[0].chapterId).toBeNull();
  expect(board.assignments[0].chapterId).toBe("c");
});

it("ignora posições antigas de chapters e guildas e mantém os participantes", () => {
  const position = { x: 40, y: 80 };
  const restored = squadBoardSchema.parse({
    ...board,
    chapters: [{ ...board.chapters[0], position }],
    guilds: [{ ...board.guilds[0], position }],
  });
  expect(restored).toEqual(board);
});
