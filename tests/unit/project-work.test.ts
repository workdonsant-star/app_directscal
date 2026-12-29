import { describe, expect, it, vi } from "vitest";
import { projectWorkQuery, type ProjectWorkSources } from "@/lib/contracts/project-work";
import { resolveProjectWork } from "@/lib/data/project-work";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));
vi.mock("@/lib/data/work-pipelines", () => ({}));

const id = () => crypto.randomUUID();
const readAt = "2027-01-02T13:00:00.000Z";
const request = { offer: "Aurora", batch: 12 };
const offer = { id: id(), title: "Aurora", code: "AUR", version: 1, pipelineId: id(), pipeline: "Copywriting" };
const task = {
  id: id(), version: 2, pipelineId: offer.pipelineId, pipeline: offer.pipeline, boardVersion: 1,
  stageId: id(), stage: "Revisão", done: false, title: "Criativo", assignee: null, assigneeId: null,
  inOffer: true, kind: "creative", batch: 12, ad: 45, hook: 1, dependencies: [], parentId: null,
  originalDeadline: "2027-01-07", deadline: "2027-01-08", dueTime: "10:00", updatedAt: readAt,
  enteredAt: "2027-01-02T12:00:00.000Z", samples: 3, median: 7200,
};
const sources: ProjectWorkSources = { offers: [offer], readAt, tasks: [task], transfers: [], commitments: [] };

describe("fontes do Gestor", () => {
  it("recusa seletores incompletos, duplicação de origem e tentativa de atribuir alçada", () => {
    for (const value of [{}, { offer: " " }, { offer: "Aurora", offerId: id() }, { offer: "Aurora", batch: "0" },
      { offer: "Aurora", batch: "12.5" }, { offer: "Aurora", actorId: id() }])
      expect(projectWorkQuery.safeParse(value).success).toBe(false);
    expect(projectWorkQuery.parse({ offer: " Aurora ", batch: "12" })).toEqual(request);
  });
  it("separa compromisso e mediana, explicando a lacuna com histórico insuficiente ou tempo ultrapassado", () => {
    for (const [samples, median, reason, at] of [
      [3, 7200, "median", "2027-01-02T14:00:00.000Z"], [2, 7200, "insufficient_history", null],
      [3, 3500, "elapsed", null], [0, null, "insufficient_history", null],
    ] as const) {
      const answer = resolveProjectWork(request, { ...sources, tasks: [{ ...task, samples, median }] });
      expect(answer).toMatchObject({ status: "found", tasks: [{
        originalDeadline: "2027-01-07", deadline: "2027-01-08", forecast: { at, reason },
      }] });
    }
  });
  it("conta uma única peça até a conclusão do vídeo e conserva os IDs de passagem", () => {
    const video = { ...task, id: id(), inOffer: false, pipelineId: id(), pipeline: "Vídeo", batch: null };
    const pair = { sourceId: task.id, videoId: video.id, returned: false };
    for (const [done, returned, completed] of [[false, false, 0], [true, false, 1], [true, true, 0]] as const) {
      const transfers = [{ ...pair, returned }];
      const answer = resolveProjectWork(request, {
        ...sources, transfers, tasks: [{ ...task, done: true }, { ...video, done }],
      });
      expect(answer).toMatchObject({ status: "found", transfers, progress: { pieces: 1, completed } });
    }
  });
  it("não adivinha referências por título nem mistura outras levas com a consulta", () => {
    const other = { ...task, id: id(), batch: 2, title: "Leva 12 da Aurora" };
    const result = { ...sources, tasks: [other, task] };
    expect(resolveProjectWork({ ...request, itemId: other.id }, result).status).toBe("unavailable");
    expect(resolveProjectWork({ ...request, batch: 7 }, result).status).toBe("unavailable");
    expect(resolveProjectWork(request, { ...result, offers: [offer, { ...offer, id: id() }] })).toEqual({
      status: "clarify", readAt, message: expect.any(String), choices: expect.any(Array),
    });
  });
});
