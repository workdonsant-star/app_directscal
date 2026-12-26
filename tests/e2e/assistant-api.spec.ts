import { expect, test } from "@playwright/test";

test.skip(process.env.DIRECTSCAL_E2E_ASSISTANT !== "true", "Exige PostgreSQL descartável");

test("consulta, histórico e avaliação usam a origem, o canal e a empresa da sessão", async ({playwright,browser,baseURL,request}) => {
  test.setTimeout(90000);
  const contexts = await Promise.all(["OWNER","MEMBER","OTHER_ORG","SUPERADMIN"].map(role =>
    playwright.request.newContext({baseURL,storageState:process.env["DIRECTSCAL_E2E_"+role+"_STATE"]})));
  const [owner,member,other,global] = contexts;
  const history = "/api/assistant/history";
  const feedback = "/api/assistant/feedback";
  const ask = "/api/assistant/ask";
  const question = {question:"Como conferir o roteiro da proposta?"};
  try {
    for (const [client,status] of [[request,401],[global,403]] as const) {
      expect((await client.get(history)).status()).toBe(status);
      expect((await client.post(ask,{data:question})).status()).toBe(status);
      expect((await client.post(feedback,{data:{}})).status()).toBe(status);
    }
    const response = await owner.post(ask,{data:question});
    expect(response.status()).toBe(200);
    const {answer} = await response.json();
    expect(answer.status).toBe("answered");
    expect(answer.citations.length).toBeGreaterThan(0);
    expect(answer.auditId).toBeTruthy();
    expect(answer.citations[0].href).toMatch(/#conferencia$/);
    const vote = {auditId:answer.auditId,value:"util"};
    const ownHistory = await owner.get(history);
    expect(ownHistory.headers()["cache-control"]).toContain("no-store");
    expect((await ownHistory.json()).items).toEqual([expect.objectContaining({
      id:answer.auditId,question:question.question,citations:answer.citations,
    })]);
    const reader = await browser.newPage({baseURL,storageState:process.env.DIRECTSCAL_E2E_OWNER_STATE});
    try {
      await reader.goto("/assistente");
      await reader.getByRole("button",{name:"Histórico de consultas"}).click();
      const sheet = reader.getByRole("dialog");
      await sheet.locator("summary").filter({hasText:question.question}).click();
      await sheet.getByRole("link").first().click();
      await expect(reader).toHaveURL(new URL(answer.citations[0].href,baseURL).href);
      await expect(reader.locator("#conferencia")).toHaveText("Conferência");
      await expect(reader.getByText("Ler a proposta original.",{exact:true})).toBeVisible();
    } finally {
      await reader.close();
    }
    for (const client of [member,other]) {
      expect((await (await client.get(history)).json()).items).toEqual([]);
      expect((await client.post(feedback,{data:vote})).status()).toBe(404);
    }
    const missing = await other.post(ask,{data:question});
    expect((await missing.json()).answer).toMatchObject({status:"insufficient_evidence",citations:[]});
    expect((await owner.post(feedback,{data:{...vote,auditId:"00000000-0000-4000-8000-000000000101"}})).status()).toBe(404);
    expect((await owner.post(feedback,{data:{...vote,userId:"outra-conta"}})).status()).toBe(400);
    expect((await owner.post(feedback,{data:{...vote,auditId:"inválido"}})).status()).toBe(400);
    const first = await Promise.all([1,2].map(()=>owner.post(feedback,{data:vote})));
    expect(first.map(r=>r.status())).toEqual([200,200]);
    expect((await owner.post(feedback,{data:{...vote,value:"nao_util",comment:"conferido"}})).status()).toBe(200);
    const rejected = await owner.post(feedback,{data:{...vote,comment:"falha simulada"}});
    expect(rejected.status()).toBe(500);
    expect(await rejected.json()).toEqual({message:"Não foi possível salvar a avaliação. Tente novamente."});
  } finally {
    await Promise.all(contexts.map(client=>client.dispose()));
  }
});
