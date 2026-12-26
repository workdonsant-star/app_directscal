import { expect, test } from "@playwright/test";

for (const [path, region] of [
  ["/demo/ativos-de-gestao","Alterar ativos selecionados"],
  ["/demo/admin/entregas/analytics-example-1/ativos","Ações dos ativos selecionados"],
]) {
  test("Seleção externa sem deslocar ativos em " + path, async ({ page }, info) => {
    await page.setViewportSize({width:1440,height:900});
    await page.goto(path);
    const table = page.getByRole("table").filter({has:page.getByRole("checkbox")}).first();
    const row = table.locator("tbody tr").first();
    const check = row.getByRole("checkbox");
    const bar = page.getByRole("region",{name:region});
    await row.hover();
    await expect(check).toHaveCSS("opacity","0");
    const bounds = await row.boundingBox();
    await check.hover();
    await expect(check).toHaveCSS("opacity","1");
    expect((await check.boundingBox())!.x).toBeLessThan(bounds!.x);
    await check.click();
    await expect(bar).toBeVisible();
    expect(await row.boundingBox()).toEqual(bounds);
    for (const colorScheme of ["light","dark"] as const) {
      await page.emulateMedia({colorScheme});
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      await page.screenshot({path:info.outputPath("selecao-"+colorScheme+".png"),animations:"disabled"});
    }
    await bar.getByRole("button",{name:"Limpar seleção"}).click();
    await expect(bar).toHaveCount(0);
  });
}
