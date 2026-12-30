import { expect, it } from "vitest";
import { bellRead, bellPage, bellFeed } from "@/lib/contracts/project-bell";
import { taskLink } from "@/lib/project-team";

const id = () => crypto.randomUUID();
const source = { id: id(), pipelineId: id(), title: "Narração", commentId: id() };
const group = { groupId: id(), id: id(), kind: "mention", unread: true,
  createdAt: "2027-01-01T14:00:00+00:00", sources: [source] };
const feed = { unread: 1, more: false, groups: [group] };

it("aceita apenas cursores e ocorrências do sino, sem escolher destinatário ou aprovar", () => {
  expect(bellPage.parse({ before: group.id })).toEqual({ before: group.id });
  expect(bellPage.safeParse({ before: "x" }).success).toBe(false);
  expect(bellRead.parse({ id: group.id })).toEqual({ id: group.id });
  for (const field of ["recipient", "actor", "organization", "action", "decision", "channel"]) {
    expect(bellRead.safeParse({ id: group.id, [field]: id() }).success).toBe(false);
  }
});

it("só compõe a origem local de uma tarefa autorizada e rejeita uma página sem fontes", () => {
  expect(bellFeed.parse(feed)).toEqual(feed);
  expect(taskLink(source)).toBe("/operacoes/esteiras?esteira=" + source.pipelineId + "&tarefa=" + source.id);
  for (const change of [{ sources: [] }, { sources: [{ ...source, url: "https://example.org" }] },
    { kind: "reminder" }, { groupKey: "privado" }]) {
    expect(bellFeed.safeParse({ ...feed, groups: [{ ...group, ...change }] }).success).toBe(false);
  }
});
