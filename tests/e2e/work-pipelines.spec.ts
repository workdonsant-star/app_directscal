import { example } from "../../src/lib/contracts/nomenclature";
import type { WorkItem } from "../../src/lib/contracts/mappers";
import { attachmentList, attachmentLimit } from "../../src/lib/contracts/work-attachments";
import { workConversation } from "../../src/lib/contracts/work-comments";
import { readFile, writeFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";

async function taskAction(page: Page, name: string) {
  await page.getByRole("button", { name: "Mais ações da tarefa" }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

async function stageHistory(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Atividade", exact: true }).click();
  await dialog.locator("summary").filter({ hasText: "Histórico de etapas" }).click();
  return dialog.getByRole("region", { name: "Histórico de etapas" });
}

const owner = process.env.DIRECTSCAL_E2E_OWNER_STATE;
const member = process.env.DIRECTSCAL_E2E_MEMBER_STATE;
const memberName = process.env.DIRECTSCAL_E2E_MEMBER_NAME;
test.use({ storageState: owner || { cookies: [], origins: [] } });
test.skip(!owner || !member || !memberName || process.env.DIRECTSCAL_E2E_DISPOSABLE !== "true",
  "Exige duas sessões e um banco de teste descartável. O cenário cria dados.");

function taskTitle(view: Page, text: string) {
  return view.getByRole("dialog").getByRole("button",{name:text+". Editar título",exact:true});
}

async function openAdvancedView(page:Page) {
  await page.getByRole("button",{name:"Configurações da visualização",exact:true}).click();
  await page.getByRole("button",{name:"Visualização avançada",exact:true}).click();
}

async function openPipelineSettings(page: Page) {
  const title = await page.locator("header[data-cover] h1").innerText();
  const group = page.getByRole("group", { name: "Esteiras operacionais" });
  await group.getByRole("button", { name: "Opções de " + title, exact: true }).click();
  await page.getByRole("menuitem", { name: "Configurações da esteira" }).click();
}

async function createAndConfigurePipeline(page: Page, title: string) {
  await expect(page.locator("header[data-cover]")).toBeVisible();
  await page.getByRole("button", { name: "Adicionar esteira", exact: true }).click();
  await page.getByRole("textbox", { name: "Adicionar esteira" }).fill(title);
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(page).toHaveURL(/esteiras[?]esteira=/);
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await openPipelineSettings(page);
}

test("esteiras compartilhadas em duas sessões", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(120000);
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(45000);
  const other = await browser.newPage({ baseURL, storageState: member, colorScheme: "dark", viewport: { width: 1440, height: 900 } });
  const button = (name: string, p = page) => p.getByRole("button", { name, exact: true });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  const choose = async (p: Page, name: string, label: string) => {
    await p.getByRole("combobox", { name, exact: true }).click();
    const menu = p.getByRole("listbox");
    await menu.getByRole("option", { name: label, exact: true }).click();
    await expect(menu).toHaveCount(0);
  };
  const board = "Copy " + Date.now();
  const title = "Revisar roteiro";
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });
    expect((await page.request.get("/api/operations/items")).status()).toBe(400);
    expect((await page.request.get("/api/operations/comments")).status()).toBe(400);
    expect((await page.request.get("/api/operations/attachments")).status()).toBe(400);
    await page.route("**/api/operations/pipelines?include=items", route => route.fulfill({
      status: 503, json: { message: "Esteiras indisponíveis." },
    }), { times: 1 });
    await page.goto("/operacoes/esteiras");
    const navigation = page.getByRole("navigation", { name: "Navegação principal" });
    await expect(navigation.getByRole("link").first()).toHaveText("Hoje");
    await expect(navigation.getByRole("link", { name: "Ofertas", exact: true })).toHaveAttribute("href", "/operacoes/esteiras?quadro=kickoff");
    await expect(navigation.getByRole("link", { name: "Analytics" })).toHaveAttribute("href", "/inicio?painel=analytics");
    await expect(navigation.getByText("Operação", { exact: true })).toBeVisible();
    await expect(navigation.getByRole("link", { name: "Copywriting" })).toBeVisible();
    await expect(page.getByText("Esteiras indisponíveis.", { exact: false })).toBeVisible();
    await button("Recarregar").click();
    await createAndConfigurePipeline(page, board);
    for (let index = 6; index >= 1; index--) await button("Remover propriedade " + index).click();
    await button("Adicionar propriedade").click();
    await page.getByLabel("Nome da propriedade 1").fill("Canal");
    await page.getByLabel("Opções da propriedade 1").fill("Busca, Social");
    await choose(page, "Papel de " + memberName, "Membro");
    await button("Salvar esteira").click();
    await expect(page.getByRole("heading", { name: board })).toBeVisible();
    await button("Nova").click();
    await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
    await page.getByLabel("Título", { exact: true }).fill(title);
    await choose(page, "Responsável", memberName!);
    await page.getByRole("checkbox", { name: "Busca", exact: true }).check();
    await button("Salvar").click();
    await expect(button(title)).toBeVisible();
    await other.goto("/operacoes/esteiras");
    await expect(other.getByRole("button", { name: "Adicionar esteira" })).toHaveCount(0);
    await expect(other.getByRole("link", { name: board, exact: true })).toBeVisible();
    const entry = other.getByRole("link", { name: board, exact: true });
    if (await entry.getAttribute("aria-current") !== "page") {
      await entry.click();
      await expect(entry).toHaveAttribute("aria-current", "page");
    }
    await expect(other.getByRole("heading", { name: board, exact: true })).toBeVisible();
    await expect(button("Canal de " + title, other)).toContainText("Busca");
    await button(title, other).click();
    const detail = other.getByRole("dialog");
    await expect(detail.getByRole("button", { name: "Arquivar", exact: true })).toHaveCount(0);
    await expect(detail.getByText("Anexos (0)")).toHaveCount(0);
    await expect(detail.getByText("Histórico de etapas")).toBeHidden();
    await expect((await stageHistory(other)).getByText("Criação · A fazer")).toBeVisible();
    await detail.getByRole("tab", { name: "Comentários", exact: true }).click();
    await other.screenshot({ path: info.outputPath("painel-escuro.png"), animations: "disabled" });
    const contents = Buffer.from("Primeira versão do roteiro");
    await other.getByLabel("Selecionar anexo").setInputFiles({ name: "Versão.txt", mimeType: "text/plain", buffer: contents });
    await expect(button("Baixar Versão.txt", other)).toBeVisible();
    await expect(other.getByText("Ainda não há comentários. Use @ para mencionar alguém.")).toBeVisible();
    await other.getByLabel("Novo comentário", { exact: true }).fill("Ajustar o primeiro trecho");
    const sent = other.waitForResponse(response => response.request().method() === "POST" &&
      response.url().includes("/api/operations/comments?itemId="));
    await button("Comentar", other).click();
    const posted = await sent;
    expect(posted.status()).toBe(201);
    const conversationUrl = posted.url();
    const [original] = workConversation.parse(await posted.json()).comments;
    const workspace = await (await page.request.get("/api/operations/pipelines")).json();
    const pipeline = workspace.pipelines.find((row:{title:string})=>row.title===board);
    const firstStage = pipeline.stages.find((stage:{title:string})=>stage.title==="A fazer");
    const nextStage = pipeline.stages.find((stage:{title:string})=>stage.title==="Em produção");
    const itemId = new URL(conversationUrl).searchParams.get("itemId");
    const readTask = async (view:Page): Promise<WorkItem> => {
      const response = await view.request.get("/api/operations/items?pipelineId="+pipeline.id+"&id="+itemId);
      expect(response.status()).toBe(200);
      return (await response.json())[0];
    };
    const initial = await readTask(page);
    expect(await readTask(other)).toEqual(initial);
    expect(initial).toMatchObject({id:itemId,title,version:1,stageId:firstStage.id,createdBy:workspace.actorId,
      assigneeId:original.authorId,events:[{version:1,actorId:workspace.actorId,previousStage:null,
        currentStage:firstStage.id,stageTitle:"A fazer",snapshot:{title,stageId:firstStage.id,archived:false}}]});
    const editBySomeoneElse = await page.request.patch(conversationUrl, {data:{
      action:"edit", id:original.id, version:original.version, body:"Alteração por outro autor",
    }});
    expect(editBySomeoneElse.status()).toBe(403);
    await expect(other.getByRole("article").getByText("Ajustar o primeiro trecho")).toBeVisible();
    await button(title).click();
    const downloaded = page.waitForEvent("download");
    await button("Baixar Versão.txt").click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe("Versão.txt");
    expect(await readFile(await file.path())).toEqual(contents);
    await page.screenshot({ path: info.outputPath("anexo-claro.png"), animations: "disabled" });
    await button("Criar checklist").click();
    await page.getByLabel("Novo item do checklist").fill("Validar roteiro");
    await page.getByLabel("Novo item do checklist").press("Enter");
    await page.getByRole("checkbox",{name:"Validar roteiro"}).click();
    await expect(page.getByText("1/1",{exact:true})).toBeVisible();
    await button("Reagir").click();
    await page.locator('[data-epr-unified="1f44d"]').first().click();
    await expect(page.getByRole("article").locator('button[aria-pressed=true]')).toBeVisible();
    await page.screenshot({path:info.outputPath("check-claro.png")});
    await button("Mencionar pessoa").click();
    const mentionOption = page.getByRole("menuitem",{name:memberName!,exact:true});
    await expect(mentionOption).toBeVisible();
    await page.screenshot({path:info.outputPath("mencao-painel.png"),animations:"disabled"});
    await mentionOption.click();
    await expect(page.getByLabel("Novo comentário", {exact:true})).toHaveValue("@"+memberName+" ");
    await expect(button("Opções do comentário")).toHaveCount(0);
    await button("Responder").click();
    const reply = page.getByRole("article").getByLabel("Responder a " + memberName);
    await expect(reply).toBeFocused();
    await reply.fill("Resposta provisória");
    page.once("dialog", dialog => dialog.dismiss());
    await button("Fechar tarefa").click();
    await expect(reply).toHaveValue("Resposta provisória");
    await taskAction(page, "Atualizar conversa");
    await expect(reply).toBeEditable();
    await expect(reply).toHaveValue("Resposta provisória");
    await reply.press("Escape");
    await expect(reply).toHaveCount(0);
    await button("Responder").click();
    await reply.fill("Trecho revisado");
    await button("Responder").click();
    await expect(page.getByRole("article").getByText("Trecho revisado")).toBeVisible();
    await expect(page.getByLabel("Novo comentário", {exact:true})).toHaveValue("@"+memberName+" ");
    await expect(page.getByRole("list", { name: "Respostas a " + memberName })).toContainText("Trecho revisado");
    await page.screenshot({path:info.outputPath("conversa-clara.png")});
    await expect(button("Comentar")).toBeVisible();
    page.once("dialog", dialog => dialog.dismiss());
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Novo comentário", {exact:true})).toHaveValue("@"+memberName+" ");
    page.once("dialog", dialog => dialog.accept());
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await taskAction(other, "Atualizar conversa");
    await expect(other.getByText("Trecho revisado")).toBeVisible();
    await expect(other.getByRole("checkbox",{name:"Validar roteiro"})).toBeChecked();
    await expect(other.getByRole("article").locator('button[aria-pressed=false]')).toBeVisible();
    await expect(other.getByRole("article").getByRole("img",{name:String.fromCodePoint(0x1f44d)})).toBeVisible();
    await other.screenshot({path:info.outputPath("check-escuro.png")});
    const child = other.getByRole("article").filter({hasText:"Trecho revisado"});
    await child.getByRole("button", { name:"Responder" }).click();
    const nested = child.getByRole("textbox");
    await expect(nested).toHaveValue(/^@.+ $/);
    await expect(nested).toBeFocused();
    const prefix = await nested.inputValue();
    await nested.pressSequentially("Obrigado pela revisão");
    await other.screenshot({path:info.outputPath("resposta-painel.png"),animations:"disabled"});
    const mentioned = other.waitForResponse(response => response.url() === conversationUrl && response.request().method() === "POST");
    await nested.press("Control+Enter");
    const beforeDelete = workConversation.parse(await (await mentioned).json());
    expect(beforeDelete.comments[2]).toMatchObject({parentId:original.id,authorId:original.authorId,
      body:prefix+"Obrigado pela revisão"});
    expect(beforeDelete.comments[1].authorId).not.toBe(original.authorId);
    await expect(other.getByRole("list", {name:"Respostas a " + memberName}).getByRole("article")).toHaveCount(2);
    const root = other.getByRole("article").filter({hasText:"Ajustar o primeiro trecho"});
    await root.getByLabel("Opções do comentário").click();
    await other.getByRole("menuitem", {name:"Editar"}).click();
    const edit = other.getByLabel("Editar comentário", {exact:true});
    await expect(edit).toHaveValue("Ajustar o primeiro trecho");
    await edit.fill("Ajustar o primeiro trecho hoje");
    await root.getByRole("button",{name:"Salvar",exact:true}).click();
    await expect(root.getByText("(editado)")).toBeVisible();
    await root.getByLabel("Opções do comentário").click();
    await other.getByRole("menuitem", {name:"Apagar"}).click();
    const removal = root.getByRole("group",{name:"Confirmar exclusão"});
    await expect(removal).toContainText("O texto será removido");
    await other.screenshot({path:info.outputPath("apagar-painel.png"),animations:"disabled"});
    await removal.getByRole("button",{name:"Apagar"}).click();
    await expect(other.getByText(/Comentário apagado em/)).toBeVisible();
    await expect(other.getByText("Trecho revisado")).toBeVisible();
    await openAdvancedView(page);
    await choose(page, "Formato", "Kanban");
    await page.getByLabel("Colorir colunas").check();
    await button("Aplicar").click();
    const card = page.getByRole("button", { name: /^Revisar roteiro/ });
    const column = page.locator("section").filter({ has: page.getByRole("heading", { name: /Em produção/ }) });
    await card.hover();
    const destination = await column.boundingBox();
    if (!destination) throw new Error("Coluna indisponível");
    await page.mouse.down();
    await page.mouse.move(destination.x + 50, destination.y + 40, { steps: 18 });
    await page.mouse.up();
    await expect(column.getByText(title)).toBeVisible();
    await page.screenshot({ path: info.outputPath("kanban-claro.png"), animations: "disabled" });
    await button("Editar a coluna Em produção").click();
    await button("Ocultar coluna").click();
    await expect(button("Expandir Em produção")).toBeEnabled();
    await page.reload();
    await expect(button("Expandir Em produção")).toBeEnabled();
    await button("Expandir Em produção").click();
    await expect(column.getByText(title)).toBeVisible();
    await page.emulateMedia({colorScheme:"dark"});
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({path:info.outputPath("kanban-escuro.png"),animations:"disabled"});
    await taskTitle(other,title).click();
    const conflict = other.waitForResponse(r=>r.url().endsWith("/operations/items") && r.request().method()==="PATCH");
    await other.getByLabel("Título", { exact: true }).fill("Edição concorrente");
    await other.getByLabel("Título", { exact: true }).press("Enter");
    expect((await conflict).status()).toBe(409);
    await expect(taskTitle(other,"Edição concorrente")).toBeVisible();
    await expect(other.getByRole("alert")).toContainText("Os dados mudaram");
    other.once("dialog", dialog => dialog.dismiss());
    await button("Recarregar", other).click();
    await expect(taskTitle(other,"Edição concorrente")).toBeVisible();
    await expect(other.getByRole("alert")).toContainText("Os dados mudaram");
    other.once("dialog", dialog => dialog.accept());
    await button("Recarregar", other).click();
    await expect(other.getByRole("combobox", { name: "Etapa de " + title })).toContainText("Em produção");
    await other.screenshot({ path: info.outputPath("lista-escura.png"), animations: "disabled" });
    await openAdvancedView(page);
    await choose(page, "Formato", "Lista");
    await button("Aplicar").click();
    await page.getByRole("checkbox", { name: "Selecionar " + title }).check();
    await button("Arquivar selecionadas").click();
    await expect(page.getByText("Nenhum item nesta esteira.")).toBeVisible();
    await tab("Arquivadas").click();
    await button(title).click();
    await taskAction(page, "Restaurar");
    await expect(page.getByText("Nenhum item arquivado.")).toBeVisible();
    await tab("Todas").click();
    await button(title).click();

    await expect(page.getByText(/Comentário apagado em/)).toBeVisible();
    await expect(page.getByRole("article").getByText("Trecho revisado")).toBeVisible();
    const restored = await readTask(page);
    expect(await readTask(other)).toEqual(restored);
    expect(restored).toMatchObject({version:4,stageId:nextStage.id,archived:false,title});
    expect(restored.events[0]).toEqual(initial.events[0]);
    expect(restored.events.map(event=>[event.previousStage,event.currentStage,event.snapshot.archived])).toEqual([
      [null,firstStage.id,false],[firstStage.id,nextStage.id,false],
      [nextStage.id,nextStage.id,true],[nextStage.id,nextStage.id,false],
    ]);
    for(const [index,event] of restored.events.entries()){
      expect(event).toMatchObject({version:index+1,actorId:workspace.actorId,snapshot:{
        id:itemId,title,version:index+1,createdBy:initial.createdBy,createdAt:initial.createdAt,
        assigneeId:original.authorId,stageId:event.currentStage,
      }});
      expect(Date.parse(event.recordedAt)).toBeGreaterThanOrEqual(Date.parse(restored.events[index-1]?.recordedAt ?? initial.createdAt));
    }
    const timeline = await stageHistory(page);
    await expect(timeline.locator("ol > li > p:first-child")).toHaveText([
      "Restauração · Em produção","Arquivamento · Em produção","Mudança de etapa · A fazer → Em produção","Criação · A fazer",
    ]);
    await timeline.scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath("etapas-restauradas.png"),animations:"disabled"});
    await page.getByRole("tab", { name: "Comentários", exact: true }).click();
    const firstRead = await page.request.get(conversationUrl);
    expect(firstRead.headers()["cache-control"]).toContain("no-store");
    const history = workConversation.parse(await firstRead.json());
    expect(history.comments).toEqual([
      {...original, body:null, version:3, editedAt:expect.any(String), deletedAt:expect.any(String)},
      ...beforeDelete.comments.slice(1),
    ]);
    expect(history.reactions).toEqual([]);
    expect(history.activity.map(event => event.action)).toEqual(["create","reply","reply","edit","delete"]);
    expect(JSON.stringify(history)).not.toContain("Ajustar o primeiro trecho");
    async function checkReopenedThread(view: Page, theme: string) {
      const answers = view.getByRole("list",{name:"Respostas a " + memberName});
      await expect(answers.getByRole("article")).toHaveCount(2);
      await expect(answers).toContainText("Obrigado pela revisão");
      await expect(answers.locator("time").first()).toHaveAttribute("datetime", history.comments[1].createdAt);
      await expect(view.getByText(/Ajustar o primeiro trecho/)).toHaveCount(0);
      await view.getByRole("tab",{name:"Atividade",exact:true}).click();
      const activity = view.getByRole("tabpanel",{name:"Atividade"});
      const records = activity.getByRole("list", { name: "Registros da tarefa" });
      await expect(records.getByText("Respondeu", { exact: true })).toHaveCount(2);
      for (const action of ["Editou um comentário", "Apagou um comentário"]) {
        const entry = records.getByRole("listitem").filter({ hasText: action }).first();
        await expect(entry.getByText(memberName!, { exact: true })).toBeVisible();
        await expect(entry.locator("time")).toHaveAttribute("datetime", /T/);
      }
      await expect(activity.getByRole("region", { name: "Ações na tarefa" })).toHaveCount(0);
      await view.screenshot({path:info.outputPath("historico-"+theme+".png"),animations:"disabled"});
      await view.getByRole("tab",{name:"Comentários",exact:true}).click();
    }
    await page.emulateMedia({colorScheme:"light"});
    await expect(page.locator("html")).toHaveClass(/light/);
    await checkReopenedThread(page,"dono");
    await expect(button("Comentar")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await button("Nova").click();
    await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
    await choose(page, "Tipo de item", "Produto");
    await page.getByLabel("Título", { exact: true }).fill("Produto teste");
    await button("Salvar").click();
    await button("Produto teste").waitFor();
    await button("Nova").click();
    await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
    await choose(page, "Tipo de item", "Oferta");
    await choose(page, "Produto", "Produto teste");
    await page.getByLabel("Título", { exact: true }).fill("Oferta teste");
    await button("Salvar").click();
    await button("Oferta teste").waitFor();
    const list = page.getByRole("table", { name:"Itens da esteira" });
    await button("Ordenar por Tarefa").press("Enter");
    await expect(list.locator("th[aria-sort]")).toHaveAttribute("aria-sort","ascending");
    await expect(list.locator("tbody tr td:first-child button")).toHaveText(["Oferta teste","Produto teste",title]);
    await button("Ordenar por Tarefa").click();
    await expect(list.locator("th[aria-sort]")).toHaveAttribute("aria-sort","descending");
    await button("Ordenar por Canal").press("Home");
    await expect(list.locator("th").nth(1)).toHaveText("Canal");
    await page.reload();
    await expect(list.locator("th").nth(1)).toHaveText("Canal");
    await expect(list.locator("tbody tr td:first-child button")).toHaveText([title,"Produto teste","Oferta teste"]);
    await page.screenshot({path:info.outputPath("ordenacao-escura.png"),animations:"disabled"});
    await page.getByRole("checkbox", { name: "Selecionar " + title }).check();
    await page.getByRole("checkbox", { name: "Selecionar Oferta teste" }).check();
    await page.getByRole("group",{name:"Ações em lote"}).getByRole("button",{name:"Prioridade",exact:true}).click();
    await page.getByRole("menuitem",{name:"Alta",exact:true}).click();
    await expect(page.getByRole("combobox", { name: "Prioridade de Oferta teste" })).toContainText("Alta");
    await expect(page.getByRole("combobox", { name: "Prioridade de " + title })).toContainText("Alta");
    await page.getByRole("checkbox", { name: "Selecionar " + title }).check();
    await page.getByRole("checkbox", { name: "Selecionar Oferta teste" }).check();
    await button("Mais propriedades").click();
    await button("Canal").click();
    await page.getByRole("checkbox", { name: "Social", exact: true }).check();
    await button("Aplicar").click();
    await expect(button("Canal de Oferta teste")).toContainText("Social");
    await button("Canal de Oferta teste").click();
    await page.getByRole("checkbox",{name:"Busca",exact:true}).click();
    await expect(button("Canal de Oferta teste")).toContainText("Busca");
    await expect(button("Canal de " + title)).toContainText("Social");
    await button(title).click();
    await button("Oferta: sem oferta").click();
    await page.getByRole("button",{name:"Oferta teste",exact:true,pressed:false}).click();
    await expect(page.getByRole("dialog").getByText("Alterações salvas.")).toBeVisible();
    await button("Fechar tarefa").click();
    await button("Oferta teste").click();
    await expect(page.getByRole("dialog").getByText(title)).toBeVisible();
    await page.keyboard.press("Escape");
    await openAdvancedView(page);
    await choose(page, "Formato", "Kanban");
    await page.getByLabel("Colorir colunas").check();
    await page.getByRole("checkbox", { name: "Canal", exact: true }).uncheck();
    await page.getByLabel("Buscar por título").fill("roteiro");
    await button("Aplicar").click();
    await expect(card).toBeVisible();
    await page.reload();
    await expect(card).toBeVisible();
    await expect(card).not.toContainText("Social");
    await expect(tab("Todas")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Produto teste")).toHaveCount(0);
    await other.reload();
    await expect(button("Canal de " + title, other)).toContainText("Social");
    await expect(button("Oferta teste", other)).toBeVisible();
    await expect(other.getByRole("tab", { name: "Todas" })).toHaveAttribute("aria-selected", "true");
    await button(title, other).click();
    await expect(button("Baixar Versão.txt", other)).toBeVisible();
    await checkReopenedThread(other,"membro");
    expect(workConversation.parse(await (await other.request.get(conversationUrl)).json())).toEqual(history);
    await openPipelineSettings(page);
    await button("Completar propriedades padrão").click();
    await expect(page.getByLabel("Opções da propriedade 1")).toHaveValue(/Busca, *Social/);
    await expect(page.getByLabel("Nome da propriedade 6")).toHaveValue("Link Vídeo");
    await expect(button("Completar propriedades padrão")).toHaveCount(0);
    await choose(page, "Papel de " + memberName, "Sem acesso");
    await button("Salvar esteira").click();
    await expect(card).toBeVisible();
    const lostAccess = await other.request.get(conversationUrl);
    expect(lostAccess.status()).toBe(403);
    expect(await lostAccess.text()).not.toContain("Trecho revisado");
    expect((await other.request.post(conversationUrl,{data:{action:"create",body:"Resposta sem acesso"}})).status()).toBe(403);
    expect(workConversation.parse(await (await page.request.get(conversationUrl)).json())).toEqual(history);
    const denied = other.waitForResponse(response => response.url().includes("/attachments?") && response.url().includes("&id="));
    await button("Baixar Versão.txt", other).click();
    expect((await denied).status()).toBe(403);
    await expect(other.getByRole("alert").filter({ hasText: "não tem acesso" })).toBeVisible();
    await expect(button(title, other)).toHaveCount(0);
  } finally {
    await other.close();
  }
});

test("uma edição por peça entre Copy, Vídeo e Ads prontos", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(100000);
  const other = await browser.newPage({ baseURL, storageState: member, colorScheme: "dark", viewport: { width: 1440, height: 900 } });
  const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
  const choose = async (p: Page, name: string, label: string) => {
    await p.getByRole("combobox", { name, exact: true }).click();
    const menu = p.getByRole("listbox");
    await menu.getByRole("option", { name: label, exact: true }).click();
    await expect(menu).toHaveCount(0);
  };
  const pieces = ["Introdução", "Abertura", "Fecho"];
  const publicationRequests: string[] = [];
  for (const session of [page, other]) {
    session.on("request", request => {
      const url = new URL(request.url());
      if (request.method() === "POST" && (url.pathname.startsWith("/api/integrations/meta") || url.hostname === "graph.facebook.com"))
        publicationRequests.push(url.pathname);
    });
  }
  const tab = (name: string) => other.getByRole("tab", { name, exact: true });
  const api = "/api/operations/";
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(api + path, { data });
    expect(response.status()).toBe(201);
    return response.json();
  };
  try {
    const people: { id: string; name: string }[] = (await (await page.request.get(api + "pipelines")).json()).people;
    const actor = people.find(person => person.name === memberName)!;
    const stages = ["Entrada", "Ajuste", "Concluída"].map((title, i) => ({ title, id: crypto.randomUUID(), completed: i === 2 }));
    const config = { action: "create", stages, participants: { [actor.id]: "member" } };
    const title = "Vídeo " + Date.now();
    const field={id:crypto.randomUUID(),title:"Material do corte",type:"file",options:[]};
    const targetField={...field,id:crypto.randomUUID()};
    const { id: pipelineId } = await post("pipelines", { ...config,properties:[field], title: "Roteiros " + Date.now() });
    const { id: destination } = await post("pipelines", { ...config,properties:[targetField], title });
    const base = { pipelineId, action: "create", stageId: stages[0].id };
    const [{ id: offerId }] = await post("items", [{ ...base, kind: "offer", title: "Campanha", productId: null }]);
    const period = { deadline:"2027-01-10", schedule:{startOn:"2027-01-08",startTime:"10:30",dueTime:"16:00"} };
    const [, source] = await post("items", pieces.map(title => ({ ...base, ...period, kind: "task", taskType: "creative", title, offerId })));
    await page.goto("/operacoes/esteiras?esteira=" + pipelineId);
    await attachFieldFile(page,source.id,field.id);
    const comments=api+"comments?itemId="+source.id;
    await post("comments?itemId="+source.id, {action:"create",body:"Ajustar gancho da abertura"});
    expect((await other.request.post(comments,{data:{action:"create",body:"[Decisão] Sem permissão"}})).status()).toBe(403);
    expect((await page.request.patch(api+"items",{data:[{action:"adStatus",pipelineId,id:source.id,version:1,status:"Em teste"}]})).status()).toBe(409);
    for (const piece of pieces) {
      await button(page, piece).click();
      await choose(page, "Esteira de Vídeo", title);
      await button(page, "Enviar para Vídeo").click();
      await expect(page.getByRole("combobox", { name: "Etapa de " + piece })).toContainText("Concluída");
    }
    await other.goto("/operacoes/esteiras?esteira=" + destination);
    const sent = await (await other.request.get(api+"items?pipelineId="+destination)).json();
    expect(sent).toHaveLength(3);
    expect(sent[0]).toMatchObject(period);
    const video = sent.find((item:{ title:string }) => item.title==="Abertura");
    const transferred=await (await other.request.get(api+"attachments?itemId="+video.id+"&fieldId="+targetField.id)).json();
    expect(transferred[0].filename).toBe("material.txt");
    const independent = { deadline:"2027-01-11",schedule:{...period.schedule,dueTime:"11:30"} };
    expect((await other.request.patch(api+"items", {data:[{
      ...base, ...independent, pipelineId:destination, id:video.id, version:video.version, action:"update",
      stageId:video.stageId, kind:"task", taskType:"creative", title:video.title, offerId,
    }]})).status()).toBe(200);
    await other.reload();
    await button(other, "Abertura").click();
    const copy = other.getByRole("region", { name:"Copy do criativo" });
    await expect(copy).toContainText("Ajustar gancho da abertura");
    await copy.getByRole("button", { name:"Responder" }).click();
    await copy.getByRole("textbox").fill("Gancho revisado na edição");
    await copy.getByRole("button", { name:"Responder" }).click();
    await expect(copy).toContainText("Gancho revisado na edição");
    const original = await (await page.request.get(comments)).json();
    expect(original.comments[1]).toMatchObject({parentId:original.comments[0].id,body:"Gancho revisado na edição"});
    expect((await (await other.request.get(api+"comments?itemId="+video.id)).json()).comments).toEqual([]);
    await other.getByLabel("Novo comentário", { exact:true }).fill("Falta aprovar a trilha");
    await button(other, "Comentar").click();
    await expect(other.getByRole("article").getByText("Falta aprovar a trilha")).toBeVisible();
    const startReturn = button(other, "Devolver para Copywriting");
    const confirm = button(other, "Confirmar devolução");
    const reason = other.getByLabel("Motivo do ajuste");
    await startReturn.click();
    await expect(confirm).toBeDisabled();
    await reason.fill("  ");
    await expect(confirm).toBeDisabled();
    await reason.press("Escape");
    await startReturn.click();
    await reason.fill("Pedido descartado");
    await button(other, "Cancelar").click();
    await startReturn.click();
    await expect(reason).toHaveValue("");
    await expect(reason).toHaveAttribute("maxlength","500");
    await reason.fill("Trocar frase inicial");
    await other.getByLabel("Novo comentário", { exact:true }).fill("Rascunho da edição");
    await confirm.click();
    await expect(other.getByText("Aguardando correção de Copywriting")).toBeVisible();
    await expect(other.getByRole("dialog").getByTitle("Etapa",{exact:true})).toContainText("Ajuste");
    await expect(other.getByRole("dialog").getByRole("combobox", {name:"Etapa",exact:true})).toHaveCount(0);
    await expect(other.getByLabel("Novo comentário", { exact:true })).toHaveValue("Rascunho da edição");
    await other.screenshot({path:info.outputPath("correcao-escuro.png"),animations:"disabled"});
    await page.reload();
    await button(page, "Abertura").click();
    await expect(page.getByText("Ajuste solicitado por " + memberName)).toBeVisible();
    await expect(page.getByText("Trocar frase inicial")).toBeVisible();
    await expect(page.getByRole("region", {name:"Edição em Vídeo"})).toContainText("Falta aprovar a trilha");
    await page.screenshot({ path: info.outputPath("devolucao.png"), animations: "disabled" });
    await button(page, "Reenviar para Vídeo").click();
    await expect(page.getByRole("dialog").getByRole("combobox", {name:"Etapa",exact:true})).toContainText("Concluída");
    await other.bringToFront();
    await expect(startReturn).toBeVisible({timeout:16000});
    await expect(other.getByRole("dialog").getByRole("combobox",{name:"Etapa",exact:true})).toBeEnabled();
    await expect(other.getByLabel("Novo comentário", { exact:true })).toHaveValue("Rascunho da edição");
    other.once("dialog", dialog => dialog.accept());
    await button(other, "Fechar tarefa").click();
    await button(page, "Fechar tarefa").click();
    await other.reload();
    const [reopened] = await (await other.request.get(api+"items?pipelineId="+destination+"&id="+video.id)).json();
    expect(reopened).toMatchObject(independent);
    for (const piece of pieces) {
      await choose(other, "Etapa de " + piece, "Concluída");
      await expect(other.getByRole("combobox", { name: "Etapa de " + piece })).toContainText("Concluída");
    }
    await tab("Ads prontos").click();
    await expect(button(other, "Abertura")).toHaveCount(1);
    await button(other, "Abertura").click();
    await expect(other.getByText("Trocar frase inicial")).toBeVisible();
    await expect(copy).toContainText("Gancho revisado na edição");
    await expect(startReturn).toHaveCount(0);
    await other.getByLabel("Novo comentário", { exact: true }).fill("Rever trilha");
    await button(other, "Comentar").click();
    await expect(other.getByRole("article").getByText("Rever trilha")).toBeVisible();
    await button(other, "Devolver para edição").click();
    await expect(button(other, "Fecho")).toBeVisible();
    await expect(button(other, "Abertura")).toHaveCount(0);
    await expect(button(other, "Introdução")).toHaveCount(1);
    await other.screenshot({ path: info.outputPath("ads-prontos.png"), animations: "disabled" });
    await choose(other, "Status de Fecho", "Em teste");
    await expect(other.getByRole("combobox", { name: "Status de Fecho" })).toContainText("Em teste");
    await other.screenshot({path:info.outputPath("teste-escuro.png")});
    await button(other, "Fecho").click();
    await expect((await stageHistory(other)).getByText("Ads prontos · Em teste")).toBeVisible();
    await taskAction(other, "Arquivar");
    await expect(button(other, "Fecho")).toHaveCount(0);
    await expect(button(other, "Introdução")).toHaveCount(1);
    await tab("Arquivadas").click();
    await button(other, "Fecho").click();
    await taskAction(other, "Restaurar");
    await expect(other.getByText("Nenhum item arquivado.")).toBeVisible();
    await tab("Ads prontos").click();
    await expect(button(other, "Fecho")).toBeVisible();
    await tab("Todas").click();
    await button(other, "Abertura").click();
    await expect(other.getByRole("article").getByText("Rever trilha")).toBeVisible();
    await button(other, "Fechar tarefa").click();
    await choose(other, "Etapa de Abertura", "Concluída");
    await tab("Ads prontos").click();
    for (const piece of pieces) await expect(button(other, piece)).toHaveCount(1);
    await expect(other.getByRole("combobox", { name: "Status de Fecho" })).toContainText("Em teste");
    const finalItems = await (await other.request.get(api+"items?pipelineId="+destination)).json();
    expect(finalItems.map((item: { id: string }) => item.id).sort()).toEqual(sent.map((item: { id: string }) => item.id).sort());
    await page.goto("/operacoes/esteiras?quadro=ads-prontos");
    await expect(page.getByLabel("URL do anúncio").first()).toHaveValue(new RegExp("sb_offer="+offerId+"&sb_ad="));
    await expect(page.getByRole("link",{name:"Meta Ads",exact:true})).toHaveAttribute("href","/configuracoes?secao=meta");
    await expect(page.getByRole("combobox", { name: "Status de Fecho" })).toContainText("Em teste");
    await page.screenshot({path:info.outputPath("teste-claro.png")});
    await button(page, "Fecho").click();
    await button(page, "Abrir tarefa de origem").click();
    await button(page, "Abrir edição em Vídeo").click();
    await expect(page.getByRole("dialog").getByLabel("URL do anúncio")).toHaveValue(/utm_content=\{\{ad.id\}\}/);
    await taskAction(page, "Arquivar");
    await page.getByRole("tab",{name:"Arquivadas",exact:true}).click();
    await button(page,"Fecho").click();
    await taskAction(page, "Restaurar");
    await expect(page.getByText("Nenhum anúncio arquivado.")).toBeVisible();
    await page.goto("/operacoes/esteiras?esteira=" + pipelineId);
    await openPipelineSettings(page);
    await choose(page, "Papel de " + memberName, "Sem acesso");
    await other.goto("/operacoes/esteiras?esteira=" + destination);
    await button(other, "Abertura").click({timeout:15000});
    await expect(copy).toContainText("Gancho revisado na edição");
    await button(page, "Salvar esteira").click();
    await expect(button(page, "Abertura")).toBeVisible();
    expect((await other.request.get(comments)).status()).toBe(403);
    await taskAction(other, "Atualizar conversa");
    await expect(other.getByRole("alert").filter({hasText:"não tem acesso"})).toBeVisible();
    await expect(copy).toHaveCount(0);
    await other.reload();
    await button(other, "Abertura").click();
    await expect(other.getByRole("article").getByText("Rever trilha")).toBeVisible();
    await expect(copy).toHaveCount(0);
    await expect(other.getByText("Gancho revisado na edição")).toHaveCount(0);
    expect(publicationRequests).toEqual([]);
  } finally { await other.close(); }
});

test("navegação do cliente acompanha a demo e preserva permissões", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(300000);
  page.setDefaultNavigationTimeout(120000);
  page.setDefaultTimeout(45000);
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const snap = (name: string) => page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
  const checkHeader = async () => {
    const avatar = btn("Abrir menu de Ana Teste").locator('[data-slot="avatar"]');
    await expect(avatar).toBeInViewport({ ratio: 1 });
    await expect(btn("Notificações")).toBeInViewport({ ratio: 1 });
    const content = page.locator('[data-slot="sidebar-inset"]:visible');
    await expect.poll(async () => (await avatar.boundingBox())?.y).toBe((await content.boundingBox())!.y);
  };
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.name));
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/operacoes/esteiras?quadro=copywriting");
  await expect(nav.getByRole("button", { name: "Sua vez" })).toBeVisible({ timeout: 45000 });
  await expect(page.locator("[data-customer-navigation]")).toHaveCSS("width", "236px");
  await expect(page.locator('[data-slot="sidebar-inset"]')).toHaveCSS("border-radius", "14px");
  await expect(nav.getByRole("link", {name:"Nomenclaturas"})).toHaveCount(0);
  await expect(nav.getByText("Simular acesso")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Copywriting" })).toBeVisible();
  await snap("cliente-claro");
  await btn("Abrir menu de Ana Teste").click();
  await expect(page.getByRole("menuitem", { name: "Simular acesso" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Maturidade" })).toHaveAttribute("href", "/omdx");
  await page.getByRole("menuitem", { name: "Tema escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await btn("Categorias da Biblioteca").click();
  await expect(nav.getByRole("link",{name:"Nomenclaturas"})).toHaveAttribute("href","/ativos-de-gestao/nomenclaturas");
  await snap("cliente-escuro");
  await page.keyboard.press("Control+k");
  await page.getByRole("searchbox", { name: "Busca" }).fill("evolucao");
  await expect(page.getByRole("dialog").getByRole("link", { name: "Evolução empresarial" })).toHaveAttribute("href", "/evolucao");
  await page.keyboard.press("Escape");
  await btn("Sua vez").click();
  await expect(page.getByRole("dialog", {name: "Sua vez"})).toBeVisible();
  await expect(page.getByText("Nenhuma decisão pendente.")).toBeVisible({ timeout: 45000 });
  await snap("cliente-fila");
  await page.keyboard.press("Escape");
  await expect(btn("Sua vez")).toHaveAttribute("aria-expanded","false");
  await btn("Gestor de projetos").click();
  await expect(page.getByRole("complementary", { name:"Gestor de projetos" })).toBeVisible();
  await btn("Fechar conversa").click();
  await btn("Gestor de operações").click();
  await expect(page.getByText("Tarefas em aberto", {exact:true})).toBeVisible({timeout:45000});
  await btn("Especialista de processos").click();
  await expect(page.getByRole("complementary", { name:"Especialista de processos" }).getByRole("textbox")).toBeVisible({timeout:45000});
  await expect(btn("Fechar")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(btn("Especialista de processos")).toHaveAttribute("aria-expanded", "false");
  await btn("Recolher navegação").click();
  await expect(page.locator("[data-customer-navigation]")).toHaveCSS("width", "48px");
  await expect(nav.getByRole("link", {name:"Nomenclaturas"})).toHaveCount(0);
  await checkHeader();
  await snap("cliente-recolhida");
  await btn("Expandir navegação").click();
  await page.setViewportSize({ width: 375, height: 812 });
  await btn("Abrir navegação").click();
  await expect(nav.getByRole("link", { name:"Hoje" })).toBeVisible();
  await snap("cliente-movel");
  await nav.getByRole("button", { name:"Sua vez" }).click();
  await expect(page.getByRole("dialog", {name:"Sua vez"})).toBeVisible();
  await btn("Fechar").click();
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/inicio");
  await expect(page.getByRole("heading", { name:"Hoje", exact:true })).toBeVisible({timeout:45000});
  await expect(btn("Sua vez")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Placar de / })).toBeVisible({timeout:45000});
  await checkHeader();
  await snap("cliente-hoje");
  await nav.getByRole("link", { name: "Analytics" }).click();
  await expect(page.getByRole("heading", { name:"Analytics", exact:true })).toBeVisible({timeout:45000});
  await expect(page.getByRole("tab",{name:"Operação",exact:true})).toHaveAttribute("aria-selected","true");
  const other = await browser.newPage({baseURL, storageState:member,viewport:{width:1440,height:900}});
  try {
    await other.goto("/operacoes/esteiras", {timeout:60000});
    await expect(other.getByRole("link",{name:"Seu trabalho"})).toBeVisible();
    await expect(other.getByRole("link",{name:"Configurações",exact:true})).toHaveAttribute("href","/perfil");
    await expect(other.getByRole("button",{name:"Adicionar esteira"})).toHaveCount(0);
    await other.getByRole("button",{name:"Categorias da Biblioteca"}).click();
    await expect(other.getByRole("link",{name:"Squads"})).toHaveCount(0);
    await other.keyboard.press("Meta+k");
    await other.getByRole("searchbox",{name:"Busca"}).fill("custos");
    await expect(other.getByRole("dialog").getByRole("link",{name:"Custos e produtividade"})).toHaveCount(0);
  } finally { await other.close(); }
  expect(errors).toEqual([]);
});

test("sidebar autenticada, criação, persistência e Ads prontos", async ({ page }, info) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(45000);
  page.setDefaultNavigationTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/operacoes/esteiras?quadro=kickoff");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const link = (name: string) => nav.getByRole("link", { name, exact: true });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(button("Nova")).toBeEnabled();
  await expect(nav.getByRole("link").first()).toHaveText("Hoje");
  await expect(link("Nomenclaturas")).toHaveCount(0);
  await button("Categorias da Biblioteca").click();
  for (const title of ["Ofertas","Rotinas","Memória","Copywriting","Vídeo","DevOps","Contingência","Tráfego","Ads prontos","Biblioteca","Playbooks","Nomenclaturas","Processos","Squads"]) {
    await expect(link(title)).toBeVisible();
  }
  await expect(link("Ofertas")).toHaveAttribute("aria-current","page");
  await button("Notificações").click();
  await expect(page.getByText("Sem notificações.")).toBeVisible();
  await page.keyboard.press("Escape");
  await button("Recolher navegação").click();
  await button("Expandir navegação").click();
  await link("Copywriting").click();
  await expect(page.getByRole("heading", { name: "Copywriting" })).toBeVisible();
  await createAndConfigurePipeline(page, "Copywriting");
  await expect(page.getByLabel("Nome da esteira")).toHaveValue("Copywriting");
  for (const [i, name] of ["Canal","Editor","Produto","País","Link Copy","Link Vídeo"].entries()) {
    await expect(page.getByLabel("Nome da propriedade " + (i + 1))).toHaveValue(name);
  }
  await expect(page.getByLabel("Opções da propriedade 3")).toHaveValue("");
  await page.getByLabel("Opções da propriedade 3").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("campos-claro.png"), animations: "disabled" });
  await button("Salvar esteira").click();
  await expect(button("Nova")).toBeVisible();
  await button("Adicionar capa").click();
  await button("Azul").click();
  await expect(button("Trocar capa")).toBeEnabled();
  await expect(button("Nova")).toBeEnabled();
  const description = page.getByLabel("Descrição da esteira");
  await description.fill("Revisão de anúncios");
  await description.press("Enter");
  await expect(button("Nova")).toBeEnabled();
  await page.reload();
  await expect(description).toHaveValue("Revisão de anúncios");
  await expect(page.locator('header[data-cover="blue"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath("sidebar-clara.png"), animations: "disabled" });
  await button("Nova visualização").click();
  await page.getByLabel("Nome da visualização").fill("Revisão");
  await button("Criar visualização").click();
  await button("Opções de Revisão").click();
  await button("Favoritar").click();
  await expect(button("Nova")).toBeEnabled();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Revisão", exact: true })).toHaveAttribute("aria-selected", "true");
  await button("Adicionar esteira").click();
  await page.getByRole("textbox", { name: "Adicionar esteira" }).fill("Pesquisa");
  await button("Adicionar").click();
  await expect(page.getByRole("heading", { name: "Pesquisa", exact: true })).toBeVisible();
  await page.reload();
  await expect(link("Pesquisa")).toHaveAttribute("aria-current","page");
  await page.emulateMedia({ colorScheme: "dark" });
  await openPipelineSettings(page);
  await expect(page.getByLabel("Opções da propriedade 1")).toHaveValue("Meta Ads,Google Ads,Native Ads");
  await expect(page.getByLabel("Opções da propriedade 4")).toHaveValue("Brasil,EUA,França");
  await page.getByLabel("Opções da propriedade 4").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("campos-escuro.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await link("Ads prontos").click();
  await expect(page.getByRole("heading", { name: "Ads prontos" })).toBeVisible();
  await expect(link("Ads prontos")).toHaveAttribute("aria-current", "page");
  await expect(button("Nova esteira")).toHaveCount(0);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: info.outputPath("sidebar-escura.png"), animations: "disabled" });
});

test("Visão geral acompanha o primeiro teste do criativo e a capacidade do mês", async ({ page }, info) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(45000);
  page.setDefaultNavigationTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 960 });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await page.goto("/operacoes/esteiras?quadro=trafego");
  await createAndConfigurePipeline(page, "Tráfego");
  await expect(page.getByLabel("Etapa 1")).toHaveValue("Aguardando teste");
  await button("Salvar esteira").click();
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  const choose = async (field: string, option: string) => {
    await page.getByRole("combobox", { name: field, exact: true }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  await choose("Tipo de item", "Oferta");
  await page.getByLabel("Título", { exact: true }).fill("Oferta da campanha");
  await page.getByLabel("Sigla").fill("CMP");
  await button("Salvar").click();
  await expect(page.getByText("Oferta da campanha", { exact: true })).toBeVisible({timeout:45000});
  await openAdvancedView(page);
  await choose("Formato", "Lista");
  await button("Aplicar").click();
  await expect(button("Oferta da campanha")).toBeVisible();
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await page.getByLabel("Título", { exact: true }).fill("CMPAD01H01");
  await choose("Oferta", "Oferta da campanha");
  await page.getByLabel("Número do anúncio").fill("1");
  await page.getByLabel("Número do hook").fill("1");
  await button("Salvar").click();
  const stage = page.getByRole("combobox", { name: "Etapa de CMPAD01H01" });
  await stage.click();
  await page.getByRole("option", { name: "Em teste", exact: true }).click();
  await expect(stage).toContainText("Em teste");
  await page.goto("/operacoes/esteiras?quadro=ads-prontos");
  const ad = page.getByRole("combobox", { name: "Status de CMPAD01H01" });
  await expect(ad).toContainText("Em teste");
  await choose("Status de CMPAD01H01", "Em análise");
  await expect(ad).toContainText("Em análise", {timeout:45000});
  await page.goto("/inicio?painel=analytics");
  await tab("Operação").click();
  const alert = page.getByRole("link",{name:/Testes em análise/});
  await expect(alert).toHaveAttribute("href", /quadro=trafego&alerta=analise/, {timeout:45000});
  await alert.click();
  await expect(stage).toContainText("Em análise");
  await expect(button("Oferta da campanha")).toHaveCount(0);
  await page.reload();
  await expect(stage).toContainText("Em análise");
  await page.screenshot({path:info.outputPath("alerta-painel.png"),animations:"disabled"});
  await page.getByRole("link",{name:"Limpar alerta: Testes em análise"}).press("Enter");
  await expect(button("Oferta da campanha")).toBeVisible();
  await choose("Etapa de CMPAD01H01","Em teste");
  await expect(stage).toContainText("Em teste");
  await page.goto("/inicio?painel=analytics");
  await tab("Operação").click();
  await expect(tab("Operação")).toHaveAttribute("aria-selected", "true");
  const metric = page.getByRole("link", { name: /Criativos testados/ });
  await expect(metric.locator("strong")).toHaveText("1");
  await expect(page.getByLabel("Legenda dos status")).toContainText("Em teste");
  await button("Capacidade de teste").click();
  await page.getByRole("dialog").getByLabel("Criativos").fill("10");
  await button("Salvar capacidade").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button("Capacidade de teste").click();
  await expect(page.getByRole("dialog").getByLabel("Criativos")).toHaveValue("10");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const costs = "**/api/operations/costs?month=*";
  await page.route(costs, route => route.fulfill({status:503,json:{message:"Indisponível"}}));
  const failedCosts=page.waitForResponse(response=>response.url().includes("/api/operations/costs?month=") && response.status()===503);
  await page.reload();
  await tab("Operação").click();
  await failedCosts;
  await expect(metric).toContainText("10% da capacidade");
  await expect(page.getByRole("link",{name:/Custo por oferta testada/}).locator("strong")).toHaveText("—");
  await page.unroute(costs);
  await page.screenshot({ path: info.outputPath("inicio-claro.png"), animations: "disabled" });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: info.outputPath("inicio-escuro.png"), animations: "disabled" });
  await tab("Produção").click();
  await expect(tab("Produção")).toHaveAttribute("aria-selected", "true");
  await tab("Rotinas e ativos de gestão").click();
  await expect(tab("Rotinas e ativos de gestão")).toHaveAttribute("aria-selected", "true");
  await tab("Operação").click();
  await metric.click();
  await expect(button("CMPAD01H01")).toBeVisible();
  const nextMonth = await page.evaluate(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth()+1, 2, 12).getTime();
  });
  await page.clock.setFixedTime(nextMonth);
  await page.goto("/inicio?painel=analytics");
  await tab("Operação").click();
  await expect(metric.locator("strong")).toHaveText("0");
  await expect(metric).toContainText("Sem capacidade definida");
  await expect(alert).toHaveCount(0);
});

async function approvalLayout(page: Page) {
  await expect(page.getByRole("heading", { name: "Central de aprovações" })).toBeVisible();
  const targets = {
    heading: page.getByRole("heading", { name: "Evolução empresarial" }),
    tab: page.getByRole("tab", { name: "Aprovações" }),
    pause: page.getByRole("button", { name: "Interromper" }),
    cancel: page.getByRole("button", { name: "Cancelar objetivo" }),
    steps: page.getByRole("table").first(),
    usage: page.getByText(/0 de 5 créditos utilizados · 0 tentativas/),
    center: page.getByRole("heading", { name: "Central de aprovações" }),
    grant: page.getByRole("button", { name: "Permitir uma vez" }),
    deny: page.getByRole("button", { name: "Negar", exact: true }),
  };
  return evolutionLayout(page,targets);
}

async function evolutionLayout(page: Page, targets: Record<string, Locator>) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const layout: Record<string, unknown> = {};
  for (const [key, target] of Object.entries(targets)) {
    layout[key] = await target.evaluate((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      const { fontSize, fontWeight, color, backgroundColor } = getComputedStyle(node);
      return { x, y, width, height, fontSize, fontWeight, color, backgroundColor };
    });
  }
  return layout;
}

test("evolução persiste referência, intervenção e autorização por etapa", async ({page},info)=>{
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(45000);
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({colorScheme:"light"});
  const tab=(name:string)=>page.getByRole("tab",{name,exact:true}).click();
  const click=(name:string)=>page.getByRole("button",{name,exact:true}).click();
  const api="/api/operations/";
  const stages=[{id:crypto.randomUUID(),title:"Entrada"}];
  const response=await page.request.post(api+"pipelines",{data:{action:"create",title:"Plano "+Date.now(),stages,participants:{}}});
  const {id:pipelineId}=await response.json();
  expect((await page.request.post(api+"items",{data:[{pipelineId,stageId:stages[0].id,action:"create",kind:"offer",title:"Projeto",productId:null}]})).status()).toBe(201);
  const swapTitle="Troca "+crypto.randomUUID().slice(0,8);
  expect((await page.request.post(api+"items",{data:[{pipelineId,stageId:stages[0].id,action:"create",kind:"offer",title:swapTitle,productId:null}]})).status()).toBe(201);
  await page.goto("/evolucao");
  await tab("Linha de base");
  await click("Registrar Volume");
  await page.getByRole("combobox",{name:"Confiabilidade"}).click();
  await page.getByRole("option",{name:"A · Medido"}).click();
  await page.getByLabel("Valor",{exact:true}).fill("40");
  await page.getByLabel("Amostra",{exact:true}).fill("40");
  await page.getByLabel("Fonte",{exact:true}).fill("Controle editorial");
  await click("Salvar referência");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("40 peças",{exact:true}).first()).toBeVisible();
  await click("Revisar Volume");
  await expect(page.getByRole("dialog")).toContainText("Controle editorial");
  await page.keyboard.press("Escape");
  await page.screenshot({path:info.outputPath("evo-claro.png"),animations:"disabled"});
  await tab("Intervenções");
  await page.getByLabel("Evidência").fill("Revisão com a equipe");
  await click("Aprovar");
  await expect(page.getByText("Aprovada",{exact:true})).toBeVisible();
  await tab("Resultados");
  await expect(page.getByText(/Revisão com a equipe/)).toBeVisible();
  await tab("Intervenções");
  const select=async(label:string,option:string)=>{
    await page.getByRole("combobox",{name:label,exact:true}).click();
    await page.getByRole("option",{name:option,exact:true}).click();
  };
  await select("Vulnerabilidade","Falta de recursos");
  await expect(page.getByText("Aprovada",{exact:true})).toHaveCount(0);
  await expect(page.getByText("Recomendação · Plano de capacidade")).toBeVisible();
  await page.getByRole("combobox",{name:"Intervenção"}).click();
  await expect(page.getByRole("option",{name:"SOP de passagem"})).toHaveCount(0);
  await page.keyboard.press("Escape");
  await select("Vulnerabilidade","Relato isolado");
  await expect(page.getByRole("button",{name:"Aprovar",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Pedir esclarecimento"})).toBeDisabled();
  const digest = page.waitForResponse(response=>new URL(response.url()).pathname==="/api/operations/digest", {timeout:45000});
  await tab("Resumos");
  expect((await digest).status()).toBe(200);
  await expect(page.getByText("Fatos de produção")).toBeVisible();
  await tab("Aprovações");
  await click("Iniciar plano");
  await expect(page.getByRole("heading",{name:"Central de aprovações"})).toBeVisible();
  await expect(page.getByRole("combobox",{name:"Orçamento"})).toContainText("5 créditos");
  await expect(page.getByText(/0 de 5 créditos utilizados · 0 tentativas/)).toBeVisible();
  const demo = await page.context().newPage();
  try {
    await demo.setViewportSize({width:1440,height:900});
    await demo.goto("/demo/evolucao?secao=aprovacoes",{timeout:45000});
    for (const colorScheme of ["light","dark"] as const) {
      for(const screen of [page,demo]) {
        await screen.emulateMedia({colorScheme});
        await expect(screen.locator("html")).toHaveClass(new RegExp(colorScheme));
        await expect(screen.getByRole("heading",{name:"Central de aprovações"})).toBeVisible();
        await screen.screenshot({path:info.outputPath("central-"+(screen === page ? "painel-" : "demo-")+colorScheme+".png"),animations:"disabled"});
      }
      expect(await approvalLayout(page)).toEqual(await approvalLayout(demo));
    }
  } finally {
    await demo.close();
    await page.bringToFront();
  }
  await expect(page.getByRole("combobox",{name:"Validade"})).toContainText("15 minutos");
  await click("Permitir uma vez");
  await click("Executar uma vez");
  await expect(page.getByText("Preparar briefing",{exact:true})).toBeVisible();
  await expect(page.getByRole("row").filter({hasText:"Consultar memória"})).toContainText("Confirmada");
  await expect(page.getByRole("link",{name:"Consultar ata"})).toHaveAttribute("href",/memoria-organizacional\?q=.+/);
  await expect(page.getByRole("button",{name:"Executar uma vez"})).toHaveCount(0);
  await click("Interromper");
  await expect(page.getByRole("button",{name:"Retomar",exact:true})).toBeVisible();
  await page.emulateMedia({colorScheme:"dark"});
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByText("Preparar briefing",{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath("evo-escuro.png"),animations:"disabled"});
  await click("Retomar");
  await expect(page.getByRole("button",{name:"Executar uma vez"})).toHaveCount(0);
  await select("Validade","5 segundos");
  await click("Permitir uma vez");
  await expect(page.getByRole("button",{name:"Executar uma vez"})).toBeVisible();
  await expect(page.getByText("Autorização expirada")).toBeVisible({timeout:10000});
  await click("Negar");
  await expect(page.getByText("Plano pausado",{exact:true})).toBeVisible();
  await click("Retomar");
  await select("Validade","5 minutos");
  await click("Permitir uma vez");
  await click("Revogar autorização");
  await expect(page.getByRole("button",{name:"Permitir uma vez"})).toBeVisible();
  await select("Orçamento","Personalizar");
  await page.getByLabel("Limite de créditos").fill("7");
  await click("Salvar alterações");
  await expect(page.getByText(/1 de 7 créditos utilizados · 1 tentativa/)).toBeVisible();
  await click("Permitir uma vez");
  await expect(page.getByRole("button",{name:"Executar uma vez"})).toBeVisible();
  await select("Oferta",swapTitle);
  await expect(page.getByRole("button",{name:"Executar uma vez"})).toBeDisabled();
  await expect(page.getByText("Salvar reinicia as etapas e mantém os créditos utilizados.")).toBeVisible();
  await click("Salvar alterações");
  await expect(page.getByRole("heading",{name:"Preparar oferta · "+swapTitle+" · Ativo"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("row").filter({hasText:"Consultar memória"})).toContainText("Próxima");
  await expect(page.getByRole("link",{name:"Consultar ata"})).toHaveCount(0);
  await expect(page.getByText(/1 de 7 créditos utilizados · 1 tentativa/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Executar uma vez"})).toHaveCount(0);
  await click("Permitir uma vez");
  await expect(page.getByRole("button",{name:"Executar uma vez"})).toBeVisible();
  await select("Orçamento","1 crédito");
  await expect(page.getByRole("button",{name:"Executar uma vez"})).toBeDisabled();
  await click("Salvar alterações");
  await expect(page.getByText("Orçamento insuficiente para a próxima etapa.")).toBeVisible();
  await expect(page.getByRole("button",{name:"Permitir uma vez"})).toBeDisabled();
  await expect(page.getByRole("button",{name:"Executar uma vez"})).toHaveCount(0);
  await page.locator("summary").filter({hasText:"Alteração"}).first().click();
  await expect(page.locator("details[open]").filter({hasText:"1 de 1 créditos"})).toBeVisible();
  await click("Cancelar objetivo");
  await expect(page.getByRole("button",{name:"Iniciar plano"})).toBeVisible();
  await tab("Resultados");
  await expect(page.getByText("Produtividade · peças/h")).toBeVisible();
});

test("Ofertas abre o portfólio e mantém a edição do primeiro item", async ({page},info)=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/operacoes/esteiras?quadro=kickoff");
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  await expect(page.getByText("Nenhuma oferta disponível.")).toBeVisible();
  await button("Nova").click();
  await expect(page.getByRole("combobox",{name:"Tipo de item"})).toContainText("Oferta");
  await expect(page.getByRole("combobox",{name:"Etapa",exact:true})).toContainText("Não iniciada");
  await page.getByLabel("Título",{exact:true}).fill("Primeira oferta");
  await page.getByLabel("Sigla").fill("PRM");
  await button("Salvar").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Primeira oferta",{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath("primeira-oferta.png"),animations:"disabled"});
  await page.getByRole("link",{name:"Primeira oferta"}).click();
  const name=page.getByLabel("Nome da oferta",{exact:true});
  await name.fill("Descartar");
  await name.press("Escape");
  await expect(name).toHaveValue("Primeira oferta");
  await name.fill("  Oferta revisada  ");
  await name.press("Enter");
  await expect(page.getByText("Oferta revisada",{exact:true})).toBeVisible();
  await expect(name).toHaveValue("Oferta revisada");
  const offerDescription=page.getByLabel("Descrição da oferta");
  await offerDescription.fill("  Revisar\ncom a equipe  ");
  const savedDescription=page.waitForResponse(r=>r.request().method()==="PATCH"&&r.url().endsWith("/operations/items"));
  await offerDescription.press("Enter");
  expect((await savedDescription).ok()).toBe(true);
  await expect(offerDescription).toHaveValue("Revisar com a equipe");
  await page.getByLabel("Decisão",{exact:true}).fill("Revisar a proposta");
  await button("Registrar decisão").click();
  await expect(page.getByText("Revisar a proposta")).toBeVisible();
  await page.emulateMedia({colorScheme:"dark"});
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByText("Revisar a proposta")).toBeVisible();
  await expect(name).toHaveValue("Oferta revisada");
  await expect(offerDescription).toHaveValue("Revisar com a equipe");
  const detailUrl=page.url();
  await page.goto("/operacoes/esteiras?quadro=devops");
  await button("Adicionar em Em produção").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await expect(page.getByRole("combobox",{name:"Etapa",exact:true})).toContainText("Em produção");
  await page.getByRole("combobox",{name:"Oferta",exact:true}).click();
  await page.getByRole("option",{name:"Oferta revisada",exact:true}).click();
  await page.getByLabel("Título",{exact:true}).fill("Revisar domínio");
  await button("Salvar").click();
  await expect(page.getByText("Revisar domínio",{exact:true})).toBeVisible();
  const region = page.getByRole("region",{name:"Kanban por etapa"});
  await expect(region).toHaveAttribute("style", /--board-top: \d+px/);
  const first = await region.getByRole("heading").first().boundingBox();
  if (!first) throw new Error("Primeira etapa indisponível");
  await button("Reordenar Em produção").hover();
  await page.mouse.down();
  await page.mouse.move(first.x + 5, first.y + 5, {steps: 12});
  await expect(region.locator('[data-insertion="left"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(region.locator("[data-insertion]")).toHaveCount(0);
  await button("Reordenar Em produção").press("ArrowLeft");
  await expect(page.getByRole("region",{name:"Kanban por etapa"}).getByRole("heading").first()).toContainText("Em produção");
  await page.reload();
  await expect(page.getByRole("region",{name:"Kanban por etapa"}).getByRole("heading").first()).toContainText("Em produção");
  await page.goto(detailUrl);
  await expect(page.getByText("Revisar a proposta")).toBeVisible();
  await expect(button("Revisar domínio")).toBeVisible();
  const average=page.getByLabel("Indicadores da oferta").getByText("Lead time médio").locator("..").locator("p").last();
  await expect(average).toHaveText("—");
  await button("Revisar domínio").click();
  const dialog=page.getByRole("dialog");
  await dialog.getByRole("button",{name:"Decisão",exact:true}).click();
  await dialog.getByLabel("Nova decisão").fill("Usar domínio regional");
  const posted = page.waitForResponse(r=>r.request().method()==="POST" && r.url().includes("/comments?"));
  await dialog.getByRole("button",{name:"Registrar decisão"}).click();
  const response=await posted;
  const [recorded]=(await response.json()).comments;
  expect((await page.request.delete(response.url(),{data:{action:"delete",id:recorded.id,version:recorded.version}})).status()).toBe(409);
  await expect(dialog.getByRole("article")).toContainText("Usar domínio regional");
  await expect(dialog.getByLabel("Opções do comentário")).toHaveCount(0);
  await button("Fechar tarefa").click();
  await expect(page.getByText("Usar domínio regional",{exact:true})).toBeVisible();
  await expect(page.getByText("Desde a decisão")).toHaveCount(2);
  const decisions=page.getByRole("list",{name:"Decisões da oferta"});
  await expect(decisions.getByRole("listitem")).toHaveCount(2);
  await expect(decisions.getByRole("listitem").first()).toContainText("Revisar domínio · DevOps");
  await expect(decisions.getByRole("listitem").last()).toContainText("Oferta revisada · Ofertas");
  await expect(decisions.locator("time")).toHaveCount(2);
  await button("Abrir tarefa · Revisar domínio").press("Enter");
  await expect(dialog.getByRole("article")).toContainText("Usar domínio regional");
  await button("Fechar tarefa").click();
  await expect(average).toHaveText("—");
  const {rows}=await (await page.request.get("/api/operations/pipelines?include=items")).json();
  const task=rows.find((row:{title:string})=>row.title==="Revisar domínio");
  const {pipelineId,stageId,offerId}=task;
  const dated={action:"create",pipelineId,stageId,offerId,title:"Validar o conteúdo",kind:"task",taskType:"operational",
    schedule:{startOn:new Date(Date.now()-4*86400000).toISOString().slice(0,10),startTime:"09:00",dueTime:null}};
  expect((await page.request.post("/api/operations/items",{data:[dated]})).status()).toBe(201);
  await page.reload();
  await expect(average).toHaveText(/^\d+ d/);
  const value=await average.innerText();
  await button("Validar o conteúdo").click();
  await expect(dialog.getByRole("region",{name:"Propriedades"}).getByText(value,{exact:true})).toBeVisible();
  await button("Fechar tarefa").click();
  await button("Abrir oferta · Oferta revisada").click();
  await expect(dialog.getByRole("article")).toContainText("Revisar a proposta");
  await button("Fechar tarefa").click();
  const {people}=await (await page.request.get("/api/operations/pipelines")).json();
  const owner=people.find((p:{owner:boolean})=>p.owner);
  const contributor=people.find((p:{name:string})=>p.name===memberName);
  const field=crypto.randomUUID();
  const stages=["A fazer","Backlog","Em produção","Concluída"].map((title,i)=>({title,id:crypto.randomUUID(),completed:i===3}));
  const created=await page.request.post("/api/operations/pipelines",{data:{action:"create",title:"Equipe "+Date.now(),
    participants:{[contributor.id]:"member"},stages,properties:[{id:field,type:"person",title:"Revisores",options:[]}]}});
  expect(created.status()).toBe(201);
  const team=(await created.json()).id;
  const jobs=stages.map(stage=>({action:"create",title:"Item "+stage.title,pipelineId:team,stageId:stage.id,
    kind:"task",taskType:"operational",assigneeId:owner.id,offerId,properties:{[field]:[contributor.id,owner.id]}}));
  expect((await page.request.post("/api/operations/items",{data:jobs})).status()).toBe(201);
  await page.setViewportSize({width:1600,height:1000});
  for(const colorScheme of ["dark","light"] as const) {
    await page.emulateMedia({colorScheme});
    await page.reload();
    await expect(average).toHaveText(/^\d+ d/);
    await expect(page.getByText("Nenhuma tarefa desta oferta em Copywriting ou Vídeo.")).toBeVisible();
    await expect(button("Lead time de "+owner.name)).toHaveCount(0);
    await expect(button("Lead time de Sem responsável")).toBeVisible();
    const section=page.getByRole("region",{name:"Pessoas na oferta"});
    await expect(section.getByText("Também atuam pelas propriedades Pessoa: "+memberName+".",{exact:true})).toBeVisible();
    const cells=section.getByRole("row").filter({hasText:owner.name}).getByRole("cell");
    await expect(cells.nth(1)).toHaveText("4");
    await expect(cells.nth(2)).toHaveText("1");
    await expect(cells.nth(3)).toHaveText("1");
    await expect(cells.nth(4)).toHaveText("Sem início");
    await expect(decisions.getByRole("listitem")).toHaveCount(2);
    await page.screenshot({path:info.outputPath("oferta-"+colorScheme+".png"),animations:"disabled",fullPage:true});
  }
});

test("Biblioteca, Playbooks e Nomenclaturas usam o cabeçalho da apresentação", { tag: "@biblioteca" }, async({page},info)=>{
  test.setTimeout(120000);
  await page.setViewportSize({width:1440,height:900});
  for(const [path,title] of [["","Ativos de gestão"],["/playbooks","Playbooks"],["/nomenclaturas","Nomenclaturas"]]){
    await page.goto("/ativos-de-gestao"+path);
    const header=page.locator("main header").filter({has:page.getByRole("heading",{name:title,exact:true})}).first();
    await expect(header).toHaveClass(/from-muted/);
    for(const colorScheme of ["light","dark"] as const){
      await page.emulateMedia({colorScheme});
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      await page.screenshot({path:info.outputPath((path.slice(1)||"biblioteca")+"-"+colorScheme+".png"),animations:"disabled"});
    }
  }
});

test("Memória pesquisa e abre a transcrição privada", { tag: "@biblioteca" },async({page,browser,baseURL},info)=>{
  test.setTimeout(90000);
  const restricted = await browser.newPage({baseURL, storageState:member});
  try {
    await restricted.goto("/memoria-organizacional");
    await expect(restricted).toHaveURL(/\/inicio/);
  } finally { await restricted.close(); }
  await page.setViewportSize({width:1440,height:900});
  for (const storageState of [process.env.DIRECTSCAL_E2E_COOWNER_STATE, process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE]) {
    if (!storageState) throw new Error("Sessão de teste ausente");
    const other = await browser.newPage({ baseURL, storageState });
    try {
      const result = await other.goto("/memoria-organizacional?q=devolucoes");
      await expect(other.getByRole("cell",{name:"Nenhuma reunião encontrada.",exact:true})).toBeVisible();
      expect(await result?.text()).not.toContain("Minha etapa é editar vídeo.");
    } finally {
      await other.close();
    }
  }
  const response = await page.goto("/memoria-organizacional");
  const recording = process.env.DIRECTSCAL_E2E_MEMORY_LOCAL === "true";
  expect(response?.headers()["permissions-policy"]).toContain(recording ? "microphone=(self)" : "microphone=()");
  await expect(page.getByRole("button",{name:"Gravar reunião"})).toHaveCount(recording ? 1 : 0);
  const search=page.getByRole("searchbox",{name:"Buscar reuniões"});
  await expect(page.getByRole("cell",{name:/Luísa Teste/})).toBeVisible();
  await search.fill("LUISA");
  await page.waitForURL(/q=LUISA/);
  await expect(page.getByRole("button",{name:"Entrevista de Vídeo"})).toBeVisible();
  await search.fill("devolucoes");
  await page.waitForURL(/q=devolucoes/);
  await expect(page.getByRole("button",{name:"Entrevista de Vídeo"})).toBeVisible();
  await search.fill("Entrevista");
  await search.press("Enter");
  await page.waitForURL(/q=Entrevista/);
  await page.getByRole("button",{name:"Entrevista de Vídeo"}).click();
  await expect(page.getByRole("dialog")).toContainText("Minha etapa é editar vídeo.");
  await expect(page.getByRole("dialog")).toContainText("Luísa Teste, Bruno Teste");
  for(const colorScheme of ["light","dark"] as const){
    await page.emulateMedia({colorScheme});
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    await page.screenshot({path:info.outputPath("memoria-"+colorScheme+".png"),animations:"disabled"});
  }
  await page.keyboard.press("Escape");
  await search.fill("inexistente");
  await search.press("Enter");
  await expect(page.getByRole("cell",{name:"Nenhuma reunião encontrada.",exact:true})).toBeVisible();
  if (recording) {
    let sends = 0;
    await page.route("**/api/transcription", route => {
      sends++;
      return sends === 1 ? route.fulfill({status:429,json:{error:"Limite temporário"}})
        : route.fulfill({json:{text:"Revisar a previsão trimestral"}});
    });
    await page.evaluate(() => {
      let denied = true;
      let empty = true;
      navigator.mediaDevices.getUserMedia = async () => {
        if (denied) {
          denied = false;
          throw new DOMException("Permissão negada", "NotAllowedError");
        }
        return new MediaStream();
      };
      class FakeRecorder {
        static isTypeSupported() { return true; }
        stream = new MediaStream();
        ondataavailable?: (event: {data:Blob}) => void;
        onstop?: () => void;
        start() {}
        stop() {
          this.ondataavailable?.({data:new Blob(empty ? [] : ["teste"])});
          empty = false;
          this.onstop?.();
        }
      }
      Object.defineProperty(window,"MediaRecorder",{value:FakeRecorder});
    });
    const record = page.getByRole("button",{name:"Gravar reunião"});
    const mic = page.getByRole("button",{name:/Presencial/});
    const capture = page.getByRole("checkbox",{name:/Confirmo que os participantes/});
    const authorize = page.getByRole("checkbox",{name:/Autorizo o envio/});
    const send = page.getByRole("button",{name:"Transcrever"});
    const stop = page.getByRole("button",{name:/Parar ·/});
    await page.evaluate(() => {
      const video = document.createElement("canvas").captureStream().getVideoTracks()[0];
      video.getSettings = () => ({ displaySurface: "browser" });
      const context = new AudioContext();
      const tab = context.createMediaStreamDestination().stream.getAudioTracks()[0];
      const late = tab.clone();
      const original = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getDisplayMedia = async () => new MediaStream([video, tab]);
      navigator.mediaDevices.getUserMedia = () => new Promise<MediaStream>(resolve => {
        navigator.mediaDevices.getUserMedia = original;
        window.addEventListener("grant-mic", () => {
          resolve(new MediaStream([late]));
          setTimeout(() => {
            document.body.dataset.mic = late.readyState;
            void context.close();
          }, 0);
        }, { once: true });
        tab.stop();
        tab.dispatchEvent(new Event("ended"));
        document.body.dataset.tabVideo = video.readyState;
      });
    });
    await record.click();
    await capture.check();
    await page.getByRole("button",{name:/Online · aba/}).click();
    await expect(page.locator("body")).toHaveAttribute("data-tab-video","ended");
    await expect(page.getByText(/A captura foi interrompida/)).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("grant-mic")));
    await expect(page.locator("body")).toHaveAttribute("data-mic","ended");
    await expect(stop).toHaveCount(0);
    expect(sends).toBe(0);
    await record.click();
    await expect(mic).toBeDisabled();
    await capture.press("Space");
    await page.screenshot({animations:"disabled",path:info.outputPath("captura-dark.png")});
    await page.getByRole("button",{name:"Cancelar",exact:true}).click();
    await record.click();
    await expect(mic).toBeDisabled();
    await capture.press("Space");
    await mic.click();
    await expect(page.getByText(/Sem acesso ao microfone/)).toBeVisible();
    await mic.click();
    await stop.click();
    await expect(page.getByText("Nenhum áudio captado.")).toBeVisible();
    await record.click();
    await expect(mic).toBeDisabled();
    await capture.press("Space");
    await mic.click();
    await stop.click();
    const preview = page.getByLabel("Ouvir gravação");
    const temporary = await preview.getAttribute("src");
    expect(temporary).toMatch(/^blob:/);
    await expect(page.getByText(/Microfone · 5 bytes de 24 MB/)).toBeVisible();
    await authorize.check();
    await authorize.uncheck();
    await expect(send).toBeDisabled();
    await page.getByRole("button",{name:"Descartar"}).click();
    await expect(preview).toHaveCount(0);
    await expect.poll(() => page.evaluate(async url => {
      try { await fetch(url!); return true; } catch { return false; }
    }, temporary)).toBe(false);
    expect(sends).toBe(0);
    await record.click();
    await expect(mic).toBeDisabled();
    await capture.press("Space");
    await mic.click();
    await page.getByLabel("Título da reunião").fill("Alinhamento local");
    await page.getByRole("button",{name:/Parar ·/}).click();
    expect(sends).toBe(0);
    await expect(send).toBeDisabled();
    await authorize.check();
    await send.click();
    await expect(page.getByText("Limite temporário")).toBeVisible();
    expect(sends).toBe(1);
    await page.emulateMedia({colorScheme:"light"});
    await expect(page.locator("html")).toHaveClass(/light/);
    await page.screenshot({animations:"disabled",path:info.outputPath("envio-light.png")});
    await expect(send).toBeDisabled();
    await authorize.check();
    await send.click();
    await expect(page.getByRole("button",{name:"Alinhamento local"})).toBeVisible();
    await search.fill("previsao");
    await page.waitForURL(/q=previsao/);
    await page.getByRole("button",{name:"Alinhamento local"}).click();
    await expect(page.getByRole("dialog")).toContainText("Revisar a previsão trimestral");
    expect(sends).toBe(2);
    await page.reload();
    await expect(page.getByRole("cell",{name:"Nenhuma reunião encontrada.",exact:true})).toBeVisible();
  }
});

test("Squads mantém a tribo da empresa ao recarregar", { tag: "@biblioteca" },async({page},info)=>{
  await page.goto("/ativos-de-gestao/squads");
  await page.getByRole("button",{name:"Tribo",exact:true}).click();
  await page.getByLabel("Quadro de squads").click({position:{x:260,y:230}});
  await page.getByRole("dialog").getByLabel("Nome").fill("Operação editorial");
  await page.getByRole("button",{name:"Salvar",exact:true}).click();
  await expect(page.getByText(/Salvo na empresa/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Operação editorial",{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath("squads-claro.png")});
  await page.emulateMedia({colorScheme:"dark"});
  await page.reload();
  await expect(page.getByText("Operação editorial",{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath("squads-escuro.png")});
});

async function attachFieldFile(page:Page,itemId:string,fieldId:string){
  const result=await page.request.post("/api/operations/attachments?itemId="+itemId+"&fieldId="+fieldId,{
    headers:{"X-Symbach-Field":"1"},multipart:{
      batch:JSON.stringify({mode:"append",targets:[{id:itemId,expected:[]}]}),
      files:{name:"material.txt",mimeType:"text/plain",buffer:Buffer.from("arquivo da tarefa")},
    },
  });
  expect(result.status()).toBe(201);
}

test("Copywriting envia uma leva agrupada e Vídeo conclui os anúncios",async({page},info)=>{
  test.setTimeout(120000);
  const api="/api/operations/";
  const post=async(path:string,data:unknown)=>{
    const res=await page.request.post(api+path,{data});
    expect(res.status()).toBe(201);
    return res.json();
  };
  const {pipelines,actorId,naming}=await (await page.request.get(api+"pipelines")).json();
  const config={action:"create",participants:{},stages:["A fazer","Ajuste","Concluída"].map((title,i)=>({title,completed:i===2,id:crypto.randomUUID()}))};
  const copy=pipelines.find((p:{title:string})=>p.title==="Copywriting")??{...config,...await post("pipelines",{...config,title:"Copywriting"})};
  const video=pipelines.find((p:{title:string})=>p.title==="Vídeo")??await post("pipelines",{...config,title:"Vídeo"});
  const sourceField={id:crypto.randomUUID(),title:"Guia da leva",type:"file",options:[]};
  const current=(await (await page.request.get(api+"pipelines")).json()).pipelines.find((p:{id:string})=>p.id===copy.id);
  const catalog=[...current.properties,sourceField];
  function ensureField(title:string,type:string,options:string[]=[]) {
    const existing=catalog.find(f=>f.title===title);
    if(existing)return existing.id;
    const id=crypto.randomUUID();
    catalog.push({id,title,type,options});
    return id;
  }
  const country=ensureField("País","category",["Brasil","EUA","França"]);
  const link=ensureField("Link Copy","url");
  const individual=ensureField("Link Vídeo","url");
  const fields={[country]:["Brasil"],[link]:["https://example.org/texto"],[individual]:["https://example.org/mae"]};
  expect((await page.request.patch(api+"pipelines",{data:{action:"update",id:copy.id,title:current.title,
    participants:current.participants,version:current.version,stages:current.stages,properties:catalog}})).status()).toBe(200);
  const parentName=naming.rules.creative_batch?.active?"[TEST] [Leva 01]":"Leva editorial";
  const first=naming.rules.creative?.active!==false?"TESTAD01H01":"TEST AD01 H01";
  const second=naming.rules.creative?.active!==false?"TESTAD01H02":"TEST AD01 H02";
  const base={action:"create",pipelineId:copy.id,stageId:copy.stages[0].id};
  const [{id:offerId}]=await post("items",[{...base,title:"Oferta edição",kind:"offer",productId:null,code:"TEST"}]);
  const period={deadline:"2027-01-21",schedule:{startOn:"2027-01-20",startTime:"13:30",dueTime:"16:30"}};
  await post("items",[{...base,...period,properties:fields,title:"Leva editorial",kind:"task",taskType:"creative_batch",assigneeId:actorId,offerId,brief:{batch:1,firstAd:1,bodies:1,hooks:2}}]);
  const tasks=await (await page.request.get(api+"items?pipelineId="+copy.id)).json();
  await attachFieldFile(page,tasks.find((r:{title:string})=>r.title===first).id,sourceField.id);
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const dialog=page.getByRole("dialog");
  const complete=async(label:string,target="Concluída")=>{
    await dialog.getByRole("combobox",{name:label,exact:true}).click();
    await page.getByRole("option",{name:target,exact:true}).click();
  };
  await page.goto("/operacoes/esteiras?quadro=copywriting");
  await openPipelineSettings(page);
  await expect(page.getByRole("radio",{name:"Mover a tarefa inteira"})).toBeChecked();
  await page.getByRole("radio",{name:"Mover os criativos individualmente"}).click();
  await page.keyboard.press("Escape");
  await openPipelineSettings(page);
  await expect(page.getByRole("radio",{name:"Mover a tarefa inteira"})).toBeChecked();
  await button("Salvar esteira").click();
  await page.getByText(parentName,{exact:true}).first().click();
  await expect(button("País de "+first)).toContainText("Brasil");
  await expect(button("Link Vídeo de "+first)).toContainText("—");
  await button("País de "+first).click();
  await button("EUA").click();
  await expect(button("País de "+first)).toContainText("EUA");
  await button("Editar País").click();
  const patch = Promise.withResolvers<void>();
  await page.route("**/api/operations/items", async route => {
    await patch.promise;
    await route.continue();
  }, { times: 1 });
  await button("França").click();
  try {
    await expect(button("Editar País")).toContainText("França");
    await expect(button("País de "+second)).toContainText("França");
    await expect(button("País de "+first)).toContainText("EUA");
    await expect(button("País de "+second)).toBeDisabled();
  } finally { patch.resolve(); }
  await expect(button("País de "+second)).toBeEnabled();
  await expect(button("País de "+second)).toContainText("França");
  await expect(button("País de "+first)).toContainText("EUA");
  await expect(button("Link Copy de "+first)).toContainText("example.org/texto");
  await complete("Etapa de "+first);
  await expect(dialog.getByRole("combobox",{name:"Etapa de "+first})).toContainText("Concluída");
  const read=async()=> (await (await page.request.get(api+"items?pipelineId="+video.id)).json()).filter((row:{offerId:string})=>row.offerId===offerId);
  expect(await read()).toHaveLength(0);
  await button(first).click();
  await button("Subtarefa de "+parentName).click();
  await complete("Etapa");
  await expect(dialog.getByText("Alterações salvas.")).toBeVisible();
  await button("Fechar tarefa").click();
  await expect(dialog).toHaveCount(0);
  expect(await read()).toHaveLength(3);
  const received=(await read()).find((r:{title:string})=>r.title===first);
  const metadata=await (await page.request.get(api+"pipelines?include=items")).json();
  const destination=metadata.pipelines.find((p:{id:string})=>p.id===video.id);
  const key=(title:string)=>destination.properties.find((f:{title:string})=>f.title===title).id;
  expect(received.properties[key("País")]).toEqual(["EUA"]);
  expect(received.properties[key("Link Vídeo")]).toBeUndefined();
  expect(received.properties[key("Link Copy")]).toEqual(fields[link]);
  const guide=metadata.pipelines.find((p:{id:string})=>p.id===video.id).properties.find((f:{title:string})=>f.title===sourceField.title);
  expect(metadata.fieldFiles).toContainEqual(expect.objectContaining({itemId:received.id,fieldId:guide.id,filename:"material.txt"}));
  for (const item of await read()) expect(item).toMatchObject(period);
  await page.goto("/operacoes/esteiras?quadro=video");
  await expect(page.getByText(parentName,{exact:true})).toBeVisible();
  await expect(page.getByText(first,{exact:true})).toHaveCount(0);
  await page.getByText(parentName,{exact:true}).click();
  await expect(dialog.getByRole("combobox",{name:"Etapa de "+first})).toContainText(video.stages?.[0].title??"A fazer");
  await expect(dialog.getByRole("table",{name:"Subtarefas"}).locator("tbody tr td:first-child").getByRole("button")).toHaveText([first,second]);
  await button(second).scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath("edicao-claro.png")});
  await button(first).click();
  await button("Devolver para Copywriting").click();
  await dialog.getByLabel("Motivo do ajuste").fill("Corrigir promessa do roteiro");
  await button("Confirmar devolução").click();
  await expect(dialog.getByText("Aguardando correção de Copywriting")).toBeVisible();
  await button("Abrir tarefa de origem").click();
  await expect(dialog.getByText(/Ajuste solicitado por/)).toBeVisible();
  const script=dialog.getByRole("textbox",{name:"Descrição",exact:true});
  await script.fill("Texto corrigido da peça");
  await script.blur();
  await expect(dialog.getByText("Alterações salvas.")).toBeVisible();
  await button("Reenviar para Vídeo").click();
  await expect(dialog.getByRole("combobox",{name:"Etapa",exact:true})).toContainText("Concluída");
  await button("Abrir edição em Vídeo").click();
  await expect(script).toHaveText("Texto corrigido da peça");
  expect(await read()).toHaveLength(3);
  expect((await read()).find((row:{id:string})=>row.id===received.id)).toMatchObject({description:"Texto corrigido da peça",...period});
  await button("Subtarefa de "+parentName).click();
  await complete("Etapa",video.stages?.find((s:{completed:boolean})=>s.completed).title);
  await expect(dialog.getByText("Alterações salvas.")).toBeVisible();
  await button("Fechar tarefa").click();
  await expect(dialog).toHaveCount(0);
  await page.emulateMedia({colorScheme:"dark"});
  await page.goto("/operacoes/esteiras?quadro=ads-prontos");
  await expect(button(first)).toBeVisible();
  await expect(button(second)).toBeVisible();
  await page.screenshot({path:info.outputPath("edicao-escuro.png")});
  const duplicate=await page.request.patch(api+"items",{data:[{
    action:"duplicate",pipelineId:copy.id,id:received.transfer.counterpart,
    version:(await (await page.request.get(api+"items?pipelineId="+copy.id+"&id="+received.transfer.counterpart)).json())[0].version,
  }]});
  expect(duplicate.status()).toBe(200);
  const [{id:clone}]=await duplicate.json();
  const sourceRows=async()=> (await (await page.request.get(api+"items?pipelineId="+copy.id)).json());
  const source=(await sourceRows()).find((row:{title:string})=>row.title===parentName);
  const edit={...base,action:"update",stageId:source.stageId,kind:"task",taskType:"creative_batch",id:source.id,
    title:source.title,version:source.version,offerId,assigneeId:actorId,properties:{...fields,[country]:["Brasil"]}};
  expect((await page.request.patch(api+"items",{data:[edit]})).status()).toBe(200);
  expect((await sourceRows()).find((row:{id:string})=>row.id===clone).properties[country]).toEqual(["EUA"]);
  expect((await read()).find((row:{title:string})=>row.title===second).properties[key("País")]).toEqual(["França"]);
  await button(first).click();
  const properties=dialog.getByRole("region",{name:"Propriedades"});
  await expect(properties.getByText(/Chegada/)).toBeVisible();
  await expect(properties.getByRole("combobox",{name:"Responsável"})).toHaveCount(0);
  await expect(properties.getByRole("combobox",{name:"Oferta"})).toHaveCount(0);
  const receipt=page.waitForResponse(response=>response.url().endsWith(api+"items") && response.request().method()==="PATCH",{timeout:45000});
  await complete("Status","Em análise");
  expect((await receipt).status()).toBe(200);
  await expect(properties.getByRole("combobox",{name:"Status"})).toContainText("Em análise");
  const videoRows=await (await page.request.get(api+"items?pipelineId="+video.id)).json();
  expect(videoRows.find((row:{title:string})=>row.title===first)).toMatchObject({
    adStatus:"Em análise",stageId:video.stages?.find((s:{completed:boolean})=>s.completed).id??config.stages[2].id,
  });
  await page.screenshot({path:info.outputPath("ads-detalhe.png")});
  await button("Fechar tarefa").click();
  await page.reload();
  await expect(page.getByRole("combobox",{name:"Status de "+first,exact:true})).toContainText("Em análise");
});

test("propriedade disponível, adotada e renomeada entre esteiras", async ({page},info)=>{
  test.setTimeout(90000);
  const path="/api/operations/pipelines";
  const newBoard=async(title:string,properties:unknown[])=>{
    const response=await page.request.post(path,{data:{
      action:"create",title,properties,participants:{},stages:[{id:crypto.randomUUID(),title:"Entrada"}],
    }});
    expect(response.status()).toBe(201);
    return (await response.json()).id;
  };
  const field={id:crypto.randomUUID(),title:"Versão final",type:"category",options:["Aprovada"]};
  const first=await newBoard("Roteiro Alpha",[field]);
  const second=await newBoard("Entrega Beta",[]);
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  async function settings(id:string) {
    await page.goto("/operacoes/esteiras?esteira="+id);
    await openPipelineSettings(page);
  }
  async function save(){
    await button("Salvar esteira").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(button("Nova")).toBeEnabled();
  }
  await settings(second);
  await expect(button("Adicionar Versão final de Roteiro Alpha")).toHaveCount(0);
  await settings(first);
  await page.getByText(/Disponibilizar em esteiras/).click();
  await page.getByLabel("Entrega Beta",{exact:true}).check();
  await page.screenshot({path:info.outputPath("compartilhar.png")});
  await save();
  await settings(second);
  await page.getByLabel("Buscar propriedade compartilhada").fill("versao");
  await button("Adicionar Versão final de Roteiro Alpha").click();
  await save();
  await settings(second);
  await page.getByLabel("Nome da propriedade 1").fill("Versão da peça");
  await save();
  await settings(first);
  await expect(page.getByLabel("Nome da propriedade 1")).toHaveValue("Versão da peça");
  await page.getByText(/Disponibilizar em esteiras/).click();
  await page.getByLabel("Entrega Beta",{exact:true}).uncheck();
  await save();
  await settings(second);
  await expect(page.getByLabel("Nome da propriedade 1")).toHaveValue("Versão da peça");
});

test("período da tarefa persiste entre sessões e mantém o prazo legado", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(90000);
  const other = await browser.newPage({ baseURL, storageState: member, colorScheme: "dark" });
  const url = "/api/operations/items";
  const pipelines = "/api/operations/pipelines";
  const { people } = await (await page.request.get(pipelines)).json();
  const actor = people.find((p: { name: string }) => p.name === memberName);
  const stageId = crypto.randomUUID();
  const { id: pipelineId } = await (await page.request.post(pipelines, { data: {
    action: "create", title: "Agenda " + Date.now(), stages: [{ id: stageId, title: "Entrada" }],
    participants: { [actor.id]: "member" },
  } })).json();
  const task = { pipelineId, stageId, action: "create", title: "Planejar filmagem", kind: "task",
    taskType: "operational", offerId: null, deadline: "2027-01-09" };
  const schedule = { startOn: task.deadline, startTime: "10:00", dueTime: "09:00" };
  try {
    for (const invalid of [schedule, { ...schedule, startOn: "2027-01-10" },
      { ...schedule, startTime: "08:15" }, { ...schedule, startTime: null }]) {
      expect((await page.request.post(url, { data: [{ ...task, schedule: invalid }] })).status()).toBe(400);
    }
    const [{ id }] = await (await page.request.post(url, { data: [task] })).json();
    const board = "/operacoes/esteiras?esteira=" + pipelineId;
    const detail = url + "?pipelineId=" + pipelineId + "&id=" + id;
    await page.goto(board);
    await page.getByRole("button", { name: /^Datas: até 09 jan, 18:00/ }).click();
    const grid = page.getByRole("grid");
    await grid.getByRole("button", { name: / 8 de janeiro de 2027/ }).click();
    await page.getByLabel("Horário de início").click();
    await page.getByRole("option", { name: "10:30" }).click();
    await page.screenshot({ path: info.outputPath("datas-claro.png") });
    const saved = page.waitForResponse(r => r.url().endsWith(url) && r.request().method() === "PATCH");
    await page.keyboard.press("Escape");
    expect((await saved).status()).toBe(200);
    await other.goto(board);
    const chip = other.getByRole("button", { name: /Datas: 08 jan, 10:30 → 09 jan, 18:00/ });
    await chip.click();
    await other.screenshot({ path: info.outputPath("datas-escuro.png") });
    const [row] = await (await other.request.get(detail)).json();
    expect(row.schedule).toEqual({ startOn: "2027-01-08", startTime: "10:30", dueTime: "18:00" });
    expect(row.events.at(-1).snapshot.schedule).toEqual(row.schedule);
    const cleared = other.waitForResponse(r => r.url().endsWith(url) && r.request().method() === "PATCH");
    await other.getByRole("button", { name: "Limpar", exact: true }).click();
    expect((await cleared).status()).toBe(200);
    await page.reload();
    await openAdvancedView(page);
    await page.getByRole("combobox", { name:"Ordenar por", exact:true }).click();
    await page.getByRole("option", { name:"Data de início" }).click();
    const prefs = page.waitForResponse(r => r.url().endsWith(pipelines) && r.request().method()==="PATCH");
    await page.getByRole("button", { name:"Aplicar", exact:true }).click();
    expect((await prefs).status()).toBe(200);
    await page.reload();
    await expect(page.getByRole("columnheader", { name:/Datas/ })).toHaveAttribute("aria-sort","ascending");
    const [empty] = await (await page.request.get(detail)).json();
    expect(empty).toMatchObject({ schedule: null, deadline: null, version: 3 });
  } finally {
    await other.close();
  }
});

test("tarefas relacionadas preservam título salvo e respeitam a revogação de acesso", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(100000);
  const other = await browser.newPage({ baseURL, storageState: member, colorScheme: "dark" });
  const pipelines = "/api/operations/pipelines";
  const items = "/api/operations/items";
  const { people } = await (await page.request.get(pipelines)).json();
  const actor = people.find((p: { name: string }) => p.name === memberName);
  const config = { participants: { [actor.id]: "member" }, stages: [{ id: crypto.randomUUID(), title: "Entrada" }] };
  async function createBoard(title: string) {
    const res = await page.request.post(pipelines, { data: { ...config, title, action: "create" } });
    expect(res.status()).toBe(201);
    return (await res.json()).id as string;
  }
  async function createTask(pipelineId: string, title: string) {
    const res = await page.request.post(items, { data: [{ pipelineId, title, action: "create", kind: "task",
      taskType: "operational", offerId: null, stageId: config.stages[0].id }] });
    expect(res.status()).toBe(201);
    return (await res.json())[0].id as string;
  }
  const title = "Preparar conceito";
  const related = "Conferir locução";
  page.setDefaultTimeout(9000);
  page.setDefaultNavigationTimeout(45000);
  const destName = "Locução " + Date.now();
  const pipelineId = await createBoard("Criação " + Date.now());
  const dest = await createBoard(destName);
  const id = await createTask(pipelineId, title);
  const targetId = await createTask(dest, related);
  const detail = items + "?pipelineId=" + pipelineId + "&id=" + id;
  const command = { action: "link", version: 1, pipelineId, id, targetId };
  const path = "/operacoes/esteiras?esteira=" + pipelineId;
  const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
  try {
    expect((await page.request.patch(items, { data: [{ ...command, targetId: id }] })).status()).toBe(400);
    // Compile as rotas do painel antes de abrir a primeira sessão no Next dev.
    // A sincronização do Webpack na segunda sessão pode recarregar a primeira.
    for (const section of ["comments", "attachments"]) {
      const response = await page.request.get("/api/operations/" + section + "?itemId=" + id);
      expect(response.status()).toBe(200);
    }
    page.on("dialog", async dialog => {
      expect(dialog.type()).toBe("beforeunload");
      await dialog.dismiss();
    });
    await page.goto(path);
    await button(page, title).click();
    await taskTitle(page,title).click();
    const input = page.getByLabel("Título", { exact: true });
    await input.fill("Rascunho local");
    await input.press("Enter");
    await expect(page.getByRole("dialog").getByText("Alterações salvas.")).toBeVisible();
    await button(page, "Vincular tarefa").click();
    await page.getByLabel("Vincular tarefa", { exact: true }).click();
    await page.getByRole("option").filter({ hasText: related }).click();
    await expect(button(page, "Desvincular " + related)).toBeEnabled();
    await expect(taskTitle(page,"Rascunho local")).toBeVisible();
    await page.getByRole("tab", { name: "Atividade", exact: true }).click();
    await expect(page.getByText("Vinculou " + related, { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Comentários", exact: true }).click();
    await page.getByLabel("Tarefas relacionadas").scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("vinculos-claro.png"), animations: "disabled" });
    expect((await page.request.patch(items, { data: [{ ...command, version: 2 }] })).status()).toBe(409);
    expect((await page.request.patch(items, { data: [{ ...command, action: "unlink" }] })).status()).toBe(409);
    await expect(taskTitle(page,"Rascunho local")).toBeVisible();
    await other.goto(path);
    await expect(taskTitle(page,"Rascunho local")).toBeVisible();
    await button(other, "Rascunho local").click();
    await other.getByRole("tab", { name: "Atividade", exact: true }).click();
    await expect(other.getByText("Vinculou " + related, { exact: true })).toBeVisible();
    await button(other, related).scrollIntoViewIfNeeded();
    await other.screenshot({ path: info.outputPath("vinculos-escuro.png"), animations: "disabled" });
    await button(other, related).click();
    await expect(taskTitle(other,related)).toBeVisible();
    const [target] = await (await page.request.get(items+"?pipelineId="+dest+"&id="+targetId)).json();
    expect(target).toMatchObject({ version: 1, relatedTaskIds: [] });
    const revoke = await page.request.patch(pipelines, { data: { ...config, action: "update", id: dest, version: 1,
      participants: {}, title: destName } });
    expect(revoke.status()).toBe(200);
    const hidden = await other.request.get(detail);
    expect(hidden.status()).toBe(200);
    const [source] = await hidden.json();
    expect(source.relatedTaskIds).toEqual([]);
    expect(JSON.stringify(source)).not.toContain(targetId);
    expect((await other.request.patch(items, { data: [{ ...command, action: "unlink", version: 2 }] })).status()).toBe(403);
    expect((await page.request.patch(items, { data: [{ action: "archive", id: targetId, version: 1, pipelineId: dest }] })).status()).toBe(200);
    await expect(taskTitle(page,"Rascunho local")).toBeVisible();
    await button(page, "Desvincular " + related).click();
    await page.getByRole("tab", { name: "Atividade", exact: true }).click();
    await expect(page.getByText("Desvinculou " + related, { exact: true })).toBeVisible();
    await expect(taskTitle(page,"Rascunho local")).toBeVisible();
    await expect(button(page, "Desvincular " + related)).toHaveCount(0);
    expect((await page.request.patch(items, { data: [{ ...command, version: 3 }] })).status()).toBe(409);
    await button(page, "Fechar tarefa").click();
    await expect(button(page, "Rascunho local")).toBeVisible();
    const [saved] = await (await page.request.get(detail)).json();
    expect(saved).toMatchObject({ version: 4, relatedTaskIds: [], title: "Rascunho local" });
  } finally {
    await other.close();
  }
});

test("retorno à esteira mostra a lista antes da resposta e revalida o acesso", async ({page},info) => {
  test.setTimeout(120000);
  const api = "/api/operations/";
  const stageId = crypto.randomUUID();
  const title = "Retorno " + Date.now();
  const {id:pipelineId} = await (await page.request.post(api+"pipelines",{data:{
    action:"create", title, participants:{}, stages:[{id:stageId,title:"Entrada"}],
  }})).json();
  const create = async (title:string) => {
    expect((await page.request.post(api+"items",{data:[{
      action:"create", kind:"task", taskType:"operational", offerId:null, pipelineId, stageId, title,
    }]})).status()).toBe(201);
  };
  await create("Já carregada");
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/operacoes/esteiras?esteira="+pipelineId);
  const first = page.getByRole("button",{name:"Já carregada",exact:true});
  await expect(first).toBeEnabled({timeout:45000});
  const path = "**/api/operations/pipelines?include=items";
  for (const theme of ["light","dark"] as const) {
    await page.emulateMedia({colorScheme:theme});
    await page.getByRole("link",{name:"Biblioteca",exact:true}).click();
    await expect(page).toHaveURL(/ativos-de-gestao$/);
    await expect(first).toHaveCount(0);
    if (theme==="light") await create("Feita em outra aba");
    const gate = Promise.withResolvers<void>();
    await page.route(path,async route=>{
      await gate.promise;
      if (theme==="light") await route.continue();
      else await route.fulfill({status:403,json:{message:"Acesso revogado."}});
    },{times:1});
    try {
      await Promise.all([page.waitForRequest(path),page.getByRole("link",{name:title,exact:true}).click()]);
      await expect(first).toBeEnabled({timeout:2000});
      await expect(page.getByRole("status",{name:"Carregando esteiras"})).toHaveCount(0);
      await page.screenshot({path:info.outputPath("retorno-"+theme+".png"),animations:"disabled"});
    } finally { gate.resolve(); }
    if (theme==="light") await expect(page.getByRole("button",{name:"Feita em outra aba",exact:true})).toBeVisible();
    else {
      await expect(page.getByText(/Acesso revogado/)).toBeVisible();
      await expect(first).toHaveCount(0);
    }
  }
});

test("esteira atualiza sozinha sem interromper a edição", async ({ page }, info) => {
  test.setTimeout(90000);
  const api = "/api/operations/";
  const stageId = crypto.randomUUID();
  const title = "Revisão automática " + Date.now();
  const { id: pipelineId } = await (await page.request.post(api+"pipelines", { data: {
    action: "create", title, participants: {}, stages: [{ id: stageId, title: "Entrada" }],
  }})).json();
  async function createTask(title: string) {
    const response = await page.request.post(api+"items", { data: [{
      action: "create", kind: "task", taskType: "operational", offerId: null, pipelineId, stageId, title,
    }] });
    expect(response.status()).toBe(201);
  }
  const focus = () => page.evaluate(() => { window.dispatchEvent(new Event("focus")); });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await createTask("Primeira tarefa");
  await page.goto("/operacoes/esteiras?esteira="+pipelineId);
  await expect(button("Primeira tarefa")).toBeEnabled();
  const header = page.locator("header[data-cover]");
  await expect(header.getByRole("button", { name: /^(Nova esteira|Atualizar esteiras|Configurações da esteira)$/ })).toHaveCount(0);
  await header.screenshot({ path: info.outputPath("esteira-clara.png"), animations: "disabled" });
  const table = await page.getByRole("table", { name: "Itens da esteira" }).elementHandle();
  await createTask("Alteração externa");
  await expect(button("Alteração externa")).toBeVisible({ timeout: 25000 });
  expect(await table?.evaluate(element => element.isConnected)).toBe(true);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await header.screenshot({ path: info.outputPath("esteira-escura.png"), animations: "disabled" });
  await button("Nova").click();
  const draft = page.getByLabel("Título da nova tarefa");
  await draft.fill("Texto local");
  await createTask("Ao retomar");
  await focus();
  await expect(draft).toHaveValue("Texto local");
  await page.keyboard.press("Escape");
  await expect(draft).toHaveCount(0);
  const path = "**/api/operations/pipelines?include=items";
  await page.route(path, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await Promise.all([page.waitForResponse(path), focus()]);
  await expect(button("Primeira tarefa")).toBeVisible();
  await focus();
  await expect(button("Ao retomar")).toBeVisible();
  await page.route(path, route => route.fulfill({ status: 403, json: { message: "Acesso revogado." } }), { times: 1 });
  await focus();
  await expect(page.getByText("Acesso revogado.", { exact: false })).toBeVisible();
  await expect(button("Primeira tarefa")).toHaveCount(0);
});

test("ações imediatas na esteira mantêm a lista, revertem conflitos e descartam acesso revogado", async ({ page }, info) => {
  test.setTimeout(90000);
  const api = "/api/operations/";
  const stageId = crypto.randomUUID();
  const { id: pipelineId } = await (await page.request.post(api+"pipelines", { data: {
    action: "create", title: "Revisão de entregas "+Date.now(), participants: {}, stages: [{ id: stageId, title: "Entrada" }],
  }})).json();
  const create = async (title: string, parentId?: string) => {
    const response = await page.request.post(api+"items", { data: [{
      action: "create", kind: "task", taskType: "operational", offerId: null, pipelineId, stageId, title, parentId,
    }] });
    expect(response.status()).toBe(201);
    return (await response.json())[0].id;
  };
  const parent = await create("Revisar material");
  await create("Conferir versão", parent);
  await create("Preparar roteiro");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const menu = async (title: string, action: string) => {
    await button("Opções de "+title).click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  };
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({colorScheme:"light"});
  await page.goto("/operacoes/esteiras?esteira="+pipelineId);
  await expect(button("Revisar material")).toBeEnabled();
  const table = await page.getByRole("table", {name:"Itens da esteira"}).elementHandle();
  if (!table) throw new Error("Lista da esteira indisponível");
  let reads = 0;
  page.on("request", req => { if (req.url().includes(api+"pipelines?include=items")) reads++; });
  for (const status of [409, 200]) {
    const gate = Promise.withResolvers<void>();
    await page.route("**/api/operations/items", async route => {
      await gate.promise;
      if (status === 409) await route.fulfill({status, json: {}});
      else await route.continue();
    }, {times:1});
    await menu("Revisar material", "Excluir tarefa");
    await button("Excluir tarefa").evaluate((trigger, status) => {
      trigger.addEventListener("click", () => {
        const start = performance.now();
        const observer = new MutationObserver(() => {
          if (document.querySelector('button[aria-label="Revisar material"]')) return;
          observer.disconnect();
          performance.measure("remoção-"+status, {start});
        });
        observer.observe(document.body, {childList:true, subtree:true});
      }, {once:true, capture:true});
    }, status);
    const sent = page.waitForRequest(req => req.url().endsWith(api+"items") && req.method()==="PATCH");
    try {
      await button("Excluir tarefa").click();
      await sent;
      await expect(button("Revisar material")).toHaveCount(0, {timeout:1000});
      await expect(button("Conferir versão")).toHaveCount(0);
      await expect(button("Preparar roteiro")).toBeEnabled();
      await expect(button("Opções de Preparar roteiro")).toBeEnabled();
      await expect(page.getByRole("status",{name:"Carregando esteiras"})).toHaveCount(0);
      const elapsed = await page.evaluate(status => performance.getEntriesByName("remoção-"+status)[0].duration, status);
      await writeFile(info.outputPath("tempo-"+status+".txt"), String(elapsed));
      await page.screenshot({path:info.outputPath("pendente-"+status+".png"),animations:"disabled"});
    } finally { gate.resolve(); }
    await expect(page.getByText("Salvando alterações.", {exact:true})).toHaveCount(0);
    await expect(button("Preparar roteiro")).toBeEnabled();
    if (status === 409) {
      await expect(button("Revisar material")).toBeEnabled();
      await expect(page.getByText(/Não foi possível excluir/)).toBeVisible();
      await page.emulateMedia({colorScheme:"dark"});
    }
    expect(await table.evaluate(element => element.isConnected)).toBe(true);
  }
  await expect(button("Revisar material")).toHaveCount(0);
  const remaining: WorkItem[] = await (await page.request.get(api+"items?pipelineId="+pipelineId)).json();
  expect(remaining.map(row => row.title)).toEqual(["Preparar roteiro"]);
  await menu("Preparar roteiro", "Arquivar tarefa");
  await page.getByRole("tab",{name:"Arquivadas"}).click();
  await menu("Preparar roteiro", "Restaurar tarefa");
  await page.getByRole("tab",{name:"Todas"}).click();
  await expect(button("Preparar roteiro")).toBeEnabled();
  await expect(page.getByText("Salvando alterações.", {exact:true})).toHaveCount(0);
  expect(reads).toBe(0);
  // Uma resposta sem recibo válido não pode confirmar a exclusão localmente.
  await page.route("**/api/operations/items", route => route.fulfill({status:200, json:[]}), {times:1});
  await menu("Preparar roteiro", "Excluir tarefa");
  await button("Excluir tarefa").click();
  await expect(button("Preparar roteiro")).toBeEnabled();
  expect(reads).toBe(1);
  await page.route("**/api/operations/items", route => route.fulfill({
    status:403, json:{message:"Acesso à esteira revogado."},
  }), {times:1});
  await menu("Preparar roteiro", "Excluir tarefa");
  await button("Excluir tarefa").click();
  await expect(page.getByText(/Acesso à esteira revogado/)).toBeVisible();
  await expect(button("Preparar roteiro")).toHaveCount(0);
});

test("menus duplicam e excluem tarefas e esteiras com dados independentes", async ({page,browser,baseURL},info) => {
  test.setTimeout(120000);
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(45000);
  const other=await browser.newPage({baseURL,storageState:member});
  const pipelines="/api/operations/pipelines";
  const items="/api/operations/items";
  const {people}=await (await page.request.get(pipelines)).json();
  const collaborator=people.find((person:{name:string})=>person.name===memberName);
  const title="Montagem "+Date.now();
  const stageId=crypto.randomUUID();
  const field=crypto.randomUUID();
  const stages=[{id:stageId,title:"Entrada"},{id:crypto.randomUUID(),title:"Revisão"}];
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const menu=(name:string)=>page.getByRole("menuitem",{name,exact:true});
  const list=async (board:string)=>(await page.request.get(items+"?pipelineId="+board)).json();
  const post=async(path:string,data:unknown)=>{
    const res=await page.request.post(path,{data});
    expect(res.status()).toBe(201);
    return res.json();
  };
  try {
    const {id:pipelineId}=await post(pipelines,{action:"create",title,stages,participants:{[collaborator.id]:"member"},
      properties:[{id:field,title:"Canal",type:"category",options:["Busca","Social"]}]});
    const base={action:"create",kind:"task",taskType:"operational",offerId:null,pipelineId,stageId,
      title:"Finalizar peça",properties:{[field]:["Social"]},deadline:"2027-02-10",
      schedule:{startOn:"2027-02-09",startTime:"09:30",dueTime:"17:00"}};
    const [{id}]=await post(items,[base]);
    const [{id:child}]=await post(items,[{...base,parentId:id,title:"Gravar áudio"}]);
    await post("/api/operations/comments?itemId="+id,{action:"create",body:"Só na tarefa original"});
    await post("/api/operations/comments?itemId="+id,{action:"add",title:"Revisar áudio"});
    const upload=await page.request.post("/api/operations/attachments?itemId="+id,{
      headers:{"Content-Type":"text/plain","X-File-Name":"roteiro.txt"},data:Buffer.from("Roteiro teste"),
    });
    expect(upload.status()).toBe(201);
    expect((await page.request.patch(items,{data:[{action:"link",id,version:1,pipelineId,targetId:child}]})).status()).toBe(200);
    for (const action of ["duplicate","delete"]) {
      expect((await other.request.patch(pipelines,{data:{id:pipelineId,version:1,action}})).status()).toBe(403);
      expect((await page.request.patch(items,{data:[{id,pipelineId,version:1,action}]})).status()).toBe(409);
    }
    await page.goto("/operacoes/esteiras?esteira="+pipelineId);
    const duplicate=base.title+" (cópia)";
    await button("Opções de "+base.title).click();
    await expect(menu("Duplicar tarefa")).toBeVisible();
    await page.screenshot({path:info.outputPath("menu-tarefa.png"),animations:"disabled"});
    await menu("Duplicar tarefa").click();
    await expect(button(duplicate)).toBeEnabled();
    const rows=await list(pipelineId);
    const clone=rows.find((row:{title:string})=>row.title===duplicate);
    expect(clone).toMatchObject({properties:base.properties,deadline:base.deadline,schedule:base.schedule,version:2});
    expect(clone.relatedTaskIds).toEqual([rows.find((row:{parentId:string})=>row.parentId===clone.id).id]);
    const thread=await (await page.request.get("/api/operations/comments?itemId="+clone.id)).json();
    expect(thread.comments).toHaveLength(0);
    expect(thread.checks[0].title).toBe("Revisar áudio");
    const files=await (await page.request.get("/api/operations/attachments?itemId="+clone.id)).json();
    expect(files).toHaveLength(1);
    await button("Opções de "+duplicate).click();
    await menu("Excluir tarefa").click();
    await button("Cancelar").click();
    await expect(button(duplicate)).toBeVisible();
    await button("Opções de "+duplicate).click();
    await menu("Excluir tarefa").click();
    await button("Excluir tarefa").click();
    await expect(button(duplicate)).toHaveCount(0);
    await expect(button(base.title)).toBeEnabled();
    expect(await list(pipelineId)).toHaveLength(2);
    const iconButton=button("Alterar ícone de "+title);
    await iconButton.click();
    await page.getByLabel("Buscar ícone").fill("rocket");
    await button("rocket").click();
    await expect(button("rocket")).toHaveAttribute("aria-pressed","true");
    await button("Roxo").click();
    await expect(button("Roxo")).toHaveAttribute("aria-pressed","true");
    await page.screenshot({path:info.outputPath("icone-claro.png"),animations:"disabled"});
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(iconButton.locator("svg")).toHaveAttribute("data-icon-color","purple");
    const stale={action:"icon",id:pipelineId,previous:null,value:null};
    expect((await page.request.patch(pipelines,{data:stale})).status()).toBe(409);
    expect((await other.request.patch(pipelines,{data:stale})).status()).toBe(403);
    expect((await page.request.patch(pipelines,{data:{...stale,value:{icon:"nao-existe",color:"gray"}}})).status()).toBe(400);
    const shared=await (await other.request.get(pipelines)).json();
    expect(shared.pipelines.find((row:{id:string})=>row.id===pipelineId).sidebarIcon).toEqual({icon:"rocket",color:"purple"});
    const pref={action:"preferences",id:pipelineId,preferences:{
      archivedPreferences:{sort:field,hiddenColumns:[field],columnOrder:["stage",field]},
      tabs:[{id:"todas",name:"Todas",layout:"kanban",filters:{
        sort:field,groupBy:field,columnOrder:[field,"stage"],collapsedGroups:[field+":value:Busca","stage:"+stageId],
      }}],
    }};
    expect((await page.request.patch(pipelines,{data:pref})).status()).toBe(200);
    await page.emulateMedia({colorScheme:"dark"});
    await button("Opções de "+title).click();
    await expect(menu("Duplicar esteira")).toBeVisible();
    await page.screenshot({path:info.outputPath("menu-esteira.png"),animations:"disabled"});
    await menu("Duplicar esteira").click();
    const copyTitle=title+" (cópia)";
    await expect(page.getByRole("heading",{name:copyTitle,exact:true})).toBeVisible();
    const {pipelines:boards}=await (await page.request.get(pipelines)).json();
    const copy=boards.find((board:{title:string})=>board.title===copyTitle);
    expect(copy.participants[collaborator.id]).toBe("member");
    expect(copy.sidebarIcon).toEqual({icon:"rocket",color:"purple"});
    await button("Alterar ícone de "+copyTitle).click();
    await page.screenshot({path:info.outputPath("icone-escuro.png"),animations:"disabled"});
    await button("Restaurar ícone padrão").click();
    await expect(button("Restaurar ícone padrão")).toBeDisabled();
    await expect(button("Alterar ícone de "+copyTitle).locator("svg")).not.toHaveAttribute("data-icon-color","purple");
    await page.keyboard.press("Escape");
    await expect(iconButton.locator("svg")).toHaveAttribute("data-icon-color","purple");
    const newField=copy.properties[0].id;
    expect(newField).not.toBe(field);
    expect(copy.preferences.archivedPreferences).toEqual({sort:newField,hiddenColumns:[newField],columnOrder:["stage",newField]});
    expect(copy.preferences.tabs[0].filters).toMatchObject({sort:newField,groupBy:newField,columnOrder:[newField,"stage"],
      collapsedGroups:[newField+":value:Busca","stage:"+stageId]});
    const copyRows=await list(copy.id);
    expect(copyRows).toHaveLength(2);
    expect(copyRows.find((row:{title:string})=>row.title===base.title).properties).toEqual({[newField]:["Social"]});
    await button("Opções de "+base.title).click();
    await menu("Revisão").click();
    await expect(page.locator("section").filter({has:page.getByRole("heading",{name:/Revisão/})}).getByText(base.title,{exact:true})).toBeVisible();
    await button("Opções de "+copyTitle).click();
    await menu("Renomear esteira").click();
    const renamed="Outra "+title;
    await page.getByLabel("Renomear esteira").fill(renamed);
    await page.getByLabel("Renomear esteira").press("Tab");
    await expect(page.getByRole("heading",{name:renamed,exact:true})).toBeVisible();
    await button("Opções de "+renamed).click();
    await menu("Configurações da esteira").click();
    await button("Duplicar propriedade 1").click();
    await button("Duplicar propriedade 1").click();
    await expect(page.getByLabel("Nome da propriedade 2")).toHaveValue("Canal (cópia 2)");
    await expect(page.getByLabel("Opções da propriedade 3")).toHaveValue("Busca,Social");
    await button("Salvar esteira").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const copiedFields=await (await page.request.get(pipelines+"?id="+copy.id)).json();
    expect(new Set(copiedFields.pipelines[0].properties.map((f:{id:string})=>f.id)).size).toBe(3);
    await button("Opções de "+renamed).click();
    await menu("Excluir esteira").click();
    await button("Excluir esteira").click();
    await expect(page.getByRole("link",{name:renamed,exact:true})).toHaveCount(0);
    await expect(page.getByRole("link",{name:title,exact:true})).toBeVisible();
    expect((await page.request.get(items+"?pipelineId="+copy.id)).status()).toBe(403);
    expect(await list(pipelineId)).toHaveLength(2);
    const [{id:offerId}]=await post(items,[{action:"create",pipelineId,stageId,kind:"offer",productId:null,title:"Oferta protegida",code:"VID"}]);
    const [{id:protectedId}]=await post(items,[{...base,offerId,title:"Tarefa com decisão"}]);
    await post("/api/operations/comments?itemId="+protectedId,{action:"create",body:"[Decisão] Manter o briefing"});
    expect((await page.request.patch(items,{data:[{action:"delete",id:protectedId,pipelineId,version:1}]})).status()).toBe(409);
    const removable=(await list(pipelineId)).find((row:{id:string})=>row.id===child);
    expect((await page.request.patch(items,{data:[{action:"delete",id:child,pipelineId,version:removable.version},
      {action:"delete",id:protectedId,pipelineId,version:1}]})).status()).toBe(409);
    expect((await page.request.patch(pipelines,{data:{action:"delete",id:pipelineId,version:1}})).status()).toBe(409);
    expect(await list(pipelineId)).toHaveLength(4);
    expect((await page.request.patch(items,{data:[{action:"delete",id:child,pipelineId,version:removable.version,confirmDecisions:true},
      {action:"delete",id:protectedId,pipelineId,version:1,confirmDecisions:true}]})).status()).toBe(200);
    expect(await list(pipelineId)).toHaveLength(2);
    const videoStage=crypto.randomUUID();
    const {id:video}=await post(pipelines,{action:"create",title:"Vídeo",participants:{},
      stages:[...stages,{id:videoStage,title:"Concluída",completed:true}]});
    const piece={action:"create",pipelineId:video,kind:"task",taskType:"operational",offerId,stageId,title:"Edição"};
    const [{id:parent}]=await post(items,[piece]);
    const [{id:ad}]=await post(items,[{...piece,parentId:parent,taskType:"creative",ad:1,hook:1,stageId:videoStage,title:"Anúncio entregue"}]);
    const source=(await list(video)).find((i:{id:string})=>i.id===parent);
    expect((await page.request.patch(items,{data:[{action:"delete",id:parent,pipelineId:video,version:source.version}]})).status()).toBe(200);
    expect(await list(video)).toMatchObject([{id:ad,parentId:null,stageId:videoStage}]);
    expect((await page.request.patch(pipelines,{data:{action:"delete",id:video,version:1}})).status()).toBe(409);
  } finally { await other.close(); }
});

test("aplica as regras da empresa e gera dez criativos", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(30000);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const choose = async (name: string, label: string) => {
    await page.getByRole("combobox", { name, exact: true }).click();
    await page.getByRole("option", { name: label, exact: true }).click();
  };
  const board = "Produção " + Date.now();
  const offer = "Atlas " + Date.now();
  await page.setViewportSize({ width: 1440, height: 900 });
  const {naming}=await (await page.request.get("/api/operations/pipelines")).json();
  expect((await page.request.put("/api/operations/names",{data:{version:naming.version,rules:{
    creative_batch:{...example("creative_batch"),active:true},vsl:example("vsl"),creative:example("creative"),
  }}})).status()).toBe(200);
  await page.goto("/ativos-de-gestao/nomenclaturas");
  await expect(page.getByText(/Versão da empresa ·/)).toBeVisible();
  await expect(page.getByRole("switch",{name:/Ativar regra/})).toHaveCount(2);
  await expect(page.getByRole("switch",{name:"Ativar regra de Tarefa de VSL"})).not.toBeChecked();
  const toggle = page.getByRole("switch", { name: "Ativar regra de Nome de criativos" });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(button("Aplicar regras à empresa")).toHaveCount(0);
  await expect(page.getByText("Regras aplicadas às novas criações.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("regras.png"), animations: "disabled" });
  await page.emulateMedia({colorScheme:"dark"});
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: info.outputPath("regras-escuro.png"), animations: "disabled" });
  await page.emulateMedia({colorScheme:"light"});
  await page.goto("/operacoes/esteiras");
  await createAndConfigurePipeline(page, board);
  await choose("Papel de " + memberName, "Membro");
  await Promise.all([
    page.waitForResponse("**/api/operations/pipelines?include=items"),
    page.waitForURL(/revisao=/),
    button("Salvar esteira").click(),
  ]);
  await expect(page.getByRole("heading", { name: board })).toBeVisible();
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await choose("Tipo de item", "Produto");
  await page.getByLabel("Título", { exact: true }).fill("Método Atlas");
  await button("Salvar").click();
  await expect(button("Método Atlas")).toBeVisible({ timeout: 60000 });
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await choose("Tipo de item", "Oferta");
  await page.getByLabel("Título", { exact: true }).fill(offer);
  await choose("Produto", "Método Atlas");
  await page.getByLabel("Sigla").fill("ATL");
  await button("Salvar").click();
  await expect(button(offer)).toBeVisible();
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await choose("Tipo de tarefa", "Leva de criativos");
  await choose("Oferta", offer);
  await choose("Responsável", memberName!);
  await page.getByLabel("Título", { exact: true }).fill("Peças");
  await page.getByLabel("Número da leva").fill("7");
  await page.getByLabel("Bodies").fill("2");
  await page.getByLabel("Hooks").fill("5");
  await button("Salvar").click();
  await expect(button("[ATL] [Leva 07]")).toBeEnabled();
  await page.reload();
  await button("[ATL] [Leva 07]").click();
  await expect(button("ATLAD02H05")).toBeVisible({timeout:45000});
  await expect(page.getByRole("button", { name: /^ATLAD/ })).toHaveText(
    Array.from({ length: 10 }, (_, i) => "ATLAD0" + (1 + Math.floor(i / 5)) + "H0" + (1 + i % 5)),
  );
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: info.outputPath("leva.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await choose("Tipo de tarefa", "Leva de criativos");
  await choose("Oferta", offer);
  await expect(page.getByLabel("Número da leva")).toHaveValue("8");
  await expect(page.getByLabel("Primeiro anúncio")).toHaveValue("3");
  await choose("Tipo de tarefa", "VSL");
  await choose("Responsável", memberName!);
  await page.getByLabel("Título", { exact: true }).fill("Abertura");
  await button("Salvar").click();
  await button("Opções de Abertura").click();
  const apply = page.getByRole("menuitem", { name: "Aplicar padrão de VSL" });
  const name = "ATL - Método Atlas - Abertura";
  await expect(apply).toHaveAttribute("title", name);
  await apply.click();
  await expect(button(name)).toBeVisible();
  await page.reload();
  await button("Opções de " + name).click();
  await expect(page.getByRole("menuitem", { name: "Duplicar tarefa" })).toBeVisible();
  await expect(apply).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await choose("Tipo de tarefa", "Leva de criativos");
  await choose("Oferta", "Nova oferta");
  await page.getByLabel("Nome da nova oferta").fill("Aurora");
  await page.getByLabel("Sigla da oferta").fill("AUR");
  await choose("Produto", "Método Atlas");
  await choose("Responsável", memberName!);
  await expect(page.getByText("Nome da leva · [AUR] [Leva 01]")).toBeVisible();
  await page.getByLabel("Hooks").fill("2");
  await page.getByLabel("Modelagem").check();
  await expect(button("Salvar")).toBeDisabled();
  await choose("Criativo de referência","ATLAD02H05 · "+offer);
  await page.emulateMedia({colorScheme:"light"});
  await page.screenshot({path:info.outputPath("nova-oferta.png"),animations:"disabled"});
  await button("Salvar").click();
  await expect(button("[AUR] [Leva 01]")).toBeEnabled();
  await page.reload();
  await button("[AUR] [Leva 01]").click();
  await expect(button("AURAD01H02")).toBeVisible();
  await expect(button("ATLAD02H05 · "+offer)).toBeVisible();
  await page.emulateMedia({colorScheme:"dark"});
  await page.screenshot({path:info.outputPath("modelagem.png"),animations:"disabled"});
  await button("ATLAD02H05 · "+offer).click();
  await expect(taskTitle(page,"ATLAD02H05")).toBeVisible();
  const path="/api/operations/items";
  const workspace=await (await page.request.get("/api/operations/pipelines?include=items")).json();
  const parent=workspace.rows.find((row:{title:string})=>row.title==="[AUR] [Leva 01]");
  const portfolio=workspace.pipelines.find((p:{title:string})=>p.title==="Ofertas");
  const portfolioItems=async()=> (await page.request.get(path+"?pipelineId="+portfolio.id)).json();
  const aurora=workspace.rows.find((row:{id:string})=>row.id===parent.offerId);
  expect(aurora).toMatchObject({title:"Aurora",pipelineId:portfolio.id,stageId:portfolio.stages[0].id});
  expect(aurora.assigneeId).toBe(portfolio.participants[parent.assigneeId] ? parent.assigneeId : null);
  await page.goto("/operacoes/esteiras?quadro=kickoff");
  await page.getByRole("link",{name:"Aurora",exact:true}).click();
  await expect(page.getByLabel("Nome da oferta",{exact:true})).toHaveValue("Aurora",{timeout:45000});
  await expect(page.getByText("[AUR] [Leva 01]",{exact:true}).first()).toBeVisible();
  await page.screenshot({path:info.outputPath("portfolio-leva.png"),animations:"disabled"});
  const initialOffers=await portfolioItems();
  const list=async()=> (await page.request.get(path+"?pipelineId="+parent.pipelineId)).json();
  const before=await list();
  const draft={action:"create",pipelineId:parent.pipelineId,kind:"task",taskType:"creative_batch",
    stageId:parent.stageId,assigneeId:parent.assigneeId,title:"Teste",offerId:null,
    brief:{batch:2,firstAd:2,hooks:1,bodies:1,newOffer:{title:"Teste reversão",code:"REV",productId:null}}};
  const send=(command:object)=>page.request.post(path,{data:[command]});
  expect((await send({...draft,properties:{[crypto.randomUUID()]:["Inexistente"]}})).status()).toBe(409);
  expect((await send({...draft,brief:{...draft.brief,sourceId:parent.id}})).status()).toBe(403);
  expect((await send({...draft,offerId:parent.offerId})).status()).toBe(400);
  expect(await list()).toHaveLength(before.length);
  expect(await portfolioItems()).toHaveLength(initialOffers.length);
  const reuse=await send({...draft,brief:{...draft.brief,newOffer:{title:"  auRORA ",productId:null}}});
  expect(reuse.status()).toBe(201);
  expect(await reuse.json()).toHaveLength(2);
  expect(await portfolioItems()).toHaveLength(initialOffers.length);
  expect(await list()).toHaveLength(before.length+2);
  const source=before.find((row:{title:string})=>row.title==="ATLAD02H05");
  expect((await page.request.patch(path,{data:[{action:"archive",pipelineId:source.pipelineId,id:source.id,version:source.version}]})).status()).toBe(200);
  const updated=(await list()).find((row:{id:string})=>row.id===parent.id);
  expect(updated.creativeBrief).toEqual({modeled:true,sourceId:null,hooks:2,bodies:1});
  const privateStage=crypto.randomUUID();
  const privateBoard=await page.request.post("/api/operations/pipelines",{data:{action:"create",title:"Criação privada",
    participants:{},stages:[{id:privateStage,title:"Entrada"}]}});
  expect(privateBoard.status()).toBe(201);
  const privateId=(await privateBoard.json()).id;
  const confidential=await send({...draft,pipelineId:privateId,stageId:privateStage,assigneeId:workspace.actorId});
  expect(confidential.status()).toBe(201);
  const [,piece]=await confidential.json();
  const model={...draft,brief:{...draft.brief,sourceId:piece.id,newOffer:{title:"Luz",code:"LUZ",productId:null}}};
  const linked=await send(model);
  expect(linked.status()).toBe(201);
  const [modeled]=await linked.json();
  const other=await browser.newPage({baseURL,storageState:member});
  try {
    const detail=path+"?pipelineId="+parent.pipelineId+"&id="+modeled.id;
    expect((await (await page.request.get(detail)).json())[0].creativeBrief.sourceId).toBe(piece.id);
    const hidden=await (await other.request.get(detail)).json();
    expect(hidden[0].creativeBrief).toEqual({modeled:true,sourceId:null,hooks:1,bodies:1});
    expect(JSON.stringify(hidden)).not.toContain(piece.id);
    const memberDraft={...draft,brief:{...draft.brief,newOffer:{title:"Operação compartilhada",code:"OP",productId:null}}};
    expect((await other.request.post(path,{data:[memberDraft]})).status()).toBe(403);
    const grant={action:"update",id:portfolio.id,version:portfolio.version,title:portfolio.title,stages:portfolio.stages,
      properties:portfolio.properties,participants:{...portfolio.participants,[parent.assigneeId]:"member"}};
    expect((await page.request.patch("/api/operations/pipelines",{data:grant})).status()).toBe(200);
    const permitted=await other.request.post(path,{data:[memberDraft]});
    expect(permitted.status()).toBe(201);
    const receipts=await permitted.json();
    expect(receipts).toHaveLength(3);
    expect((await portfolioItems()).find((row:{id:string})=>row.id===receipts[2].id)).toMatchObject({
      title:"Operação compartilhada",assigneeId:parent.assigneeId,stageId:portfolio.stages[0].id,
    });
    expect((await other.request.post(path,{data:[model]})).status()).toBe(403);
    expect((await page.request.patch(path,{data:[{action:"delete",pipelineId:privateId,id:piece.id,version:piece.version}]})).status()).toBe(200);
    expect((await (await page.request.get(detail)).json())[0].creativeBrief.sourceId).toBeNull();
  } finally { await other.close(); }
});

test("VSL automática com e sem sigla e produto na ficha e no Kanban", async ({page},info)=>{
  test.setTimeout(180000);
  const api="/api/operations/";
  const workspace=await (await page.request.get(api+"pipelines")).json();
  expect((await page.request.put(api+"names",{data:{version:workspace.naming.version,rules:{}}})).status()).toBe(200);
  await page.goto("/ativos-de-gestao/nomenclaturas");
  const toggle = page.getByRole("switch",{name:"Ativar regra de Tarefa de VSL"});
  await expect(toggle).toBeChecked();
  await expect(page.getByRole("switch",{name:"Ativar regra de Nome de criativos"})).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.route("**/api/operations/names",route=>route.fulfill({
    status:409,json:{message:"Versão em conflito."},
  }),{times:1});
  await toggle.click();
  await expect(page.getByText("Versão em conflito.")).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(page.getByText("Regras aplicadas às novas criações.")).toBeVisible();
  const stageId=crypto.randomUUID();
  const config={action:"create",title:"Roteiros",participants:{},stages:[{id:stageId,title:"Entrada"}]};
  const created=await page.request.post(api+"pipelines",{data:config});
  const {id:pipelineId}=await created.json();
  const base={action:"create",stageId,pipelineId};
  const [{id:productId}]=await (await page.request.post(api+"items",{data:[{...base,kind:"product",title:"Guia"}]})).json();
  const offers=await page.request.post(api+"items",{data:[
    {...base,kind:"offer",title:"Serra",productId:null,code:"SER"},
    {...base,kind:"offer",title:"Costa",code:"CST",productId},
    {...base,kind:"offer",title:"XPTO",productId:null},
  ]});
  expect(offers.status()).toBe(201);
  const [serra]=await offers.json();
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const choose=async (name:string,label:string)=>{
    await page.getByRole("combobox",{name,exact:true}).click();
    await page.getByRole("option",{name:label,exact:true}).click();
  };
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/operacoes/esteiras?esteira="+pipelineId);
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await choose("Tipo de tarefa","VSL");
  const product=page.getByLabel("Produto",{exact:true});
  const code=page.getByLabel("Sigla da oferta",{exact:true});
  await expect(product).toHaveCount(0);
  await choose("Oferta","Serra");
  await expect(code).toHaveCount(0);
  await expect(product).toHaveCount(0);
  await choose("Responsável",workspace.people.find((p:{id:string})=>p.id===workspace.actorId).name);
  const custom=page.getByPlaceholder("Nome personalizado");
  await custom.fill("Abertura");
  await expect(page.getByText("SER - Abertura",{exact:true})).toBeVisible();
  await choose("Oferta","Costa");
  const title="CST - Guia - Abertura";
  await expect(page.getByText(title,{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath("previa-vsl.png"),animations:"disabled"});
  await custom.press("Enter");
  await expect(button(title)).toBeEnabled();
  await page.reload();
  await expect(button(title)).toBeVisible();
  const vsl={...base,kind:"task",taskType:"vsl",assigneeId:workspace.actorId,offerId:serra.id,title:"Segundo",
    namingValues:{offerCode:"IGNORAR",product:"Livro"}};
  expect((await page.request.post(api+"items",{data:[vsl]})).status()).toBe(201);
  expect((await page.request.post(api+"items",{data:[{...vsl,namingValues:{owner:"Outra pessoa"}}]})).status()).toBe(400);
  const items=await (await page.request.get(api+"items?pipelineId="+pipelineId)).json();
  expect(items.find((row:{id:string})=>row.id===serra.id)).toMatchObject({productId:null,code:"SER"});
  expect(items.map((row:{title:string})=>row.title)).toContain("SER - Livro - Segundo");
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await choose("Tipo de tarefa","Criativo");
  await choose("Oferta","XPTO");
  await page.getByLabel("Número do anúncio").fill("3");
  await page.getByLabel("Número do hook").fill("1");
  await expect(page.getByText("XPTOAD03H01",{exact:true})).toBeVisible();
  await button("Salvar").click();
  await expect(button("XPTOAD03H01")).toBeEnabled();
  expect((await page.request.patch(api+"pipelines",{data:{action:"preferences",id:pipelineId,
    preferences:{tabs:[{id:"todas",name:"Todas",layout:"kanban",filters:{}}]}}})).status()).toBe(200);
  await page.reload();
  await button("Adicionar em Entrada").click();
  const form=page.getByRole("form",{name:"Criar tarefa"});
  const input=form.getByRole("textbox",{name:"Título da nova tarefa"});
  await choose("Tipo de tarefa","Tarefa de VSL");
  await choose("Oferta da tarefa","XPTO");
  await input.fill("Testing XCPTO");
  const expected="XPTO - Testing XCPTO";
  await expect(form.getByText(expected,{exact:true})).toBeVisible();
  await expect(form.getByRole("button",{name:"Criar tarefa",exact:true})).toBeInViewport({ratio:0.95});
  await expect(code).toHaveCount(0);
  await expect(product).toHaveCount(0);
  for(const colorScheme of ["light","dark"] as const){
    await page.emulateMedia({colorScheme});
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    await page.screenshot({path:info.outputPath("vsl-"+colorScheme+".png"),animations:"disabled"});
  }
  const releaseCreation = Promise.withResolvers<void>();
  await page.route("**/api/operations/items", async route => {
    await releaseCreation.promise;
    await route.continue();
  }, {times:1});
  try {
    await input.press("Enter");
    await expect(form).toHaveCount(0);
    const card = page.getByRole("listitem").filter({hasText:expected});
    await expect(card).toBeVisible();
    await expect(card).not.toContainText("Salvando");
  } finally { releaseCreation.resolve(); }
  await expect(button("Adicionar em Entrada")).toBeEnabled();
  await expect(form).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("listitem").filter({hasText:expected})).toBeVisible();
});

test("gravação automática mantém a tarefa aberta e protege o texto em conflito",async({page,browser,baseURL},info)=>{
  test.setTimeout(90000);
  page.setDefaultTimeout(15000);
  const path="/api/operations/items";
  const pipelines="/api/operations/pipelines";
  const {people}=await (await page.request.get(pipelines)).json();
  const actor=people.find((person:{name:string})=>person.name===memberName);
  const stageId=crypto.randomUUID(), fieldId=crypto.randomUUID(), urlId=crypto.randomUUID();
  const board=await page.request.post(pipelines,{data:{
    action:"create",title:"Gravação "+Date.now(),participants:{[actor.id]:"member"},
    stages:[{id:stageId,title:"Entrada"},{id:crypto.randomUUID(),title:"Revisar"}],
    properties:[{id:fieldId,type:"tags",title:"Campanha",options:["Verão","Inverno"]},
      {id:urlId,type:"url",title:"Briefing",options:[]}],
  }});
  const {id:pipelineId}=await board.json();
  const base={action:"create",pipelineId,stageId,kind:"task",taskType:"operational",offerId:null,deadline:"2027-01-09",title:"Primeiro roteiro"};
  const [{id}]=await (await page.request.post(path,{data:[base]})).json();
  const url="/operacoes/esteiras?esteira="+pipelineId;
  const detail=async()=> (await (await page.request.get(path+"?pipelineId="+pipelineId+"&id="+id)).json())[0];
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  const button=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
  const title=(p:Page)=>p.getByLabel("Título",{exact:true});
  const dialog=page.getByRole("dialog");
  const saved=()=>expect(dialog.getByText("Alterações salvas.")).toBeVisible();
  try {
    await page.goto(url);
    await button(page,base.title).click();
    await expect(button(page,"Salvar")).toHaveCount(0);
    await expect(dialog.getByText("Sem início",{exact:true})).toBeVisible();
    await taskTitle(page,base.title).click();
    await title(page).fill("Um título longo que precisa quebrar de linha ".repeat(4));
    expect(await title(page).evaluate(el => el.clientHeight)).toBeGreaterThan(45);
    await title(page).fill("Descartar");
    await title(page).press("Escape");
    await taskTitle(page,base.title).click();
    await expect(title(page)).toHaveValue(base.title);
    await title(page).fill("  ");
    await title(page).press("Enter");
    await taskTitle(page,base.title).click();
    await expect(title(page)).toHaveValue(base.title);
    expect((await detail()).version).toBe(1);
    await title(page).fill("  Roteiro curto  ");
    await title(page).press("Enter");
    await saved();
    await expect(taskTitle(page,"Roteiro curto")).toBeVisible();
    await dialog.getByRole("combobox",{name:"Prioridade",exact:true}).click();
    await page.getByRole("option",{name:"Alta",exact:true}).click();
    await saved();
    await button(page,"Editar Campanha").click();
    await page.getByRole("checkbox",{name:"Verão"}).click();
    await saved();
    await expect(page.getByRole("checkbox",{name:"Verão"})).toBeChecked();
    await page.keyboard.press("Escape");
    await button(page,"Editar Briefing").click();
    const link=page.getByLabel("Adicionar URL",{exact:true});
    await link.fill(" https://example.org/revisao  ");
    await link.press("Enter");
    await saved();
    await page.keyboard.press("Escape");
    expect(await detail()).toMatchObject({version:5,priority:"Alta",title:"Roteiro curto",
      properties:{[fieldId]:["Verão"],[urlId]:["https://example.org/revisao"]}});
    expect((await detail()).schedule).toBeNull();
    await dialog.getByRole("button",{name:/^Datas: até 09 jan, 18:00/}).click();
    await page.getByRole("grid").getByRole("button",{name:/ 8 de janeiro de 2027/}).click();
    await page.keyboard.press("Escape");
    await saved();
    expect(await detail()).toMatchObject({version:6,deadline:base.deadline,schedule:{startOn:"2027-01-08",dueTime:"18:00"}});
    await expect(dialog.getByText("Sem início",{exact:true})).toHaveCount(0);
    await dialog.getByRole("tab",{name:"Atividade"}).click();
    await expect(dialog.getByText(/Renomeou para Roteiro curto/)).toBeVisible();
    await page.screenshot({path:info.outputPath("automatico.png"),animations:"disabled"});
    await button(page,"Fechar tarefa").click();
    await expect(dialog).toHaveCount(0);
    await other.goto(url);
    await button(other,"Roteiro curto").click();
    await expect(taskTitle(other,"Roteiro curto")).toBeVisible();
    await button(page,"Roteiro curto").click();
    const description=dialog.getByLabel("Descrição",{exact:true});
    const gate = Promise.withResolvers<void>();
    await page.route("**/api/operations/items", async route => {
      await gate.promise;
      await route.continue();
    }, {times:1});
    try {
      await description.fill("Texto da primeira sessão");
      await button(page,"Fechar tarefa").click();
      await expect(dialog).toHaveCount(0);
      await expect(button(page,"Roteiro curto")).toBeEnabled();
      await expect(page.getByText("Salvando alterações.", {exact:true})).toHaveCount(1);
    } finally { gate.resolve(); }
    await expect.poll(detail).toMatchObject({version:7,description:"Texto da primeira sessão"});
    await taskTitle(other,"Roteiro curto").click();
    await title(other).fill("Salvar depois");
    await title(other).press("Enter");
    await expect(other.getByRole("alert")).toContainText("Os dados mudaram");
    await expect(taskTitle(other,"Salvar depois")).toBeVisible();
    await other.screenshot({path:info.outputPath("conflito.png"),animations:"disabled"});
    other.once("dialog",d=>d.dismiss());
    await button(other,"Fechar tarefa").click();
    await expect(taskTitle(other,"Salvar depois")).toBeVisible();
    expect(await detail()).toMatchObject({version:7,title:"Roteiro curto"});
    const destination = "https://example.org/revisao";
    await page.context().route(destination, route => route.fulfill({body:"Briefing de teste"}));
    for (const p of [page, other]) {
      if (p === other) {
        p.once("dialog", d => d.accept());
        await button(p,"Fechar tarefa").click();
      }
      const preferences = {tabs:[{id:"todas",name:"Todas",layout:"kanban"}]};
      expect((await p.request.patch(pipelines,{data:{action:"preferences",id:pipelineId,preferences}})).ok()).toBe(true);
      await p.reload();
      const card = p.getByRole("listitem").filter({hasText:"Roteiro curto"});
      const chip = card.getByRole("link",{name:"Briefing: "+destination});
      await expect(chip).toHaveAttribute("rel","noopener noreferrer");
      await p.screenshot({path:info.outputPath(p === page ? "link-claro.png" : "link-escuro.png")});
      if (p === other) await p.context().route(destination, route => route.fulfill({body:"Briefing de teste"}));
      const opened = p.waitForEvent("popup");
      if (p === page) await chip.click();
      else { await chip.focus(); await chip.press("Enter"); }
      const popup = await opened;
      await expect(popup).toHaveURL(destination);
      await popup.close();
      await expect(p.getByRole("dialog")).toHaveCount(0);
      await card.getByRole("button",{name:/^Roteiro curto/}).click();
      await expect(taskTitle(p,"Roteiro curto")).toBeVisible();
    }
  } finally { await other.close(); }
});

test("descrição formatada preserva texto literal e links ao reabrir a tarefa",async({page},info)=>{
  test.setTimeout(90000);
  page.setDefaultTimeout(15000);
  const path="/api/operations/items";
  const stageId=crypto.randomUUID();
  const board=await page.request.post("/api/operations/pipelines",{data:{
    action:"create",title:"Descrição "+Date.now(),participants:{},
    stages:[{id:stageId,title:"Entrada"},{id:crypto.randomUUID(),title:"Revisar"}],properties:[],
  }});
  const {id:pipelineId}=await board.json();
  const base={action:"create",pipelineId,stageId,kind:"task",taskType:"operational",offerId:null,
    title:"Texto para edição",description:"<b>Texto antigo</b> & teste\nSegunda linha"};
  const [{id}]=await (await page.request.post(path,{data:[base]})).json();
  const detail=async()=> (await (await page.request.get(path+"?pipelineId="+pipelineId+"&id="+id)).json())[0];
  const dialog=page.getByRole("dialog");
  const description=dialog.getByRole("textbox",{name:"Descrição",exact:true});
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const open=async()=>{
    await button(base.title).click();
    await expect(description).toBeVisible();
  };
  const close=async()=>{
    await button("Fechar tarefa").click();
    await expect(dialog).toHaveCount(0);
  };
  await page.goto("/operacoes/esteiras?esteira="+pipelineId);
  await open();
  await expect(description.locator("p")).toHaveText(base.description.split("\n"));
  await description.click();
  await description.blur();
  await close();
  expect(await detail()).toMatchObject({version:1,description:base.description});
  await open();
  await description.fill("x".repeat(20001));
  await expect(dialog.getByRole("alert")).toContainText("20 mil");
  await description.blur();
  await expect(dialog.getByText("Alterações pendentes")).toBeVisible();
  expect((await detail()).version).toBe(1);
  await description.fill("Guia de revisão");
  await description.press("ControlOrMeta+a");
  await button("Negrito").click();
  await expect(description.locator("strong")).toHaveText("Guia de revisão");
  await page.screenshot({path:info.outputPath("formatacao.png"),animations:"disabled"});
  await button("Link").click();
  const address=page.getByLabel("Endereço do link",{exact:true});
  await address.fill("ftp://example.org/arquivo");
  await address.press("Enter");
  await expect(address).toHaveAttribute("aria-invalid","true");
  await expect(description.locator("a")).toHaveCount(0);
  await address.fill("example.org/revisao");
  await address.press("Enter");
  await expect(description.locator("a")).toHaveAttribute("href","https://example.org/revisao");
  await description.blur();
  await expect(dialog.getByText("Alterações salvas.")).toBeVisible();
  await close();
  expect((await detail()).version).toBe(2);
  await page.emulateMedia({colorScheme:"dark"});
  await page.reload();
  await open();
  await expect(description.locator("strong")).toHaveText("Guia de revisão");
  await expect(description.locator("a")).toHaveAttribute("href","https://example.org/revisao");
  await page.screenshot({path:info.outputPath("formatacao-escuro.png"),animations:"disabled"});
  await description.press("ControlOrMeta+a");
  await button("Lista numerada").click();
  await expect(description.locator("ol li strong")).toHaveText("Guia de revisão");
  await close();
  await open();
  await expect(description.locator("ol li a")).toHaveText("Guia de revisão");
  await description.fill("");
  await close();
  expect(await detail()).toMatchObject({version:4,description:""});
  await button("Nova").click();
  await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
  await dialog.getByLabel("Título",{exact:true}).fill("Referência da equipe");
  await description.fill("Consultar o briefing");
  await description.press("ControlOrMeta+a");
  await button("Itálico").click();
  await expect(description.locator("em")).toHaveText("Consultar o briefing");
  await button("Salvar").click();
  await button("Referência da equipe").click();
  await expect(description.locator("em")).toHaveText("Consultar o briefing");
  await taskAction(page, "Arquivar");
  await page.getByRole("tab",{name:"Arquivadas",exact:true}).click();
  await button("Referência da equipe").click();
  await expect(description).toHaveAttribute("contenteditable","false");
  await expect(description.locator("em")).toHaveText("Consultar o briefing");
  await expect(dialog.getByRole("region",{name:"Propriedades"}).getByRole("combobox")).toHaveCount(0);
});

test("personalizadas no painel da tarefa respeitam o dono, os vínculos e os valores salvos",async({page,browser,baseURL},info)=>{
  test.setTimeout(120000);
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(60000);
  const api="/api/operations/";
  const pipelines=api+"pipelines";
  const {people}=await (await page.request.get(pipelines)).json();
  const actor=people.find((person:{name:string})=>person.name===memberName);
  const stageId=crypto.randomUUID();
  const config={title:"Painel "+Date.now(),participants:{[actor.id]:"member"},stages:[{id:stageId,title:"Entrada"}]};
  const {id:pipelineId}=await (await page.request.post(pipelines,{data:{action:"create",...config}})).json();
  const shared={id:crypto.randomUUID(),title:"Revisão",type:"category",options:["Aberta","Encerrada"]};
  const sourceConfig={...config,title:"Estúdio "+Date.now(),properties:[shared]};
  const {id:source}=await (await page.request.post(pipelines,{data:{action:"create",...sourceConfig}})).json();
  const grant=await page.request.patch(pipelines,{data:{action:"update",...sourceConfig,id:source,version:1,sharing:{[shared.id]:[pipelineId]}}});
  expect(grant.status()).toBe(200);
  const task={action:"create",title:"Material para revisão",kind:"task",taskType:"operational",pipelineId,stageId,offerId:null};
  const [{id}]=await (await page.request.post(api+"items",{data:[task]})).json();
  const path="/operacoes/esteiras?esteira="+pipelineId;
  const read=async()=> (await (await page.request.get(api+"items?pipelineId="+pipelineId+"&id="+id)).json())[0];
  const button=(name:string,p=page)=>p.getByRole("button",{name,exact:true});
  const fieldName=page.getByLabel("Nome da propriedade",{exact:true});
  const saved=async(p=page)=>expect(p.getByRole("dialog",{name:task.title,exact:true}).getByText("Alterações salvas.",{exact:true})).toBeVisible();
  const add=async(name:string,type:string)=>{
    await button("Adicionar propriedade").click();
    await fieldName.fill(name);
    await page.getByRole("button",{name:new RegExp("^"+type+" ")}).click();
    await expect(button("Editar "+name)).toBeEnabled();
  };
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  try {
    await page.goto(path);
    await button(task.title).click();
    await button("Adicionar propriedade").click();
    await fieldName.fill("revisao");
    await button("Vincular Revisão de "+sourceConfig.title).click();
    await button("Editar Revisão").click();
    await button("Aberta").click();
    await saved();
    expect((await read()).properties[shared.id]).toEqual(["Aberta"]);
    await add("Canais","Tags");
    await button("Editar propriedade Canais").click();
    await page.getByRole("menuitem",{name:"Ocultar no cartão"}).click();
    await button("Editar propriedade Canais").click();
    await page.getByRole("menuitem",{name:"Mostrar no cartão"}).click();
    await button("Editar propriedade Canais").click();
    await page.getByRole("menuitem",{name:"Renomear"}).click();
    await fieldName.fill("Canal");
    await fieldName.press("Enter");
    await button("Editar Canal").click();
    const search=page.getByLabel("Buscar em Canal",{exact:true});
    await search.fill("Orgânico");
    await search.press("Enter");
    await expect(button("Editar Canal")).toContainText("Orgânico");
    await saved();
    await page.keyboard.press("Escape");
    await add("Referências","Arquivo");
    await button("Editar Referências").click();
    await page.getByLabel("Escolher arquivos para Referências").setInputFiles({
      name:"teste.txt",mimeType:"text/plain",buffer:Buffer.from("Teste da propriedade"),
    });
    await expect(button("Baixar teste.txt")).toBeVisible();
    await expect(button("Escolher arquivo")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(button("Editar Referências")).toContainText("teste.txt");
    await button("Editar propriedade Referências").click();
    const sharing=page.getByRole("menuitem",{name:"Disponibilizar em esteiras"});
    await sharing.hover();
    await page.getByRole("menuitemcheckbox",{name:"Todas as esteiras"}).click();
    await expect(button("Editar propriedade Referências")).toBeEnabled();
    if (!await sharing.isVisible()) await button("Editar propriedade Referências").click();
    await sharing.hover();
    await expect(page.getByRole("menuitemcheckbox",{name:sourceConfig.title,exact:true})).toBeChecked();
    await page.keyboard.press("Escape");
    if (await sharing.isVisible()) await page.keyboard.press("Escape");
    const authorized=await (await page.request.get(pipelines+"?include=items&id="+source)).json();
    expect(authorized.fieldFiles).toEqual([]);
    const origin=await (await page.request.get(pipelines+"?id="+pipelineId)).json();
    const fileField=origin.pipelines[0].properties.find((f:{type:string})=>f.type==="file");
    expect(origin.pipelines[0].sharing[fileField.id]).toContain(source);
    await add("Revisores","Pessoa");
    await button("Editar Revisores").click();
    await page.getByLabel("Buscar em Revisores").fill(memberName!);
    await page.getByRole("checkbox",{name:memberName!,exact:true}).click();
    await saved();
    await page.keyboard.press("Escape");
    await add("Documentos","URL");
    await button("Editar Documentos").click();
    const link=page.getByLabel("Adicionar URL");
    await link.fill("ftp://example.org");
    await link.press("Enter");
    await expect(page.getByText("Informe uma URL HTTP ou HTTPS válida.")).toBeVisible();
    await link.fill("https://example.org/leitura");
    await link.press("Enter");
    await saved();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button",{name:/^Editar propriedade /})).toHaveText(["Canal","Revisores","Revisão","Documentos","Referências"]);
    await page.screenshot({path:info.outputPath("campos-claro.png"),animations:"disabled"});
    await button("Fechar tarefa").click();
    await expect(button("Canal de "+task.title)).toContainText("Orgânico");
    await other.goto(path);
    await button(task.title,other).click();
    await expect(button("Editar Canal",other)).toContainText("Orgânico");
    await expect(button("Editar Referências",other)).toContainText("teste.txt");
    await expect(button("Adicionar propriedade",other)).toHaveCount(0);
    await expect(button("Editar propriedade Revisores",other)).toHaveCount(0);
    await expect(button("Editar Revisores",other)).toContainText(memberName!);
    await button("Editar Canal",other).click();
    await other.getByLabel("Buscar em Canal").fill("organi");
    await expect(other.getByRole("checkbox",{name:"Orgânico"})).toBeChecked();
    await expect(other.getByRole("button",{name:/^Criar organi/i})).toHaveCount(0);
    await other.screenshot({path:info.outputPath("campos-escuro.png"),animations:"disabled"});
    await other.keyboard.press("Escape");
    await button("Editar Documentos",other).click();
    await expect(other.getByRole("link",{name:"https://example.org/leitura"})).toHaveAttribute("href","https://example.org/leitura");
    await button("Remover https://example.org/leitura",other).click();
    await saved(other);
    expect(Object.values((await read()).properties)).toHaveLength(3);
    const boards=(await (await page.request.get(pipelines)).json()).pipelines;
    const current=boards.find((b:{id:string})=>b.id===pipelineId);
    const remove={...config,action:"update",id:pipelineId,version:current.version,properties:[]};
    expect((await other.request.patch(pipelines,{data:remove})).status()).toBe(403);
    expect((await page.request.patch(pipelines,{data:remove})).status()).toBe(409);
    expect((await read()).properties[shared.id]).toEqual(["Aberta"]);
  } finally { await other.close(); }
});

test("agrupamento pessoal por tags não duplica a edição das tarefas visíveis",async({page,browser,baseURL},info)=>{
  test.setTimeout(100000);
  page.setDefaultTimeout(15000);
  const api="/api/operations/";
  const {people}=await (await page.request.get(api+"pipelines")).json();
  const memberId=people.find((person:{name:string})=>person.name===memberName).id;
  const field=crypto.randomUUID(),stageId=crypto.randomUUID();
  const config={action:"create",title:"Grupos "+Date.now(),participants:{[memberId]:"member"},
    stages:[{id:stageId,title:"Nova"}],properties:[{id:field,type:"tags",title:"Canal",options:["Busca","Social","Indicação"]}]};
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:config})).json();
  const task={action:"create",pipelineId,stageId,kind:"task",taskType:"operational",offerId:null};
  const res=await page.request.post(api+"items",{data:[
    {...task,title:"Duas frentes",properties:{[field]:["Busca","Social"]}},
    {...task,title:"Uma frente",properties:{[field]:["Social"]}},
    {...task,title:"Em definição"},
  ]});
  expect(res.status()).toBe(201);
  const path="/operacoes/esteiras?esteira="+pipelineId;
  const button=(name:string,p=page)=>p.getByRole("button",{name,exact:true});
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  try {
    await page.goto(path);
    await openAdvancedView(page);
    await page.getByRole("combobox",{name:"Agrupar lista por"}).click();
    await page.getByRole("option",{name:"Canal",exact:true}).click();
    await button("Aplicar").click();
    await expect(button("Duas frentes")).toHaveCount(2);
    await page.reload();
    await expect(button("Duas frentes")).toHaveCount(2);
    const group=(label:string)=>page.getByRole("button",{name:new RegExp("^"+label+"\\s*\\d+$")});
    await expect(group("Indicação")).toHaveCount(0);
    const repeated=page.getByRole("checkbox",{name:"Selecionar Duas frentes"});
    await repeated.last().check();
    const secondRow=await repeated.last().boundingBox();
    const bar=await page.getByText("1 selecionada",{exact:true}).boundingBox();
    expect(Math.abs(bar!.y-secondRow!.y)).toBeLessThan(90);
    await button("Limpar seleção").click();
    await group("Sem canal").click();
    await expect(button("Em definição")).toHaveCount(0);
    await page.reload();
    await expect(group("Sem canal")).toHaveAttribute("aria-expanded","false");
    await expect(button("Em definição")).toHaveCount(0);
    const all=page.getByRole("checkbox",{name:"Selecionar todos",exact:true});
    await all.check();
    await expect(page.getByText("2 selecionadas",{exact:true})).toBeVisible();
    await group("Social").click();
    await expect(page.getByText("1 selecionada",{exact:true})).toBeVisible();
    await group("Social").click();
    await expect(page.getByRole("checkbox",{name:"Selecionar Duas frentes",checked:true})).toHaveCount(2);
    await all.check();
    await page.screenshot({path:info.outputPath("grupos.png"),animations:"disabled"});
    await page.getByRole("group",{name:"Ações em lote"}).getByRole("button",{name:"Prioridade",exact:true}).click();
    const request=page.waitForRequest(r=>r.method()==="PATCH" && r.url().endsWith(api+"items"));
    await page.getByRole("menuitem",{name:"Alta",exact:true}).click();
    const commands=(await request).postDataJSON();
    expect(commands).toHaveLength(2);
    expect(new Set(commands.map((c:{id:string})=>c.id)).size).toBe(2);
    await expect(page.getByRole("combobox",{name:"Prioridade de Uma frente"})).toContainText("Alta");
    await other.goto(path);
    await expect(button("Duas frentes",other)).toHaveCount(1);
    await expect(other.getByRole("combobox",{name:"Prioridade de Em definição"})).toContainText("Sem prioridade");
    const board=await (await page.request.get(api+"items?pipelineId="+pipelineId)).json();
    expect(board.map((r:{version:number})=>r.version).sort()).toEqual([1,2,2]);
  } finally {await other.close();}
});

test("ordem manual por pessoa e aba preserva a etapa compartilhada", async ({page,browser,baseURL},info)=>{
  test.setTimeout(100000);
  const api="/api/operations/";
  const {people}=await (await page.request.get(api+"pipelines")).json();
  const memberId=people.find((person:{name:string})=>person.name===memberName).id;
  const stageId=crypto.randomUUID(),second=crypto.randomUUID(),extra=crypto.randomUUID();
  const config={action:"create",title:"Ordem "+Date.now(),participants:{[memberId]:"member"},
    stages:[{id:stageId,title:"Entrada"},{id:second,title:"Revisão"}]};
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:config})).json();
  const task={action:"create",pipelineId,stageId,kind:"task",taskType:"operational",offerId:null};
  const create=async(title:string,destination=stageId)=>{
    const res=await page.request.post(api+"items",{data:[{...task,title,stageId:destination}]});
    expect(res.status()).toBe(201);
    return (await res.json())[0] as {id:string;version:number};
  };
  const a=await create("Alfa"),b=await create("Beta"),c=await create("Gama"),d=await create("Delta",second);
  const path="/operacoes/esteiras?esteira="+pipelineId;
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  const prefs=async(p:Page,filters={})=>{
    const tabs=[{id:"todas",name:"Todas",layout:"kanban",filters},{id:extra,name:"Equipe",layout:"kanban"}];
    expect((await p.request.patch(api+"pipelines",{data:{action:"preferences",id:pipelineId,preferences:{tabs}}})).status()).toBe(200);
  };
  const cards=(p:Page,name="Entrada")=>p.getByRole("region",{name:"Kanban por etapa"}).locator("section")
    .filter({has:p.getByRole("heading",{name:new RegExp(name)})}).getByRole("listitem");
  const drag=async(from:string,to:string,side:"before"|"after")=>{
    const card=(name:string)=>page.getByRole("listitem").filter({hasText:name});
    await card(from).getByRole("button").first().hover();
    const box=await card(to).boundingBox();
    if(!box) throw new Error("Cartão de destino ausente");
    await page.mouse.down();
    await page.mouse.move(box.x+45,box.y+box.height*(side==="before" ? 0.25 : 0.75),{steps:15});
    await expect(card(to).locator('[data-card-insertion="'+side+'"]')).toBeVisible();
    await page.screenshot({path:info.outputPath("ordem-"+side+".png")});
    const response=page.waitForResponse(r=>r.url().endsWith(api+"items")&&r.request().method()==="PATCH");
    await page.mouse.up();
    expect((await response).status()).toBe(200);
  };
  try {
    await prefs(page);
    await prefs(other);
    await page.goto(path);
    await expect(cards(page)).toContainText(["Alfa","Beta","Gama"]);
    await drag("Gama","Alfa","before");
    await expect(cards(page)).toContainText(["Gama","Alfa","Beta"]);
    await page.reload();
    await expect(cards(page)).toContainText(["Gama","Alfa","Beta"]);
    await page.getByRole("tab",{name:"Equipe",exact:true}).click();
    await expect(cards(page)).toContainText(["Alfa","Beta","Gama"]);
    await page.getByRole("tab",{name:"Todas",exact:true}).click();
    await expect(cards(page)).toContainText(["Gama","Alfa","Beta"]);
    await other.goto(path);
    await expect(cards(other)).toContainText(["Alfa","Beta","Gama"]);
    const patch={action:"position",pipelineId,...c,tabId:"todas",stageId:second,targetId:d.id,side:"after"};
    const send=async(data:object[])=> (await page.request.patch(api+"items",{data})).status();
    expect(await send([{...patch,targetId:c.id}])).toBe(400);
    expect(await send([patch,{...patch,...b}])).toBe(400);
    expect(await send([{...patch,version:99}])).toBe(409);
    expect(await send([{...patch,targetId:a.id}])).toBe(409);
    expect(await send([{...patch,tabId:crypto.randomUUID()}])).toBe(409);
    await page.emulateMedia({colorScheme:"dark"});
    await drag("Gama","Delta","after");
    await expect(cards(page,"Revisão")).toContainText(["Delta","Gama"]);
    await other.reload();
    await expect(cards(other,"Revisão")).toContainText(["Gama","Delta"]);
    await cards(page).last().getByRole("button").first().press("Alt+ArrowUp");
    await expect(cards(page)).toContainText(["Beta","Alfa"]);
    await prefs(page,{sort:"title",direction:"asc"});
    await page.reload();
    await expect(cards(page)).toContainText(["Alfa","Beta"]);
    expect(await send([{...patch,...b}])).toBe(409);
    await openAdvancedView(page);
    await page.getByRole("combobox",{name:"Ordenar por"}).click();
    await page.getByRole("option",{name:"Manual",exact:true}).click();
    await page.getByRole("button",{name:"Aplicar"}).click();
    await expect(cards(page)).toContainText(["Beta","Alfa"]);
    await page.reload();
    await expect(cards(page)).toContainText(["Beta","Alfa"]);
    const tabMove={...patch,...b,tabId:extra,stageId,targetId:a.id,side:"before"};
    expect(await send([tabMove])).toBe(200);
    const orders=async()=>{
      const data=await (await page.request.get(api+"pipelines?include=items")).json();
      return data.pipelines.find((p:{id:string})=>p.id===pipelineId).taskOrders;
    };
    expect((await orders())[extra]).toContain(b.id);
    const keep={action:"preferences",id:pipelineId,preferences:{tabs:[{id:"todas",name:"Todas",layout:"kanban"}]}};
    expect((await page.request.patch(api+"pipelines",{data:keep})).status()).toBe(200);
    expect(Object.keys(await orders())).toEqual(["todas"]);
    const revoke={...config,action:"update",id:pipelineId,version:1,participants:{}};
    expect((await page.request.patch(api+"pipelines",{data:revoke})).status()).toBe(200);
    expect((await other.request.patch(api+"items",{data:[{...tabMove,tabId:"todas"}]})).status()).toBe(403);
  } finally { await other.close(); }
});

test("criação rápida no Kanban e na capa fecha o formulário e restaura os dados em caso de recusa",async({page},info)=>{
  test.setTimeout(100000);
  const api="/api/operations/";
  const {actorId,naming}=await (await page.request.get(api+"pipelines")).json();
  const field=(field:string)=>({kind:"field",field,format:"original",width:1});
  const vsl={target:"vsl",active:true,blocks:[field("offerCode"),{kind:"literal",text:" - "},field("custom")]};
  expect((await page.request.put(api+"names",{data:{version:naming.version,rules:{vsl}}})).status()).toBe(200);
  const stageId=crypto.randomUUID(),second=crypto.randomUUID();
  const config={action:"create",title:"Imediata "+Date.now(),participants:{},stages:[{id:stageId,title:"Entrada"},{id:second,title:"Revisão"}]};
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:config})).json();
  const [{id:offerId}]=await (await page.request.post(api+"items",{data:[
    {action:"create",kind:"offer",title:"Horizonte Solar",code:"HZS",pipelineId,stageId,productId:null}
  ]})).json();
  const setView=(filters={})=>page.request.patch(api+"pipelines",{data:{action:"preferences",id:pipelineId,
    preferences:{tabs:[{id:"todas",name:"Todas",layout:"kanban",filters}]}}});
  expect((await setView()).status()).toBe(200);
  const path="/operacoes/esteiras?esteira="+pipelineId;
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const form=page.getByRole("form",{name:"Criar tarefa"});
  const title=form.getByRole("textbox",{name:"Título da nova tarefa"});
  const add=button("Adicionar em Revisão");
  const choose=async(name:string,value:string)=>{
    await form.getByRole("combobox",{name,exact:true}).click();
    await page.getByRole("option",{name:value,exact:true}).click();
  };
  const items=async()=>await (await page.request.get(api+"items?pipelineId="+pipelineId)).json() as {
    title:string;stageId:string;offerId:string;assigneeId:string;priority:string;id:string;parentId:string;
  }[];
  await page.setViewportSize({width:1440,height:900});
  const loading = Promise.withResolvers<void>();
  await page.route("**/api/operations/pipelines?include=items",async route=>{
    await loading.promise;
    await route.continue();
  },{times:1});
  await page.goto(path);
  try {
    await expect(page.getByRole("status",{name:"Carregando esteiras"})).toBeVisible();
    await expect(page.getByRole("heading",{name:"Esteiras",exact:true})).toHaveCount(0);
  } finally { loading.resolve(); }
  await add.click();
  await expect(title).toBeFocused();
  await title.fill("Descartar");
  await title.press("Escape");
  await expect(add).toBeFocused();
  await add.click();
  await title.fill("Também descartar");
  await page.getByRole("heading",{name:config.title}).click();
  await expect(form).toHaveCount(0);
  expect(await items()).toHaveLength(1);
  await add.click();
  for(const name of ["Primeira entrega","Segunda entrega"]){
    await title.fill(name);
    await title.press("Enter");
    await expect(page.getByRole("listitem").filter({hasText:name})).toBeVisible();
    await expect(form).toHaveCount(0);
    await add.click();
    await expect(title).toBeFocused();
  }
  expect((await items()).filter(row=>row.stageId===second)).toHaveLength(2);
  const slowExit=await page.addStyleTag({content:'[data-task-creation-popup][data-closed] { animation-duration: 600ms !important }'});
  await choose("Tipo de tarefa","Leva de criativos");
  const offerMenu=form.getByRole("combobox",{name:"Oferta da tarefa"});
  await offerMenu.click();
  await page.locator("[data-task-creation-popup][data-closed]").evaluateAll(async menus=>{
    await Promise.allSettled(menus.flatMap(menu=>menu.getAnimations().map(animation=>animation.finished)));
  });
  await expect(page.getByRole("option",{name:"Horizonte Solar",exact:true})).toBeVisible();
  await expect(offerMenu).toHaveAttribute("aria-expanded","true");
  await page.getByRole("option",{name:"Horizonte Solar",exact:true}).click();
  await slowExit.evaluate(element=>{element.parentNode?.removeChild(element);});
  await expect(title).toBeFocused();
  await title.fill("Verão");
  await form.getByLabel("Bodies").fill("2");
  await form.getByLabel("Hooks").fill("3");
  await expect(form.getByText("6 criativos")).toBeVisible();
  await page.screenshot({animations:"disabled",path:info.outputPath("rapida-claro.png")});
  await form.getByRole("button",{name:"Criar tarefa"}).click();
  await expect(page.getByRole("listitem").filter({hasText:"Verão"})).toBeVisible();
  await expect(form).toHaveCount(0);
  await expect(add).toBeEnabled();
  const rows=await items();
  const batch=rows.find(row=>row.title==="Verão");
  expect(batch).toMatchObject({offerId,stageId:second,assigneeId:actorId});
  expect(rows.filter(row=>row.parentId===batch?.id)).toHaveLength(6);
  expect(rows.filter(row=>row.parentId===batch?.id).map(row=>row.title)).toEqual(expect.arrayContaining(["HZSAD01H01","HZSAD02H03"]));
  await page.emulateMedia({colorScheme:"dark"});
  await button("Nova").click();
  await choose("Tipo de tarefa","Tarefa de VSL");
  await choose("Oferta da tarefa","Horizonte Solar");
  await title.fill("Abertura");
  await expect(form.getByText("HZS - Abertura")).toBeVisible();
  await expect(title).toBeFocused();
  await page.screenshot({animations:"disabled",path:info.outputPath("rapida-escuro.png")});
  const writing = Promise.withResolvers<void>();
  await page.route("**/api/operations/items",async route=>{
    await writing.promise;
    await route.continue();
  },{times:1});
  await button("Criar tarefa").click();
  try {
    await expect(form).not.toBeVisible();
    const card=page.getByRole("listitem").filter({hasText:"HZS - Abertura"});
    await expect(card).toBeVisible();
    await expect(card).not.toContainText("Salvando");
  } finally { writing.resolve(); }
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({hasText:"HZS - Abertura"})).toHaveCount(1);
  await add.click();
  await title.fill("Levar ao painel");
  await form.getByRole("button",{name:"Mais opções"}).click();
  await expect(page.getByLabel("Título",{exact:true})).toHaveValue("Levar ao painel");
  await expect(page.getByRole("combobox",{name:"Etapa",exact:true})).toContainText("Revisão");
  await button("Salvar").click();
  await expect(add).toBeEnabled();
  expect((await setView({offer:offerId,assignee:actorId,priority:"Alta"})).status()).toBe(200);
  await page.reload();
  await add.click();
  await title.fill("Com filtro");
  await page.route("**/api/operations/items",route=>route.fulfill({status:409,json:{message:"Conflito"}}),{times:1});
  await title.press("Enter");
  await expect(form.getByRole("alert")).toBeVisible();
  await expect(title).toHaveValue("Com filtro");
  await page.route("**/api/operations/pipelines?include=items",route=>route.fulfill({status:503,json:{message:"Indisponível"}}),{times:1});
  await title.press("Enter");
  await expect(page.getByText(/Tarefa criada. Recarregue/)).toBeVisible();
  await expect(form).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("listitem").filter({hasText:"Com filtro"})).toHaveCount(1);
  expect((await items()).filter(row=>row.title==="Com filtro")).toEqual([expect.objectContaining({stageId:second,offerId,assigneeId:actorId,priority:"Alta"})]);
  const mother={target:"mother",active:true,blocks:[field("offerCode"),{kind:"literal",text:" · "},field("owner")]};
  const current=await (await page.request.get(api+"pipelines")).json();
  const actor=current.people.find((p:{id:string})=>p.id===actorId);
  expect((await page.request.put(api+"names",{data:{version:current.naming.version,rules:{mother}}})).status()).toBe(200);
  await page.reload();
  await add.click();
  await expect(title).toHaveCount(0);
  const automatic="HZS · "+actor.name;
  await expect(form.getByText(automatic)).toBeVisible();
  await form.getByRole("button",{name:"Criar tarefa"}).click();
  await expect(page.getByRole("listitem").filter({hasText:automatic})).toBeVisible();
  await expect(form).toHaveCount(0);
  await expect(add).toBeEnabled();
  expect((await items()).filter(row=>row.title===automatic)).toHaveLength(1);
});

test("colunas no Kanban isolam a aparência e redistribuem os itens sem perder histórico",async({page,browser,baseURL},info)=>{
  test.setTimeout(110000);
  const api="/api/operations/";
  const {people,naming}=await (await page.request.get(api+"pipelines")).json();
  const memberId=people.find((p:{name:string})=>p.name===memberName).id;
  const first=crypto.randomUUID(),last=crypto.randomUUID();
  const config={action:"create",title:"Colunas "+Date.now(),participants:{[memberId]:"member"},
    stages:[{id:first,title:"A fazer"},{id:last,title:"Concluída",completed:true}]};
  const {id}=await (await page.request.post(api+"pipelines",{data:config})).json();
  const path="/operacoes/esteiras?esteira="+id;
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  const button=(name:string,p=page)=>p.getByRole("button",{name,exact:true});
  const menu=(stage:string,p=page)=>button("Editar a coluna "+stage,p);
  const headings=(p=page)=>p.getByRole("region",{name:"Kanban por etapa"}).getByRole("heading");
  const patch=async(data:object,p=page)=>(await p.request.patch(api+"pipelines",{data})).status();
  const current=async(p=page)=>{
    const data=await (await p.request.get(api+"pipelines?id="+id)).json();
    return data.pipelines[0];
  };
  const details=async(item:string)=>(await (await page.request.get(api+"items?pipelineId="+id+"&id="+item)).json())[0];
  const tab=crypto.randomUUID();
  try {
    expect((await page.request.put(api+"names",{data:{version:naming.version,rules:{}}})).status()).toBe(200);
    for(const p of [page,other]){
      expect(await patch({action:"preferences",id,preferences:{tabs:[
        {id:"todas",name:"Todas",layout:"kanban",filters:{colorColumns:true}},
        {id:tab,name:"Equipe",layout:"kanban"}]}},p)).toBe(200);
    }
    await page.goto(path);
    await button("Novo status").click();
    const name=page.getByLabel("Nome do novo status");
    await name.fill("Descartar");
    await name.press("Escape");
    await button("Novo status").click();
    await name.fill("A fazer");
    await name.press("Enter");
    await expect(page.getByText("Já existe um status com esse nome.")).toBeVisible();
    await name.fill("Validação");
    await name.press("Enter");
    await expect(headings()).toContainText(["A fazer","Validação","Concluída"]);
    await menu("Validação").click();
    const title=page.getByLabel("Nome do status",{exact:true});
    await title.fill("Ignorar");
    await title.press("Escape");
    await menu("Validação").click();
    await title.fill("Qualidade");
    await title.press("Enter");
    await menu("Qualidade").click();
    await button("Roxo").click();
    await expect(button("Roxo")).toHaveAttribute("aria-pressed","true");
    await page.screenshot({path:info.outputPath("coluna-clara.png"),animations:"disabled"});
    await page.keyboard.press("Escape");
    await button("Reordenar Qualidade").press("ArrowLeft");
    await expect(headings()).toContainText(["Qualidade","A fazer","Concluída"]);
    await page.reload();
    await expect(headings()).toContainText(["Qualidade","A fazer","Concluída"]);
    await menu("Qualidade").click();
    await expect(button("Roxo")).toHaveAttribute("aria-pressed","true");
    await page.keyboard.press("Escape");
    await page.getByRole("tab",{name:"Equipe",exact:true}).click();
    await expect(headings()).toContainText(["A fazer","Qualidade","Concluída"]);
    await page.getByRole("tab",{name:"Todas",exact:true}).click();
    const board=await current();
    const stageId=board.stages[1].id;
    const remove={action:"removeStage",id,stageId,version:board.version};
    expect(await patch(remove,other)).toBe(403);
    expect(await patch({...remove,stageId:first})).toBe(409);
    expect(await patch({...remove,stageId:last})).toBe(409);
    expect(await patch({...remove,version:1})).toBe(409);
    expect(await patch({action:"preferences",id,preferences:{stageOrder:[first,first]}})).toBe(400);
    expect(await patch({action:"preferences",id,preferences:{stageColors:{[first]:"preto"}}})).toBe(400);
    await other.goto(path);
    await expect(headings(other)).toContainText(["A fazer","Qualidade","Concluída"]);
    await expect(button("Novo status",other)).toHaveCount(0);
    await menu("Qualidade",other).click();
    await expect(button("Excluir status",other)).toHaveCount(0);
    await expect(button("Roxo",other)).toHaveAttribute("aria-pressed","false");
    await button("Verde",other).click();
    await expect(button("Verde",other)).toHaveAttribute("aria-pressed","true");
    await other.screenshot({path:info.outputPath("coluna-escura.png"),animations:"disabled"});
    await button("Ocultar coluna",other).click();
    await expect(button("Expandir Qualidade",other)).toBeVisible();
    const create=async(title:string,parentId?:string,offerId:string|null=null)=>{
      const res=await page.request.post(api+"items",{data:[{action:"create",kind:"task",pipelineId:id,stageId,title,parentId,
        taskType:parentId?"operational":"mother",offerId,assigneeId:memberId,
        ...(!offerId && {newOffer:{title:"Oferta de redistribuição",code:"RED",productId:null}})}]});
      expect(res.status()).toBe(201);
      return (await res.json())[0].id;
    };
    const parent=await create("Principal");
    const original=await details(parent);
    expect(original.assigneeId).toBe(memberId);
    expect(original.offerId).toBeTruthy();
    const child=await create("Detalhe",parent,original.offerId);
    const archived=await create("Arquivo",undefined,original.offerId);
    expect((await page.request.patch(api+"items",{data:[{action:"archive",id:archived,pipelineId:id,version:1}]})).status()).toBe(200);
    await page.reload();
    await menu("A fazer").click();
    await expect(button("Excluir status")).toBeDisabled();
    await page.keyboard.press("Escape");
    await menu("Qualidade").click();
    await button("Excluir status").click();
    await page.getByRole("dialog").getByRole("button",{name:"Excluir status"}).click();
    await expect(headings()).toHaveCount(2);
    expect(await details(parent)).toMatchObject({version:2,stageId:first,assigneeId:memberId,offerId:original.offerId});
    const sub=await details(child);
    expect(sub).toMatchObject({version:2,parentId:parent,stageId:first});
    expect(sub.events.at(-1)).toMatchObject({previousStage:stageId,currentStage:first,completed:false});
    expect(await details(archived)).toMatchObject({archived:true,version:3,stageId:first});
    expect((await current()).retiredStages).toMatchObject([{id:stageId,title:"Qualidade"}]);
    expect((await current(other)).retiredStages).toBeUndefined();
    await openPipelineSettings(page);
    await button("Restaurar Qualidade").click();
    await button("Salvar esteira").click();
    await expect(menu("Qualidade")).toBeVisible();
    expect((await current()).stages[1].id).toBe(stageId);
    expect((await current()).retiredStages).toBeUndefined();
    expect((await details(parent)).stageId).toBe(first);
  } finally {
    await other.close();
    const {naming:latest}=await (await page.request.get(api+"pipelines")).json();
    expect((await page.request.put(api+"names",{data:{version:latest.version,rules:naming.rules}})).status()).toBe(200);
  }
});

test("lote de tarefas valida acesso e versões, renomeia e exclui com confirmação",async({page,browser,baseURL},info)=>{
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(45000);
  const api="/api/operations/",items=api+"items",stageId=crypto.randomUUID();
  const {naming}=await (await page.request.get(api+"pipelines")).json();
  expect((await page.request.put(api+"names",{data:{version:naming.version,rules:{}}})).status()).toBe(200);
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:{
    action:"create",title:"Lotes "+Date.now(),participants:{},stages:[{id:stageId,title:"Nova"}],
  }})).json();
  const base={action:"create",kind:"task",taskType:"operational",offerId:null,pipelineId,stageId};
  async function create(title:string,parentId?:string){
    const result=await page.request.post(items,{data:[{...base,title,parentId}]});
    expect(result.status()).toBe(201);
    const [row]=await result.json();
    return {...row,action:"delete",pipelineId};
  }
  const parent=await create("Principal"),child=await create("Detalhe",parent.id);
  const first=await create("Primeira"),second=await create("Segunda");
  await create("Preservada");
  const list=async()=>(await page.request.get(items+"?pipelineId="+pipelineId)).json();
  const patch=(data:object[])=>page.request.patch(items,{data});
  expect((await patch([first,first])).status()).toBe(400);
  expect((await patch([first,{...second,action:"archive"}])).status()).toBe(400);
  const other=await browser.newPage({baseURL,storageState:member});
  try {
    expect((await other.request.patch(items,{data:[first,second]})).status()).toBe(403);
  }finally{await other.close();}
  expect((await patch([first,{...second,version:2}])).status()).toBe(409);
  expect(await list()).toHaveLength(5);
  expect(await (await patch([parent,child])).json()).toEqual([parent,child].map(({id,version})=>({id,version})));
  expect(await list()).toHaveLength(3);
  await page.goto("/operacoes/esteiras?esteira="+pipelineId);
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const check=(title:string)=>page.getByRole("checkbox",{name:"Selecionar "+title,exact:true});
  await check("Primeira").check();
  await expect(check("todos")).toHaveJSProperty("indeterminate",true);
  await check("Segunda").check();
  await page.screenshot({path:info.outputPath("lote-claro.png"),animations:"disabled"});
  await button("Arquivar selecionadas").click();
  await expect(check("Primeira")).toHaveCount(0);
  await page.getByRole("tab",{name:"Arquivadas"}).click();
  await check("Primeira").check();
  await check("Segunda").check();
  await button("Restaurar selecionadas").click();
  await expect(check("Segunda")).toHaveCount(0);
  await page.getByRole("tab",{name:"Todas"}).click();
  await check("Primeira").check();
  await check("Segunda").check();
  await button("Mais propriedades").click();
  await button("Renomear tarefas").click();
  await page.getByLabel("Novo nome",{exact:true}).fill("Revisão conjunta");
  await button("Aplicar").click();
  await expect(check("Revisão conjunta")).toHaveCount(2);
  await expect(check("Revisão conjunta").first()).toBeChecked();
  await expect(check("Revisão conjunta").last()).toBeChecked();
  await page.getByRole("group",{name:"Ações em lote"}).getByRole("button",{name:"Prioridade",exact:true}).click();
  await page.getByRole("menuitem",{name:"Alta",exact:true}).click();
  await expect(page.getByRole("combobox",{name:"Prioridade de Revisão conjunta"})).toHaveText(["Alta","Alta"]);
  await expect(button("Preservada")).toBeEnabled();
  await page.emulateMedia({colorScheme:"dark"});
  await page.reload();
  await check("Revisão conjunta").first().check();
  await check("Revisão conjunta").last().check();
  await button("Excluir selecionadas").click();
  await expect(button("Cancelar")).toBeFocused();
  await page.screenshot({path:info.outputPath("lote-escuro.png"),animations:"disabled"});
  await button("Cancelar").click();
  expect(await list()).toHaveLength(3);
  await button("Excluir selecionadas").click();
  await button("Excluir").click();
  await expect(check("Revisão conjunta")).toHaveCount(0);
  await expect(button("Preservada")).toBeEnabled();
  await page.reload();
  await expect(button("Preservada")).toBeVisible();
  expect(await list()).toHaveLength(1);
});

async function setupAds(page:Page){
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(45000);
  const api="/api/operations/";
  const {pipelines,naming}=await (await page.request.get(api+"pipelines")).json();
  expect((await page.request.put(api+"names",{data:{version:naming.version,rules:{}}})).status()).toBe(200);
  async function post(path:string,data:unknown){
    const response=await page.request.post(api+path,{data});
    expect(response.status()).toBe(201);
    return response.json();
  }
  type Stage={title:string;id:string;completed?:boolean};
  async function board(title:string,titles:string[]){
    const stages=titles.map((label,index)=>({title:label,id:crypto.randomUUID(),completed:index===titles.length-1}));
    return pipelines.find((b:{title:string;stages:Stage[]})=>b.title===title&&
      (title==="Vídeo"?b.stages.some(s=>s.completed):titles.slice(0,2).every(name=>b.stages.some(s=>s.title===name))))??
      {...await post("pipelines",{action:"create",title,participants:{},stages}),stages};
  }
  const video=await board("Vídeo",["Nova","Concluída"]);
  const traffic=await board("Tráfego",["Aguardando teste","Em teste","Validado"]);
  const stageId=video.stages.find((s:Stage)=>s.completed).id;
  const base={action:"create",pipelineId:video.id,stageId};
  const [{id:offerId}]=await post("items",[{...base,kind:"offer",productId:null,title:"Oferta do lote",code:"LTZ"}]);
  const [v]=await post("items",[{...base,kind:"task",taskType:"creative",title:"Peça finalizada",offerId}]);
  const [t]=await post("items",[{action:"create",pipelineId:traffic.id,stageId:traffic.stages.find((s:Stage)=>s.title==="Aguardando teste").id,
    kind:"task",taskType:"operational",title:"Peça de tráfego",offerId:null,deadline:"2027-03-05",schedule:{startOn:"2027-03-03",startTime:"08:00",dueTime:"14:30"}}]);
  return {api,video,traffic,stageId,v,t};
}

test("lote de anúncios de Vídeo e Tráfego atualiza o teste sem reabrir a produção",async({page})=>{
  const {api,video,traffic,stageId,v,t}=await setupAds(page);
  const status={action:"adStatus",status:"Em teste"};
  expect((await page.request.patch(api+"items",{data:[{...status,...v,pipelineId:video.id},
    {...status,id:t.id,pipelineId:traffic.id,version:2}]})).status()).toBe(409);
  const read=async(board:string,id:string)=>(await (await page.request.get(api+"items?pipelineId="+board)).json()).find((row:{id:string})=>row.id===id);
  expect((await read(video.id,v.id)).version).toBe(1);
  await page.goto("/operacoes/esteiras?quadro=ads-prontos");
  const select=async()=>{
    for(const title of ["Peça finalizada","Peça de tráfego"]) await page.getByRole("checkbox",{name:"Selecionar "+title,exact:true}).check();
  };
  await select();
  await page.getByRole("group",{name:"Ações em lote"}).getByRole("button",{name:"Status",exact:true}).click();
  await page.getByRole("menuitem",{name:"Em teste",exact:true}).click();
  for(const title of ["Peça finalizada","Peça de tráfego"]) await expect(page.getByRole("combobox",{name:"Status de "+title})).toContainText("Em teste");
  await expect(page.getByRole("button",{name:"Excluir anúncios selecionados"})).toBeEnabled();
  expect(await read(video.id,v.id)).toMatchObject({version:2,stageId,adStatus:"Em teste"});
  expect(await read(traffic.id,t.id)).toMatchObject({version:2,schedule:{startTime:"08:00",dueTime:"14:30"}});
  await page.getByRole("button",{name:"Excluir anúncios selecionados"}).click();
  await page.getByRole("button",{name:"Excluir",exact:true}).click();
  await expect(page.getByRole("checkbox",{name:"Selecionar Peça finalizada"})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Configurações da visualização"})).toBeEnabled();
  expect(await read(traffic.id,t.id)).toBeUndefined();
  expect(await read(video.id,v.id)).toBeUndefined();
});

test("opções compartilhadas preservam cores e valores nas tarefas ativas e arquivadas",async({page,browser,baseURL},info)=>{
  test.setTimeout(100000);
  page.setDefaultNavigationTimeout(45000);
  page.setDefaultTimeout(12000);
  const api="/api/operations/",pipelines=api+"pipelines",items=api+"items";
  const {people,naming}=await (await page.request.get(pipelines)).json();
  expect((await page.request.put(api+"names",{data:{version:naming.version,rules:{}}})).status()).toBe(200);
  const memberId=people.find((p:{name:string})=>p.name===memberName).id;
  const stageId=crypto.randomUUID(), fieldId=crypto.randomUUID();
  const field={id:fieldId,title:"Veículo",type:"tags",options:["Busca","Social","Outro"]};
  const config={participants:{[memberId]:"member"},stages:[{id:stageId,title:"Nova"}]};
  const source={...config,title:"Mídia "+Date.now(),properties:[field]};
  const target={...config,title:"Peças "+Date.now()};
  async function post(url:string,data:unknown){
    const result=await page.request.post(url,{data});
    expect(result.status()).toBe(201);
    return result.json();
  }
  const {id:a}=await post(pipelines,{...source,action:"create"});
  const {id:b}=await post(pipelines,{...target,action:"create"});
  const patch=(data:object,p=page)=>p.request.patch(pipelines,{data});
  expect((await patch({...source,id:a,version:1,action:"update",sharing:{[fieldId]:[b]}})).status()).toBe(200);
  expect((await patch({...target,id:b,version:1,action:"update",properties:[field]})).status()).toBe(200);
  const task={action:"create",stageId,kind:"task",taskType:"operational",offerId:null,properties:{[fieldId]:["Busca","Social"]}};
  const [{id:first}]=await post(items,[{...task,pipelineId:a,title:"Campanha arquivada"}]);
  const [{id:second}]=await post(items,[{...task,pipelineId:b,title:"Arte selecionada"}]);
  expect((await page.request.patch(items,{data:[{action:"archive",pipelineId:a,id:first,version:1}]})).status()).toBe(200);
  const read=async(board:string,id:string)=>(await (await page.request.get(items+"?pipelineId="+board+"&id="+id)).json())[0];
  const command={action:"editOption",id:b,version:2,fieldId,option:"Social",label:"Rede",color:"purple"};
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  const button=(name:string,p=page)=>p.getByRole("button",{name,exact:true});
  const path="/operacoes/esteiras?esteira="+b;
  try{
    expect((await patch(command,other)).status()).toBe(403);
    expect((await patch({...command,color:"pink"})).status()).toBe(400);
    expect((await patch({...command,label:"Búsca"})).status()).toBe(409);
    expect((await patch({...command,label:null,color:null})).status()).toBe(409);
    await page.goto(path);
    await button("Arte selecionada").click();
    await button("Editar Veículo").click();
    await button("Editar opção Social").click();
    await page.getByLabel("Nome da opção").fill("Rede");
    await page.screenshot({path:info.outputPath("opcao-clara.png"),animations:"disabled"});
    await button("Roxo").click();
    await expect(button("Editar Veículo")).toContainText("Rede");
    await expect(button("Editar Veículo").locator('[data-color="purple"]')).toHaveText("Rede");
    await button("Fechar tarefa").click();
    expect((await patch(command)).status()).toBe(409);
    for(const [board,id] of [[a,first],[b,second]]){
      const row=await read(board,id);
      expect(row.properties[fieldId]).toEqual(["Busca","Rede"]);
      expect(row.events.at(-1).snapshot.properties[fieldId]).toEqual(["Busca","Rede"]);
      expect(row.events.at(-2).snapshot.properties[fieldId]).toEqual(["Busca","Social"]);
      expect(row.archived).toBe(board===a);
    }
    const cell="Veículo de Arte selecionada";
    await button(cell).click();
    await button("Editar opção Busca").click();
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/operations/pipelines", async route => {
      await pending;
      await route.continue();
    }, { times: 1 });
    try {
      await button("Verde").click();
      await expect(button(cell).locator('[data-color="teal"]')).toHaveText("Busca");
      await expect(button("Editar opção Busca")).toBeDisabled();
    } finally {
      release();
    }
    await button("Editar opção Busca").click();
    await page.route("**/api/operations/pipelines", route => route.fulfill({
      status: 409, json: { message: "A esteira mudou." },
    }), { times: 1 });
    await button("Azul").click();
    await expect(page.getByText(/A cor anterior foi restaurada/)).toBeVisible();
    await expect(button(cell).locator('[data-color="teal"]')).toHaveText("Busca");
    await button("Editar opção Outro").click();
    await button("Excluir opção").click();
    await expect(button("Editar opção Rede")).toBeVisible();
    await expect(button("Editar opção Outro")).toHaveCount(0);
    expect((await read(b,second)).version).toBe(2);
    await other.goto(path);
    await button(cell,other).click();
    await expect(other.getByRole("checkbox",{name:"Rede",exact:true})).toBeChecked();
    await expect(button("Editar opção Rede",other)).toHaveCount(0);
    await expect(button(cell,other).locator('[data-color="purple"]')).toHaveText("Rede");
    await other.screenshot({path:info.outputPath("opcao-escura.png"),animations:"disabled"});
    const before=(await (await page.request.get(pipelines)).json()).pipelines;
    const version=before.find((p:{id:string})=>p.id===b).version;
    const editedField={...field,options:["Busca","Rede"]};
    const legacy={...target,id:b,version,action:"update",properties:[editedField]};
    expect((await patch({...legacy,properties:[{...editedField,colors:[{option:"Ausente",color:"red"}]}]})).status()).toBe(400);
    expect((await patch(legacy)).status()).toBe(200);
    const boards=(await (await page.request.get(pipelines)).json()).pipelines;
    for(const id of [a,b]){
      const [saved]=boards.find((p:{id:string})=>p.id===id).properties;
      expect(saved.options).toEqual(["Busca","Rede"]);
      expect(saved.colors).toEqual([{option:"Rede",color:"purple"},{option:"Busca",color:"teal"}]);
    }
  }finally{await other.close();}
});

test("renomear categoria não pode exceder a capacidade das propriedades da tarefa",async({page})=>{
  const api="/api/operations/",pipelines=api+"pipelines",items=api+"items";
  const {naming}=await (await page.request.get(pipelines)).json();
  expect((await page.request.put(api+"names",{data:{version:naming.version,rules:{}}})).status()).toBe(200);
  const fieldId=crypto.randomUUID(),links=crypto.randomUUID(),stageId=crypto.randomUUID();
  const {id:pipelineId}=await (await page.request.post(pipelines,{data:{action:"create",participants:{},title:"Capacidade "+Date.now(),
    stages:[{id:stageId,title:"Nova"}],properties:[{id:fieldId,title:"País",type:"category",options:["BR","PT"]},
      {id:links,title:"Roteiros",type:"url",options:[]}]}})).json();
  const properties={[fieldId]:["BR"],[links]:Array.from({length:16},(_,i)=>"https://example.org/"+i+"/"+"a".repeat(1966))};
  expect(JSON.stringify(properties).length).toBeGreaterThan(31902);
  const result=await page.request.post(items,{data:[{action:"create",pipelineId,stageId,kind:"task",taskType:"operational",
    title:"Material extenso",offerId:null,properties}]});
  expect(result.status()).toBe(201);
  const command={action:"editOption",id:pipelineId,version:1,fieldId,option:"BR",label:"a".repeat(100),color:"blue"};
  expect((await page.request.patch(pipelines,{data:command})).status()).toBe(409);
  const [row]=await (await page.request.get(items+"?pipelineId="+pipelineId)).json();
  expect(row.properties[fieldId]).toEqual(["BR"]);
  expect(row.version).toBe(1);
  expect((await page.request.patch(pipelines,{data:{...command,label:"Brasil"}})).status()).toBe(200);
});

test("campo Arquivo preserva conteúdo privado e substitui o lote inteiro com confirmação",async({page,browser,baseURL},info)=>{
  test.setTimeout(120000);
  page.setDefaultNavigationTimeout(45000);
  page.setDefaultTimeout(12000);
  const api="/api/operations/",pipelines=api+"pipelines",items=api+"items";
  const {people,naming}=await (await page.request.get(pipelines)).json();
  expect((await page.request.put(api+"names",{data:{version:naming.version,rules:{}}})).status()).toBe(200);
  const memberId=people.find((p:{name:string})=>p.name===memberName).id;
  const stageId=crypto.randomUUID(),fieldId=crypto.randomUUID();
  const field={id:fieldId,title:"Originais",type:"file",options:[]};
  const config={title:"Arquivos "+Date.now(),stages:[{id:stageId,title:"Nova"}],participants:{[memberId]:"member"},properties:[field]};
  const {id:pipelineId}=await (await page.request.post(pipelines,{data:{action:"create",...config}})).json();
  const task={action:"create",pipelineId,stageId,kind:"task",taskType:"operational",offerId:null};
  const created=await page.request.post(items,{data:["Roteiro A","Roteiro B"].map(title=>({...task,title}))});
  expect(created.status()).toBe(201);
  const [{id:a},{id:b}]=await created.json();
  expect((await page.request.post(items,{data:[{...task,title:"Sem bytes",properties:{[fieldId]:["inventado.txt"]}}]})).status()).toBe(400);
  const path="/operacoes/esteiras?esteira="+pipelineId;
  const endpoint=(id:string)=>api+"attachments?itemId="+id+"&fieldId="+fieldId;
  const list=async(id:string)=>(await page.request.get(endpoint(id))).json();
  const button=(name:string,p=page)=>p.getByRole("button",{name,exact:true});
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  const file=(name:string)=>({name,mimeType:"text/plain",buffer:Buffer.from("conteúdo de "+name)});
  const input=page.getByLabel("Escolher arquivos para Originais",{exact:true});
  const target=(id:string,expected:string[]=[])=>({id,expected});
  const send=(targets:object[],p=page,upload=file("novo.txt"))=>p.request.post(endpoint(a),{
    headers:{"X-Symbach-Field":"1"},multipart:{batch:JSON.stringify({targets,mode:"replace"}),files:upload},
  });
  try{
    expect((await send([target(a)],page,file("falso.pdf"))).status()).toBe(415);
    expect((await send([target(a),target(a)])).status()).toBe(400);
    expect((await send([target(a)],page,{...file("grande.txt"),buffer:Buffer.alloc(4*1024*1024+1,65)})).status()).toBe(413);
    await page.goto(path);
    await button("Originais de Roteiro A").click();
    await input.setInputFiles([file("Versão.txt"),file("Notas.txt")]);
    await expect(button("Baixar Versão.txt")).toBeVisible();
    await page.screenshot({path:info.outputPath("arquivo-claro.png"),animations:"disabled"});
    const files=await list(a);
    expect(files).toHaveLength(2);
    expect((await (await page.request.get(api+"attachments?itemId="+a)).json())).toEqual([]);
    expect((await page.request.get(api+"attachments?itemId="+a+"&id="+files[0].id)).status()).toBe(403);
    const ids=files.map((f:{id:string})=>f.id);
    expect((await send([target(a,ids),target(b,[crypto.randomUUID()])])).status()).toBe(409);
    expect((await send([target(a,ids)],other)).status()).toBe(403);
    const failedBatch = new FormData();
    failedBatch.set("batch",JSON.stringify({mode:"replace",targets:[target(a,ids),target(b)]}));
    for (const name of ["parcial.txt","falha-apos-inserir.txt"])
      failedBatch.append("files",new File(["Texto de teste"],name,{type:"text/plain"}));
    const failed = await page.request.post(endpoint(a),{headers:{"X-Symbach-Field":"1"},multipart:failedBatch});
    expect(failed.status()).toBe(503);
    expect(await list(b)).toEqual([]);
    expect(await list(a)).toEqual(files);
    expect((await page.request.patch(pipelines,{data:{...config,action:"update",id:pipelineId,version:1,properties:[]}})).status()).toBe(409);
    await other.goto(path);
    await button("Roteiro A",other).click();
    await button("Editar Originais",other).click();
    await expect(button("Remover Versão.txt",other)).toHaveCount(0);
    const download=other.waitForEvent("download");
    await button("Baixar Versão.txt",other).click();
    expect(await readFile(await (await download).path())).toEqual(file("Versão.txt").buffer);
    await other.screenshot({path:info.outputPath("arquivo-escuro.png"),animations:"disabled"});
    await page.keyboard.press("Escape");
    for(const title of ["Roteiro A","Roteiro B"])await page.getByRole("checkbox",{name:"Selecionar "+title,exact:true}).check();
    await button("Mais propriedades").click();
    await button("Originais").click();
    await input.setInputFiles(file("Final.txt"));
    await button("Aplicar").click();
    expect(await list(a)).toEqual(files);
    await button("Confirmar").click();
    await expect(button("Originais de Roteiro B")).toContainText("Final.txt");
    await page.reload();
    await expect(button("Originais de Roteiro A")).toContainText("Final.txt");
    const [current]=await list(a);
    expect((await list(b))[0].id).not.toBe(current.id);
    const cloned=await page.request.patch(pipelines,{data:{action:"duplicate",id:pipelineId,version:1}});
    expect(cloned.status()).toBe(200);
    const cloneId=(await cloned.json()).id;
    const clone=await (await page.request.get(pipelines+"?include=items&id="+cloneId)).json();
    const clonedField=clone.pipelines[0].properties[0].id;
    expect(clonedField).not.toBe(fieldId);
    expect(clone.fieldFiles).toHaveLength(2);
    for(const f of clone.fieldFiles)expect(f.fieldId).toBe(clonedField);
    const copy=await page.request.patch(items,{data:[{action:"duplicate",id:a,pipelineId,version:1}]});
    expect(copy.status()).toBe(200);
    const [receipt]=await copy.json();
    expect((await list(receipt.id))[0].filename).toBe("Final.txt");
    await button("Originais de Roteiro A").click();
    await button("Remover Final.txt").click();
    await button("Confirmar remoção").click();
    await expect(button("Originais de Roteiro A")).toHaveText("—");
    expect(await list(a)).toHaveLength(0);
    expect(await list(b)).toHaveLength(1);
    expect((await page.request.patch(items,{data:[{action:"archive",id:b,pipelineId,version:1}]})).status()).toBe(200);
    const [remaining]=await list(b);
    expect((await page.request.delete(endpoint(b)+"&id="+remaining.id)).status()).toBe(409);
    expect((await page.request.patch(pipelines,{data:{...config,action:"update",id:pipelineId,version:1,participants:{}}})).status()).toBe(200);
    expect((await other.request.get(endpoint(b)+"&id="+remaining.id)).status()).toBe(403);
    const workspace=await (await other.request.get(pipelines+"?include=items")).json();
    expect(workspace.fieldFiles.some((f:{id:string})=>f.id===remaining.id)).toBe(false);
  }finally{await other.close();}
});

test("visualizações de anúncios isolam usuários e movem o teste preservando a origem",async({page,browser,baseURL},info)=>{
  const {api,video,traffic,stageId,v,t}=await setupAds(page);
  const path=api+"pipelines?include=items";
  const read=async(p=page)=>(await p.request.get(path)).json();
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const choose=async(name:string,label:string)=>{
    await page.getByRole("combobox",{name,exact:true}).click();
    await page.getByRole("option",{name:label,exact:true}).click();
  };
  const other=await browser.newPage({baseURL,storageState:member});
  try {
    await page.setViewportSize({width:1440,height:900});
    await page.emulateMedia({colorScheme:"light"});
    await page.goto("/operacoes/esteiras?quadro=ads-prontos");
    await button("Nova visualização").click();
    await page.getByLabel("Nome da visualização").fill("Acompanhamento");
    await button("Criar visualização").click();
    await button("Opções de Acompanhamento").click();
    await button("Favoritar").click();
    await openAdvancedView(page);
    await page.getByLabel("Buscar por título").fill("Peça");
    await choose("Agrupar lista por","Status");
    await page.getByRole("checkbox",{name:"URL",exact:true}).uncheck();
    await button("Aplicar").click();
    await button("Ordenar por Data de chegada").click();
    await expect(button("Configurações da visualização")).toBeEnabled();
    await page.reload();
    await expect(page.getByRole("tab",{name:"Acompanhamento"})).toHaveAttribute("aria-selected","true");
    await expect(button("Ordenar por URL")).toHaveCount(0);
    await expect(page.getByRole("button",{name:/^Aguardando teste\s*2$/})).toBeVisible();
    await page.screenshot({path:info.outputPath("ads-claro.png"),animations:"disabled"});
    const {adView,pipelines}=await read();
    expect(adView.preferences.tabs[1].filters).toMatchObject({sort:"arrival",groupBy:"stage",hiddenColumns:["url"]});
    expect(pipelines.find((p:{id:string})=>p.id===video.id).preferences).toEqual(video.preferences??{});
    expect((await read(other)).adView).toBeUndefined();
    const patch=(p:Page,version:number)=>p.request.patch(api+"pipelines",{data:{action:"adPreferences",version,preferences:{}}});
    expect((await patch(page,adView.version-1)).status()).toBe(409);
    expect((await patch(other,0)).status()).toBe(200);
    expect((await patch(other,0)).status()).toBe(409);
    await openAdvancedView(page);
    await choose("Formato","Kanban");
    await button("Aplicar").click();
    await expect(page.getByRole("region",{name:"Kanban por etapa"})).toBeVisible();
    await expect(button("Nova")).toHaveCount(0);
    for(const title of ["Peça finalizada","Peça de tráfego"]){
      await button("Opções de "+title).click();
      await page.getByRole("menuitem",{name:"Em teste",exact:true}).click();
      await expect(button("Configurações da visualização")).toBeEnabled();
    }
    await page.emulateMedia({colorScheme:"dark"});
    await page.reload();
    const column=page.locator("section").filter({has:page.getByRole("heading",{name:/^Em teste/})}).last();
    await expect(column).toContainText("Peça finalizada");
    await expect(column).toContainText("Peça de tráfego");
    await page.screenshot({path:info.outputPath("ads-escuro.png"),animations:"disabled"});
    const {rows}=await read();
    expect(rows.find((r:{id:string})=>r.id===v.id)).toMatchObject({stageId,adStatus:"Em teste"});
    expect(rows.find((r:{id:string})=>r.id===t.id)).toMatchObject({stageId:traffic.stages.find((s:{title:string})=>s.title==="Em teste").id});
  } finally {await other.close();}
});

test("métricas da Meta na lista autenticada respeitam conta, ordenação e seleção",async({page,browser,baseURL},info)=>{
  test.setTimeout(90000);
  page.setDefaultNavigationTimeout(45000);
  const path="/configuracoes/meta-ads";
  const other=await browser.newPage({baseURL,storageState:member});
  try{
    expect((await other.request.get(path)).status()).toBe(403);
    expect((await page.request.get(path)).status()).toBe(409);
    expect((await page.request.get(path+"?conta=x")).status()).toBe(400);
  } finally {await other.close();}
  const accounts=[{account_id:"12",name:"Conta Brasil"},{account_id:"34",name:"Conta EUA"}];
  const local=process.env.DIRECTSCAL_E2E_META_LOCAL==="true";
  let submissions=0;
  if(local) await setupAds(page);
  await page.route(local?"**/configuracoes/meta-local*":"**/configuracoes/meta-ads*",route=>{
    if(route.request().method()==="POST"){
      submissions++;
      return route.fulfill({status:201,json:{id:"789"}});
    }
    if(new URL(route.request().url()).searchParams.get("lista")==="destinos")
      return route.fulfill({json:{sets:[{id:"45",name:"Conjunto de teste"}]}});
    const selected=new URL(route.request().url()).searchParams.get("conta");
    const rows=selected==="12"?[
      {id:"101",name:"Campanha A",status:"ACTIVE",metrics:{currency:"BRL",adSpend:25,adRevenue:100,adRoas:4,adRoi:3}},
      {id:"102",name:"Campanha B",status:"PAUSED",metrics:{currency:"BRL",adSpend:5}},
    ]:selected==="34"?[{id:"103",name:"Campanha C",status:"PAUSED",metrics:{currency:"USD"}}]:[];
    return route.fulfill({json:{accounts,selected,rows}});
  });
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/operacoes/esteiras?quadro=ads-prontos");
  await page.getByRole("tab",{name:"Todas",exact:true}).click();
  const select=page.getByRole("combobox",{name:"Conta de anúncios"});
  await select.click();
  await page.getByRole("option",{name:/Conta Brasil/}).click();
  const ads=page.getByRole("row").filter({hasText:/Campanha [ABC]Meta/});
  await expect(ads).toHaveCount(2);
  await expect(ads.first()).toContainText("4,00x");
  await expect(ads.first()).toContainText("300%");
  await expect(ads.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button",{name:"Ordenar por Custo",exact:true}).click();
  await expect(ads.first()).toContainText("Campanha B");
  await page.screenshot({path:info.outputPath("ads-meta.png"),animations:"disabled"});
  if(local){
    await page.getByRole("checkbox",{name:"Selecionar Peça finalizada",exact:true}).first().check();
    await page.getByRole("button",{name:"Subir anúncio"}).click();
    await page.getByRole("combobox",{name:"Conjunto de anúncios"}).click();
    await page.getByRole("option",{name:/Conjunto de teste/}).click();
    await page.getByLabel("Usar criativo existente na Meta").check();
    await page.getByLabel("ID do criativo da Meta").fill("456");
    expect(submissions).toBe(0);
    await page.getByRole("button",{name:"Criar anúncio pausado"}).click();
    await expect(page.getByRole("status").filter({hasText:"ID 789"})).toBeVisible();
    expect(submissions).toBe(1);
    await page.keyboard.press("Escape");
  }
  await select.click();
  await page.getByRole("option",{name:/Conta EUA/}).click();
  await expect(ads).toHaveCount(1);
  await expect(ads.first()).toContainText("Campanha C");
  await page.getByRole("tab",{name:"Arquivadas",exact:true}).click();
  await expect(ads).toHaveCount(0);
});

test("controles rápidos da visualização persistem por aba e por pessoa",async({page,browser,baseURL},info)=>{
  test.setTimeout(120000);
  page.setDefaultNavigationTimeout(45000);
  const api="/api/operations/";
  const {people,actorId}=await (await page.request.get(api+"pipelines")).json();
  const participant=people.find((p:{name:string})=>p.name===memberName);
  const stageId=crypto.randomUUID();
  const config={action:"create",title:"Campanhas "+Date.now(),participants:{[participant.id]:"member"},
    stages:[{id:stageId,title:"Pendente"},{id:crypto.randomUUID(),title:"Feita",completed:true}]};
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:config})).json();
  const task={action:"create",kind:"task",taskType:"operational",stageId,pipelineId,offerId:null};
  expect((await page.request.post(api+"items",{data:[
    {...task,title:"Analisar público",priority:"Baixa",assigneeId:actorId},
    {...task,title:"Validar anúncio",priority:"Urgente",assigneeId:participant.id},
    {...task,title:"Verificar audiência"},
  ]})).status()).toBe(201);
  const path="/operacoes/esteiras?esteira="+pipelineId;
  const button=(name:string,p=page)=>p.getByRole("button",{name,exact:true});
  const save=async(action:()=>Promise<void>)=>{
    const response=page.waitForResponse(r=>r.request().method()==="PATCH"&&r.url().endsWith(api+"pipelines"));
    await action();
    expect((await response).status()).toBe(200);
    await expect(button("Configurações da visualização")).toBeEnabled();
  };
  const escape=()=>page.keyboard.press("Escape");
  const tasks=page.getByRole("table",{name:"Itens da esteira"}).locator("tbody tr td:first-child button");
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  try{
    await page.setViewportSize({width:1440,height:960});
    await page.goto(path);
    await button("Ordenar tarefas").click();
    await page.getByRole("combobox",{name:"Ordenar por"}).click();
    await save(()=>page.getByRole("option",{name:"Prioridade",exact:true}).click());
    await expect(tasks).toHaveText(["Validar anúncio","Analisar público","Verificar audiência"]);
    await save(()=>button("Decrescente. Mudar para crescente").click());
    await expect(tasks).toHaveText(["Analisar público","Validar anúncio","Verificar audiência"]);
    await escape();
    await button("Filtrar e agrupar").click();
    await save(()=>button(memberName!).click());
    await expect(tasks).toHaveText(["Validar anúncio"]);
    await save(()=>button("Limpar filtros").click());
    await expect(tasks).toHaveText(["Analisar público","Validar anúncio","Verificar audiência"]);
    await save(()=>page.getByRole("button",{name:"Status",exact:true}).click());
    await page.screenshot({path:info.outputPath("filtro-claro.png"),animations:"disabled"});
    await escape();
    const group=page.getByRole("button",{name:/^Pendente\s*3$/});
    await save(()=>group.click());
    await expect(group).toHaveAttribute("aria-expanded","false");
    await page.reload();
    await expect(group).toHaveAttribute("aria-expanded","false");
    await button("Nova visualização").click();
    await page.getByLabel("Nome da visualização").fill("Entregas");
    await save(()=>button("Criar visualização").click());
    await expect(page.getByRole("region",{name:"Kanban por etapa"})).toBeVisible();
    await page.emulateMedia({colorScheme:"dark"});
    await button("Configurações da visualização").click();
    await save(()=>button("Lista").click());
    await save(()=>button("Prioridade").click());
    await page.screenshot({path:info.outputPath("config-escuro.png"),animations:"disabled"});
    await escape();
    await expect(tasks).toHaveCount(3);
    await expect(button("Ordenar por Prioridade")).toHaveCount(0);
    await page.getByRole("tab",{name:"Todas"}).click();
    await expect(group).toHaveAttribute("aria-expanded","false");
    await expect(button("Ordenar por Prioridade")).toBeVisible();
    await page.getByRole("tab",{name:"Arquivadas"}).click();
    await button("Configurações da visualização").click();
    await expect(button("Kanban")).toHaveCount(0);
    await save(()=>button("Oferta").click());
    await escape();
    await page.reload();
    await page.getByRole("tab",{name:"Arquivadas"}).click();
    await button("Configurações da visualização").click();
    await expect(button("Oferta")).toHaveAttribute("aria-pressed","false");
    await escape();
    await page.getByRole("tab",{name:"Todas"}).click();
    await expect(group).toHaveAttribute("aria-expanded","false");
    await expect(button("Ordenar por Oferta")).toBeVisible();
    await other.goto(path);
    await expect(button("Ordenar por Prioridade",other)).toBeVisible();
    await expect(button("Validar anúncio",other)).toBeVisible();
    await expect(other.getByRole("tab",{name:"Entregas"})).toHaveCount(0);
    await expect(other.getByRole("button",{name:/^Pendente\s*3$/})).toHaveCount(0);
  } finally {await other.close();}
});

test("cabeçalho da esteira compartilha somente alterações do dono e exige acesso para ler a capa",async({page,browser,baseURL},info)=>{
  test.setTimeout(110000);
  page.setDefaultNavigationTimeout(45000);
  const api="/api/operations/pipelines";
  const {people}=await (await page.request.get(api)).json();
  const person=people.find((p:{name:string})=>p.name===memberName);
  const config={title:"Produção editorial",participants:{[person.id]:"member"},
    stages:[{id:crypto.randomUUID(),title:"Pendente"}]};
  const create=await page.request.post(api,{data:{action:"create",...config}});
  expect(create.status()).toBe(201);
  const {id}=await create.json();
  const path="/operacoes/esteiras?esteira="+id;
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark",viewport:{width:1440,height:900}});
  const get=async(p:Page,target=id)=>(await (await p.request.get(api+"?id="+target)).json()).pipelines[0];
  const patch=async(p:Page,data:object,status=200)=>{
    const response=await p.request.patch(api,{data:{id,...data}});
    expect(response.status()).toBe(status);
    return response;
  };
  const ownerEdit=(version:number,change:object)=>({action:"appearance",version,change});
  const button=(name:string,p=page)=>p.getByRole("button",{name,exact:true});
  const cover=(p=page)=>p.locator("header[data-cover]");
  const saved=async(action:()=>Promise<void>)=>{
    const response=page.waitForResponse(r=>r.url().endsWith(api)&&r.request().method()==="PATCH");
    await action();
    expect((await response).status()).toBe(200);
    await expect(button("Nova")).toBeEnabled();
  };
  try {
    await patch(page,{action:"preferences",preferences:{cover:"red",description:"Anotação privada",sort:"title"}});
    await patch(other,{action:"preferences",preferences:{cover:"gray",sort:"deadline"}});
    await patch(other,ownerEdit(0,{description:"Alteração negada"}),403);
    await patch(page,ownerEdit(0,{background:"data:image/png;base64,abcd"}),400);
    await patch(page,ownerEdit(0,{background:"blue",description:"Dois campos"}),400);
    await patch(page,ownerEdit(0,{description:"A".repeat(281)}),400);
    await page.setViewportSize({width:1440,height:900});
    await page.emulateMedia({colorScheme:"light"});
    await page.goto(path);
    await expect(cover()).toHaveAttribute("data-cover","red");
    await expect(page.getByLabel("Descrição da esteira")).toHaveValue("Anotação privada");
    await expect(button("Compartilhar descrição com a equipe")).toBeVisible();
    await other.goto(path);
    await expect(cover(other)).toHaveAttribute("data-cover","gray");
    await expect(other.getByText("Anotação privada")).toHaveCount(0);
    await expect(button("Trocar capa",other)).toHaveCount(0);
    await expect(other.getByLabel("Descrição da esteira")).toHaveCount(0);
    await page.getByLabel("Descrição da esteira").fill("Calendário de produção");
    await saved(()=>page.getByLabel("Descrição da esteira").press("Enter"));
    expect((await get(other)).appearance).toEqual({version:1,description:"Calendário de produção"});
    await patch(page,ownerEdit(0,{background:"orange"}),409);
    await other.reload();
    await expect(other.getByText("Calendário de produção",{exact:true})).toBeVisible();
    await expect(cover(other)).toHaveAttribute("data-cover","gray");
    await saved(()=>button("Compartilhar capa com a equipe").click());
    await other.reload();
    await expect(cover(other)).toHaveAttribute("data-cover","red");
    await other.screenshot({path:info.outputPath("capa-escuro.png"),animations:"disabled"});
    const image=await page.screenshot({clip:{x:360,y:70,width:440,height:170},animations:"disabled"});
    await button("Trocar capa").click();
    await saved(()=>page.locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]').setInputFiles({
      name:"capa.png",mimeType:"image/png",buffer:image,
    }));
    await expect(cover()).toHaveAttribute("data-cover","image");
    const url=api+"?cover="+id+"&version=3";
    const imageResponse=other.waitForResponse(response=>response.url().endsWith(url));
    await other.reload();
    const downloaded=await imageResponse;
    expect(downloaded.status()).toBe(200);
    expect(downloaded.headers()["content-type"]).toBe("image/jpeg");
    expect(downloaded.headers()["cache-control"]).toContain("no-store");
    expect((await downloaded.body()).subarray(0,3)).toEqual(Buffer.from([255,216,255]));
    const board=await get(other);
    expect(board.appearance).toEqual({version:3,description:"Calendário de produção",background:"image"});
    expect(board.version).toBe(1);
    expect(board.preferences.sort).toBe("deadline");
    expect(JSON.stringify(board)).not.toContain("data:image");
    expect((await other.request.get(url+"&version=1")).status()).toBe(400);
    expect((await other.request.get(url+"&include=items")).status()).toBe(400);
    const copy=await (await patch(page,{action:"duplicate",version:1})).json();
    expect((await get(other,copy.id)).appearance).toEqual({...board.appearance,version:1});
    const copyUrl=api+"?cover="+copy.id+"&version=1";
    expect((await other.request.get(copyUrl)).status()).toBe(200);
    await button("Trocar capa").click();
    await saved(()=>button("Sem capa").click());
    await expect(cover()).toHaveAttribute("data-cover","none");
    expect((await other.request.get(url)).status()).toBe(409);
    expect((await other.request.get(copyUrl)).status()).toBe(200);
    await patch(page,{action:"update",...config,id:copy.id,title:"Cópia independente",version:1,participants:{}});
    expect((await other.request.get(copyUrl)).status()).toBe(403);
    await page.reload();
    await expect(cover()).toHaveAttribute("data-cover","none");
    await expect(page.getByLabel("Descrição da esteira")).toHaveValue("Calendário de produção");
    await page.screenshot({path:info.outputPath("capa-claro.png"),animations:"disabled"});
  } finally {await other.close();}
});

test("painel Status organiza a aba sem alterar a ordem compartilhada e restaura pelo dono", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(95000);
  const api="/api/operations/pipelines";
  const {people}=await (await page.request.get(api)).json();
  const memberId=people.find((p:{name:string})=>p.name===memberName).id;
  const stages=[{id:crypto.randomUUID(),title:"A fazer"},{id:crypto.randomUUID(),title:"Conferência"},
    {id:crypto.randomUUID(),title:"Concluída",completed:true}];
  const {id}=await (await page.request.post(api,{data:{action:"create",title:"Painel "+Date.now(),stages,participants:{[memberId]:"member"}}})).json();
  const url="/operacoes/esteiras?esteira="+id;
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  const button=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
  const headings=(p:Page)=>p.getByRole("region",{name:"Kanban por etapa"}).getByRole("heading");
  const open=async(p:Page,count=3)=>{
    await button(p,"Configurações da visualização").click();
    await button(p,"Status "+count).click();
    await expect(p.getByRole("switch",{name:"Colorir colunas"})).toBeVisible();
  };
  const current=async(p:Page)=>(await (await p.request.get(api+"?id="+id)).json()).pipelines[0];
  try {
    for(const p of [page,other]){
      expect((await p.request.patch(api,{data:{action:"preferences",id,preferences:{tabs:[
        {id:"todas",name:"Todas",layout:"kanban"},{id:crypto.randomUUID(),name:"Pessoal",layout:"kanban"}]}}})).ok()).toBe(true);
      await p.goto(url);
    }
    await open(other);
    await other.getByRole("switch",{name:"Colorir colunas"}).click();
    await expect(other.getByRole("switch",{name:"Colorir colunas"})).toBeChecked();
    await button(other,"Conferência").click();
    await button(other,"Laranja").click();
    await expect(button(other,"Laranja")).toHaveAttribute("aria-pressed","true");
    await other.screenshot({path:info.outputPath("status-escuro.png"),animations:"disabled"});
    await button(other,"Conferência").click();
    await button(other,"Reordenar status Conferência").press("ArrowUp");
    await expect(headings(other)).toContainText(["Conferência","A fazer","Concluída"]);
    await button(other,"Ocultar Conferência").click();
    await expect(button(other,"Expandir Conferência")).toBeVisible();
    await button(other,"Status").click();
    await expect(button(other,"Status 3")).toBeVisible();
    await other.reload();
    await expect(button(other,"Expandir Conferência")).toBeVisible();
    await open(other);
    await button(other,"Mostrar Conferência").click();
    await expect(headings(other)).toContainText(["Conferência","A fazer","Concluída"]);
    await button(other,"Reordenar status Conferência").hover();
    const target=await button(other,"Reordenar status Concluída").boundingBox();
    if (!target) throw new Error("Alça de destino ausente");
    await other.mouse.down();
    await other.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:14});
    await other.mouse.up();
    await expect(headings(other)).toContainText(["A fazer","Concluída","Conferência"]);
    await other.keyboard.press("Escape");
    await other.getByRole("tab",{name:"Pessoal"}).click();
    await expect(headings(other)).toContainText(["A fazer","Conferência","Concluída"]);
    const saved=await current(other);
    expect(saved.preferences.tabs[0].filters).toMatchObject({colorColumns:true,stageColors:{[stages[1].id]:"orange"},
      stageOrder:[stages[0].id,stages[2].id,stages[1].id]});
    expect(saved.stages.map((s:{id:string})=>s.id)).toEqual(stages.map(s=>s.id));
    await expect(headings(page)).toContainText(["A fazer","Conferência","Concluída"]);
    expect((await page.request.patch(api,{data:{action:"removeStage",id,version:saved.version,stageId:stages[1].id}})).ok()).toBe(true);
    for(const p of [other,page]){await p.reload();await open(p,2);}
    await expect(button(other,"Restaurar Conferência")).toHaveCount(0);
    await page.screenshot({path:info.outputPath("status-claro.png"),animations:"disabled"});
    await button(page,"Restaurar Conferência").click();
    await expect(headings(page)).toContainText(["A fazer","Conferência","Concluída"]);
    expect((await current(page)).stages[1].id).toBe(stages[1].id);
  } finally {await other.close();}
});

test("evolução compara fontes reais, retoma os meses e separa volume de produtividade",async({page,browser,baseURL},info)=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1440,height:970});
  const api="/api/operations/evolution";
  const other=await browser.newPage({baseURL,storageState:member});
  try {
    expect((await other.request.get(api)).status()).toBe(403);
    await other.goto("/evolucao");
    await expect(other).toHaveURL(/\/inicio/);
  } finally { await other.close(); }
  const initialEvolution = await page.request.get(api);
  const headers = { "X-Evolution-Scope": initialEvolution.headers()["x-evolution-scope"] };
  let {revision}=await initialEvolution.json();
  for (const [month,volume,hours] of [["2024-10",40,100],["2024-11",50,150]] as const) {
    for (const [metric,value] of [["Volume",volume],["Esforço",hours],["No prazo",80],["Projeção de economia",900]] as const) {
      const response=await page.request.post(api,{headers,data:{revision,command:{
        action:"reference",process:"Vídeo",month,metric,value,sample:volume,source:"Planilha de edição",
        grade:"A · Medido",limit:"Somente edições finalizadas",
      }}});
      expect(response.status()).toBe(200);
      revision=(await response.json()).revision;
    }
  }
  await page.goto("/evolucao");
  const pick=async(name:string,option:string)=>{
    await page.getByRole("combobox",{name,exact:true}).click();
    await page.getByRole("option",{name:option,exact:true}).click();
  };
  await pick("Processo","Vídeo");
  await pick("Ano de referência","2024");
  await pick("Mês de referência","Outubro");
  await pick("Ano de comparação","2024");
  await pick("Mês de comparação","Novembro");
  await page.getByRole("tab",{name:"Linha de base"}).click();
  await page.getByRole("tab",{name:"Resultados"}).click();
  await page.reload();
  await expect(page.getByLabel("Mês de comparação")).toContainText("Novembro");
  await expect(page.getByLabel("Ano de comparação")).toContainText("2024");
  await expect(page.getByRole("combobox",{name:"Processo"})).toContainText("Vídeo");
  const volume=page.getByRole("row").filter({has:page.getByRole("cell",{name:"Volume",exact:true})});
  await expect(volume).toContainText("+25%");
  await expect(volume).toContainText("Planilha de edição");
  await expect(page.getByRole("row").filter({hasText:"Produtividade"})).toContainText("-16,67%");
  await expect(page.getByText("32 de 40 peças")).toBeVisible();
  await expect(page.getByText("40 de 50 peças")).toBeVisible();
  await expect(page.getByText(/O volume cresceu e a produção por hora caiu/)).toBeVisible();
  await expect(page.getByText("Projeção de economia")).toHaveCount(0);
  await expect(page.getByText(/Sem coleta encerrada/)).toBeVisible();
  await expect(page.getByRole("link",{name:"Abrir Biblioteca"})).toHaveAttribute("href","/ativos-de-gestao");
  const maturity = page.getByText(/Sem coleta encerrada/);
  const previousMaturity = await maturity.textContent();
  const previousVolume = await volume.textContent();
  await page.getByRole("button",{name:"Simular publicação do guia",exact:true}).click();
  await expect(page.getByRole("button",{name:"Simulação registrada",exact:true})).toBeDisabled();
  await expect(page.getByText(/Simulação registrada em/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button",{name:"Simulação registrada",exact:true})).toBeDisabled();
  expect(await maturity.textContent()).toBe(previousMaturity);
  expect(await volume.textContent()).toBe(previousVolume);
  const summary = page.locator("section").filter({has:page.getByRole("heading",{name:"Resumo mensal · 11/2024"})}).last();
  await expect(summary.getByText("O que mudou",{exact:true})).toBeVisible();
  await expect(summary).toContainText("Volume +25% · Produtividade -16,67%");
  await expect(summary).toContainText("Nenhuma intervenção aprovada no mês.");
  await expect(summary).toContainText("A coincidência entre datas não demonstra causa.");
  await summary.getByRole("button",{name:"Ler como gestor"}).click();
  await expect(summary).toContainText("Planilha de edição");
  await expect(summary).toContainText("Esforço · 150 h trabalhadas");
  await summary.getByRole("button",{name:"Fechar leitura"}).click();
  for(const colorScheme of ["light","dark"] as const){
    await page.emulateMedia({colorScheme});
    await page.screenshot({path:info.outputPath("resultados-"+colorScheme+".png"),animations:"disabled",fullPage:true});
  }
  await pick("Comparabilidade","Dados ausentes");
  await expect(page.getByRole("row").filter({hasText:"Produtividade"})).toContainText("Dados ausentes");
  await expect(volume).toContainText("+25%");
  await pick("Comparabilidade","Base zero");
  await expect(page.getByText(/Simulação com retrabalho inicial/)).toBeVisible();
  await expect(page.getByRole("row").filter({hasText:"Produtividade"})).toContainText("-16,67%");
  await pick("Comparabilidade","Mudança de equipe");
  await expect(volume).toContainText("Mudança de equipe");
  await expect(page.getByText(/O volume cresceu/)).toHaveCount(0);
  await pick("Comparabilidade","Outro instrumento");
  await expect(volume).toContainText("+25%");
  await pick("Mês de comparação","Setembro");
  await expect(page.getByText("Selecione um mês posterior à referência.")).toBeVisible();
});

test("resumo gerencial conserva a versão, suspende leitura e protege perguntas", async ({page},info)=>{
  test.setTimeout(90000);
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(45000);
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({colorScheme:"light"});
  const panel=page.getByRole("region",{name:"Resumo gerencial"});
  const button=(name:string)=>panel.getByRole("button",{name,exact:true});
  const pick=async(name:string,v:string)=>{
    await panel.getByRole("combobox",{name,exact:true}).click();
    await page.getByRole("option",{name:v,exact:true}).click();
  };
  async function selectDay() {
    await pick("Intervalo","Dia");
    await pick("Ano de resumo","2026");
    await pick("Mês de resumo","Dezembro");
    await pick("Dia do resumo","23");
    await pick("Fuso","UTC");
    await expect(panel.getByText(/2 bloqueios/)).toBeVisible();
  }
  await page.goto("/evolucao?secao=resumos");
  await pick("Ano de resumo","2026");
  await pick("Mês de resumo","Novembro");
  await expect(panel.getByText(/Sem registros no período/)).toBeVisible();
  await selectDay();
  await button("Agendar resumo").click();
  await expect(panel.getByText(/Versão de .*Na fila/)).toBeVisible();
  await button("Revogar acesso").click();
  await expect(button("Simular entrega")).toHaveCount(0);
  await page.reload();
  await pick("Ano de resumo","2026");
  await pick("Mês de resumo","Novembro");
  await button("Restaurar acesso").click();
  await expect(button("Agendar resumo")).toBeVisible();
  await selectDay();
  await page.screenshot({path:info.outputPath("resumo-claro.png"),animations:"disabled"});
  await button("Simular entrega").click();
  await button("Tentar novamente").click();
  await expect(panel.getByText(/Nenhuma cópia enviada/)).toBeVisible();
  await button("Ler como gestor").click();
  await panel.getByPlaceholder("Quais foram os bloqueios?").fill("bloqueios");
  await button("Perguntar").click();
  await expect(panel.getByRole("status")).toContainText("Revisão semanal");
  await page.emulateMedia({colorScheme:"dark"});
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({path:info.outputPath("resumo-escuro.png"),animations:"disabled"});
  await panel.getByPlaceholder("Quais foram os bloqueios?").fill("salário");
  await button("Perguntar").click();
  await expect(panel.getByRole("status")).toContainText("Sem evidência autorizada");
  await button("Revogar acesso").click();
  await expect(button("Perguntar")).toHaveCount(0);
  await button("Restaurar acesso").click();
  await expect(button("Perguntar")).toBeVisible();
  await button("Revogar acesso").click();
  await expect(button("Restaurar acesso")).toBeVisible();
  await page.getByRole("tab",{name:"Resultados"}).click();
  await expect(page.getByText("Acesso do gestor revogado em Resumos.")).toBeVisible();
  await expect(page.getByText("O que mudou",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Ler como gestor"})).toHaveCount(0);
  await page.getByRole("tab",{name:"Resumos"}).click();
  await expect(page.getByRole("heading",{name:"Fatos de produção"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Declarações confirmadas"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Hipóteses e recomendações"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Salvar frequência"})).toBeEnabled();
  await button("Restaurar acesso").click();
  await expect(button("Revogar acesso")).toBeVisible();
  await page.getByRole("tab",{name:"Resultados"}).click();
  await page.getByRole("button",{name:"Ler como gestor"}).click();
  await expect(page.getByRole("button",{name:"Fechar leitura"})).toBeVisible();
});

test("Biblioteca altera o lote e publica a revisão no Playbook", { tag: "@biblioteca" }, async ({ page, browser, baseURL }, info) => {
  test.setTimeout(150000);
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(45000);
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/ativos-de-gestao");
  const table = page.getByRole("table",{name:"Ativos de gestão"});
  const row = table.getByRole("row").filter({hasText:"Conferir roteiro"});
  const box = row.getByRole("checkbox");
  const all = table.getByRole("checkbox",{name:"Selecionar todos os resultados"});
  const bar = page.getByRole("region",{name:"Alterar ativos selecionados"});
  const header = table.getByRole("columnheader",{name:/Ativo/}).first();
  await row.getByRole("link").hover();
  await expect(box).toHaveCSS("opacity","0");
  const before = await row.boundingBox();
  await box.hover();
  await expect(box).toHaveCSS("opacity","1");
  expect((await box.boundingBox())!.x).toBeLessThan(before!.x);
  await box.click();
  await expect(all).toHaveJSProperty("indeterminate",true);
  await expect(bar).toBeVisible();
  expect(await row.boundingBox()).toEqual(before);
  const rect = await header.boundingBox();
  const panel = await bar.boundingBox();
  expect(panel!.y >= rect!.y+rect!.height || panel!.y+panel!.height <= rect!.y).toBe(true);
  await page.screenshot({path:info.outputPath("ativos-light.png"),animations:"disabled"});
  await page.getByRole("searchbox",{name:"Buscar ativos"}).fill("conferir");
  await expect(bar).toHaveCount(0);
  await all.focus();
  await page.keyboard.press("Space");
  await expect(bar).toContainText("2 selecionados");
  await page.emulateMedia({colorScheme:"dark"});
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({path:info.outputPath("ativos-dark.png"),animations:"disabled"});
  await bar.getByRole("combobox",{name:"Novo tipo"}).click();
  await page.getByRole("option",{name:"Playbook",exact:true}).click();
  const apply = bar.getByRole("button",{name:"Aplicar alterações"});
  await page.route("**/api/management-assets/bulk", route => route.fulfill({status:409,json:{message:"Revise o lote."}}),{times:1});
  await apply.click();
  await expect(bar.getByRole("alert")).toHaveText("Revise o lote.");
  await apply.click();
  await expect(page.getByText("2 ativos atualizados.")).toBeVisible();
  await page.goto("/ativos-de-gestao/playbooks");
  const link = page.getByRole("link",{name:"Abrir Playbook Conferir roteiro"});
  const readerUrl = await link.getAttribute("href");
  if (!readerUrl) throw new Error("Documento sem destino");
  await link.click();
  await page.waitForURL(new URL(readerUrl, page.url()).href, { timeout: 45000 });
  const edit = page.getByRole("button",{name:"Editar ativo"});
  await expect(edit).toBeEnabled();
  const article = page.getByRole("article");
  await expect(article.getByRole("heading", { level: 1 })).toHaveText("Conferir roteiro");
  const concurrent = await page.context().newPage();
  await concurrent.goto(page.url());
  await concurrent.getByRole("button",{name:"Editar ativo"}).click();
  const draft = concurrent.getByLabel("Título",{exact:true});
  await draft.fill("Minha revisão concorrente");
  await edit.click();
  const title = article.getByLabel("Título",{exact:true});
  await expect(title).toHaveValue("Conferir roteiro");
  await title.fill("Conferir versão final");
  await page.getByRole("button",{name:"Cancelar",exact:true}).click();
  await page.getByRole("button",{name:"Continuar editando"}).click();
  await expect(title).toHaveValue("Conferir versão final");
  const editor = page.locator('[contenteditable="true"].tiptap');
  await editor.fill("Confirmar o roteiro antes da edição.");
  await page.getByRole("button",{name:"Salvar atualização"}).click();
  await expect(article.getByRole("status")).toContainText("Ativo atualizado", {timeout:45000});
  await expect(edit).toBeEnabled();
  await expect(page.getByRole("heading",{name:"Conferir versão final"})).toBeVisible();
  const refresh = concurrent.waitForResponse(res => res.url().startsWith(concurrent.url()) && res.request().headers().rsc === "1");
  await concurrent.bringToFront();
  await concurrent.evaluate(() => window.dispatchEvent(new Event("focus")));
  await refresh;
  await expect(concurrent.getByText("Conferir versão final",{exact:true})).toBeVisible();
  await expect(draft).toHaveValue("Minha revisão concorrente");
  const conflict = concurrent.waitForResponse(res => res.request().method()==="PATCH" && res.url().includes("/api/management-assets/"));
  await concurrent.getByRole("button",{name:"Salvar atualização"}).click();
  expect((await conflict).status()).toBe(409);
  await expect(concurrent.getByText(/O ativo foi atualizado/)).toBeVisible();
  await expect(draft).toHaveValue("Minha revisão concorrente");
  await concurrent.close();
  await page.reload();
  await expect(page.getByRole("article").getByText("Confirmar o roteiro antes da edição.",{exact:true})).toBeVisible();
  const restricted = await browser.newPage({ baseURL, storageState: member });
  try {
    await restricted.goto(page.url());
    await expect(restricted.getByRole("heading",{name:"Conferir versão final"})).toBeVisible();
    await expect(restricted.getByRole("button",{name:"Editar ativo"})).toHaveCount(0);
    await expect(restricted.getByRole("button",{name:"Inserir bloco abaixo"})).toHaveCount(0);
    await expect(restricted.locator("a[download]").filter({hasText:"Baixar MD"})).toBeVisible();
    const id = page.url().split("/").pop();
    const download = await restricted.request.get("/ativos-de-gestao/download/playbook/"+id);
    expect(download.status()).toBe(200);
    expect(download.headers()["content-disposition"]).toContain("conferir-versao-final.md");
    expect(await download.text()).toContain("Confirmar o roteiro antes da edição\\.");
    expect((await restricted.request.get("/ativos-de-gestao/download/sop/"+id)).status()).toBe(404);
    await restricted.goto("/ativos-de-gestao");
    await expect(restricted.getByRole("link",{name:"Abrir Playbook Conferir versão final"})).toBeVisible();
    await expect(restricted.getByRole("checkbox")).toHaveCount(0);
    for (const path of ["bulk",id]) {
      expect((await restricted.request.patch("/api/management-assets/"+path,{data:{}})).status()).toBe(403);
    }
  } finally { await restricted.close(); }
});

test("Playbook preserva edição ao abrir outra aba pelo mesmo endereço", { tag: "@biblioteca" }, async ({page}) => {
  test.setTimeout(60000);
  await page.goto("/ativos-de-gestao");
  const link = page.getByRole("link",{name:/Abrir (SOP|Playbook) Conferir edição/});
  const readerUrl = await link.getAttribute("href");
  if (!readerUrl) throw new Error("Documento sem destino");
  await link.click();
  await page.waitForURL(new URL(readerUrl, page.url()).href, { timeout: 45000 });
  const edit = page.getByRole("button",{name:"Editar ativo"});
  await edit.click();
  const title = page.getByLabel("Título",{exact:true});
  await title.fill("Alteração ainda não publicada");
  const other = await page.context().newPage();
  try {
    await other.goto(page.url());
    await expect(other.getByRole("heading",{name:"Conferir edição"})).toBeVisible();
    await page.bringToFront();
    await expect(title).toHaveValue("Alteração ainda não publicada");
    await page.getByRole("button",{name:"Cancelar",exact:true}).click();
    await page.getByRole("button",{name:"Descartar alterações",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Conferir edição"})).toBeVisible();
  } finally { await other.close(); }
});

test("Categorias transferem arquivos privados e preservam a pasta compartilhada", { tag: "@biblioteca" }, async ({page,browser,baseURL},info) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  const root = "/ativos-de-gestao";
  const api = "/api/settings/asset-categories";
  const button = (name:string) => page.getByRole("button",{name,exact:true});
  const tab = (name:string) => page.getByRole("tab",{name,exact:true});
  const menu = async (folder:string, action:string) => {
    await button("Opções de "+folder).click();
    await page.getByRole("menuitem",{name:action}).click();
  };
  await page.goto(root);
  await button("Adicionar categoria").click();
  await page.getByPlaceholder("Nome da categoria",{exact:true}).fill("Apoio");
  await button("Adicionar").click();
  await expect(tab("Apoio")).toHaveAttribute("aria-selected","true");
  const href = page.url();
  await menu("Apoio","Renomear categoria");
  await page.getByLabel("Nome da categoria",{exact:true}).fill("Documentação interna");
  await button("Salvar nome").click();
  await expect(tab("Documentação interna")).toHaveAttribute("aria-selected","true");
  expect(page.url()).toBe(href);
  await tab("Cultura").click();
  const folder = (view: Page, name: string) => view.getByRole("tabpanel",{name,exact:true});
  await expect(folder(page,"Cultura").getByText("guia.pdf")).toBeVisible();
  await page.route("**/api/settings/asset-categories?key=cultura",route=>route.fulfill({status:409,json:{message:"Falha ao consultar a pasta."}}),{times:1});
  await menu("Cultura","Excluir categoria");
  await expect(page.getByText("Falha ao consultar a pasta.")).toBeVisible();
  await expect(page.getByText("Verificando documentos…")).toHaveCount(0);
  await expect(button("Excluir categoria")).toBeDisabled();
  await button("Tentar novamente").click();
  await expect(page.getByText(/Esta categoria contém 2 documentos/)).toBeVisible();
  await expect(button("Transferir e excluir")).toBeDisabled();
  expect((await page.request.delete(api,{data:{key:"cultura"}})).status()).toBe(409);
  await page.getByRole("combobox",{name:"Categoria de destino"}).click();
  await page.getByRole("option",{name:"Documentação interna"}).click();
  for (const colorScheme of ["light","dark"] as const) {
    await page.emulateMedia({colorScheme});
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    await page.screenshot({path:info.outputPath("transferencia-"+colorScheme+".png"),animations:"disabled"});
  }
  const response = page.waitForResponse(r=>r.url().endsWith(api) && r.request().method()==="DELETE");
  await button("Transferir e excluir").click();
  expect(await (await response).json()).toMatchObject({movedCount:2});
  await expect(page).toHaveURL(href);
  await page.reload();
  await expect(tab("Cultura")).toHaveCount(0);
  await expect(folder(page,"Documentação interna").getByText("pauta.docx")).toBeVisible();
  const viewer = await browser.newPage({baseURL,storageState:member});
  try {
    await viewer.goto(href);
    await expect(folder(viewer,"Documentação interna").getByText("guia.pdf")).toBeVisible();
    await expect(folder(viewer,"Documentação interna").getByText("pauta.docx")).toBeVisible();
    await expect(viewer.getByRole("button",{name:"Adicionar categoria"})).toHaveCount(0);
    expect((await viewer.request.get(api+"?key=cultura")).status()).toBe(403);
    expect((await viewer.request.delete(api,{data:{key:"cultura"}})).status()).toBe(403);
  } finally { await viewer.close(); }
});


test("subtarefas manuais preservam o nome mesmo com nomenclatura ativa, datas e seleção", async ({ page }, info) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(15000);
  const api="/api/operations/";
  const workspace=await (await page.request.get(api+"pipelines")).json();
  const field=(field:string)=>({kind:"field",field,format:"original",width:2});
  const creative={target:"creative",active:true,blocks:[field("offerCode"),{kind:"literal",text:"AD"},field("ad"),{kind:"literal",text:"H"},field("hook")]};
  const mother={target:"mother",active:true,blocks:[{kind:"literal",text:"Mãe "},field("custom")]};
  const naming=workspace.naming;
  const applied=await page.request.put(api+"names",{data:{version:naming.version,rules:{creative,mother}}});
  expect(applied.status()).toBe(200);
  let {version}=await applied.json();
  try {
    const post=async (path:string,data:unknown)=>{
      const response=await page.request.post(api+path,{data});
      expect(response.status()).toBe(201);
      return response.json();
    };
    const memberId=workspace.people.find((person:{name:string})=>person.name===memberName).id;
    const stageId=crypto.randomUUID();
    const {id:pipelineId}=await post("pipelines",{action:"create",title:"Peças "+Date.now(),
      participants:{[memberId]:"member"},stages:[{id:stageId,title:"A fazer"},{id:crypto.randomUUID(),title:"Concluída",completed:true}]});
    const base={action:"create",pipelineId,stageId};
    const [{id:offerId}]=await post("items",[{...base,kind:"offer",productId:null,title:"Maré",code:"MAR"}]);
    const [{id:parentId}]=await post("items",[{...base,kind:"task",taskType:"creative_batch",offerId,
      title:"Lote de revisão",assigneeId:workspace.actorId}]);
    const button=(name:string)=>page.getByRole("button",{name,exact:true});
    const choose=async(name:string,label:string)=>{
      await page.getByRole("combobox",{name,exact:true}).click();
      await page.getByRole("option",{name:label,exact:true}).click();
    };
    await page.setViewportSize({width:1440,height:960});
    await page.goto("/operacoes/esteiras?esteira="+pipelineId);
    await button("Lote de revisão").click();
    await button("Adicionar subtarefa").click();
    const section=page.getByRole("region",{name:"Subtarefas",exact:true});
    const table=section.getByRole("table",{name:"Subtarefas"});
    const creativeToggle=section.getByLabel("Subtarefa de criativo");
    const ad=section.getByLabel("Número do anúncio");
    const hook=section.getByLabel("Número do hook");
    const input=section.getByLabel("Nome da subtarefa");
    const create=button("Criar subtarefa");
    await expect(creativeToggle).toHaveCount(0);
    await expect(ad).toHaveCount(0);
    await expect(hook).toHaveCount(0);
    await expect(input).toBeFocused();
    await expect(create).toBeDisabled();
    await input.fill("Abertura livre");
    await choose("Responsável da subtarefa",memberName!);
    await choose("Prioridade da subtarefa","Alta");
    await table.getByRole("button",{name:"Definir datas"}).click();
    const grid=page.getByRole("grid");
    await grid.getByRole("button",{name:/ 12 de /}).click();
    await grid.getByRole("button",{name:/ 14 de /}).click();
    await page.keyboard.press("Escape");
    await expect(table.getByRole("button",{name:/^Datas:/})).toBeVisible();
    await page.screenshot({path:info.outputPath("subtarefa-claro.png")});
    await page.route("**/api/operations/items", route => route.fulfill({
      status:409,json:{message:"A combinação foi reservada em outra sessão."},
    }),{times:1});
    await input.press("Enter");
    await expect(section.getByRole("alert")).toContainText("preenchimento foi mantido");
    await expect(input).toHaveValue("Abertura livre");
    await expect(section.getByRole("combobox",{name:"Prioridade da subtarefa"})).toContainText("Alta");
    await input.press("Enter");
    await expect(button("Abertura livre")).toBeVisible();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("");
    await expect(section.getByRole("combobox",{name:"Prioridade da subtarefa"})).toContainText("Normal");
    await input.fill("Segunda variação");
    await create.click();
    await expect(button("Segunda variação")).toBeVisible();
    await input.fill("Aprovar texto");
    await input.press("Enter");
    await expect(button("Aprovar texto")).toBeVisible();
    await expect(input).toBeFocused();
    await input.fill("Descartar");
    await input.press("Escape");
    await button("Adicionar subtarefa").click();
    await expect(input).toHaveValue("");
    await button("Cancelar subtarefa").click();
    const read=async()=> (await page.request.get(api+"items?pipelineId="+pipelineId)).json();
    const children=(await read()).filter((row:{parentId:string})=>row.parentId===parentId);
    expect(children).toHaveLength(3);
    expect(children.find((row:{title:string})=>row.title==="Abertura livre")).toMatchObject({
      taskType:"creative",ad:null,hook:null,offerId,priority:"Alta",assigneeId:memberId,deadline:expect.stringMatching(/-14$/),
      schedule:{startOn:expect.stringMatching(/-12$/)},
    });
    expect(children.find((row:{title:string})=>row.title==="Segunda variação")).toMatchObject({
      taskType:"creative",ad:null,hook:null,priority:"Normal",assigneeId:workspace.actorId,deadline:null,schedule:null,
    });
    await page.reload();
    await button("Lote de revisão").click();
    await choose("Etapa de Abertura livre","Concluída");
    await expect(section.getByRole("combobox",{name:"Etapa de Abertura livre"})).toContainText("Concluída");
    await page.emulateMedia({colorScheme:"dark"});
    await page.screenshot({path:info.outputPath("subtarefa-escuro.png")});
    const select=table.getByRole("checkbox",{name:"Selecionar Segunda variação",exact:true});
    await select.check();
    await button("Arquivar selecionadas").click();
    await button("Arquivadas (1)").click();
    await expect(button("Adicionar subtarefa")).toHaveCount(0);
    await select.check();
    await button("Restaurar selecionadas").click();
    await expect(button("Adicionar subtarefa")).toBeVisible();
    await expect(button("Segunda variação")).toBeVisible();

    const manual=await page.request.put(api+"names",{data:{version,rules:{mother}}});
    expect(manual.status()).toBe(200);
    version=(await manual.json()).version;
    await page.reload();
    await button("Lote de revisão").click();
    await button("Adicionar subtarefa").click();
    await expect(table.getByLabel("Nome da subtarefa")).toBeFocused();
    await expect(creativeToggle).toHaveCount(0);
    await expect(ad).toHaveCount(0);
    await expect(hook).toHaveCount(0);
    await input.fill("Variação do primeiro anúncio");
    await input.press("Enter");
    await expect(button("Variação do primeiro anúncio")).toBeVisible();
    await expect(input).toBeFocused();
    await input.press("Escape");
    const piece=(await read()).find((row:{title:string})=>row.title==="Variação do primeiro anúncio");
    expect(piece).toMatchObject({parentId,taskType:"creative",ad:null,hook:null});
  } finally {
    expect((await page.request.put(api+"names",{data:{version,rules:naming.rules}})).status()).toBe(200);
  }
});

test("tarefa mãe cria a oferta atomicamente e reutiliza etiquetas da mesma esteira",async({page, browser, baseURL},info)=>{
  test.setTimeout(120000);
  page.setDefaultTimeout(15000);
  const api="/api/operations/";
  const {naming,actorId,people}=await (await page.request.get(api+"pipelines")).json();
  const contributor=people.find((person:{name:string})=>person.name===memberName);
  const other=await browser.newPage({baseURL,storageState:member});
  const stageId=crypto.randomUUID(), channel=crypto.randomUUID(), market=crypto.randomUUID();
  const config={action:"create",title:"Campanhas "+Date.now(),participants:{},
    stages:[{id:stageId,title:"Entrada"}],properties:[
      {id:channel,type:"tags",title:"Canal",options:["Social","Busca"]},
      {id:market,type:"category",title:"País",options:["Brasil","Chile"]},
    ]};
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:config})).json();
  const field=(field:string)=>({kind:"field",field,format:"original",width:1});
  const mother={target:"mother",active:true,blocks:[field("offerCode"),{kind:"literal",text:" - "},field("custom")]};
  const applied=await page.request.put(api+"names",{data:{version:naming.version,rules:{mother}}});
  expect(applied.status()).toBe(200);
  const {version}=await applied.json();
  const base={action:"create",kind:"task",taskType:"mother",title:"Abertura",stageId,pipelineId,offerId:null,assigneeId:actorId};
  const newOffer={title:"Rota Serena",code:"ROT",productId:null};
  const items=async(id:string)=> (await (await page.request.get(api+"items?pipelineId="+id)).json()) as import("@/lib/contracts/mappers").WorkItem[];
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const choose=async(name:string,value:string)=>{
    await page.getByRole("combobox",{name,exact:true}).click();
    await page.getByRole("option",{name:value,exact:true}).click();
  };
  const start=async()=>{
    await button("Nova").click();
    await page.getByRole("form",{name:"Criar tarefa"}).getByRole("button",{name:"Mais opções"}).click();
    await choose("Tipo de tarefa","Tarefa mãe");
    await choose("Responsável",people.find((person:{id:string})=>person.id===actorId).name);
  };
  try {
    const post=(data:object)=>page.request.post(api+"items",{data:[data]});
    expect((await other.request.post(api+"items",{data:[{...base,newOffer,assigneeId:contributor.id}]})).status()).toBe(403);
    expect((await post({...base,newOffer,stageId:crypto.randomUUID()})).status()).toBe(409);
    expect(await items(pipelineId)).toHaveLength(0);
    const afterFailure=await (await page.request.get(api+"pipelines?include=items")).json();
    expect(afterFailure.rows.some((r:{title:string})=>r.title===newOffer.title)).toBe(false);
    await page.setViewportSize({width:1440,height:1000});
    await page.goto("/operacoes/esteiras?esteira="+pipelineId);
    await start();
    await choose("Oferta","Nova oferta");
    await page.getByLabel("Nome da nova oferta").fill(newOffer.title);
    await page.getByLabel("Sigla da oferta",{exact:true}).fill(newOffer.code);
    await page.getByLabel("Título",{exact:true}).fill("Abertura");
    await page.getByRole("checkbox",{name:"Social",exact:true}).check();
    await choose("País","Brasil");
    await expect(page.getByText("ROT - Abertura",{exact:true})).toBeVisible();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await page.screenshot({animations:"disabled",path:info.outputPath("mae-claro.png")});
    await button("Salvar").click();
    await expect(button("ROT - Abertura")).toBeEnabled();
    const [first]=await items(pipelineId);
    expect(first.offerId).toBeTruthy();
    const {pipelines}=await (await page.request.get(api+"pipelines")).json();
    const portfolio=pipelines.find((p:{title:string})=>p.title==="Ofertas");
    expect((await items(portfolio.id)).filter(row=>row.title===newOffer.title)).toEqual([expect.objectContaining({id:first.offerId})]);
    const repeated=await post({...base,title:"Segunda",newOffer:{...newOffer,title:"  rota  serena  ",code:"OUT"}});
    expect(repeated.status()).toBe(201);
    expect(await repeated.json()).toHaveLength(1);
    expect((await items(pipelineId)).find(row=>row.title==="ROT - Segunda")).toMatchObject({
      offerId:first.offerId,properties:{[channel]:["Social"],[market]:["Brasil"]},
    });
    await page.emulateMedia({colorScheme:"dark"});
    await page.reload();
    await start();
    await choose("Oferta",newOffer.title);
    const tag=page.getByRole("checkbox",{name:"Social",exact:true});
    await expect(tag).toBeChecked();
    await expect(page.getByRole("combobox",{name:"País",exact:true})).toContainText("Brasil");
    await choose("Tipo de tarefa","Leva de criativos");
    await expect(tag).not.toBeChecked();
    await choose("Tipo de tarefa","Tarefa mãe");
    await expect(tag).toBeChecked();
    await choose("Oferta","Nenhum vínculo");
    await expect(tag).not.toBeChecked();
    await choose("Oferta",newOffer.title);
    await tag.uncheck();
    await choose("País","Chile");
    await page.getByLabel("Título",{exact:true}).fill("Revisão");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await page.screenshot({animations:"disabled",path:info.outputPath("mae-escuro.png")});
    await button("Salvar").click();
    await expect(button("ROT - Revisão")).toBeEnabled();
    expect((await items(pipelineId)).find(row=>row.title==="ROT - Revisão")?.properties).toEqual({[market]:["Chile"]});
    expect((await items(pipelineId)).find(row=>row.id===first.id)?.properties).toEqual({[channel]:["Social"],[market]:["Brasil"]});
  } finally {
    await other.close();
    expect((await page.request.put(api+"names",{data:{version,rules:naming.rules}})).status()).toBe(200);
  }
});

test("acesso por esteira distingue líder, membro, remoção e outra empresa", async ({ page, browser, baseURL }, info) => {
  const outside = process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE;
  test.skip(!outside, "Requer uma segunda empresa fictícia");
  test.setTimeout(100000);
  const pipelines = "/api/operations/pipelines";
  const items = "/api/operations/items";
  const { people } = await (await page.request.get(pipelines)).json();
  const actor = people.find((p: { name: string }) => p.name === memberName);
  const stageId = crypto.randomUUID();
  const config = { title: "Produção restrita", stages: [
    { id: stageId, title: "Entrada" }, { id: crypto.randomUUID(), title: "Aprovação" },
  ] };
  const create = async (title: string, participants: Record<string, string>) => {
    const result = await page.request.post(pipelines, { data: { ...config, title, participants, action: "create" } });
    expect(result.status()).toBe(201);
    return (await result.json()).id as string;
  };
  const pipelineId = await create(config.title, { [actor.id]: "member" });
  const privateId = await create("Outra equipe", {});
  const task = { kind: "task", taskType: "operational", offerId: null, stageId, pipelineId };
  const title = "Conferir locução privada";
  const created = await page.request.post(items, { data: [title, "Segundo roteiro"].map(title => ({ ...task, title, action: "create" })) });
  expect(created.status()).toBe(201);
  const rows: { id: string; version: number }[] = await created.json();
  const detail = items + "?pipelineId=" + pipelineId + "&id=" + rows[0].id;
  const files = "/api/operations/attachments?itemId=" + rows[0].id;
  const upload = await page.request.post(files, {
    headers: { "Content-Type": "text/plain", "X-File-Name": "locucao.txt" }, data: "Texto reservado",
  });
  expect(upload.status()).toBe(201);
  const download = files + "&id=" + (await (await page.request.get(files)).json())[0].id;
  const participant = await browser.newPage({ baseURL, storageState: member });
  const foreign = await browser.newPage({ baseURL, storageState: outside });
  const change = async (version: number, participants: Record<string, string>) => {
    const result = await page.request.patch(pipelines, { data: { ...config, id: pipelineId, action: "update", version, participants } });
    expect(result.status()).toBe(200);
  };
  async function denied(p: Page) {
    const edit = { ...task, ...rows[0], action: "update", title: "Alteração indevida" };
    const batch = rows.map(row => ({ ...row, action: "archive", pipelineId }));
    for (const response of [await p.request.get(detail), await p.request.patch(items, { data: [edit] }),
      await p.request.patch(items, { data: batch }), await p.request.get(download)]) {
      expect(response.status(), await response.text()).toBe(403);
      expect(await response.text()).not.toMatch(/locução privada|Texto reservado|locucao.txt/);
    }
  }
  try {
    const workspace = async (p: Page) => (await p.request.get(pipelines)).json();
    expect((await workspace(participant)).pipelines).toContainEqual(expect.objectContaining({ id: pipelineId, role: "member" }));
    expect((await workspace(participant)).pipelines).not.toContainEqual(expect.objectContaining({ id: privateId }));
    expect((await participant.request.get(items + "?pipelineId=" + privateId)).status()).toBe(403);
    expect(await (await participant.request.get(download)).text()).toBe("Texto reservado");
    await page.goto("/ativos-de-gestao");
    const documentLink = page.getByRole("link", { name: /Abrir (SOP|Playbook) Conferir edição/ });
    const href = await documentLink.getAttribute("href");
    const assetId = href?.split("/").at(-1);
    if (!assetId) throw new Error("Ativo publicado ausente");
    const bulk = "/api/management-assets/bulk";
    if (href?.includes("/sops/")) {
      const published = await page.request.patch(bulk, {
        data: { assetIds: [assetId], changes: { type: "playbook" } },
      });
      expect(published.status()).toBe(200);
    }
    const playbook = "/ativos-de-gestao/playbooks/" + assetId;
    const markdown = "/ativos-de-gestao/download/playbook/" + assetId;
    const readPublished = async () => {
      const result = await participant.request.get(markdown);
      expect(result.status()).toBe(200);
      expect(await result.text()).toContain("Ler a proposta original");
      expect((await participant.request.patch(bulk, {
        data: { assetIds: [assetId], changes: { type: "sop" } },
      })).status()).toBe(403);
    };
    await readPublished();
    expect((await participant.request.get("/api/operations/comments?itemId=" + rows[0].id)).status()).toBe(200);
    await change(1, { [actor.id]: "leader" });
    expect((await workspace(participant)).pipelines).toContainEqual(expect.objectContaining({ id: pipelineId, role: "leader" }));
    await participant.goto("/operacoes/esteiras?esteira=" + pipelineId);
    await participant.getByRole("button", { name: title, exact: true }).click();
    await expect(taskTitle(participant,title)).toBeVisible();
    for (const colorScheme of ["light", "dark"] as const) {
      await participant.emulateMedia({ colorScheme });
      await participant.screenshot({ path: info.outputPath("acesso-" + colorScheme + ".png"), animations: "disabled" });
    }
    await participant.getByRole("button",{name:"Fechar tarefa"}).click();
    for (const [session,layout] of [[page,"lista"],[participant,"kanban"]] as const) {
      const preferences = {tabs:[{id:"todas",name:"Todas",layout}]};
      const updated = await session.request.patch(pipelines,{data:{action:"preferences",id:pipelineId,preferences}});
      expect(updated.status(),await updated.text()).toBe(200);
    }
    for (const [session,layout] of [[page,"lista"],[participant,"kanban"]] as const) {
      const saved = (await workspace(session)).pipelines.find((board:{id:string})=>board.id===pipelineId);
      expect(saved).toMatchObject({version:2,stages:config.stages,preferences:{tabs:[{layout}]}});
    }
    const allowed = await create("Revisão pública da equipe",{[actor.id]:"member"});
    const seed = await page.request.post(items,{data:[{...task,pipelineId:allowed,title:"Texto permitido",action:"create"}]});
    expect(seed.status()).toBe(201);
    const [kept] = await seed.json();
    const snapshot = async (session:Page,id:string)=>{
      const result = await session.request.get(items+"?pipelineId="+id);
      expect(result.status()).toBe(200);
      return result.json();
    };
    const before = await snapshot(participant,allowed);
    const restricted = await snapshot(page,pipelineId);
    await change(2, {});
    const valid = {...kept,pipelineId:allowed,action:"archive"};
    const revoked = {...rows[0],pipelineId,action:"archive"};
    for (const data of [[valid,revoked],[revoked,valid]]) {
      const rejected = await participant.request.patch(items,{data});
      expect(rejected.status(),await rejected.text()).toBe(403);
      expect(await snapshot(participant,allowed)).toEqual(before);
      expect(await snapshot(page,pipelineId)).toEqual(restricted);
    }
    const accepted = await participant.request.patch(items,{data:[valid]});
    expect(accepted.status(),await accepted.text()).toBe(200);
    expect(await snapshot(participant,allowed)).toMatchObject([{id:kept.id,archived:true,version:kept.version+1}]);
    for (const p of [participant, foreign]) {
      expect((await workspace(p)).pipelines).not.toContainEqual(expect.objectContaining({ id: pipelineId }));
      await denied(p);
    }
    await readPublished();
    const deniedDownload = await foreign.request.get(markdown);
    expect(deniedDownload.status()).toBe(404);
    expect(await deniedDownload.text()).not.toContain("Ler a proposta original");
    await foreign.goto(playbook);
    await expect(foreign.getByText("Ler a proposta original.", { exact: true })).toHaveCount(0);
    await participant.goto("/ativos-de-gestao/playbooks");
    const reader = participant.getByRole("link", { name: "Abrir Playbook Conferir edição" });
    await expect(reader).toHaveAttribute("href", playbook);
    await reader.press("Enter");
    await participant.waitForURL(new URL(playbook, participant.url()).href);
    await expect(participant.getByText("Ler a proposta original.", { exact: true })).toBeVisible();
    await expect(participant.getByRole("button", { name: "Editar ativo" })).toHaveCount(0);
    await participant.screenshot({ path: info.outputPath("admin-playbook.png"), animations: "disabled" });
    expect(await (await page.request.get(items + "?pipelineId=" + pipelineId)).json()).toEqual(
      expect.arrayContaining(rows.map(row => expect.objectContaining(row))));
    expect((await (await page.request.get(detail)).json())[0].title).toBe(title);
  } finally {
    await participant.close();
    await foreign.close();
  }
});

test("Squads compartilha a versão entre donos e isola o diretório da empresa", { tag: "@biblioteca" }, async ({ page, browser, baseURL }) => {
  const coowner = process.env.DIRECTSCAL_E2E_COOWNER_STATE;
  const outside = process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE;
  test.skip(!coowner || !outside, "Exige duas empresas e diretório local");
  test.setTimeout(60000);
  const peer = await browser.newPage({ baseURL, storageState: coowner });
  const foreign = await browser.newPage({ baseURL, storageState: outside });
  const admin = await browser.newPage({ baseURL, storageState: member });
  const url = "/api/operations/squads";
  const read = async (p: Page) => {
    const response = await p.request.get(url);
    expect(response.status()).toBe(200);
    return { snapshot: await response.json(), headers: { "X-Squad-Scope": response.headers()["x-squad-scope"] } };
  };
  const workspace = async () => (await (await page.request.get("/api/operations/pipelines")).json());
  try {
    const before = await workspace();
    const initial = await read(page);
    const stale = await read(peer);
    const isolated = await read(foreign);
    expect(stale.snapshot).toEqual(initial.snapshot);
    expect((await admin.request.get(url)).status()).toBe(403);
    expect((await foreign.request.get(url, { headers: initial.headers })).status()).toBe(409);
    expect((await foreign.request.get(url + "?id=editorial")).status()).toBe(400);
    const board = (personId: string) => ({
      tribes: [{ id: "editorial", name: "Criação" }],
      squads: [{ id: "copy", tribeId: "editorial", name: "Copy", charter: "Produzir roteiros" }],
      chapters: [], guilds: [], assignments: [{ squadId: "copy", personId, chapterId: null }],
    });
    const save = (p: Page, state: typeof initial, personId: string) => p.request.put(url, {
      headers: state.headers, data: { revision: state.snapshot.revision, board: board(personId) },
    });
    const active = "TLOCAL/UACTIVE";
    expect((await save(page, initial, "TLOCAL/UINACTIVE")).status()).toBe(400);
    expect((await save(foreign, isolated, active)).status()).toBe(409);
    expect((await save(page, initial, active)).status()).toBe(200);
    expect((await save(peer, stale, active)).status()).toBe(409);
    for (const p of [peer, page]) {
      expect((await read(p)).snapshot).toEqual({ revision: initial.snapshot.revision + 1, board: board(active) });
    }
    expect((await read(foreign)).snapshot).toEqual(isolated.snapshot);
    const after = await workspace();
    expect(after.people).toEqual(before.people);
    expect(after.pipelines).toEqual(before.pipelines);
  } finally {
    await Promise.all([peer.close(), foreign.close(), admin.close()]);
  }
});

test("decisão de liderança segue a esteira de origem e conserva a autoria após remoção", async ({ page, browser, baseURL }) => {
  test.setTimeout(60000);
  const api = "/api/operations/";
  const { people } = await (await page.request.get(api + "pipelines")).json();
  const actor = people.find((person: { name: string }) => person.name === memberName);
  const other = await browser.newPage({ baseURL, storageState: member });
  const stageId = crypto.randomUUID();
  const config = (title: string, role?: string) => ({
    title, stages: [{ id: stageId, title: "Entrada" }], participants: role ? { [actor.id]: role } : {},
  });
  async function create(endpoint: string, data: object) {
    const response = await page.request.post(api + endpoint, { data });
    expect(response.status()).toBe(201);
    return response.json();
  }
  try {
    const { id: portfolio } = await create("pipelines", { ...config("Catálogo", "member"), action: "create" });
    const { id: source } = await create("pipelines", { ...config("Produção editorial", "leader"), action: "create" });
    const base = { action: "create", stageId, pipelineId: portfolio };
    const [{ id: offerId }, { id: second }] = await create("items", ["Atlas", "Horizonte"].map(title => ({
      ...base, kind: "offer", title, productId: null,
    })));
    const task = { ...base, title: "Rever abertura", kind: "task", taskType: "operational", offerId };
    const [{ id }] = await create("items", [{ ...task, pipelineId: source }]);
    const [{ id: restricted }] = await create("items", [task]);
    const detail = async (p: Page, offer: string) => {
      const response = await p.request.get(api + "portfolio?pipelineId=" + portfolio + "&offerId=" + offer);
      expect(response.status()).toBe(200);
      return (await response.json()).decisions;
    };
    const comments = (item: string) => api + "comments?itemId=" + item;
    const decide = (item: string, body: string) => other.request.post(comments(item), { data: { action: "create", body } });
    const body = "[Decisão] Manter a abertura";
    expect((await decide(restricted, body)).status()).toBe(403);
    const result = await decide(id, body);
    expect(result.status()).toBe(201);
    const [record] = (await result.json()).comments;
    const identity = { id: record.id, version: record.version };
    expect((await other.request.patch(comments(id), { data: { ...identity, action: "edit", body: "Outra versão" } })).status()).toBe(409);
    expect((await other.request.delete(comments(id), { data: { ...identity, action: "delete" } })).status()).toBe(409);
    const latest = "[Decisão] Validar a locução";
    expect((await decide(id, latest)).status()).toBe(201);
    const expected = [latest, body].map(body => expect.objectContaining({ itemId: id, authorId: actor.id, body }));
    expect(await detail(other, offerId)).toEqual(expected);
    expect(await detail(other, second)).toEqual([]);
    for (const [version, role] of [[1, "member"], [2, undefined]] as const) {
      const change = await page.request.patch(api + "pipelines", {
        data: { ...config("Produção editorial", role), action: "update", id: source, version },
      });
      expect(change.status()).toBe(200);
      expect((await decide(id, body)).status()).toBe(403);
      expect(await detail(other, offerId)).toEqual(role ? expected : []);
      expect(await detail(page, offerId)).toEqual(expected);
    }
  } finally {
    await other.close();
  }
});

test("Biblioteca revalida a URL privada ao encerrar ou trocar a sessão", { tag: "@biblioteca" }, async ({ browser, baseURL }) => {
  const id = process.env.DIRECTSCAL_E2E_GUIDE_ID;
  const outside = process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE;
  test.skip(!id || !outside, "Requer arquivo e segunda empresa do laboratório");
  const url = "/api/customer-documents/" + id;
  const authorized = await browser.newContext({ baseURL, storageState: member });
  const foreign = await browser.newContext({ baseURL, storageState: outside });
  try {
    const file = await authorized.request.get(url);
    expect(file.status()).toBe(200);
    expect(file.headers()["cache-control"]).toContain("no-store");
    expect(await file.text()).toBe("%PDF-guia-local");
    await authorized.clearCookies();
    expect((await authorized.request.get(url)).status()).toBe(401);
    const denied = await foreign.request.get(url);
    expect(denied.status()).toBe(404);
    expect(await denied.text()).not.toContain("guia");
  } finally {
    await authorized.close();
    await foreign.close();
  }
});

test("Iniciativas preserva a cópia local e isola usuário e empresa", { tag: "@biblioteca" }, async ({ page, browser, baseURL }, info) => {
  test.setTimeout(90000);
  const outside = process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE;
  test.skip(!outside, "Requer outra empresa fictícia");
  const path = "/iniciativas";
  const title = "Entrega local da empresa";
  const add = page.getByRole("button", { name: "Nova iniciativa" });
  await page.goto(path);
  await add.click();
  await page.getByLabel("Salvar somente neste navegador").check();
  await page.getByLabel("Nome da iniciativa").fill(title);
  await page.getByRole("button", { name: "Salvar iniciativa" }).click();
  await expect(page.getByRole("table", { name: "Projetos" }).getByRole("button", { name: new RegExp(title) })).toBeVisible();
  const saved = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(key => key.startsWith("directscal:initiatives:v1:"))!;
    return { key, value: localStorage.getItem(key)! };
  });
  for (const storageState of [member, outside]) {
    const other = await browser.newPage({ baseURL, storageState });
    try {
      await other.addInitScript(({ key, value }) => localStorage.setItem(key, value), saved);
      await other.goto(path);
      await expect(other.getByText("Crie sua primeira iniciativa para organizar a execução.")).toBeVisible();
      await expect(other.getByText(title)).toHaveCount(0);
    } finally { await other.close(); }
  }
  const [row] = JSON.parse(saved.value);
  for (const value of ["{", JSON.stringify([row, row]), JSON.stringify([{ ...row, future: true }])]) {
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: saved.key, value });
    await page.reload();
    await expect(add).toBeDisabled();
    await expect(page.getByRole("alert").filter({ hasText: "preservar os dados locais" })).toBeVisible();
    expect(await page.evaluate(key => localStorage.getItem(key), saved.key)).toBe(value);
  }
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    await page.screenshot({ path: info.outputPath("iniciativas-" + colorScheme + ".png"), animations: "disabled" });
  }
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), saved);
  await page.reload();
  await expect(add).toBeEnabled();
  await expect(page.getByRole("table", { name: "Projetos" }).getByRole("button", { name: new RegExp(title) })).toBeVisible();
});

test("Iniciativas compartilha a apresentação de Projetos com a demo", { tag: "@biblioteca" }, async ({ page }, info) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const title = "Projeto de ensaio";
  await page.goto("/iniciativas");
  await page.getByRole("button", { name: "Nova iniciativa" }).click();
  await page.getByLabel("Salvar somente neste navegador").check();
  await page.getByLabel("Nome da iniciativa").fill(title);
  await page.locator("#initiative-owner").fill("Equipe Alfa");
  await page.locator("#initiative-deadline").fill("2020-01-01");
  await page.getByRole("button", { name: "Salvar iniciativa" }).click();
  const table = page.getByRole("table", { name: "Projetos" });
  await expect(table).toContainText(title);
  const search = page.getByRole("searchbox", { name: "Buscar iniciativas" });
  await search.fill("ausente");
  await expect(page.getByText("Nenhuma iniciativa encontrada.")).toBeVisible();
  await search.fill("alfa");
  await page.getByRole("tab", { name: /Precisa de ação/ }).click();
  await table.getByRole("button", { name: /Projeto de ensaio/ }).press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Equipe Alfa");
  await page.getByRole("link", { name: "Abrir projeto" }).click();
  await expect(page).toHaveURL(/iniciativas\/.+/);
  await page.goto("/iniciativas");
  await page.getByRole("tab", { name: "Linha do tempo" }).click();
  await expect(page.getByRole("list", { name: "Linha do tempo dos projetos" })).toContainText(title);
  await page.locator("#projetos-periodo").click();
  await page.getByRole("option", { name: "Próximos 30 dias" }).click();
  await expect(page.locator("#projetos-periodo")).toContainText("30 dias");
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    const geometry = [];
    for (const path of ["/demo/projetos", "/iniciativas"]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveClass(new RegExp(theme));
      await expect(table).toBeVisible();
      await expect(table.getByText(title)).toHaveCount(path === "/iniciativas" ? 1 : 0);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      geometry.push(await page.locator('#projetos-title,#projetos-periodo,#marcos-title,#carga-title,[aria-labelledby="projetos-title"] [data-slot="card"],[aria-labelledby="projetos-title"] th,[aria-labelledby="projetos-title"] [role=tab]').evaluateAll(nodes => nodes.map(node => {
        const { x, y, width, height } = node.getBoundingClientRect();
        const { fontSize, fontWeight, color, backgroundColor } = getComputedStyle(node);
        return [node.getAttribute("data-slot") === "card" ? "card" : node.textContent?.replace(/\d/g, ""), x, y, width, height, fontSize, fontWeight, color, backgroundColor];
      })));
      await page.screenshot({ path: info.outputPath("projetos-" + path.split("/").pop() + "-" + theme + ".png"), animations: "disabled" });
    }
    expect(geometry[1]).toEqual(geometry[0]);
  }
});

test("Leva de dez peças preserva pares e calendário ao repetir envios em duas sessões", async ({ page, browser, baseURL }) => {
  test.setTimeout(90000);
  const editor = await browser.newContext({ baseURL, storageState: member });
  const api = "/api/operations/";
  const endpoint = api + "items";
  type Receipt = { id: string; version: number };
  type Piece = Receipt & {
    title: string;
    stageId: string;
    transfer: { counterpart: string; history: unknown[] };
  };
  const post = async (path: string, data: object) => {
    const response = await page.request.post(path, { data });
    expect(response.status(), await response.text()).toBe(201);
    return response.json();
  };
  const read = async (pipelineId: string, id?: string): Promise<Piece[]> => {
    const response = await editor.request.get(endpoint, { params: id ? { pipelineId, id } : { pipelineId } });
    expect(response.status()).toBe(200);
    return response.json();
  };
  const submit = async (data: object[], request = page.request): Promise<Receipt[]> => {
    const response = await request.patch(endpoint, { data });
    expect(response.status(), await response.text()).toBe(200);
    return response.json();
  };
  try {
    const { people } = await (await page.request.get(api + "pipelines")).json();
    const assigneeId = people.find((p: { name: string }) => p.name === memberName).id;
    const stages = ["Entrada", "Ajuste", "Concluída"].map((title, index) => ({
      id: crypto.randomUUID(), title, completed: index === 2,
    }));
    const create = async (title: string) => (await post(api + "pipelines", {
      action: "create", title, stages, participants: { [assigneeId]: "member" },
    })).id as string;
    const pipelineId = await create("Redação da leva");
    const destination = await create("Edição da leva");
    const base = { action: "create", pipelineId, stageId: stages[0].id };
    const [{ id: offerId }] = await post(endpoint, [{ ...base, kind: "offer", title: "Oferta dez", productId: null, code: "DEZ" }]);
    const task = { ...base, kind: "task", offerId, assigneeId };
    const [{ id: parentId }] = await post(endpoint, [{ ...task, taskType: "creative_batch", title: "Leva dez" }]);
    const receipts: Receipt[] = await post(endpoint, Array.from({ length: 10 }, (_, index) => ({
      ...task, parentId, taskType: "creative", title: "Peça da leva " + (index + 1),
    })));
    const sends = receipts.map(({ id, version }) => ({ action: "send", id, version, pipelineId, destination }));
    expect(sends).toHaveLength(10);
    const [first] = await submit([sends[0]]);
    expect(await submit([sends[0]])).toEqual([]);
    expect(await submit([sends[1]])).toHaveLength(1);
    const invalid = await page.request.patch(endpoint, { data: [sends[2], { ...sends[3], destination: crypto.randomUUID() }] });
    expect(invalid.status()).toBe(403);
    expect(await read(destination)).toHaveLength(2);
    const [edited] = await read(destination, first.id);
    const calendar = { deadline: "2027-01-28", schedule: { startOn: "2027-01-26", startTime: "11:30", dueTime: "16:30" } };
    await submit([{
      ...task, ...calendar, action: "update", taskType: "creative", pipelineId: destination,
      id: first.id, version: edited.version, title: edited.title, stageId: edited.stageId,
    }], editor.request);
    expect(await submit(sends)).toHaveLength(8);
    expect(await submit(sends)).toEqual([]);
    const before = await read(destination);
    expect(before).toHaveLength(10);
    expect(before.map(p => p.transfer.counterpart).sort()).toEqual(receipts.map(p => p.id).sort());
    const back = { action: "return", id: first.id, version: before.find(p => p.id === first.id)!.version,
      pipelineId: destination, reason: "Rever abertura da primeira peça" };
    expect(await submit([back], editor.request)).toHaveLength(1);
    expect(await submit([back], editor.request)).toEqual([]);
    expect((await page.request.patch(endpoint, { data: [sends[0]] })).status()).toBe(409);
    const [copy] = await read(pipelineId, sends[0].id);
    const resend = { ...sends[0], version: copy.version };
    expect(await submit([resend])).toMatchObject([{ id: first.id }]);
    expect(await submit([resend])).toEqual([]);
    const after = await read(destination);
    expect(after.map(p => p.id).sort()).toEqual(before.map(p => p.id).sort());
    const [result] = await read(destination, first.id);
    expect(result).toMatchObject({ ...calendar, offerId, assigneeId });
    const [original] = await (await page.request.get(endpoint, { params: { pipelineId, id: copy.id } })).json();
    expect(result.transfer.history).toEqual(original.transfer.history);
    expect(result.transfer.history).toHaveLength(3);
    expect(result.transfer.history[1]).toMatchObject({ actorId: assigneeId, reason: back.reason });
  } finally {
    await editor.close();
  }
});

test("Iniciativas mantém o rascunho em conflito e registra decisões só na prévia", { tag: "@biblioteca" }, async ({ page }, info) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  await page.goto("/iniciativas");
  await page.getByRole("button", { name: "Nova iniciativa" }).click();
  await page.getByLabel("Salvar somente neste navegador").check();
  await page.getByLabel("Nome da iniciativa").fill("Projeto local");
  await page.getByRole("button", { name: "Salvar iniciativa" }).click();
  await expect(page.getByRole("table", { name: "Projetos" })).toContainText("Projeto local");
  const key = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith("directscal:initiatives:v1:"))!;
    const [item] = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify([{ ...item, id: "novo-website" }]));
    return key;
  });
  const path = "/iniciativas/novo-website";
  const second = await page.context().newPage();
  const edit = (p: Page) => p.getByRole("button", { name: "Editar projeto" });
  const save = (p: Page) => p.getByRole("button", { name: "Salvar iniciativa" });
  await Promise.all([page.goto(path), second.goto(path)]);
  await edit(page).click();
  await page.getByLabel("Nome da iniciativa").fill("Rascunho em aberto");
  await edit(second).click();
  await second.getByLabel("Nome da iniciativa").fill("Versão mais recente");
  await save(second).click();
  await expect(page.getByRole("alert").filter({ hasText: "Copie seu rascunho" })).toBeVisible();
  await expect(page.getByLabel("Nome da iniciativa")).toHaveValue("Rascunho em aberto");
  await expect(save(page)).toBeDisabled();
  await page.getByLabel("Nome da iniciativa").press("Enter");
  const stored = await page.evaluate(key => localStorage.getItem(key), key);
  expect(stored).toContain("Versão mais recente");
  await second.close();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await edit(page).click();
  await expect(page.getByLabel("Nome da iniciativa")).toHaveValue("Versão mais recente");
  await page.keyboard.press("Escape");
  const sheet = page.getByRole("dialog");
  const decide = async (name: string) => {
    await page.getByRole("button", { name, exact: true }).click();
    await sheet.getByRole("tab", { name: "Tomada de decisão" }).click();
  };
  await decide("Integrar formulário de contato");
  await sheet.getByLabel("Como o bloqueio foi resolvido?").fill("Acesso conferido no laboratório");
  await sheet.getByRole("button", { name: "Registrar resolução" }).click();
  await expect(sheet.getByText("Bloqueio resolvido. Tarefa em acompanhamento.")).toBeVisible();
  await page.keyboard.press("Escape");
  await decide("Aprovar identidade visual");
  const approve = sheet.getByRole("button", { name: "Aprovar entrega" });
  const checks = sheet.getByRole("region", { name: "Critérios de entrega" }).getByRole("checkbox");
  await expect(checks).toHaveCount(3);
  for (const check of await checks.all()) {
    await expect(approve).toBeDisabled();
    await check.check();
  }
  await page.screenshot({ path: info.outputPath("decisao-light.png"), animations: "disabled" });
  await approve.click();
  await expect(sheet.getByText("Entrega aprovada. Tarefa concluída nesta demonstração.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByRole("tab", { name: "Atividade" }).click();
  await expect(page.getByText("Bloqueio resolvido: Acesso conferido no laboratório")).toHaveCount(1);
  await expect(page.getByText("Entrega aprovada após conferência dos critérios. Tarefa concluída.")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("decisao-dark.png"), animations: "disabled" });
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(stored);
  await page.reload();
  await expect(edit(page)).toBeVisible();
  await page.getByRole("tab", { name: "Atividade" }).click();
  await expect(page.getByText(/Acesso conferido no laboratório/)).toHaveCount(0);
});

test("Meta na demo separa leitura e publicação e preserva o histórico por perfil", { tag: "@biblioteca" }, async ({ page }, info) => {
  test.skip(process.env.DIRECTSCAL_E2E_META_LOCAL === "true", "Somente a simulação sem integração.");
  test.setTimeout(180000);
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(100000);
  const requests: string[] = [];
  await page.route(/graph\.facebook\.com|\/api\/integrations\/meta|\/configuracoes\/meta-(ads|local)/, async route => {
    requests.push(new URL(route.request().url()).pathname);
    await route.abort();
  });
  await page.goto("/demo/operacoes/esteiras/ads-prontos");
  const table = page.getByRole("table", { name: "Ads prontos" });
  const checks = table.locator("tbody input[type=checkbox]");
  const sheet = page.getByRole("dialog");
  const tab = (name: string) => sheet.getByRole("tab", { name, exact: true });
  const profile = (name: string) => sheet.getByRole("region", { name, exact: true });
  const first = profile("Vertex Logistics 1");
  const second = profile("Vertex Logistics 2");
  const openBatch = async () => {
    await checks.nth(0).press("Space");
    await checks.nth(1).press("Space");
    await page.getByRole("button", { name: "Publicar", exact: true }).click();
    await expect(sheet.getByText("Revisar criativos (2)")).toBeVisible();
  };
  await openBatch();
  const shared = sheet.getByRole("combobox", { name: "Perfil de origem de Conta 1", exact: true });
  const selectOrigin = async (index: number) => {
    await expect(sheet.getByText("Conta 1", { exact: true })).toHaveCount(1);
    await expect(sheet.getByRole("checkbox", { name: "Conta 1", exact: true })).toHaveCount(0);
    await shared.press("Enter");
    const option = page.getByRole("option", { name: "Vertex Logistics " + index + " · BM 1" });
    await option.press("Enter");
    await expect(shared).toContainText("Vertex Logistics " + index);
    await expect(page.getByRole("listbox")).toHaveCount(0);
  };
  await expect(shared).toContainText("Não incluir");
  await selectOrigin(2);
  const settings = await page.context().newPage();
  try {
    await settings.goto("/demo/configuracoes?secao=meta");
    const permission = settings.getByRole("region", { name: "Vertex Logistics 2" }).getByRole("checkbox");
    await permission.uncheck();
    await expect(shared).toHaveCount(0);
    await expect(sheet.getByRole("checkbox", { name: "Conta 1", exact: true })).not.toBeChecked();
    await expect(sheet.getByText(/0 anúncios para criar/)).toBeVisible();
    await permission.check();
    await expect(shared).toContainText("Não incluir");
  } finally {
    await settings.close();
  }
  await selectOrigin(2);
  await selectOrigin(1);
  await expect(sheet.getByText(/2 anúncios para criar/)).toBeVisible();
  await sheet.getByRole("checkbox", { name: "Conta 2", exact: true }).check();
  await expect(sheet.getByText(/4 anúncios para criar/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("meta-lote-light.png"), animations: "disabled" });
  const submit = sheet.getByRole("button", { name: "Simular publicação em pausa" });
  const review = sheet.getByRole("button", { name: "Revisar lote" });
  await review.click();
  await expect(sheet.getByLabel("Prévia do lote").getByText(/arquivos ·/)).toHaveCount(4);
  await sheet.getByText("Simular retorno da primeira combinação").click();
  await sheet.getByLabel("Falha antes da criação").check();
  await page.screenshot({ path: info.outputPath("meta-previa-light.png"), animations: "disabled" });
  await submit.click();
  await expect(sheet.getByText(/Uma combinação falhou/)).toBeVisible();
  await expect(sheet.getByText(/1 anúncio para criar/)).toBeVisible();
  await review.click();
  await sheet.getByText("Simular retorno da primeira combinação").click();
  await sheet.getByLabel("Resposta incerta").check();
  await submit.click();
  await expect(sheet.getByText("Falhas de criação (1)")).toBeVisible();
  const ids = sheet.getByText(/ID simulado/);
  await expect(ids).toHaveCount(4);
  expect(new Set(await ids.allTextContents()).size).toBe(4);
  await expect(sheet.getByText(/A confirmar/)).toHaveCount(1);
  await sheet.getByRole("button", { name:"Conferir resultado" }).click();
  const activate = sheet.getByRole("button", { name: "Ativar", exact: true });
  await expect(activate).toHaveCount(4);
  await tab("Perfis").click();
  await first.getByRole("button", { name: "Desconectar" }).click();
  await expect(first.getByRole("checkbox")).not.toBeChecked();
  await expect(first.getByRole("checkbox")).toBeDisabled();
  await expect(second.getByRole("checkbox")).toBeChecked();
  await sheet.getByLabel("Nome do perfil").fill("Perfil de leitura");
  await sheet.getByRole("button", { name: "Conectar perfil" }).click();
  await expect(profile("Perfil de leitura").getByRole("checkbox")).not.toBeChecked();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await page.getByRole("button", { name: "Meta Ads", exact: true }).click();
  await tab("Publicações").click();
  await expect(activate).toHaveCount(4);
  for (const button of await activate.all()) await expect(button).toBeDisabled();
  await tab("Perfis").click();
  await first.getByRole("button", { name: "Reconectar" }).click();
  await expect(first.getByRole("checkbox")).not.toBeChecked();
  await page.screenshot({ path: info.outputPath("meta-perfis-dark.png"), animations: "disabled" });
  await tab("Publicações").click();
  await expect(activate.first()).toBeDisabled();
  await tab("Perfis").click();
  await first.getByRole("checkbox").check();
  await tab("Publicações").click();
  await expect(activate.first()).toBeEnabled();
  const sibling = await page.context().newPage();
  const pause = sheet.getByRole("button",{name:"Pausar",exact:true});
  const confirm = (p:Page) => p.getByRole("button",{name:"Confirmar ativação"});
  try {
    await sibling.goto("/demo/operacoes/esteiras/ads-prontos");
    await sibling.getByRole("button",{name:"Meta Ads",exact:true}).click();
    await sibling.getByRole("tab",{name:"Publicações"}).click();
    for (const p of [page,sibling]) {
      await p.getByRole("button",{name:"Ativar",exact:true}).first().click();
      await expect(confirm(p)).toBeDisabled();
      await p.getByLabel(/Confirmo a permissão/).check();
    }
    await page.evaluate(() => new Promise<void>(acquired => {
      void navigator.locks.request("directscal:presentation:v1:publications",()=>new Promise<void>(release=>{
        window.addEventListener("release-lock",()=>release(),{once:true});
        acquired();
      }));
    }));
    try {
      await Promise.all([confirm(page).click(),confirm(sibling).click()]);
    } finally {
      await page.evaluate(()=>window.dispatchEvent(new Event("release-lock")));
    }
    await expect(pause).toHaveCount(1);
    await expect(sibling.getByRole("button",{name:"Pausar",exact:true})).toHaveCount(1);
    await expect(sheet.getByText("Histórico (2)")).toHaveCount(1);
  } finally { await sibling.close(); }
  const metrics = sheet.getByText(/gastos · .* vendas/).first();
  const baseline = await metrics.innerText();
  await pause.click();
  await sheet.getByText("Simular mudança ou falha").click();
  await sheet.getByLabel("Simular resposta incerta").check();
  await sheet.getByRole("button",{name:"Confirmar pausa"}).click();
  await sheet.getByRole("button",{name:"Conferir resultado"}).click();
  await expect(activate).toHaveCount(4);
  await expect(metrics).toHaveText(baseline);
  await activate.first().click();
  await sheet.getByText("Simular mudança ou falha").click();
  await sheet.getByRole("button",{name:"Alterar na origem simulada"}).click();
  await sheet.getByRole("button",{name:"Conferir resultado"}).click();
  await expect(pause).toHaveCount(1);
  await expect(metrics).toHaveText(baseline);
  await sheet.getByText("Histórico (5)").click();
  await expect(sheet.getByText(/^Ativado ·/)).toHaveCount(1);
  await page.screenshot({path:info.outputPath("meta-historico-dark.png"),animations:"disabled"});
  await tab("Performance").click();
  const report = sheet.getByRole("table",{name:"Performance por criativo e oferta"});
  const values = report.locator("tbody tr").first().getByRole("cell");
  await expect(report.locator("tbody tr")).toHaveCount(2);
  await expect(values.first()).toContainText("2 contas");
  await expect(values.first()).toContainText("Brasília");
  const saved = await values.allTextContents();
  await expect(values.nth(1)).toContainText("R$");
  await tab("Perfis").click();
  await first.getByRole("button",{name:"Desconectar"}).click();
  await tab("Performance").click();
  await expect(sheet.getByRole("alert")).toContainText("Mídia incompleta");
  for (const index of [1,2,5,6]) await expect(values.nth(index)).toHaveText("—");
  for (const index of [3,4]) await expect(values.nth(index)).toHaveText(saved[index]);
  await page.screenshot({path:info.outputPath("meta-incompleta-dark.png"),animations:"disabled"});
  await tab("Perfis").click();
  await first.getByRole("button",{name:"Reconectar"}).click();
  await expect(first.getByRole("checkbox")).not.toBeChecked();
  await tab("Performance").click();
  await expect(values).toHaveText(saved);
  await page.emulateMedia({colorScheme:"light"});
  await expect(page.locator("html")).toHaveClass(/light/);
  await page.screenshot({path:info.outputPath("meta-completa-light.png"),animations:"disabled"});
  await tab("Perfis").click();
  await first.getByRole("checkbox").check();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await openBatch();
  await selectOrigin(2);
  await sheet.getByRole("checkbox", { name: "Conta 2", exact: true }).check();
  await expect(sheet.getByText(/Já publicados nesta campanha · 4/)).toBeVisible();
  await expect(review).toBeDisabled();
  expect(requests).toEqual([]);
});

test("Projetos compartilhados validam vínculos, aprovação, importação e revogação", { tag: "@biblioteca" }, async ({page, browser, baseURL}) => {
  test.setTimeout(90000);
  const outside = process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE;
  test.skip(!outside, "Requer outra empresa");
  const colleague = await browser.newContext({baseURL, storageState: member});
  const foreign = await browser.newContext({baseURL, storageState: outside});
  const api = "/api/operations/projects";
  const owner = page.request;
  const other = colleague.request;
  const read = async (request: typeof owner, id?: string) => {
    const response = await request.get(api + (id ? "?id="+id : ""));
    expect(response.status(), await response.text()).toBe(200);
    return { scope: response.headers()["x-project-scope"], ...await response.json() };
  };
  try {
    const a = await read(owner);
    const b = await read(other);
    const send = async (command: object, status=200, request=owner) => {
      const response = await request.post(api,{data:{requestId:crypto.randomUUID(),...command},
        headers:{"X-Project-Scope":request===owner?a.scope:b.scope}});
      expect(response.status(), await response.text()).toBe(status);
      if(status===200) return (await response.json()).projects[0];
    };
    const fields = {title:"Site da campanha",kind:"website",objective:"Publicar o site",deadline:"",owner:"Equipe",status:"planejada"};
    const input = {action:"import",localId:"legado-123",fields,confirmed:true};
    await send({...input,confirmed:false},400);
    await send({...input,organization:crypto.randomUUID()},400);
    const {id} = await send(input);
    expect(await send(input)).toMatchObject({id,version:1});
    await send({...input,fields:{...fields,title:"Outra versão"}},409);
    const detail = api+"?id="+id;
    expect((await other.get(detail)).status()).toBe(403);
    expect((await foreign.request.get(detail)).status()).toBe(403);
    const access={action:"access",id,participant:b.actor,enabled:true,version:1};
    await send(access);
    await send({...access,version:2,enabled:false},403,other);
    const criteria=["Verificar o domínio","Conferir a página"];
    const added=await send({action:"add",id,version:2,title:"Aprovar domínio",criteria,assignee:b.actor,deadline:""},200,other);
    const taskId=added.tasks[0].id;
    const task={id,taskId};
    const blocked=await send({...task,action:"block",version:3,reason:"Aguardando acesso"},200,other);
    expect(blocked.tasks[0].blocker).toBe("Aguardando acesso");
    const approve={...task,action:"approve",checked:criteria,evidence:"Página revisada",version:4};
    await send(approve,409);
    await send({...task,action:"resolve",version:4,resolution:"Acesso liberado"},200,other);
    await send({...approve,version:5,checked:criteria.slice(1)},409);
    await send({...approve,version:5},403,other);
    const approval={...approve,version:5,requestId:crypto.randomUUID()};
    await Promise.all([send(approval),send(approval)]);
    await send({...approval,evidence:"Alterada"},409);
    const [project]=(await read(other,id)).projects;
    expect(project.tasks[0].done).toBe(true);
    expect(project.events.map((e:{action:string})=>e.action)).toEqual(["approve","resolve","block","add","access","import"]);
    const stages=["Aberta","Entregue"].map((title,index)=>({id:crypto.randomUUID(),title,completed:!!index}));
    const config={title:"Esteira do site",stages,participants:{[b.actor]:"member"}};
    const operations="/api/operations/";
    const {id:pipelineId}=await (await owner.post(operations+"pipelines",{data:{...config,action:"create"}})).json();
    const work={pipelineId,stageId:stages[0].id,kind:"task",taskType:"operational",offerId:null,title:"Vídeo do lançamento"};
    const [item]=await (await owner.post(operations+"items",{data:[{...work,action:"create"}]})).json();
    await send({action:"link",id,version:6,item:item.id});
    const linked=async()=> (await read(other,id)).projects[0].items;
    expect(await linked()).toContainEqual(expect.objectContaining({id:item.id,stage:"Aberta",linked:true}));
    expect((await owner.patch(operations+"items",{data:[{...work,...item,action:"update",stageId:stages[1].id}]})).status()).toBe(200);
    expect(await linked()).toContainEqual(expect.objectContaining({id:item.id,stage:"Entregue",done:true}));
    expect((await owner.patch(operations+"pipelines",{data:{...config,id:pipelineId,version:1,action:"update",participants:{}}})).status()).toBe(200);
    const hidden=(await read(other,id)).projects[0];
    expect(JSON.stringify(hidden)).not.toContain(item.id);
    expect(JSON.stringify(hidden)).not.toContain(work.title);
    await send({action:"unlink",item:item.id,id,version:7},403,other);
    await send({...access,enabled:false,version:7});
    expect((await other.get(detail)).status()).toBe(403);
    await send({...task,action:"block",version:8,reason:"Tentativa posterior"},403,other);
    expect((await read(other)).projects.some((p:{id:string})=>p.id===id)).toBe(false);
    expect(await send(input)).toMatchObject({id,version:8});
  } finally { await colleague.close(); await foreign.close(); }
});

test("Iniciativas preserva conflito de versão e oculta o projeto ao trocar de sessão", { tag: "@biblioteca" }, async ({ page, browser, baseURL }, info) => {
  test.setTimeout(90000);
  const api = "/api/operations/projects";
  const owner = await browser.newContext({ baseURL, storageState: await page.context().storageState() });
  const colleague = await browser.newContext({ baseURL, storageState: member });
  try {
    const catalog = await owner.request.get(api);
    const headers = { "X-Project-Scope": catalog.headers()["x-project-scope"] };
    const create = async (title: string) => {
      const response = await owner.request.post(api, { headers, data: {
        action: "create", requestId: crypto.randomUUID(),
        fields: { title, kind: "website", objective: "Objetivo restrito", owner: "", deadline: "", status: "planejada" },
      } });
      expect(response.status()).toBe(200);
      return (await response.json()).projects[0];
    };
    const project = await create("Projeto da sessão inicial");
    const detail = api + "?id=" + project.id;
    const path = "/iniciativas/compartilhado-" + project.id;
    const submit = async () => {
      const result = page.waitForResponse(r => r.url().endsWith(api) && r.request().method() === "POST");
      await page.getByRole("button", { name: "Criar tarefa", exact: true }).click();
      return result;
    };
    const draft = async () => {
      await page.getByRole("button", { name: "Nova tarefa", exact: true }).click();
      await page.getByLabel("Nome da tarefa").fill("Rascunho privado");
      await page.getByLabel(/Critérios de aprovação/).fill("Conferir domínio");
    };
    await page.goto(path);
    await draft();
    const changed = await owner.request.post(api, { headers, data: {
      action: "add", requestId: crypto.randomUUID(), id: project.id, version: project.version,
      title: "Outra entrega", assignee: (await catalog.json()).actor, deadline: "", criteria: ["Validar"],
    } });
    expect(changed.status()).toBe(200);
    const conflict = await submit();
    expect(conflict.status()).toBe(409);
    expect((await conflict.json()).code).toBeUndefined();
    await expect(page.getByLabel("Nome da tarefa")).toHaveValue("Rascunho privado");
    await page.reload();
    await expect(page.getByText("Outra entrega", { exact: true })).toBeVisible();
    await draft();
    await page.context().clearCookies();
    await page.context().addCookies(await colleague.cookies());
    const refused = await submit();
    expect(refused.status()).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "session_changed" });
    const sessionAlert = page.getByRole("alert").filter({ hasText: "A sessão mudou" });
    await expect(sessionAlert).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText(project.title)).toHaveCount(0);
    await expect(page.getByText("Outra entrega", { exact: true })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("projeto-sessao.png"), animations: "disabled" });
    const after = (await (await owner.request.get(detail)).json()).projects[0];
    expect(after.version).toBe(2);
    expect(after.tasks).toHaveLength(1);
    expect((await colleague.request.get(detail)).status()).toBe(403);
    const wrongScope = await colleague.request.post(api, { headers, data: {} });
    expect(wrongScope.status()).toBe(409);
    expect(await wrongScope.json()).toMatchObject({ code: "session_changed" });
    await page.context().clearCookies();
    await page.context().addCookies(await owner.cookies());
    await page.goto("/iniciativas");
    const table = page.getByRole("table", { name: "Projetos" });
    await expect(table).toContainText(project.title);
    await page.getByRole("button", { name: "Nova iniciativa" }).click();
    await page.getByLabel("Salvar somente neste navegador").check();
    await page.getByLabel("Nome da iniciativa").fill("Cadastro local restrito");
    await page.getByRole("button", { name: "Salvar iniciativa" }).click();
    await expect(table).toContainText("Cadastro local restrito");
    await page.reload();
    await expect(table).toContainText(project.title);
    await expect(table).toContainText("Cadastro local restrito");
    await page.context().clearCookies();
    await page.context().addCookies(await colleague.cookies());
    // O menu também atualiza o layout no foco. Verifique a recusa enquanto a tela
    // antiga ainda está aberta e o isolamento novamente após a troca completa.
    let releaseLayout!: () => void;
    const gate = new Promise<void>(resolve => { releaseLayout = resolve; });
    await page.route("**/iniciativas?*", async route => {
      if (route.request().headers().rsc === "1") await gate;
      await route.continue();
    });
    try {
      const refresh = page.waitForRequest(r => r.url().endsWith(api) && r.method() === "GET");
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      const read = await refresh;
      expect(read.headers()["x-initiative-context"]).toBeTruthy();
      const rejectedRead = await read.response();
      if (!rejectedRead) throw new Error("Consulta após a troca de conta sem resposta");
      expect(rejectedRead.status()).toBe(409);
      expect(await rejectedRead.json()).toMatchObject({ code: "session_changed" });
      await expect(sessionAlert).toBeVisible();
      await expect(page.getByText(project.title)).toHaveCount(0);
      await expect(page.getByText("Cadastro local restrito")).toHaveCount(0);
    } finally {
      releaseLayout();
    }
    // Siga a instrução do alerta mesmo quando o layout não se atualiza sozinho.
    await page.reload();
    await expect(page.getByRole("button",{name:"Abrir menu de "+memberName})).toBeVisible();
    await expect(table).toBeVisible();
    await expect(page.getByText(project.title)).toHaveCount(0);
    await expect(page.getByText("Cadastro local restrito")).toHaveCount(0);
    await page.context().clearCookies();
    await page.context().addCookies(await owner.cookies());
    await page.reload();
    await expect(table).toContainText("Cadastro local restrito");
  } finally {
    await owner.close();
    await colleague.close();
  }
});

test("Iniciativas compartilha projeto pela interface, vincula a esteira e preserva a cópia importada", {tag:"@biblioteca"}, async ({page,browser,baseURL},info)=>{
  test.setTimeout(150000);
  const other=await browser.newPage({baseURL,storageState:member,colorScheme:"dark",viewport:{width:1440,height:900}});
  const button=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
  const sheet=(p:Page)=>p.getByRole("dialog");
  for(const p of [page,other]) { p.setDefaultTimeout(13000); p.setDefaultNavigationTimeout(45000); }
  const api="/api/operations/";
  const stages=["Pendente","Finalizada"].map((title,index)=>({title,completed:!!index,id:crypto.randomUUID()}));
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:{action:"create",title:"Produção exclusiva",participants:{},stages}})).json();
  expect((await page.request.post(api+"items",{data:[{pipelineId,stageId:stages[0].id,action:"create",title:"Vídeo institucional privado",kind:"task",taskType:"operational",offerId:null}]})).status()).toBe(201);
  const create = async(title:string, local=false)=>{
    await page.goto("/iniciativas");
    await button(page,"Nova iniciativa").click();
    if(local) await page.getByLabel("Salvar somente neste navegador").check();
    await page.getByLabel("Nome da iniciativa").fill(title);
    if (local) {
      await button(page,"Salvar iniciativa").click();
      await expect(sheet(page)).toHaveCount(0);
      return;
    }
    const detail = /\/iniciativas\/compartilhado-/;
    const gate = Promise.withResolvers<void>();
    let pending = false;
    await page.route(detail, async route => {
      pending = true;
      await gate.promise;
      await route.continue();
    });
    const creations: string[] = [];
    let savedId: string | undefined;
    await page.route("**/api/operations/projects", async route => {
      if (route.request().method() === "POST") {
        creations.push(route.request().postDataJSON().requestId);
        if (creations.length === 1) {
          const saved = await route.fetch();
          expect(saved.status()).toBe(200);
          savedId = (await saved.json()).projects[0].id;
          return route.abort("failed");
        }
      }
      await route.continue();
    });
    try {
      await button(page,"Salvar iniciativa").click();
      await expect(sheet(page).getByRole("alert")).toContainText("Sem confirmação");
      await expect(page.getByLabel("Nome da iniciativa")).toHaveValue(title);
      await page.screenshot({path:info.outputPath("iniciativa-sem-confirmacao.png"),animations:"disabled"});
      const response = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith(api + "projects"));
      await button(page,"Salvar iniciativa").click();
      const receipt = await response;
      expect(receipt.status()).toBe(200);
      expect(savedId).toBeTruthy();
      expect((await receipt.json()).projects[0].id).toBe(savedId);
      await expect.poll(() => pending).toBe(true);
      await expect(sheet(page)).toHaveCount(0);
      await expect(page.getByRole("table",{name:"Projetos"}).getByRole("button",{name:/Lançar site/})).toHaveCount(1);
      expect(creations).toHaveLength(2);
      expect(creations[1]).toBe(creations[0]);
      for (const colorScheme of ["light","dark"] as const) {
        await page.emulateMedia({colorScheme});
        await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
        await expect(page.getByText("Iniciativa salva.", {exact:true})).toBeVisible();
        await page.screenshot({path:info.outputPath("iniciativa-salva-"+colorScheme+".png"),animations:"disabled"});
      }
    } finally {
      gate.resolve();
      await page.unroute(detail);
      await page.unroute("**/api/operations/projects");
    }
  };
  try {
    await create("Lançar site");
    await expect(page).toHaveURL(/iniciativas\/compartilhado-/);
    const detail=page.url();
    await button(page,"Participantes").click();
    await button(page,"Adicionar "+memberName).click();
    await expect(sheet(page)).toHaveCount(0);
    await button(page,"Vincular tarefa").click();
    await sheet(page).getByRole("combobox").click();
    await page.getByRole("option",{name:/Vídeo institucional privado/}).click();
    await button(page,"Confirmar vínculo").click();
    await expect(page.getByRole("table").getByText("Vídeo institucional privado")).toBeVisible();
    const linked = page.getByRole("link",{name:"Vídeo institucional privado",exact:true});
    await linked.focus();
    await linked.press("Enter");
    await expect(taskTitle(page,"Vídeo institucional privado")).toBeVisible();
    const direct = new URL(page.url());
    expect(direct.searchParams.get("esteira")).toBe(pipelineId);
    expect(direct.searchParams.get("tarefa")).toBeTruthy();
    await expect(sheet(page).getByRole("textbox",{name:"Descrição",exact:true})).toBeVisible();
    for (const colorScheme of ["light","dark"] as const) {
      await page.emulateMedia({colorScheme});
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      await page.screenshot({path:info.outputPath("projeto-vinculo-"+colorScheme+".png"),animations:"disabled"});
    }
    await page.emulateMedia({colorScheme:"light"});
    await taskTitle(page,"Vídeo institucional privado").click();
    const titleInput = sheet(page).getByLabel("Título",{exact:true});
    await titleInput.fill("Vídeo institucional revisado");
    await titleInput.press("Enter");
    await expect(sheet(page).getByText("Alterações salvas.")).toBeVisible();
    await button(page,"Fechar tarefa").click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp("esteira="+pipelineId+"$"));
    await page.goBack();
    await expect(page).toHaveURL(detail);
    await expect(page.getByRole("link",{name:"Vídeo institucional revisado"})).toHaveAttribute("href",direct.pathname+direct.search);
    await expect(linked).toHaveCount(0);
    await other.goto(direct.href);
    await expect(other.getByText("Esteira indisponível para esta conta.")).toBeVisible();
    await expect(sheet(other)).toHaveCount(0);
    await expect(other.getByText(/Vídeo institucional/)).toHaveCount(0);
    direct.searchParams.set("tarefa",crypto.randomUUID());
    await page.goto(direct.href);
    await expect(page.getByText("Tarefa indisponível nesta esteira.",{exact:false})).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    await page.goto(detail);
    await button(page,"Nova tarefa").click();
    await page.getByLabel("Nome da tarefa").fill("Conferir domínio");
    await sheet(page).getByRole("combobox").click();
    await page.getByRole("option",{name:memberName,exact:true}).click();
    await page.getByLabel(/Critérios de aprovação/).fill("Domínio disponível\nPágina acessível");
    await button(page,"Criar tarefa").click();
    await expect(button(page,"Conferir domínio")).toBeVisible();
    await page.screenshot({path:info.outputPath("projeto-equipe-light.png"),animations:"disabled"});
    await button(page,"Conferir domínio").click();
    await page.getByLabel("Evidência da entrega").fill("Rascunho da conferência");
    await page.getByLabel("Motivo do bloqueio").fill("Rascunho de impedimento");
    await other.goto(detail);
    await expect(button(other,"Conferir domínio")).toBeVisible();
    await expect(other.getByText(/Vídeo institucional/)).toHaveCount(0);
    await button(other,"Conferir domínio").press("Enter");
    await expect(button(other,"Aprovar entrega")).toHaveCount(0);
    await other.getByLabel("Motivo do bloqueio").fill("Aguardando acesso");
    await button(other,"Registrar bloqueio").click();
    await expect(other.getByText("Bloqueada",{exact:true})).toBeVisible();
    await other.screenshot({path:info.outputPath("projeto-equipe-dark.png"),animations:"disabled"});
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(sheet(page).getByText(/O projeto mudou/)).toBeVisible();
    await expect(page.getByLabel("Evidência da entrega")).toHaveValue("Rascunho da conferência");
    await expect(page.getByLabel("Motivo do bloqueio")).toHaveValue("Rascunho de impedimento");
    await expect(button(page,"Registrar bloqueio")).toBeDisabled();
    await expect(button(page,"Aprovar entrega")).toBeDisabled();
    await page.reload();
    await button(page,"Conferir domínio").click();
    await page.getByLabel("Como o bloqueio foi resolvido?").fill("Acesso restabelecido");
    await button(page,"Registrar resolução").click();
    await expect(sheet(page)).toHaveCount(0);
    await button(page,"Conferir domínio").click();
    await page.getByLabel("Página acessível").check();
    await expect(button(page,"Aprovar entrega")).toBeDisabled();
    await page.getByLabel("Domínio disponível").check();
    await page.getByLabel("Evidência da entrega").fill("Consulta ao domínio aprovada");
    await button(page,"Aprovar entrega").click();
    await expect(page.getByText("Concluída",{exact:true})).toBeVisible();
    await other.reload();
    await other.getByRole("tab",{name:"Atividade"}).click();
    await expect(other.getByText("Aprovou a entrega Conferir domínio")).toHaveCount(1);
    await button(page,"Participantes").click();
    await button(page,"Remover "+memberName).click();
    await expect(sheet(page)).toHaveCount(0);
    await other.reload();
    await expect(other.getByText(/Você não tem acesso/)).toBeVisible();
    await expect(other.getByText("Lançar site")).toHaveCount(0);
    await create("Cadastro para importar",true);
    const local = await page.evaluate(()=>localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith("directscal:initiatives:v1:"))!));
    expect(local).toContain("Cadastro para importar");
    await page.getByRole("table",{name:"Projetos"}).getByRole("button",{name:/Cadastro para importar/}).click();
    await button(page,"Importar projeto").click();
    await button(page,"Confirmar importação").click();
    await expect(page).toHaveURL(/iniciativas\/compartilhado-/);
    await expect(page.getByRole("heading",{name:"Cadastro para importar"})).toBeVisible();
    expect(await page.evaluate(()=>localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith("directscal:initiatives:v1:"))!))).toBe(local);
    await page.goto("/iniciativas");
    await expect(page.getByRole("table",{name:"Projetos"}).getByRole("button",{name:/Cadastro para importar.*Projeto/})).toHaveCount(1);
  } finally { await other.close(); }
});

test("Diálogo da VSL respeita permissão e recusa na demo", async ({page},info)=>{
  test.setTimeout(100000);
  await page.setViewportSize({width:1440,height:950});
  const posts:string[]=[];
  page.on("request",request=>{
    if(request.method()==="POST" && /slack|project-contacts|demo-task-followup/.test(request.url())) posts.push(request.url());
  });
  await page.goto("/demo/estudos/agentes?agente=projetos");
  const panel = page.getByRole("region",{name:"Acompanhamento pelo Slack"});
  const press = (name:string)=>panel.getByRole("button",{name,exact:true}).click();
  const permission = panel.getByRole("switch");
  const link = () => press("Enviar link fictício");
  const reset = () => press("Nova simulação");
  const reveal = () => page.getByText("Testar o acompanhamento",{exact:true}).click();
  await reveal();
  await press("Simular acompanhamento");
  await press("Responder “Está quase”");
  await expect(panel.getByText(/O roteiro já está disponível/)).toBeVisible();
  await link();
  await press("Revogar acesso");
  await expect(panel.getByText(/Acesso revogado/)).toBeVisible();
  await reset();
  await press("Simular 24 h sem resposta");
  await expect(panel.getByText(/sinalizada à liderança/)).toBeVisible();
  await reset();
  await link();
  await press("Recusar");
  await expect(panel.getByText("Histórico da tarefa")).toHaveCount(0);
  await reset();
  await link();
  await press("Confirmar relato");
  await expect(panel.getByText("A fazer",{exact:true})).toBeVisible();
  await expect(panel.getByText(/Simulação do Slack/)).toHaveCount(1);
  await permission.click();
  await reset();
  await press("Responder “Está quase”");
  await link();
  await expect(panel.getByText(/mover a VSL/)).toBeVisible();
  await panel.screenshot({path:info.outputPath("dialogo-claro.png")});
  await press("Confirmar relato");
  await expect(panel.getByText("Em revisão",{exact:true})).toBeVisible();
  await page.emulateMedia({colorScheme:"dark"});
  await page.reload();
  await reveal();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(panel.getByText("Em revisão",{exact:true})).toBeVisible();
  await expect(panel.getByText(/Simulação do Slack/)).toHaveCount(2);
  await expect(panel.getByText(/Atualizou o status/)).toHaveCount(1);
  await panel.screenshot({path:info.outputPath("dialogo-escuro.png")});
  expect(posts).toEqual([]);
});

test("Agente personalizado mantém preferências da empresa sem disparar contatos", async ({page,browser,baseURL},info)=>{
  test.setTimeout(100000);
  const sent:string[]=[];
  page.context().on("request",request=>{
    if(request.method()==="POST" && /slack|project-contacts/.test(request.url())) sent.push(request.url());
  });
  const name = "Coordenação de roteiro";
  const open = async (p:Page,label:string)=>{
    await p.getByRole("navigation",{name:"Agentes",exact:true}).getByRole("link",{name:label}).click();
    await expect(p.getByRole("heading",{name:label})).toBeVisible();
  };
  const click = (p:Page,label:string)=>p.getByRole("button",{name:label,exact:true}).click();
  await page.goto("/agentes");
  await click(page,"Novo");
  const form = page.getByRole("dialog");
  await expect(form.getByLabel("Nome",{exact:true})).toBeFocused();
  await form.getByLabel("Nome",{exact:true}).fill(name);
  await form.getByLabel("Função",{exact:true}).fill("Conferir roteiros");
  await expect(form.getByLabel("Nome",{exact:true})).toHaveValue(name);
  await expect(form.getByLabel("Função",{exact:true})).toHaveValue("Conferir roteiros");
  await click(page,"Criar agente");
  await open(page,name);
  await click(page,"Nova rotina");
  await expect(form.getByLabel("Nome da rotina")).toBeFocused();
  await form.getByLabel("Nome da rotina").fill("Revisar roteiro");
  await form.getByLabel("Pergunta inicial").fill("A copy está disponível?");
  await click(page,"Criar rotina");
  const toggle = page.getByLabel("Rotina ativa: Revisar roteiro");
  await expect(toggle).toBeChecked();
  const second = await page.context().newPage();
  const independent = await browser.newPage({baseURL,storageState:owner});
  const restricted = await browser.newPage({baseURL,storageState:member});
  try {
    await second.goto(page.url());
    await click(second,"Revisar roteiro");
    await second.getByLabel("Pergunta inicial").fill("Podemos revisar?");
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await click(second,"Salvar alterações");
    await expect(second.getByText(/catálogo mudou em outra aba/)).toBeVisible();
    await page.reload();
    await expect(toggle).not.toBeChecked();
    await expect(page.getByRole("cell",{name:"A copy está disponível?"})).toBeVisible();
    await independent.goto("/agentes");
    await expect(independent.getByRole("button",{name:"Novo",exact:true})).toBeEnabled();
    await open(independent,name);
    await click(independent,"Editar "+name);
    const editName = independent.getByLabel("Nome",{exact:true});
    const profileToggle = independent.getByRole("switch",{name:"Perfil ativo"});
    await expect(editName).toBeFocused();
    await editName.fill("Produção de roteiros");
    await independent.keyboard.press("Tab");
    await expect(independent.getByLabel("Função",{exact:true})).toBeFocused();
    await independent.keyboard.press("Tab");
    await expect(profileToggle).toBeFocused();
    await expect(profileToggle).toBeChecked();
    await independent.keyboard.press("Space");
    await expect(profileToggle).not.toBeChecked();
    await independent.screenshot({animations:"disabled",path:info.outputPath("agente-light.png")});
    await click(independent,"Salvar alterações");
    await expect(independent.getByText("Desativado",{exact:true})).toBeVisible();
    await page.emulateMedia({colorScheme:"dark"});
    await page.reload();
    await expect(page.getByText("Desativado",{exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Nova rotina"})).toHaveCount(0);
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({animations:"disabled",path:info.outputPath("agente-dark.png")});
    await click(page,"Editar Produção de roteiros");
    await page.getByRole("switch",{name:"Perfil ativo"}).click();
    await click(page,"Salvar alterações");
    await expect(toggle).toBeVisible();
    await expect(toggle).not.toBeChecked();
    const endpoint = "/api/operations/agents";
    expect((await restricted.request.get(endpoint)).status()).toBe(403);
    expect((await restricted.request.post(endpoint,{data:{}})).status()).toBe(403);
    const alien=await browser.newContext({baseURL,storageState:process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE});
    const peer=await browser.newContext({baseURL,storageState:process.env.DIRECTSCAL_E2E_COOWNER_STATE});
    try {
      const shared=await peer.request.get(endpoint);
      expect((await shared.json()).catalog.profiles[0].name).toBe("Produção de roteiros");
      const separate=await alien.request.get(endpoint);
      expect((await separate.json()).catalog.profiles).toEqual([]);
      expect((await alien.request.post(endpoint,{headers:{"X-Agent-Scope":shared.headers()["x-agent-scope"]},data:{}})).status()).toBe(409);
    } finally {await peer.close();await alien.close();}
    await restricted.goto("/agentes");
    await expect(restricted).toHaveURL(/\/inicio/);
    await page.goto("/demo/estudos/agentes");
    await expect(page.getByRole("button",{name:"Novo",exact:true})).toBeEnabled();
    await expect(page.getByText(name)).toHaveCount(0);
    expect(sent).toEqual([]);
  } finally {
    await Promise.all([second.close(),independent.close(),restricted.close()]);
  }
});

test("Guia da demo separa a simulação da versão publicada",async({page},info)=>{
  test.setTimeout(90000);
  await page.goto("/demo/evolucao");
  await expect(page.getByText(/A simulação não altera a Biblioteca/)).toBeVisible();
  const source = page.getByRole("list",{name:"Guias das intervenções"}).getByRole("link");
  await expect(source).toHaveAttribute("href",/^\/demo\/ativos-de-gestao\//);
  const destination = await source.getAttribute("href");
  await page.getByRole("button",{name:"Simular publicação do guia"}).click();
  const done=page.getByRole("button",{name:"Simulação registrada",exact:true});
  await expect(done).toBeDisabled();
  await page.reload();
  await expect(done).toBeDisabled();
  await expect(page.getByRole("button",{name:"Publicado",exact:true})).toHaveCount(0);
  for(const colorScheme of ["light","dark"] as const){
    await page.emulateMedia({colorScheme});
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    await done.scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath("guia-"+colorScheme+".png"),animations:"disabled"});
  }
  await expect(source).toHaveAttribute("href",destination!);
  await source.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(destination!);
  await expect(page.getByText("Objetivo",{exact:true}).first()).toBeVisible();
});

test("Checkout fictício protege origem, estorno e duplicidade",async({page},info)=>{
  test.setTimeout(120000);
  await page.setViewportSize({width:1440,height:1200});
  await page.emulateMedia({colorScheme:"light"});
  const sent:string[]=[];
  page.on("request",request=>{
    if(request.method()==="POST") sent.push(new URL(request.url()).pathname);
  });
  await page.goto("/demo/operacoes/esteiras/ads-prontos");
  const click=(name:string)=>page.getByRole("button",{name,exact:true}).click();
  await click("Meta Ads");
  await page.getByRole("tab",{name:"Performance"}).click();
  await click("Simular conciliação de vendas");
  const panel=page.getByRole("region",{name:"Checkout fictício"});
  const balance=panel.getByText(/Vendas vinculadas/);
  await click("Confirmar pedido 1");
  await click("Confirmar pedido 1");
  await expect(panel.getByRole("status")).toContainText("já processado");
  await expect(balance).toContainText("150,00");
  await click("Testar outra empresa");
  await expect(panel.getByRole("status")).toContainText("recusada");
  await click("Simular referência perdida");
  await expect(balance).toContainText("Sem atribuição · 1");
  await click("Confirmar pedido 2");
  await expect(balance).toContainText("300,00");
  await page.getByRole("tab",{name:"Publicações"}).click();
  await expect(panel).toBeHidden();
  await page.getByRole("tab",{name:"Performance"}).click();
  await expect(balance).toContainText("300,00");
  const orders = panel.getByRole("table",{name:"Pedidos do checkout fictício"});
  const row = (number:number) => orders.getByRole("row").filter({hasText:"Pedido "+number});
  await expect(orders.getByRole("row")).toHaveCount(4);
  await expect(row(1)).toContainText("Publicação 1");
  await expect(row(2)).toContainText("Publicação 2");
  await expect(row(3)).toContainText("Sem atribuição");
  await expect(row(4)).toHaveCount(0);
  await expect(balance).toContainText("Sem atribuição · 1 · R$ 150,00");
  const metric = (label:string) => panel.locator("dl div").filter({hasText:label}).locator("dd");
  await expect(metric("Gasto de mídia")).toHaveText("R$ 100,00");
  await expect(metric("Compras na Meta")).toHaveText("3");
  await expect(metric("CPA")).toHaveText("R$ 50,00");
  await expect(metric("ROAS")).toHaveText("3,00x");
  await click("Sincronizar exemplo");
  await click("Sincronizar exemplo");
  await expect(metric("ROAS")).toHaveText("3,00x");
  await panel.screenshot({path:info.outputPath("checkout-light.png")});
  await panel.getByLabel("Gasto zero").check();
  await expect(metric("ROAS")).toHaveText("—");
  await expect(metric("CPA")).toHaveText("R$ 0,00");
  await panel.getByLabel("Gasto zero").uncheck();
  await panel.getByLabel("Revogar conta 2").check();
  await expect(metric("CPA")).toHaveText("—");
  await expect(metric("Gasto de mídia")).toHaveText("—");
  await expect(balance).toContainText("300,00");
  await page.emulateMedia({colorScheme:"dark"});
  await expect(page.locator("html")).toHaveClass(/dark/);
  await panel.screenshot({path:info.outputPath("checkout-dark.png")});
  await panel.getByLabel("Revogar conta 2").uncheck();
  await click("Estornar pedido 1");
  await expect(metric("ROAS")).toHaveText("1,50x");
  await expect(metric("CPA")).toHaveText("R$ 100,00");
  await click("Confirmar pedido 1");
  await expect(balance).toContainText("150,00");
  await expect(row(1)).toContainText("Estornado");
  await click("Cancelar pedido 3");
  await expect(row(3)).toContainText("Cancelado");
  await expect(panel.getByRole("status")).toContainText("Cancelado · Pedido 3");
  await expect(balance).toContainText("Sem atribuição · 0 · R$ 0,00");
  await expect(metric("ROAS")).toHaveText("1,50x");
  await click("Simular referência perdida");
  await expect(row(3)).toContainText("Cancelado");
  await click("Estornar pedido 2");
  await click("Confirmar pedido 2");
  await expect(row(2)).toContainText("Estornado");
  await expect(balance).toContainText("Vendas vinculadas · 0 · R$ 0,00");
  await expect(metric("CPA")).toHaveText("—");
  await expect(metric("ROAS")).toHaveText("0,00x");
  await expect(metric("Compras na Meta")).toHaveText("3");
  await panel.screenshot({path:info.outputPath("checkout-reversoes.png")});
  await click("Reiniciar exemplo");
  await expect(orders).toHaveCount(0);
  await click("Confirmar pedido 1");
  await click("Cancelar pedido 1");
  await expect(balance).toContainText("Vendas vinculadas · 0");
  expect(sent).toEqual([]);
});

test("Perfil personalizado na demo preserva rotinas e protege edições concorrentes", async ({page},info)=>{
  test.setTimeout(100000);
  const sends:string[]=[];
  page.context().on("request",request=>{
    if(request.method()==="POST" && /slack|project-contacts/.test(request.url())) sends.push(request.url());
  });
  const button = (p:Page,name:string)=>p.getByRole("button",{name,exact:true});
  const name = (p:Page)=>p.getByRole("dialog").getByLabel("Nome",{exact:true});
  const active = page.getByRole("switch",{name:"Perfil ativo"});
  await page.emulateMedia({colorScheme:"light"});
  await page.goto("/demo/estudos/agentes");
  await expect(page.getByRole("button",{name:/Editar Gestor de/})).toHaveCount(0);
  await button(page,"Novo").click();
  await name(page).fill("Qualidade");
  await page.getByLabel("Função",{exact:true}).fill("Revisa entregas");
  await button(page,"Criar agente").click();
  await page.getByRole("navigation",{name:"Agentes",exact:true}).getByRole("link",{name:"Qualidade"}).click();
  await expect(page.getByRole("heading",{name:"Qualidade"})).toBeVisible();
  await button(page,"Nova rotina").click();
  await page.getByLabel("Nome da rotina").fill("Revisão do roteiro");
  await button(page,"Criar rotina").click();
  const other = await page.context().newPage();
  await other.goto(page.url());
  await button(other,"Editar Qualidade").click();
  await name(other).fill("Rascunho");
  await button(page,"Editar Qualidade").press("Enter");
  await expect(name(page)).toHaveValue("Qualidade");
  await name(page).fill("Gestor de projetos");
  await button(page,"Salvar alterações").click();
  await expect(page.getByRole("dialog")).toContainText("Já existe");
  await name(page).fill("Qualidade editorial");
  await page.getByLabel("Função",{exact:true}).fill("Confere os roteiros");
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveCount(0);
  await active.press("Space");
  await expect(active).not.toBeChecked();
  await page.screenshot({animations:"disabled",path:info.outputPath("perfil-light.png")});
  await button(page,"Salvar alterações").click();
  await expect(page.getByText("Desativado",{exact:true})).toBeVisible();
  await button(other,"Salvar alterações").click();
  await expect(other.getByRole("dialog")).toContainText("mudou em outra aba");
  await expect(name(other)).toHaveValue("Rascunho");
  await other.close();
  await page.emulateMedia({colorScheme:"dark"});
  await page.reload();
  await expect(page.getByText("Confere os roteiros").first()).toBeVisible();
  await expect(button(page,"Nova rotina")).toHaveCount(0);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({animations:"disabled",path:info.outputPath("perfil-dark.png")});
  await button(page,"Editar Qualidade editorial").click();
  await expect(active).not.toBeChecked();
  await active.click();
  await button(page,"Salvar alterações").click();
  await expect(button(page,"Revisão do roteiro")).toBeVisible();
  await page.evaluate(()=>sessionStorage.setItem("symbach:demo:preview-person","visitor"));
  await page.reload();
  await expect(page.getByText(/Área restrita ao dono/)).toBeVisible();
  await expect(page.getByRole("navigation",{name:"Agentes",exact:true})).toHaveCount(0);
  expect(sends).toEqual([]);
});

test("Perfil personalizado na demo aceita catálogo antigo e serializa gravações simultâneas", async ({page})=>{
  const key = "symbach:agents:demo:catalog";
  await page.goto("/demo/estudos/agentes");
  await page.evaluate(key=>localStorage.setItem(key,JSON.stringify([
    {id:crypto.randomUUID(),name:"Revisão",description:"Revisa documentos"},
  ])),key);
  const other = await page.context().newPage();
  const tabs=[page,other];
  await Promise.all(tabs.map(async (tab,index)=>{
    await tab.goto("/demo/estudos/agentes");
    await tab.getByRole("navigation",{name:"Agentes",exact:true}).getByRole("link",{name:"Revisão"}).click();
    await tab.getByRole("button",{name:"Editar Revisão"}).click();
    await expect(tab.getByRole("switch",{name:"Perfil ativo"})).toBeChecked();
    await tab.getByRole("dialog").getByLabel("Nome",{exact:true}).fill("Controle "+index);
  }));
  await Promise.all(tabs.map(tab=>tab.getByRole("button",{name:"Salvar alterações"}).click()));
  await expect.poll(async ()=>Promise.all(tabs.map(tab=>tab.getByText(/Este agente mudou em outra aba/).count()))
    .then(counts=>counts[0]+counts[1])).toBe(1);
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),key);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({active:true,revision:1,name:expect.stringMatching(/^Controle [01]$/)});
  await other.close();
});

test("Agentes isolam o catálogo e os contatos após troca de conta", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(90000);
  const outside = process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE;
  test.skip(!outside, "Requer outra empresa");
  const other = await browser.newContext({ baseURL, storageState: outside });
  const agents = "/api/operations/agents";
  const contacts = "/api/operations/project-contacts";
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const alert = page.getByRole("alert").filter({ hasText: "A sessão mudou" });
  const ownerCookies = await page.context().cookies();
  const change = async () => {
    await page.context().clearCookies();
    await page.context().addCookies(await other.cookies());
  };
  try {
    const catalog = await page.request.get(agents);
    const headers = { "X-Agent-Scope": catalog.headers()["x-agent-scope"] };
    const before = await (await other.request.get(agents)).json();
    await page.goto("/agentes?agente=projetos");
    const consult = button("Consultar tarefas");
    await expect(consult).toBeVisible();
    const read = page.waitForResponse(r => r.url().endsWith(contacts));
    await consult.click();
    expect((await read).status()).toBe(200);
    await expect(consult).toBeEnabled();
    await change();
    const refused = page.waitForResponse(r => r.url().endsWith(contacts));
    await consult.click();
    const response = await refused;
    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({ code: "session_changed" });
    await expect(alert).toBeVisible();
    await expect(consult).toHaveCount(0);
    const deniedWrite = await other.request.post(contacts, { headers, data: { action: "stop", id: crypto.randomUUID() } });
    expect(deniedWrite.status()).toBe(409);
    expect(await deniedWrite.json()).toMatchObject({ code: "session_changed" });
    await page.context().clearCookies();
    await page.context().addCookies(ownerCookies);
    await page.goto("/agentes");
    await button("Novo").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Nome", { exact: true })).toBeFocused();
    await dialog.getByLabel("Nome", { exact: true }).fill("Perfil da conta original");
    await dialog.getByLabel("Função", { exact: true }).fill("Revisar entregas");
    await change();
    await button("Criar agente").click();
    await expect(alert).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(button("Novo")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("agentes-sessao.png"), animations: "disabled" });
    expect(await (await other.request.get(agents)).json()).toEqual(before);
    await page.context().clearCookies();
    await page.context().addCookies(ownerCookies);
    expect(await (await page.request.get(agents)).json()).toEqual(await catalog.json());
  } finally { await other.close(); }
});

test("Agente personalizado importa uma vez sem substituir o perfil nativo",async({page},info)=>{
  test.setTimeout(90000);
  const key="symbach:agents:"+process.env.DIRECTSCAL_E2E_AGENT_LEGACY+":";
  const profile={id:crypto.randomUUID(),name:"Conferência local",description:"Revisa o prazo"};
  const routine={id:"original",name:"Rever prazo",days:[0],times:["10:00"],question:"Foi entregue?",active:true,blockers:true,confirm:true};
  const path="/api/operations/agents";
  await page.goto("/agentes");
  await page.evaluate(({key,profile,routine})=>{
    localStorage.setItem(key+"catalog",JSON.stringify([profile]));
    localStorage.setItem(key+profile.id,JSON.stringify([routine]));
    localStorage.setItem(key+"rotinas",JSON.stringify([routine]));
  },{key,profile,routine});
  await page.reload();
  const press=(name:string)=>page.getByRole("button",{name,exact:true}).click();
  await press("Importar deste navegador");
  const before=await page.request.get(path);
  const headers={"X-Agent-Scope":before.headers()["x-agent-scope"]};
  const {revision,catalog}=await before.json();
  expect(JSON.stringify(catalog)).not.toContain(profile.name);
  const change={action:"import",confirmed:true,source:{type:"custom",profile,routines:[routine]}};
  expect((await page.request.post(path,{headers,data:{revision,change:{...change,confirmed:false}}})).status()).toBe(400);
  await page.screenshot({animations:"disabled",path:info.outputPath("importar-perfil.png")});
  await press("Importar "+profile.name);
  await expect(page.getByRole("button",{name:"Importar "+profile.name})).toHaveCount(0);
  const replay=await page.request.post(path,{headers,data:{revision,change}});
  expect(replay.status()).toBe(200);
  expect((await replay.json()).revision).toBe(revision+1);
  await press("Importar Gestor de rotinas");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("navigation",{name:"Agentes",exact:true}).getByRole("link",{name:profile.name})).toBeVisible();
  await expect(page.getByRole("button",{name:"Importar deste navegador"})).toHaveCount(0);
  expect(await page.evaluate(key=>localStorage.getItem(key+"catalog"),key)).toEqual(JSON.stringify([profile]));
  const result=await (await page.request.get(path)).json();
  const custom=result.catalog.profiles.filter((item:{name:string})=>item.name===profile.name);
  expect(custom).toHaveLength(1);
  expect(custom[0].active).toBe(false);
  expect(result.catalog.routines[custom[0].id][0].active).toBe(false);
  expect(result.catalog.routines.rotinas.map((row:{active:boolean})=>row.active)).toEqual([true,false]);
  expect((await page.request.post(path,{headers,data:{revision:result.revision,change:{action:"routine",id:custom[0].id,routine}}})).status()).toBe(403);
  expect((await page.request.post(path,{headers,data:{revision:result.revision,change:{action:"edit",id:"projetos",active:false,profile:{name:"Teste",description:"Teste"}}}})).status()).toBe(400);
});

test("Agenda da VSL compara horários da rotina sem agendar contatos",async({page},info)=>{
  test.setTimeout(100000);
  const sends:string[]=[];
  page.on("request",request=>{
    if(request.method()==="POST" && /slack|project-contacts|operations\/agents/.test(request.url())) sends.push(request.url());
  });
  await page.clock.setFixedTime(new Date("2030-01-07T11:00:00Z"));
  await page.setViewportSize({width:1440,height:1050});
  await page.emulateMedia({colorScheme:"light"});
  await page.goto("/demo/estudos/agentes?agente=projetos");
  await page.getByText("Testar o acompanhamento",{exact:true}).click();
  await page.getByRole("button",{name:"Acompanhamento de tarefas"}).click();
  const editor=page.getByRole("dialog");
  await editor.getByLabel("Horário de Brasília").fill("16:00");
  await editor.getByText("Adicionar horário").click();
  await editor.getByLabel("Horário de Brasília 2").fill("10:00");
  await editor.getByRole("button",{name:"Salvar alterações"}).click();
  const area=page.getByRole("region",{name:"Prévia da agenda"});
  await expect(editor).toBeHidden();
  const compare=area.getByRole("button",{name:"Comparar horários"});
  await compare.focus();
  await expect(compare).toBeFocused();
  await page.keyboard.press("Enter");
  const slots=area.getByRole("table");
  const first=slots.getByRole("row").nth(1);
  const second=slots.getByRole("row").nth(2);
  await expect(first).toContainText("10:00");
  await expect(second).toContainText("16:00");
  await expect(second.getByRole("cell")).toHaveText([/16:00/,"Limite da versão","Previsto"]);
  const choose=async(name:string)=>{
    await area.getByRole("combobox",{name:"Após o primeiro contato"}).click();
    await page.getByRole("option",{name,exact:true}).click();
  };
  await choose("Sem resposta");
  await expect(second.getByRole("cell")).toHaveText([/16:00/,"Limite da versão","Previsto"]);
  await page.screenshot({path:info.outputPath("agenda-light.png"),animations:"disabled"});
  for(const [choice,result] of [["Feriado no próximo horário","Feriado"],["Cota diária esgotada","Cota esgotada"],["Acesso revogado","Acesso revogado"],["Tarefa alterada","Reavaliar tarefa"],["Entrega incerta","Previsto"]]){
    await choose(choice);
    await expect(second.getByRole("cell")).toHaveText([/16:00/,"Limite da versão",result]);
  }
  await page.emulateMedia({colorScheme:"dark"});
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({path:info.outputPath("agenda-dark.png"),animations:"disabled"});
  const active=page.getByLabel("Rotina ativa: Acompanhamento de tarefas");
  await active.click();
  await expect(area.getByText(/Rotina desativada/)).toBeVisible();
  await expect(slots).toHaveCount(0);
  await active.click();
  await expect(slots.getByRole("row")).toHaveCount(4);
  await page.reload();
  await page.getByText("Testar o acompanhamento",{exact:true}).click();
  await area.getByRole("button",{name:"Comparar horários"}).click();
  await expect(second).toContainText("16:00");
  await area.getByText("Consultar tarefas").click();
  await area.getByRole("combobox",{name:"Tarefa para acompanhar"}).click();
  await page.getByRole("option",{name:/Projetos ·/}).click();
  await area.getByRole("combobox",{name:"Rotina de projetos"}).click();
  await page.getByRole("option",{name:"Acompanhamento de tarefas"}).click();
  await area.getByLabel("Repetir nos horários da rotina").check();
  await expect(area.getByText(/Primeiro horário previsto/)).toContainText(/07\/01\/2030.*10:00/);
  await area.getByText("Excluir feriado ou outra data").click();
  await area.getByLabel("Data sem contato").fill("2030-01-07");
  await expect(area.getByText(/Primeiro horário previsto/)).toContainText(/08\/01\/2030.*10:00/);
  await area.getByText("Autorizar contatos recorrentes").click();
  await expect(area.getByText(/08\/01\/2030.*10:00 \(Brasília\) · agendado/)).toBeVisible();
  await area.getByText("Suspender recorrência").click();
  await expect(area.getByText(/suspenso · Acompanhamento/)).toBeVisible();
  expect(sends).toEqual([]);
});

test("Alerta da operação abre a etapa e limpa o recorte na demo",async({page},info)=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1440,height:960});
  await page.emulateMedia({colorScheme:"dark"});
  await page.goto("/demo");
  const alert=page.locator('a[href*="alerta="]').first();
  await expect(alert).toBeVisible();
  const href=await alert.getAttribute("href");
  await alert.click();
  const clear=page.getByRole("link",{name:/Limpar alerta/});
  await expect(clear).toBeVisible();
  await expect(clear).toHaveAttribute("href",href!.split("?")[0]);
  await page.screenshot({path:info.outputPath("alerta-demo.png"),animations:"disabled"});
  await clear.press("Enter");
  await expect(clear).toHaveCount(0);
});

test(
  "Iniciativas mede entregas da semana sem duplicar vínculos e respeita a revogação",
  { tag: "@biblioteca" },
  async ({ page, browser, baseURL }, info) => {
    test.setTimeout(120000);
    const other = await browser.newPage({ baseURL, storageState: member, colorScheme: "dark" });
    const api = "/api/operations/";
    const projects = api + "projects";
    const initial = await page.request.get(projects);
    const scope = initial.headers()["x-project-scope"];
    const { actor } = await initial.json();
    const participant = (await (await other.request.get(projects)).json()).actor;
    const command = async (data: object) => {
      const result = await page.request.post(projects, {
        headers: { "X-Project-Scope": scope },
        data: { requestId: crypto.randomUUID(), ...data },
      });
      expect(result.status(), await result.text()).toBe(200);
      return (await result.json()).projects[0];
    };
    const create = (title: string) =>
      command({
        action: "create",
        fields: {
          kind: "website",
          owner: "Equipe semanal",
          title,
          deadline: "",
          status: "em_andamento",
          objective: "",
        },
      });
    const stages = ["Em produção", "Entregue"].map((title, index) => ({
      id: crypto.randomUUID(),
      title,
      completed: !!index,
    }));
    const pipeline = { title: "Campanha da semana", stages, participants: { [participant]: "member" } };
    const { id: pipelineId } = await (
      await page.request.post(api + "pipelines", { data: { ...pipeline, action: "create" } })
    ).json();
    const work = {
      pipelineId,
      stageId: stages[0].id,
      kind: "task",
      taskType: "operational",
      offerId: null,
      title: "Vídeo semanal",
      deadline: "2027-01-01",
    };
    const [item] = await (
      await page.request.post(api + "items", { data: [{ ...work, action: "create" }] })
    ).json();
    const search = (p: Page) => p.getByRole("searchbox", { name: "Buscar iniciativas" });
    const metric = (p: Page) =>
      p.locator('[data-slot="card"]').filter({ has: p.getByText("Entregas da semana", { exact: true }) });
    const open = async (p: Page) => {
      await p.goto("/iniciativas");
      await search(p).fill("Equipe semanal");
      await expect(p.getByText("Projeto semanal Alfa", { exact: true }).first()).toBeVisible();
    };
    try {
      for (const p of [page, other]) {
        await p.setViewportSize({ width: 1440, height: 900 });
        await p.clock.setFixedTime(new Date("2026-12-30T12:00:00"));
      }
      await page.emulateMedia({ colorScheme: "light" });
      const { id } = await create("Projeto semanal Alfa");
      const second = await create("Projeto semanal Beta");
      await command({ action: "access", id, version: 1, enabled: true, participant });
      await command({ action: "link", id, version: 2, item: item.id });
      await command({ action: "link", id: second.id, version: 1, item: item.id });
      const criteria = ["Revisar o domínio"];
      let version = 3;
      const add = (title: string, deadline: string) =>
        command({ action: "add", id, version: version++, assignee: actor, title, criteria, deadline });
      const taskId = (await add("Domínio semanal", "2026-12-28")).tasks[0].id;
      await add("Fim de semana", "2027-01-02");
      await add("Domingo anterior", "2026-12-27");
      await add("Entrega futura", "2027-01-04");
      await add("Sem data", "");
      await command({
        action: "block",
        id,
        version: version++,
        taskId,
        reason: "Aguardando o registro do domínio",
      });
      await open(page);
      await expect(metric(page)).toContainText("0 / 2");
      await page
        .getByRole("table", { name: "Projetos" })
        .getByRole("button", { name: /Projeto semanal Alfa/ })
        .click();
      await expect(page.getByRole("dialog")).toContainText("Aguardando o registro do domínio");
      await page.screenshot({ path: info.outputPath("impedimento-claro.png"), animations: "disabled" });
      await page.keyboard.press("Escape");
      await command({ action: "resolve", id, version: version++, taskId, resolution: "Registro liberado" });
      await command({
        action: "approve",
        id,
        version: version++,
        taskId,
        checked: criteria,
        evidence: "Domínio ativo",
      });
      await open(page);
      await expect(metric(page)).toContainText("1 / 2");
      await expect(page.getByText("· bloqueado", { exact: true })).toHaveCount(0);
      await page.screenshot({ path: info.outputPath("entregas-claro.png"), animations: "disabled" });
      await search(page).fill("Projeto semanal Beta");
      await expect(metric(page)).toContainText("0 / 1");
      expect(
        (
          await page.request.patch(api + "items", {
            data: [{ ...work, ...item, action: "update", stageId: stages[1].id }],
          })
        ).status(),
      ).toBe(200);
      await open(other);
      await expect(metric(other)).toContainText("2 / 2");
      await other.screenshot({ path: info.outputPath("entregas-escuro.png"), animations: "disabled" });
      expect(
        (
          await page.request.patch(api + "pipelines", {
            data: { ...pipeline, id: pipelineId, version: 1, action: "update", participants: {} },
          })
        ).status(),
      ).toBe(200);
      await open(other);
      await expect(metric(other)).toContainText("1 / 1");
      await other.clock.setFixedTime(new Date("2027-01-04T12:00:00"));
      await open(other);
      await expect(metric(other)).toContainText("0 / 1");
      await other.clock.setFixedTime(new Date("2027-01-11T12:00:00"));
      await open(other);
      await expect(metric(other)).toContainText("Sem entregas previstas");
      await other.route("**/api/operations/projects", (route) =>
        route.fulfill({ status: 503, json: { message: "Consulta indisponível." } }),
      );
      await other.reload();
      await expect(other.getByText("Consulta indisponível.", { exact: false })).toBeVisible();
      await expect(metric(other)).toContainText("Sem dados de entregas");
      await expect(other.getByText("Projeto semanal Alfa", { exact: true })).toHaveCount(0);
    } finally {
      await other.close();
    }
  },
);

test("evolução recusa proposta aberta por outro dono mesmo com a mesma revisão", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(100000);
  const original = await browser.newContext({ baseURL, storageState: owner });
  const coowner = await browser.newContext({
    baseURL,
    storageState: process.env.DIRECTSCAL_E2E_COOWNER_STATE,
  });
  const foreign = await browser.newContext({
    baseURL,
    storageState: process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE,
  });
  const api = "/api/operations/evolution";
  const read = async () => {
    const response = await page.request.get(api);
    expect(response.status()).toBe(200);
    return response.json();
  };
  try {
    const stages = [{ id: crypto.randomUUID(), title: "Entrada" }];
    const pipeline = await page.request.post("/api/operations/pipelines", {
      data: { action: "create", title: "Mudança de sessão", stages, participants: {} },
    });
    const { id: pipelineId } = await pipeline.json();
    expect(
      (
        await page.request.post("/api/operations/items", {
          data: [
            {
              pipelineId,
              stageId: stages[0].id,
              action: "create",
              kind: "offer",
              title: "Oferta de revisão",
              productId: null,
            },
          ],
        })
      ).status(),
    ).toBe(201);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/evolucao?secao=aprovacoes");
    await page.getByRole("button", { name: "Iniciar plano", exact: true }).click();
    const allow = page.getByRole("button", { name: "Permitir uma vez", exact: true });
    await expect(allow).toBeEnabled();
    const before = await read();
    const initial = await page.request.get(api);
    const prior = initial.headers()["x-evolution-scope"];
    await page.context().clearCookies();
    await page.context().addCookies(await coowner.cookies());
    const response = page.waitForResponse((r) => r.url().endsWith(api) && r.request().method() === "POST");
    await allow.click();
    expect((await response).status()).toBe(403);
    await expect(page.getByRole("alert").filter({ hasText: "A sessão mudou" })).toBeVisible();
    await expect(allow).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("aprovacao-sessao.png"), animations: "disabled" });
    const after = await read();
    expect(after.revision).toBe(before.revision);
    expect(after.history.at(-1).entry).toEqual(before.history.at(-1).entry);
    expect(prior).toBeTruthy();
    const headers = { "X-Evolution-Scope": prior };
    expect((await coowner.request.get(api, { headers })).status()).toBe(403);
    expect((await foreign.request.get(api, { headers })).status()).toBe(403);
    const elsewhere = await (await foreign.request.get(api)).json();
    const stale = await foreign.request.post(api, {
      headers,
      data: { revision: elsewhere.revision, command: { action: "publishGuide" } },
    });
    expect(stale.status()).toBe(403);
    expect(await (await foreign.request.get(api)).json()).toEqual(elsewhere);
    await page.getByRole("button", { name: "Recarregar" }).click();
    await expect(allow).toBeEnabled();
    await allow.click();
    await expect(page.getByRole("button", { name: "Executar uma vez" })).toBeVisible();
    expect((await read()).history.at(-1)).toMatchObject({ mine: true, entry: { event: "grant", spent: 0 } });
    const authorized = await read();
    const data = { revision: authorized.revision, command: { action: "execute" } };
    expect((await original.request.post(api, { headers, data })).status()).toBe(409);
    expect(await read()).toEqual(authorized);
    const scope = (await coowner.request.get(api)).headers()["x-evolution-scope"];
    const execute = () => coowner.request.post(api, { headers: { "X-Evolution-Scope": scope }, data });
    const results = await Promise.all([execute(), execute()]);
    expect(results.map((r) => r.status()).sort()).toEqual([200, 409]);
    const afterRun = await read();
    expect(afterRun.revision).toBe(authorized.revision + 1);
    expect(afterRun.history.at(-1).entry).toMatchObject({ event: "execute", spent: 1, step: 1 });
    await page.reload();
    await page.getByRole("button", { name: "Cancelar objetivo" }).click();
    await expect(page.getByRole("button", { name: "Iniciar plano" })).toBeVisible();
  } finally {
    await Promise.all([original.close(), coowner.close(), foreign.close()]);
  }
});

test("evolução confere autoria entre donos e formulário da linha de base com a demo", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(110000);
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(45000);
  const route = "/evolucao?secao=referencias&base=2025-10";
  const other = await browser.newPage({ baseURL, storageState: process.env.DIRECTSCAL_E2E_COOWNER_STATE });
  const demo = await page.context().newPage();
  const layout = async (screen: Page) => {
    const dialog = screen.getByRole("dialog");
    return evolutionLayout(screen, {
      dialog,
      title: dialog.getByRole("heading", { name: "Volume · Copy" }),
      grade: dialog.getByRole("combobox", { name: "Confiabilidade" }),
      value: dialog.getByLabel("Valor", { exact: true }),
      sample: dialog.getByLabel("Amostra", { exact: true }),
      source: dialog.getByLabel("Fonte", { exact: true }),
      limit: dialog.getByLabel("Limite da leitura"),
      save: dialog.getByRole("button", { name: "Salvar referência" }),
      history: dialog.getByRole("heading", { name: "Histórico" }),
    });
  };
  const edit = async (screen: Page, action: string) =>
    screen.getByRole("button", { name: action + " Volume", exact: true }).click();
  const save = async (screen: Page) => screen.getByRole("button", { name: "Salvar referência" }).click();
  const pick = async (screen: Page, grade: string) => {
    await screen.getByRole("combobox", { name: "Confiabilidade" }).click();
    await screen.getByRole("option", { name: grade, exact: true }).click();
  };
  try {
    for (const screen of [page, demo]) await screen.setViewportSize({ width: 1440, height: 900 });
    await page.goto(route);
    await edit(page, "Registrar");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Outubro de 2025 · peças");
    await expect(dialog.getByLabel("Valor", { exact: true })).toBeHidden();
    await pick(page, "A · Medido");
    await dialog.getByLabel("Valor", { exact: true }).fill("40");
    await dialog.getByLabel("Amostra", { exact: true }).fill("40");
    await dialog.getByLabel("Fonte", { exact: true }).fill("Controle editorial");
    await dialog.getByLabel("Limite da leitura").fill("Somente peças concluídas");
    await save(page);
    await expect(dialog).toHaveCount(0);
    await Promise.all([page.reload(), other.goto(route)]);
    await edit(other, "Revisar");
    await expect(other.getByRole("dialog")).toContainText("Ajuste manual · Outro dono");
    await edit(page, "Revisar");
    await expect(dialog).toContainText("Ajuste manual · Você");
    const capture = async (screen: Page) => {
      const themes = [];
      for (const colorScheme of ["light", "dark"] as const) {
        await screen.emulateMedia({ colorScheme });
        await expect(screen.locator("html")).toHaveClass(new RegExp(colorScheme));
        const sheet = screen.getByRole("dialog");
        await expect(sheet).toBeInViewport({ ratio: 0.99 });
        await expect(sheet).not.toHaveAttribute("data-starting-style");
        await expect.poll(() => sheet.evaluate((node) => node.getAnimations().length)).toBe(0);
        await sheet.getByLabel("Valor", { exact: true }).click({ trial: true });
        await screen.screenshot({
          path: info.outputPath("linha-" + (screen === page ? "painel-" : "demo-") + colorScheme + ".png"),
          animations: "disabled",
        });
        themes.push(await layout(screen));
      }
      return themes;
    };
    const panelLayout = await capture(page);
    await dialog.getByLabel("Valor", { exact: true }).fill("52");
    await pick(other, "B · Reconstruído");
    await other.getByLabel("Valor", { exact: true }).fill("45");
    await save(other);
    await expect(other.getByText("45 peças", { exact: true })).toBeVisible();
    await expect(dialog.getByLabel("Valor",{exact:true})).toHaveValue("52");
    await save(page);
    await expect(dialog.getByRole("alert")).toContainText("Os dados mudaram");
    await expect(dialog.getByLabel("Valor", { exact: true })).toHaveValue("52");
    await page.reload();
    await edit(page, "Revisar");
    await expect(dialog).toContainText(/45.*Outro dono.*Reconstruído.*40.*Você/);
    await pick(page, "Indisponível");
    await expect(dialog.getByLabel("Valor", { exact: true })).toBeHidden();
    await save(page);
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("row").filter({ hasText: "Volume" }).first()).toContainText("Indisponível");
    await edit(page, "Registrar");
    await expect(dialog).toContainText(/Sem fonte · amostra —.*45.*40/);
    await page.keyboard.press("Escape");
    await page.getByText("Histórico de revisões", { exact: true }).click();
    await expect(page.locator("details[open] tbody tr")).toHaveCount(3);
    await expect(page.locator("details[open] tbody tr").nth(1)).toContainText("Outro dono");
    await demo.goto("/demo/evolucao?secao=referencias");
    await edit(demo, "Revisar");
    expect(panelLayout).toEqual(await capture(demo));
  } finally {
    await Promise.all([other.close(), demo.close()]);
  }
});

test("Resposta na demo mantém a menção antes do primeiro caractere", async ({page}, info) => {
  test.setTimeout(120000);
  const writes: string[] = [];
  page.on("request", request => {
    if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith("/api/"))
      writes.push(new URL(request.url()).pathname);
  });
  await page.goto("/demo");
  await page.getByRole("navigation", {name:"Navegação principal"}).getByRole("link",{name:"Ofertas",exact:true}).click();
  await page.getByRole("table",{name:"Ofertas"}).getByRole("button",{name:"Atlas Essencial",exact:true}).click();
  await page.getByRole("list",{name:"Decisões da oferta"}).getByRole("button",{name:"Abrir a tarefa Criativo 01 · Hook de problema"}).first().click();
  const panel = page.getByRole("dialog");
  const draft = panel.getByRole("textbox",{name:"Novo comentário",exact:true});
  await draft.fill("Revisar texto");
  await draft.selectText();
  await draft.press("ArrowLeft");
  expect(await draft.evaluate((field:HTMLTextAreaElement)=>field.selectionStart)).toBe(0);
  await panel.getByRole("button",{name:"Mencionar pessoa"}).click();
  await page.getByRole("menuitem",{name:"Diego Martins",exact:true}).click();
  await expect(draft).toHaveValue("@Diego Martins Revisar texto");
  await expect(draft).toBeFocused();
  await draft.pressSequentially("hoje ");
  await expect(draft).toHaveValue("@Diego Martins hoje Revisar texto");
  await draft.fill("");
  const replies = panel.getByRole("list",{name:"Respostas a Marina Alves"}).filter({hasText:"Ajusto o orçamento"});
  await replies.getByRole("listitem").filter({hasText:"Ajusto o orçamento"}).getByRole("button",{name:"Responder",exact:true}).click();
  const reply = replies.getByRole("textbox",{name:"Responder a Diego Martins"});
  await expect(reply).toBeFocused();
  await expect(reply).toHaveValue("@Diego Martins ");
  await reply.pressSequentially("Obrigado pela revisão");
  await expect(reply).toHaveValue("@Diego Martins Obrigado pela revisão");
  for (const colorScheme of ["light","dark"] as const) {
    await page.emulateMedia({colorScheme});
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    await reply.scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath("resposta-demo-"+colorScheme+".png"),animations:"disabled"});
  }
  await reply.press("Control+Enter");
  await expect(replies).toContainText("@Diego Martins Obrigado pela revisão");
  expect(writes).toEqual([]);
});

test("Anexos privados descartam falha após gravar e bloqueiam o link antigo", async ({page,browser,baseURL},info) => {
  test.setTimeout(120000);
  const api = "/api/operations/";
  const {people} = await (await page.request.get(api+"pipelines")).json();
  const participant = people.find((person:{name:string}) => person.name === memberName);
  const stageId = crypto.randomUUID();
  const config = {title:"Envios "+Date.now(),stages:[{id:stageId,title:"Nova"}],properties:[],
    participants:{[participant.id]:"member"}};
  const created = await page.request.post(api+"pipelines",{data:{action:"create",...config}});
  expect(created.status()).toBe(201);
  const {id:pipelineId} = await created.json();
  const title = "Conferir os anexos";
  const task = await page.request.post(api+"items",{data:[{
    action:"create",pipelineId,stageId,kind:"task",taskType:"operational",offerId:null,title,
  }]});
  expect(task.status()).toBe(201);
  const [{id}] = await task.json();
  const endpoint = api+"attachments?itemId="+id;
  const path = "/operacoes/esteiras?esteira="+pipelineId;
  const other = await browser.newPage({baseURL,storageState:member,colorScheme:"dark"});
  const list = async () => attachmentList.parse(await (await page.request.get(endpoint)).json());
  const file = (name:string) => ({name,mimeType:"text/plain",buffer:Buffer.from("Texto de teste")});
  const panel = page.getByRole("region",{name:"Anexos",exact:true});
  const picker = panel.getByLabel("Selecionar anexo");
  try {
    await page.goto(path);
    await page.getByRole("button",{name:title,exact:true}).click();
    const chooser = page.waitForEvent("filechooser");
    await taskAction(page, "Anexar arquivo");
    await (await chooser).setFiles({...file("grande.txt"),buffer:Buffer.alloc(attachmentLimit+1,65)});
    await expect(panel.getByRole("alert")).toContainText("4 MiB");
    for (const [name, status] of [["falso.pdf",415],["falha-apos-inserir.txt",503]] as const) {
      const result = page.waitForResponse(r => r.request().method()==="POST" && r.url().endsWith(endpoint));
      await picker.setInputFiles({...file(name),mimeType:status===415?"application/pdf":"text/plain"});
      expect((await result).status()).toBe(status);
      await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
        status===415 ? "O conteúdo não corresponde ao formato informado" : "Não foi possível confirmar o envio");
      await expect(panel.getByRole("button",{name:/Baixar/})).toHaveCount(0);
      expect(await list()).toEqual([]);
    }
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath("anexo-falha.png"),animations:"disabled"});
    await page.route(url => url.pathname+url.search === endpoint, async route => {
      const saved = await route.fetch();
      expect(saved.status()).toBe(201);
      await route.abort("connectionreset");
    },{times:1});
    await page.emulateMedia({colorScheme:"dark"});
    await expect(page.locator("html")).toHaveClass(/dark/);
    const attempts: string[] = [];
    page.on("request", r => {
      if (r.method()==="POST" && r.url().endsWith(endpoint)) attempts.push(r.url());
    });
    await picker.setInputFiles(file("Entrega.txt"));
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Reabra a tarefa");
    await page.screenshot({path:info.outputPath("anexo-sem-confirmacao.png"),animations:"disabled"});
    await expect(panel.getByRole("button",{name:/Baixar/})).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:title,exact:true}).click();
    expect(attempts).toHaveLength(1);
    await expect(panel.getByRole("button",{name:"Baixar Entrega.txt"})).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("alert")).toHaveCount(0);
    const files = await list();
    expect(files).toHaveLength(1);
    const link = endpoint+"&id="+files[0].id;
    const read = await other.request.get(link);
    expect(read.status()).toBe(200);
    expect(read.headers()["cache-control"]).toContain("no-store");
    expect(await read.body()).toEqual(file("Entrega.txt").buffer);
    expect((await other.request.delete(link)).status()).toBe(403);
    await other.goto(path);
    await other.getByRole("button",{name:title,exact:true}).click();
    const download = other.getByRole("button",{name:"Baixar Entrega.txt"});
    await expect(download).toBeVisible();
    await expect(other.getByRole("button",{name:"Remover Entrega.txt"})).toHaveCount(0);
    const revoke = await page.request.patch(api+"pipelines",{data:{...config,action:"update",id:pipelineId,version:1,participants:{}}});
    expect(revoke.status()).toBe(200);
    const blocked = other.waitForResponse(r => r.url().endsWith(link));
    await download.click();
    expect((await blocked).status()).toBe(403);
    await expect(other.getByRole("dialog")).toHaveCount(0);
    await expect(other.getByRole("alert").filter({hasText:"não tem acesso"})).toBeVisible();
    expect((await other.request.get(endpoint)).status()).toBe(403);
    expect((await other.request.delete(link)).status()).toBe(403);
    expect((await other.request.post(endpoint,{data:"teste",headers:{"Content-Type":"text/plain","X-File-Name":"teste.txt"}})).status()).toBe(403);
    expect(await list()).toEqual(files);
    await panel.getByRole("button",{name:"Remover Entrega.txt"}).click();
    await panel.getByRole("button",{name:"Confirmar remoção"}).click();
    await expect(panel.getByRole("button",{name:/Baixar/})).toHaveCount(0);
    expect(await list()).toEqual([]);
    expect((await page.request.get(link)).status()).toBe(403);
  } finally { await other.close(); }
});

test("Troca de oferta recalcula indicadores por sessão e preserva o isolamento entre empresas", async ({page,browser,baseURL},info)=>{
  test.setTimeout(120000);
  const outside = process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE;
  test.skip(!outside, "Requer uma segunda empresa fictícia");
  const memberContext = await browser.newContext({baseURL,storageState:member,colorScheme:"dark",viewport:{width:1440,height:900}});
  const peer = await memberContext.newPage();
  const foreign = await browser.newPage({baseURL,storageState:outside});
  const boards = "/api/operations/pipelines";
  const items = "/api/operations/items";
  const {people,pipelines} = await (await page.request.get(boards)).json();
  const actor = people.find((p:{name:string})=>p.name===memberName);
  const board = async (session:Page,title:string,shared=false)=>{
    const current = session===page && pipelines.find((p:{title:string})=>p.title===title);
    const stages = current?.stages ?? [{id:crypto.randomUUID(),title:"Entrada"}];
    const participants = {...current?.participants};
    if(shared) participants[actor.id] ??= "member";
    const config = {title,stages,participants};
    if(current){
      if(shared && !current.participants[actor.id]){
        const result = await session.request.patch(boards,{data:{...config,action:"update",id:current.id,version:current.version}});
        expect(result.status(),await result.text()).toBe(200);
      }
      return {pipelineId:current.id as string,stageId:stages[0].id as string};
    }
    const result = await session.request.post(boards,{data:{...config,action:"create"}});
    expect(result.status(),await result.text()).toBe(201);
    return {pipelineId:(await result.json()).id as string,stageId:stages[0].id as string};
  };
  const insert = async (session:Page,input:object)=>{
    const result = await session.request.post(items,{data:[{action:"create",...input}]});
    expect(result.status(),await result.text()).toBe(201);
    return (await result.json())[0] as {id:string;version:number};
  };
  const detail = (pipelineId:string,id:string)=>items+"?pipelineId="+pipelineId+"&id="+id;
  try {
    const portfolio = await board(page,"Ofertas",true);
    const shared = await board(page,"Revisão de campanhas",true);
    const hidden = await board(page,"Estratégia reservada");
    const external = await board(foreign,"Materiais externos");
    const product = await insert(page,{...portfolio,kind:"product",title:"Coleção Horizonte",code:"CHZ"});
    const offer = {...portfolio,kind:"offer",productId:product.id};
    const first = await insert(page,{...offer,title:"Horizonte Sul",code:"HZS"});
    const second = await insert(page,{...offer,title:"Horizonte Norte",code:"HZN"});
    const task = {kind:"task",taskType:"operational",title:"Revisar imagem",offerId:first.id};
    const moving = await insert(page,{...shared,...task});
    await insert(page,{...hidden,...task,title:"Planejamento reservado"});
    const local = {...task,...external,offerId:null,title:"Texto externo"};
    const original = await insert(foreign,local);
    const read = async (session:Page,pipelineId:string,id:string)=>{
      const response = await session.request.get(detail(pipelineId,id));
      expect(response.status()).toBe(200);
      return (await response.json())[0];
    };
    const north = new Map([[page,await page.context().newPage()],[peer,await peer.context().newPage()]]);
    const verify = async (viewer:Page,moved:boolean)=>{
      expect(await read(viewer,shared.pipelineId,moving.id)).toMatchObject({offerId:moved?second.id:first.id});
      for(const [target,title,contains] of [[first,"Horizonte Sul",!moved],[second,"Horizonte Norte",moved]] as const){
        const session = target===first ? viewer : north.get(viewer)!;
        expect(await read(session,portfolio.pipelineId,target.id)).toMatchObject({title,productId:product.id});
        if(moved) await session.reload();
        else await session.goto("/operacoes/esteiras?quadro=kickoff&oferta="+target.id);
        await expect(session.getByLabel("Nome da oferta",{exact:true})).toHaveValue(title,{timeout:30000});
        const count = session.getByLabel("Indicadores da oferta").getByText("Tarefas",{exact:true}).locator("..").locator("p").last();
        const privateCount = Number(session===page && target===first);
        await expect(count).toHaveText(String(Number(contains)+privateCount));
        await expect(session.getByText("Planejamento reservado",{exact:true})).toHaveCount(privateCount);
        await expect(session.getByText("Revisar imagem",{exact:true})).toHaveCount(Number(contains));
        if(moved && target===first) await session.screenshot({path:info.outputPath(session===page?"oferta-dono.png":"oferta-membro.png"),animations:"disabled"});
      }
    };
    await Promise.all([verify(page,false),verify(peer,false)]);
    const update = {...shared,...task,...moving,action:"update"};
    expect((await peer.request.patch(items,{data:[{...update,offerId:product.id}]})).status()).toBe(403);
    const changed = await peer.request.patch(items,{data:[{...update,offerId:second.id}]});
    expect(changed.status(),await changed.text()).toBe(200);
    expect((await foreign.request.get(detail(portfolio.pipelineId,second.id))).status()).toBe(403);
    const forbidden = await foreign.request.patch(items,{data:[{...local,...original,action:"update",offerId:second.id,title:"Alteração indevida"}]});
    expect(forbidden.status()).toBe(403);
    expect(await read(foreign,external.pipelineId,original.id)).toMatchObject({offerId:null,title:local.title,version:original.version});
    await Promise.all([verify(page,true),verify(peer,true)]);
  } finally {
    await Promise.all([memberContext.close(),foreign.close()]);
  }
});

test("Painel da tarefa mantém as medidas da demo e grava as propriedades na mesma tarefa", async ({page},info)=>{
  test.setTimeout(150000);
  const size = {width:1440,height:900};
  await page.setViewportSize(size);
  const demo = await page.context().newPage();
  await demo.setViewportSize(size);
  const base = "/api/operations/";
  const workspace = await (await page.request.get(base+"pipelines")).json();
  const actor = workspace.people.find((p:{name:string})=>p.name===memberName);
  const stageId = crypto.randomUUID(), review = crypto.randomUUID();
  const board = await page.request.post(base+"pipelines",{data:{
    action:"create", title:"Painel comparativo", participants:{[actor.id]:"member"},
    stages:[{id:stageId,title:"A fazer"},{id:review,title:"Em revisão"}],
  }});
  expect(board.status()).toBe(201);
  const {id:pipelineId} = await board.json();
  const insert = async (input:object)=>{
    const response = await page.request.post(base+"items",{data:[{...input,action:"create",pipelineId,stageId}]});
    expect(response.status()).toBe(201);
    return (await response.json())[0].id;
  };
  const offerId = await insert({title:"Atlas Comercial",kind:"offer",productId:null});
  const title = "Criativo 01 · Hook de problema";
  const id = await insert({title,kind:"task",taskType:"operational",offerId:null,priority:"Normal",deadline:"2027-01-14",schedule:{startOn:"2027-01-10",startTime:"10:00",dueTime:"16:00"}});
  const path = "/operacoes/esteiras?esteira="+pipelineId;
  await page.goto(path);
  const open = async ()=>page.getByRole("button",{name:title,exact:true}).click();
  await demo.goto("/demo");
  await demo.getByRole("navigation",{name:"Navegação principal"}).getByRole("link",{name:"Ofertas",exact:true}).click();
  await demo.getByRole("table",{name:"Ofertas"}).getByRole("button",{name:"Atlas Essencial",exact:true}).click();
  await demo.getByRole("list",{name:"Decisões da oferta"}).getByRole("button",{name:"Abrir a tarefa Criativo 01 · Hook de problema"}).first().click();

  await open();
  const measure = async (view:Page,theme:string)=>{
    const dialog = view.getByRole("dialog");
    const props = dialog.getByRole("region",{name:"Propriedades",exact:true});
    const heading = dialog.getByRole("button",{name:/\. Editar título$/}).first();
    const description = dialog.getByRole("textbox",{name:"Descrição",exact:true});
    await expect(description).toBeVisible();
    await view.evaluate(()=>document.fonts.ready.then(()=>true));
    const origin = await heading.boundingBox();
    if(!origin) throw new Error("Título indisponível");
    const fields: Record<string, Locator> = {
      title:heading,
      status:props.getByRole("combobox",{name:/^(Etapa|Status)/}).first(),
      owner:props.getByRole("combobox",{name:/^Responsável/}).first(),
      date:props.getByRole("button",{name:/^(Datas:|Definir datas)/}),
      offer:props.getByRole("button",{name:/^Oferta:/}),
      description,
      add:dialog.getByRole("button",{name:"Adicionar subtarefa",exact:true}),
      checklist:dialog.getByRole("button",{name:"Criar checklist",exact:true}),
      link:dialog.getByRole("button",{name:"Vincular tarefa",exact:true}),
    };
    const result:Record<string,unknown> = {};
    for(const [key,loc] of Object.entries(fields)){
      await expect(loc).toBeVisible();
      const relative = ["add","checklist","link"].includes(key) ? await description.boundingBox() : origin;
      if (!relative) throw new Error("Descrição indisponível");
      result[key] = await loc.evaluate((element,{origin,key})=>{
        const bounds = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {x:bounds.x-origin.x, y:key==="description"?null:bounds.y-origin.y,
          height:bounds.height, font:style.fontFamily,size:style.fontSize,
          weight:style.fontWeight,line:style.lineHeight,radius:style.borderRadius,padding:style.padding,
          color:style.color,background:style.backgroundColor};
      },{origin:relative,key});
    }
    await view.screenshot({path:info.outputPath("campos-"+(view===page?"painel":"demo")+"-"+theme+".png"),animations:"disabled"});
    return result;
  };
  for(const colorScheme of ["light","dark"] as const){
    for(const view of [page,demo]){
      await view.emulateMedia({colorScheme});
      await expect(view.locator("html")).toHaveClass(new RegExp(colorScheme));
    }
    expect.soft(await measure(page,colorScheme)).toEqual(await measure(demo,colorScheme));
  }
  const dialog = page.getByRole("dialog");
  const change = async (perform:()=>Promise<void>)=>{
    const receipt = page.waitForResponse(r=>r.request().method()==="PATCH" && r.url().endsWith(base+"items"));
    await perform();
    expect((await receipt).status()).toBe(200);
    await expect(dialog.getByText("Alterações salvas.")).toBeVisible();
  };
  for(const [label,value] of [["Etapa","Em revisão"],["Responsável",actor.name]]){
    await change(async()=>{
      await dialog.getByRole("combobox",{name:label,exact:true}).click();
      await page.getByRole("option",{name:value,exact:true}).click();
    });
  }
  await change(async()=>{
    await dialog.getByRole("button",{name:"Oferta: sem oferta"}).click();
    await page.getByRole("button",{name:"Atlas Comercial",exact:true,pressed:false}).click();
  });
  await page.reload();
  await open();
  await expect(dialog.getByRole("button",{name:"Oferta: Atlas Comercial"})).toBeVisible();
  await expect(dialog.getByRole("combobox",{name:"Responsável",exact:true})).toContainText(actor.name);
  await expect(dialog.getByRole("combobox",{name:"Etapa",exact:true})).toContainText("Em revisão");
  const [item] = await (await page.request.get(base+"items?pipelineId="+pipelineId+"&id="+id)).json();
  expect(item).toMatchObject({id,version:4,stageId:review,offerId,assigneeId:actor.id});
  expect(item.events).toHaveLength(4);
  await demo.close();
});

for (const width of [375, 1440]) {
  test(`Inscrição fictícia no Beta em ${width}px`, async ({ page }, info) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.emulateMedia({ colorScheme: width === 375 ? "light" : "dark" });
    const requests: string[] = [];
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/acquisition") ||
          (request.method() === "POST" && url.origin !== new URL(page.url()).origin)) requests.push(url.pathname);
    });
    const capture = async (step: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: info.outputPath(`beta-${width}-${step}.png`), animations: "disabled" });
    };
    const email = "beta@example.invalid";
    const password = "TesteBeta123";
    const register = async (duplicate: boolean) => {
      await page.goto("/demo/a/beta-teste");
      if (!duplicate && width === 375) await page.getByRole("checkbox", { name: /Simular falha/ }).check();
      await expect(page.getByRole("button", { name: "Conhecer o Beta" })).toBeVisible();
      if (!duplicate) await capture("anuncio");
      await page.getByRole("button", { name: "Conhecer o Beta" }).click();
      await expect(page.getByText("Participe do Beta do Symbach")).toBeVisible();
      if (!duplicate) await capture("entrada");
      await page.getByRole("button", { name: duplicate ? /Continuar com Google/ : /Continuar com e-mail/ }).click();
      await page.getByLabel(/^Nome/).fill("Teste Beta");
      await page.getByLabel(/^E-mail/).fill(email);
      const cnpj = page.getByLabel(/^CNPJ/);
      if (!duplicate) {
        await cnpj.fill("11111111111111");
        await cnpj.blur();
        await expect(page.getByText(/CNPJ válido/)).toBeVisible();
      }
      await cnpj.fill("12345678000195");
      await cnpj.blur();
      const select = async (label: RegExp, name: string) => {
        await page.getByRole("combobox", { name: label }).click();
        await page.getByRole("option", { name, exact: true }).click();
      };
      await select(/Qual fluxo/, "Copy e Vídeo");
      if (!duplicate) await capture("preferencia");
      await select(/Preferência para/, "Tarde");
      if (!duplicate) {
        await page.getByLabel("Senha", { exact: true }).fill(password);
        const confirm = page.getByLabel("Confirmar senha", { exact: true });
        await confirm.fill(password);
        await confirm.blur();
      }
    };
    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(15000);
    await register(false);
    await expect(page.getByText("Inscrição recebida")).toBeVisible();
    await expect(page.getByText("Preferência de horário · Tarde")).toBeVisible();
    await expect(page.getByText(/Nenhuma reunião foi marcada/)).toBeVisible();
    await capture("confirmacao");
    if (width === 375) {
      await page.getByRole("button", { name: "Entrar com a conta de teste" }).click();
      await page.getByLabel("E-mail", { exact: true }).fill(email);
      await page.getByLabel("Senha", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Entrar na demo" }).click();
    } else await page.getByRole("button", { name: "Abrir a demo" }).click();
    await expect(page).toHaveURL(/\/demo\/?$/);
    await register(true);
    await expect(page.getByText(/já foi registrado/)).toBeVisible();
    expect(await page.evaluate(value => Object.values(localStorage).some(item => item.includes(value)), password)).toBe(false);
    const admin = await page.context().newPage();
    await admin.goto("/demo/admin/leads");
    const row = admin.getByRole("row").filter({ hasText: email });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Anúncio fictício");
    await row.getByRole("link").first().click();
    await expect(admin.getByText("Copy e Vídeo", { exact: true })).toBeVisible();
    await expect(admin.getByText("Tarde", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Reiniciar inscrição de teste" }).click();
    await expect(page.getByRole("button", { name: "Conhecer o Beta" })).toBeVisible();
    await admin.goto("/demo/admin/leads");
    await expect(admin.getByRole("row").nth(1)).toBeVisible();
    await expect(row).toHaveCount(0);
    expect(requests).toEqual([]);
  });
}

test("sidebar da demo mantém as medidas compartilhadas", async ({ page }, info) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/demo/operacoes/esteiras/copywriting", {timeout:120000});
  const sidebar = page.locator("[data-demo-navigation]");
  await expect(sidebar).toHaveCSS("width", "236px", {timeout:45000});
  await expect(page.locator('[data-slot="sidebar-inset"]')).toHaveCSS("border-radius", "14px");
  await expect(sidebar.getByRole("button", { name:"Gestor de projetos" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("demo-claro.png"), animations: "disabled" });
  await page.getByRole("button", { name:"Recolher navegação" }).click();
  await expect(sidebar).toHaveCSS("width", "48px");
});
