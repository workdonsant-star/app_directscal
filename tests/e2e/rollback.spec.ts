import { expect, test } from "@playwright/test";

test.skip(process.env.DIRECTSCAL_E2E_ROLLBACK !== "true", "Exige banco descartável e versão anterior");

test("12da188 lê a campanha e a conexão novas sem sobrescrever o banco", async ({ page, playwright, baseURL }) => {
  test.setTimeout(90000);
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.goto("/a/beta-teste");
  const email = page.getByRole("button",{name:"Continuar com e-mail"});
  // A versão congelada já exibe o HTML antes de o React associar o clique.
  await expect.poll(() => email.evaluate(button => typeof button.onclick)).toBe("function");
  await email.click();
  await expect(page.getByText("Nome da revisão",{exact:false}).first()).toBeVisible();
  expect((await page.request.get("/api/admin/acquisition")).status()).toBe(401);
  const admin = await playwright.request.newContext({baseURL,storageState:process.env.DIRECTSCAL_E2E_SUPERADMIN_STATE});
  const owner = await playwright.request.newContext({baseURL,storageState:process.env.DIRECTSCAL_E2E_OWNER_STATE});
  try {
    expect((await owner.get("/api/admin/acquisition")).status()).toBe(403);
    expect((await owner.get("/api/admin/ai-providers")).status()).toBe(403);
    const snapshot = await admin.get("/api/admin/acquisition");
    expect(snapshot.status()).toBe(200);
    const { campaigns } = await snapshot.json();
    const campaign = campaigns.find((item: { id: string }) => item.id === "test");
    expect(campaign).toMatchObject({name:"Campanha revisada",visits:17});
    expect(campaign.fields[0].label).toBe("Nome da revisão");
    const connection = await admin.get("/api/admin/ai-providers");
    expect(connection.status()).toBe(200);
    expect((await connection.json()).providers).toContainEqual(expect.objectContaining({
      provider:"anthropic",model:"modelo-revisado",selected:true,configured:false,
    }));
    const [first,second] = JSON.parse(process.env.DIRECTSCAL_E2E_COMPANIES!);
    const endpoint = (id: string) => "/api/admin/companies/company_" + id + "/action-points";
    expect((await owner.get(endpoint(first))).status()).toBe(403);
    const firstResult = await admin.get(endpoint(first));
    expect(firstResult.status()).toBe(200);
    const {items} = await firstResult.json();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({title:"Conferência mensal",followup:{status:"incerto"}});
    const secondResult = await admin.get(endpoint(second));
    expect(secondResult.status()).toBe(200);
    expect((await secondResult.json()).items).toEqual([]);
    const save = await admin.put("/api/admin/campaigns",{data:{...campaign,name:"Edição anterior",visits:0}});
    expect(save.status()).toBe(400);
    expect((await (await admin.get("/api/admin/acquisition")).json()).campaigns).toEqual(campaigns);
  } finally {
    await admin.dispose();
    await owner.dispose();
  }
});
