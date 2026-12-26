import { expect, test, type APIRequestContext } from "@playwright/test";

type Person = { id: string; path: string; fresh?: string };
const teams: Person[][] = JSON.parse(process.env.DIRECTSCAL_E2E_TEAMS ?? "[]");
test.skip(
  process.env.DIRECTSCAL_E2E_DISPOSABLE !== "true" || teams.length !== 2,
  "Exige duas equipes descartáveis.",
);
const root = "/api/operations/";
const items = root + "items";
const pipelines = root + "pipelines";

for (const [index, team] of teams.entries()) {
  const company = index ? "B" : "A";
  test(
    "Empresa " + company + " mantém a peça entre sessões e isola a outra empresa",
    async ({ browser, baseURL, playwright }, info) => {
      test.setTimeout(155000);
      const sessions: APIRequestContext[] = [];
      const session = async (person: Person) => {
        const client = await playwright.request.newContext({ baseURL, storageState: person.path });
        sessions.push(client);
        return client;
      };
      const ui = await browser.newPage({
        baseURL,
        storageState: team[0].path,
        viewport: index ? { width: 1024, height: 768 } : { width: 1440, height: 900 },
        colorScheme: index ? "dark" : "light",
      });
      try {
        const owner = ui.request;
        const digest = await owner.get(root + "digest?day=2026-12-23");
        expect(digest.status(), await digest.text()).toBe(200);
        const { routines } = await digest.json();
        expect(routines).toHaveLength(index ? 1 : 2);
        for (const routine of routines)
          expect(routine).toMatchObject(
            index
              ? { title: "Conferência da equipe B", status: "parcial" }
              : { title: "Revisão semanal", status: "bloqueado" },
          );
        expect(await digest.text()).not.toMatch(/Amostra reservada|dado privado/);
        const foreign = await session(teams[1 - index][0]);
        const post = async (url: string, data: object) => {
          const response = await owner.post(url, { data });
          expect(response.status(), await response.text()).toBe(201);
          return response.json();
        };
        const participants = Object.fromEntries(
          team.slice(1).map(({ id }, i) => [id, i < 3 ? "leader" : "member"]),
        );
        const stages = ["Entrada", "Ajuste", "Concluída"].map((title, i) => ({
          id: crypto.randomUUID(),
          title,
          completed: i === 2,
        }));
        const title = "Produção " + company;
        const create = async (title: string) =>
          (await post(pipelines, { action: "create", title, stages, participants })).id as string;
        const pipelineId = await create(title);
        const destination = await create("Edição " + company);
        const people = await Promise.all(team.slice(1).map(session));
        for (const [i, person] of people.entries()) {
          const response = await person.get(pipelines);
          expect(response.status()).toBe(200);
          expect((await response.json()).pipelines).toContainEqual(
            expect.objectContaining({ id: pipelineId, role: i < 3 ? "leader" : "member" }),
          );
        }
        const editor = people[3];
        const base = { action: "create", pipelineId, stageId: stages[0].id };
        const [{ id: offerId }] = await post(items, [
          { ...base, kind: "offer", title: "Oferta " + company, code: "BET" + company, productId: null },
        ]);
        const task = { ...base, offerId, kind: "task", assigneeId: team[4].id };
        const [{ id: parentId }] = await post(items, [
          { ...task, title: "Lote " + company, taskType: "creative_batch" },
        ]);
        const [source] = await post(items, [
          { ...task, title: "Peça " + company, taskType: "creative", parentId },
        ]);
        const comments = root + "comments?itemId=" + source.id;
        const files = root + "attachments?itemId=" + source.id;
        const message = "Rever a abertura " + company;
        await post(comments, { action: "create", body: message });
        expect(
          (
            await owner.post(files, {
              headers: { "Content-Type": "text/plain", "X-File-Name": "roteiro.txt" },
              data: message,
            })
          ).status(),
        ).toBe(201);
        const download = files + "&id=" + (await (await owner.get(files)).json())[0].id;
        const detail = items + "?pipelineId=" + pipelineId + "&id=" + source.id;
        const read = async (actor: APIRequestContext, url: string) => {
          const response = await actor.get(url);
          expect(response.status()).toBe(200);
          return (await response.json())[0];
        };
        const submit = async (actor: APIRequestContext, command: object) => {
          const response = await actor.patch(items, { data: [command] });
          expect(response.status(), await response.text()).toBe(200);
          return (await response.json())[0];
        };
        const send = { action: "send", pipelineId, destination, id: source.id };
        const video = await submit(owner, { ...send, version: (await read(owner, detail)).version });
        const videoUrl = items + "?pipelineId=" + destination + "&id=" + video.id;
        await submit(editor, {
          action: "return",
          pipelineId: destination,
          id: video.id,
          version: (await read(editor, videoUrl)).version,
          reason: message,
        });
        expect((await submit(owner, { ...send, version: (await read(owner, detail)).version })).id).toBe(
          video.id,
        );
        expect(team[4].fresh).toBeTruthy();
        const reopened = await session({ ...team[4], path: team[4].fresh! });
        const copy = await read(reopened, detail);
        expect(copy.transfer.history).toHaveLength(3);
        expect((await read(reopened, videoUrl)).transfer.history).toEqual(copy.transfer.history);
        expect(await (await reopened.get(comments)).text()).toContain(message);
        expect(await (await reopened.get(download)).text()).toBe(message);
        await ui.goto("/ativos-de-gestao");
        const table = ui.getByRole("table", { name: "Ativos de gestão" });
        await expect(table).toContainText(index ? "Manual da equipe B" : "Conferir roteiro");
        await expect(table).not.toContainText(index ? "Conferir roteiro" : "Manual da equipe B");
        await ui.screenshot({
          path: info.outputPath("biblioteca-" + company + ".png"),
          animations: "disabled",
        });
        await ui.goto("/operacoes/esteiras?esteira=" + pipelineId);
        await expect(ui.getByRole("button", { name: "Lote " + company, exact: true })).toBeVisible();
        await ui.screenshot({ path: info.outputPath("jornada-" + company + ".png"), animations: "disabled" });
        const remaining = Object.fromEntries(
          Object.entries(participants).filter(([id]) => id !== team[4].id),
        );
        for (const [id, name] of [
          [pipelineId, title],
          [destination, "Edição " + company],
        ]) {
          const result = await owner.patch(pipelines, {
            data: { id, title: name, stages, participants: remaining, version: 1, action: "update" },
          });
          expect(result.status(), await result.text()).toBe(200);
        }
        for (const actor of [editor, reopened, foreign]) {
          for (const url of [detail, videoUrl, comments, download]) {
            const denied = await actor.get(url);
            expect(denied.status(), url).toBe(403);
            expect(await denied.text()).not.toContain(message);
          }
        }
        expect((await read(people[0], detail)).transfer.history).toHaveLength(3);
      } finally {
        await Promise.all(sessions.map((s) => s.dispose()));
        await ui.close();
      }
    },
  );
}
