import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

export async function reviewCompanies(baseURL, sessions, headless) {
  assert.match(baseURL, /^http:\/\/127\.0\.0\.1:\d+$/);
  const browser = await chromium.launch({ headless });
  try {
    const pages = [];
    for (const [index, storageState] of sessions.entries()) {
      const context = await browser.newContext({
        baseURL, storageState, serviceWorkers: "block",
        colorScheme: index === 1 ? "dark" : "light",
        viewport: { width: 1440, height: 900 },
      });
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
      pages.push(await context.newPage());
    }
    const [owner, member, other] = pages;
    const response = await owner.request.get("/api/operations/pipelines?include=items");
    assert.equal(response.status(), 200);
    const workspace = await response.json();
    const video = workspace.pipelines.find(board => board.title === "Vídeo");
    const task = workspace.rows.find(item => item.title === "VSL 1");
    assert.ok(video && task);
    const detail = "/api/operations/items?pipelineId=" + video.id + "&id=" + task.id;
    assert.equal((await member.request.get(detail)).status(), 200);
    assert.equal((await other.request.get(detail)).status(), 403);

    const board = "/operacoes/esteiras?esteira=" + video.id;
    for (const page of pages) {
      await page.goto(page === other ? "/operacoes/esteiras" : board, { timeout: 90000 });
      await page.getByRole("navigation", { name: "Navegação principal" }).waitFor();
      if (page !== other) {
        await page.getByRole("button", { name: /^VSL 1\b/ }).waitFor();
      } else {
        await page.getByRole("button", { name: "Nova esteira", exact: true }).waitFor();
        assert.equal(await page.getByRole("button", { name: /^VSL 1\b/ }).count(), 0);
      }
    }
    console.log("Vídeo em duas sessões de A. A empresa B recebeu 403 para a tarefa de A.");
    if (headless) return;
    console.log("Ana e Pedro compartilham VSL 1. Caio está na empresa B. Use dados fictícios. Feche as janelas para encerrar.");
    await Promise.all(pages.map(page => page.isClosed() ? undefined : page.waitForEvent("close", { timeout: 0 })));
  } finally {
    await browser.close();
  }
}
