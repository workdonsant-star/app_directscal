import { expect, test } from "@playwright/test";

test.setTimeout(90000);
test("Memória abre reuniões e busca no conteúdo da demo", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("link", { name: "Memória", exact: true }).click();
  await expect(page).toHaveURL(/\/demo\/memoria-organizacional$/);
  await expect(page.getByRole("heading", { name: "Memória", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Planejamento semanal da operação" }).click();
  await expect(page.getByRole("dialog")).toContainText("Transcrição em andamento");
  await page.keyboard.press("Escape");
  const search = page.getByRole("searchbox", { name: "Buscar reuniões" });
  await search.fill("RETENCAO");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Revisão de criativos" }).click();
  await expect(page.getByRole("dialog")).toContainText("retenção");
  await page.keyboard.press("Escape");
  await search.fill("luisa");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await search.fill("inexistente");
  await expect(page.getByText("Nenhuma reunião encontrada.")).toBeVisible();
});

test("Memória local grava, permite repetir o envio e pesquisa a transcrição", async ({ page }) => {
  await page.route("**/api/transcription", async route => {
    expect(route.request().postDataBuffer()?.length).toBeGreaterThan(0);
    await route.fulfill({ json: { text: "Revisar a previsão trimestral" } });
  });
  await page.goto("/demo");
  await page.getByRole("link", { name: "Memória", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Memória", exact: true })).toBeVisible();
  const record = page.getByRole("button", { name: "Gravar reunião" });
  test.skip(!await record.count(), "Gravador habilitado apenas em desenvolvimento com chave local.");
  await page.evaluate(() => {
    async function toneStream(frequency: number) {
      const context = new AudioContext();
      const destination = context.createMediaStreamDestination();
      const tone = context.createOscillator();
      tone.frequency.value = frequency;
      tone.connect(destination);
      tone.start();
      await context.resume();
      return destination.stream;
    }
    navigator.mediaDevices.getUserMedia = () => toneStream(440);
    let shareAudio = false;
    navigator.mediaDevices.getDisplayMedia = async () => {
      const video = document.createElement("canvas").captureStream().getVideoTracks()[0];
      video.getSettings = () => ({ displaySurface: "browser" });
      const stream = shareAudio ? await toneStream(880) : new MediaStream();
      shareAudio = true;
      stream.addTrack(video);
      window.addEventListener("end-sharing", () => {
        video.stop();
        video.dispatchEvent(new Event("ended"));
      }, { once: true });
      return stream;
    };
  });
  await expect(async () => {
    if (await record.isVisible()) await record.click();
    await expect(page.getByRole("button", { name: /Online ·/ })).toBeVisible({ timeout: 800 });
  }).toPass({ timeout: 8000 });
  const online = page.getByRole("button", { name: /Online ·/ });
  await expect(online).toBeDisabled();
  await page.getByRole("checkbox",{name:/Confirmo que os participantes/}).check();
  await online.click();
  await expect(page.getByRole("alert").filter({ hasText: "Selecione a aba" })).toBeVisible();
  await online.click();
  await page.getByLabel("Título da reunião").fill("Reunião de teste");
  await page.getByRole("button", { name: /Parar · 0:0[1-9]/ }).click();
  await page.locator("audio[src]").waitFor();
  const amplitudes = await page.locator("audio").evaluate(async (element: HTMLAudioElement) => {
    const context = new AudioContext();
    const bytes = await (await fetch(element.src)).arrayBuffer();
    const decoded = await context.decodeAudioData(bytes);
    await context.close();
    const samples = decoded.getChannelData(0);
    return [440, 880].map(frequency => {
      let real = 0, imaginary = 0;
      samples.forEach((value, i) => {
        const angle = 2 * Math.PI * frequency * i / decoded.sampleRate;
        real += value * Math.cos(angle);
        imaginary += value * Math.sin(angle);
      });
      return Math.hypot(real, imaginary) / samples.length;
    });
  });
  for (const amplitude of amplitudes) expect(amplitude).toBeGreaterThan(0.03);
  await page.route("**/api/transcription", route => route.fulfill({ status: 429, json: { error: "Tente novamente" } }), { times: 1 });
  const send = page.getByRole("button", { name: "Transcrever" });
  await expect(send).toBeDisabled();
  await page.getByRole("checkbox",{name:/Autorizo o envio/}).check();
  await send.click();
  await expect(page.getByText("Tente novamente")).toBeVisible();
  await expect(send).toBeDisabled();
  await page.getByRole("checkbox",{name:/Autorizo o envio/}).check();
  await send.click();
  await page.getByRole("searchbox").fill("previsao");
  await page.getByRole("button", { name: "Reunião de teste" }).click();
  await expect(page.getByRole("dialog")).toContainText("Revisar a previsão trimestral");
  await page.keyboard.press("Escape");
  await record.click();
  await page.getByRole("checkbox",{name:/Confirmo que os participantes/}).check();
  await online.click();
  await expect(page.getByRole("button", { name: /Parar · 0:0[1-9]/ })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("end-sharing")));
  await expect(page.getByText(/Uma fonte de áudio foi desconectada/)).toBeVisible();
  await expect(page.getByLabel("Ouvir gravação")).toBeVisible();
  await expect(send).toBeDisabled();
  await page.getByRole("button", { name: "Descartar" }).click();
  await expect(page.locator("audio")).toHaveCount(0);
});
