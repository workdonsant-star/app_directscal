import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "@playwright/test";

// Controles de texto em superfícies sólidas. Mede os tokens já resolvidos pelo navegador.
export async function textSample(evidence, person, region, control, label) {
  await expect(control).toBeVisible();
  const tree = await region.ariaSnapshot();
  assert.ok(tree.includes(label), person + " sem nome acessível para " + label);
  const sample = await control.evaluate(el => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const layers = [];
    for (let item = el; item; item = item.parentElement) layers.unshift(getComputedStyle(item).backgroundColor);
    ctx.fillStyle = "white";
    ctx.fillRect(0,0,1,1);
    const luminance = () => {
      const [r,g,b] = Array.from(ctx.getImageData(0,0,1,1).data, v => v / 255)
        .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126*r + 0.7152*g + 0.0722*b;
    };
    for (const color of layers) {
      ctx.fillStyle = color;
      ctx.fillRect(0,0,1,1);
    }
    const a = luminance();
    ctx.fillStyle = getComputedStyle(el).color;
    ctx.fillRect(0,0,1,1);
    const b = luminance();
    return { width: innerWidth, dark: document.documentElement.classList.contains("dark"),
      ratio: (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05) };
  });
  appendFileSync(join(evidence,"acessibilidade.jsonl"), JSON.stringify({ person, label, ...sample }) + "\n");
  assert.ok(sample.ratio >= 4.5, person + " / " + label + " com contraste " + sample.ratio.toFixed(2));
}

export async function resumeDraft(owner, evidence) {
  const name = "Gestor de projetos";
  const drawer = owner.getByRole("complementary", { name });
  const trigger = owner.getByRole("button", { name, exact: true });
  const field = drawer.getByRole("textbox", { name: "Mensagem para " + name });
  const topic = drawer.getByRole("combobox", { name: "Assunto da conversa" });
  const previous = await topic.innerText();
  await textSample(evidence,"dono",drawer,field,"Mensagem para " + name);
  await expect(field).toBeFocused();
  assert.ok(await field.evaluate(el => getComputedStyle(el.parentElement).boxShadow !== "none"));
  await drawer.getByRole("tab", { name: "Tudo" }).press("ArrowRight");
  await expect(drawer.getByRole("tab", { name: "Conversas" })).toBeFocused();
  await owner.keyboard.press("Enter");
  await expect(drawer.getByRole("tab", { name: "Conversas" })).toHaveAttribute("aria-selected", "true");
  await field.press("Escape");
  await owner.context().setOffline(true);
  try {
    await trigger.press("Enter");
    await expect(drawer.getByRole("alert")).toContainText("Não foi possível abrir");
    await expect(drawer.getByRole("button", { name: "Tentar novamente" })).toBeFocused();
  } finally {
    await owner.context().setOffline(false);
  }
  await drawer.getByRole("button", { name: "Tentar novamente" }).press("Enter");
  await expect(field).toBeFocused();
  await expect(topic).toHaveText(previous);
  await expect(field).toHaveValue("Rascunho\nprivado");
  await expect(drawer.getByRole("tab", { name: "Conversas" })).toHaveAttribute("aria-selected", "true");
  await drawer.getByRole("tab", { name: "Tudo" }).press("Enter");
  await field.focus();
  console.log("Rascunho, assunto e filtro preservados após reabrir sem rede e reconectar.");
}

export async function checkScreenSizes(owner, evidence) {
  const tab = await owner.context().newPage();
  try {
    await tab.goto("/");
    await expect(tab).toHaveURL(/\/inicio$/);
    await tab.goto("/inicio?versao=2");
    const main = tab.getByRole("main");
    const offers = main.getByRole("table", { name: "Ofertas e combinados" });
    await expect(offers.getByRole("row")).toHaveCount(21);
    for (const width of [375,1440]) for (const colorScheme of ["light","dark"]) {
      await tab.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await tab.emulateMedia({ colorScheme, reducedMotion:"reduce" });
      await expect.poll(() => tab.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(colorScheme === "dark");
      await expect(main.getByRole("button", { name: "Ofertas 20" })).toBeVisible();
      const filter = main.getByRole("combobox", { name:"Filtrar por oferta" });
      await filter.press("Enter");
      await tab.keyboard.press("Escape");
      await expect(filter).toBeFocused();
      await textSample(evidence, "dono", main, filter, "Filtrar por oferta");
      const counter = main.getByRole("button", { name: "Ofertas 20" });
      await textSample(evidence, "dono", counter, counter.getByText("Ofertas", { exact: true }), "Ofertas");
      await textSample(evidence, "dono", offers, offers.getByText("Em atraso", { exact: true }).first(), "Em atraso");
      await expect(offers.getByRole("link", { name: /Oferta Aurora$/ })).toHaveCount(1);
      const progress = offers.getByRole("button", { name: /Execução de Aurora$/ });
      await expect(progress).toHaveAttribute("aria-expanded","false");
      await progress.press("Enter");
      await expect(progress).toHaveAttribute("aria-expanded","true");
      await expect(offers.getByRole("heading", { name: "Combinados de Aurora" })).toBeVisible();
      await progress.press("Enter");
      await expect(progress).toBeFocused();
      await filter.focus();
      await main.evaluate(el => { el.scrollTop = 0; });
      assert.ok(await main.evaluate(el => el.scrollWidth <= el.clientWidth));
      await tab.screenshot({ path:join(evidence,"matriz-" + width + "-" + colorScheme + ".png"), animations:"disabled" });
    }
    console.log("Atalho da raiz e link antigo, 20 ofertas, foco e contraste em 375 e 1440 px nos dois temas.");
  } finally { await tab.close(); }
}
