import { test, expect, type Locator } from "@playwright/test";
import { writeFile } from "node:fs/promises";

function compareTargets(report: Record<string,{p95:number}>, targets: Record<string,number>) {
  return Object.entries(targets).flatMap(([action,target])=>{
    const p95=report[action].p95;
    return p95>target ? [{action,p95,target}] : [];
  });
}

const owner = process.env.DIRECTSCAL_E2E_OWNER_STATE;
test.use({ storageState: owner, viewport: {width:1440,height:960} });
test.skip(!owner || process.env.DIRECTSCAL_E2E_DISPOSABLE !== "true", "Somente via sprint descartável");

test("Hoje, esteira, detalhe e criação em loopback", async ({page,baseURL},info) => {
  test.setTimeout(480000);
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const api="/api/operations/";
  const stageId=crypto.randomUUID();
  const board="Desempenho";
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:{
    action:"create",title:board,participants:{},stages:[{id:stageId,title:"Entrada"}],
  }})).json();
  const seed="Conferir material";
  expect((await page.request.post(api+"items",{data:[{
    action:"create",kind:"task",taskType:"operational",offerId:null,pipelineId,stageId,title:seed,
  }]})).status()).toBe(201);
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const link=(name:string)=>page.getByRole("navigation",{name:"Navegação principal"}).getByRole("link",{name,exact:true});
  const results:Record<string,number[]>={};
  let errors=0;
  page.on("pageerror",error=>{errors++; console.log("Erro de página",error.name);});
  page.on("response",r=>{if(r.status()>=400){errors++; console.log(r.status(),new URL(r.url()).pathname);}});
  // A hospedagem local não fornece os dois scripts de telemetria da Vercel.
  await page.route(/\/_vercel\/(speed-)?insights\/script\.js$/,route=>route.fulfill({contentType:"application/javascript",body:""}));
  await page.goto("/inicio");
  await page.evaluate(()=>performance.setResourceTimingBufferSize(10000));
  await expect(link(board)).toBeVisible({timeout:45000});
  for(let i=0;i<=30;i++){
    const record=(key:string,value:number)=>(results[(i?"quente.":"frio.")+key]??=[]).push(value);
    const measure=async(key:string,target:Locator,selector:string,content:string,enter=false)=>{
      await target.evaluate((element,{selector,content,enter})=>{
        element.addEventListener(enter?"keydown":"click",()=>{
          performance.clearMarks("gesture");
          performance.clearMarks("paint");
          performance.mark("gesture");
          function frame(){
            const present=[...document.querySelectorAll(selector)].some(el=>el.getClientRects().length && el.textContent?.includes(content));
            if(content ? present : !present){
              requestAnimationFrame(()=>performance.mark("paint"));
            }else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        },{once:true,capture:true});
      },{selector,content,enter});
      if(enter) await target.press("Enter"); else await target.click();
      await page.waitForFunction(()=>performance.getEntriesByName("paint").length>0,null,{timeout:35000});
      const sample=await page.evaluate(()=>{
        const start=performance.getEntriesByName("gesture")[0].startTime;
        const end=performance.getEntriesByName("paint")[0].startTime;
        const calls=(performance.getEntriesByType("resource") as PerformanceResourceTiming[])
          .filter(r=>r.startTime>=start&&r.startTime<=end&&r.name.includes("/api/"));
        return {ms:end-start,count:calls.length,bytes:calls.reduce((n,r)=>n+r.transferSize,0)};
      });
      record(key,sample.ms);
      record(key+".chamadasAtéPintura",sample.count);
      record(key+".bytesAtéPintura",sample.bytes);
    };
    await measure("quadro",link(board),"table",seed);
    await expect(button(seed)).toBeEnabled();
    await measure("abrir",button(seed),'[role="dialog"]',seed);
    await expect(button(seed+". Editar título")).toBeVisible();
    await measure("fechar",button("Fechar tarefa"),'[role="dialog"]',"");
    await button("Nova").click();
    const input=page.getByRole("textbox",{name:"Título da nova tarefa"});
    const title="Entrega "+i;
    await input.fill(title);
    const saved=page.waitForResponse(r=>r.url().endsWith(api+"items")&&r.request().method()==="POST");
    await measure("criar",input,"table",title,true);
    const response=await saved;
    expect(response.status()).toBe(201);
    await response.finished();
    record("confirmar",await page.evaluate(()=>{
      const last=(performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(r=>r.name.endsWith("/api/operations/items")).at(-1)!;
      const ms=last.responseEnd-performance.getEntriesByName("gesture")[0].startTime;
      if(ms<0) throw new Error("Confirmação fora da amostra");
      return ms;
    }));
    await expect(button(title)).toBeEnabled();
    await measure("hoje",link("Hoje"),"h1","Hoje");
  }
  const report=Object.fromEntries(Object.entries(results).map(([key,values])=>{
    values.sort((a,b)=>a-b);
    const percentile=(p:number)=>Math.round(values[Math.ceil(values.length*p)-1]);
    return [key,{n:values.length,p50:percentile(.5),p95:percentile(.95)}];
  }));
  const deviations=compareTargets(report,{
    "quente.quadro":150,"quente.abrir":100,"quente.fechar":50,
    "quente.criar":100,"quente.confirmar":800,"quente.hoje":150,
  });
  const summary={build:process.env.DIRECTSCAL_E2E_BUILD,errors,rows:[1,32],report,deviations};
  await writeFile(info.outputPath("performance.json"),JSON.stringify(summary,null,2));
  console.log(summary);
  expect(errors).toBe(0);
});

test("painel independente de anexos, repetição por seção e descarte de leituras",async({page,baseURL},info)=>{
  test.setTimeout(120000);
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const api="/api/operations/";
  const stageId=crypto.randomUUID();
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:{
    action:"create",title:"Abertura",participants:{},stages:[{id:stageId,title:"Entrada"}],
  }})).json();
  const names=["Revisar entrega","Publicar material"];
  for(const title of names){
    expect((await page.request.post(api+"items",{data:[{
      action:"create",kind:"task",taskType:"operational",offerId:null,pipelineId,stageId,title,
    }]})).status()).toBe(201);
  }
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  await page.goto("/operacoes/esteiras?esteira="+pipelineId);
  await expect(button(names[0])).toBeEnabled({timeout:45000});
  const files=Promise.withResolvers<void>();
  const details=Promise.withResolvers<void>();
  let reads=0;
  await page.route("**/api/operations/items?*",async route=>{
    if(++reads===1) await details.promise;
    await route.continue();
  });
  await page.route("**/api/operations/comments?*",route=>route.fulfill({status:503,json:{}}),{times:1});
  await page.route("**/api/operations/attachments?*",async route=>{
    await files.promise;
    await route.continue();
  },{times:1});
  try {
    await button(names[0]).click();
    await expect(page.getByRole("dialog",{name:names[0]})).toBeVisible();
    await expect(page.getByText("Carregando detalhes…")).toBeVisible();
    details.resolve();
    await expect(button(names[0]+". Editar título")).toBeEnabled();
    await expect(page.getByText("Carregando anexos…")).toBeVisible();
    const retry=button("Recarregar comentários");
    await retry.click();
    await expect(page.getByText("Carregando comentários…")).toHaveCount(0);
    await expect(retry).toHaveCount(0);
    expect(reads).toBe(1);
    for(const colorScheme of ["light","dark"] as const){
      await page.emulateMedia({colorScheme});
      await page.screenshot({path:info.outputPath(colorScheme+".png"),animations:"disabled"});
    }
    await button("Fechar tarefa").click();
    await button(names[1]).click();
    await expect(button(names[1]+". Editar título")).toBeEnabled();
  } finally {
    files.resolve();
    details.resolve();
  }
  await expect(page.getByRole("region",{name:"Anexos",exact:true})).toBeVisible();
  await expect(page.getByRole("dialog",{name:names[1]})).toBeVisible();
  await button("Fechar tarefa").click();
  await page.route("**/api/operations/comments?*",route=>route.fulfill({status:403,json:{message:"Acesso revogado."}}),{times:1});
  await button(names[0]).click();
  await expect(page.getByText("Acesso revogado.",{exact:false})).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(names[0])).toHaveCount(0);
});

test("criação sem resposta e edição da linha antes da confirmação",async({page,baseURL})=>{
  test.setTimeout(100000);
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const api="/api/operations/";
  const stageId=crypto.randomUUID();
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:{
    action:"create",title:"Conferência de gravação",participants:{},
    stages:[{id:stageId,title:"Entrada"},{id:crypto.randomUUID(),title:"Revisão"}],
  }})).json();
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const title="Verificar orçamento";
  const path="/operacoes/esteiras?esteira="+pipelineId;
  await page.goto(path);
  await button("Nova").click();
  const input=page.getByRole("textbox",{name:"Título da nova tarefa"});
  await input.fill(title);
  const release=Promise.withResolvers<void>();
  let writes=0;
  await page.route("**/api/operations/items",async route=>{
    if(route.request().method()!=="POST") return route.continue();
    writes++;
    const saved=await route.fetch();
    expect(saved.status()).toBe(201);
    await release.promise;
    await route.abort("failed");
  });
  try {
    await input.press("Enter");
    await page.keyboard.press("Enter");
    await expect(button(title)).toBeVisible();
    await expect(button(title)).not.toContainText("Salvando");
    await expect(input).toHaveCount(0);
  } finally {release.resolve();}
  await expect(page.getByText(/Há uma nova tarefa/)).toBeVisible();
  await expect(button(title)).toBeEnabled();
  expect(writes).toBe(1);
  const stage=page.getByRole("combobox",{name:"Etapa de "+title});
  const change=async(name:string,value:string)=>{
    await page.getByRole("combobox",{name,exact:true}).click();
    await page.getByRole("option",{name:value,exact:true}).click();
  };
  for(const [name,value] of [["Etapa de "+title,"Revisão"],["Responsável de "+title,"Sem responsável"]]){
    const gate=Promise.withResolvers<void>();
    await page.route("**/api/operations/items",async route=>{
      await gate.promise;
      await route.continue();
    },{times:1});
    try{
      await change(name,value);
      await expect(page.getByRole("combobox",{name,exact:true})).toContainText(value);
    }finally{gate.resolve();}
    await expect(button(title)).toBeEnabled();
  }
  await page.reload();
  await expect(button(title)).toHaveCount(1);
  await expect(stage).toContainText("Revisão");
  await expect(page.getByRole("combobox",{name:"Responsável de "+title})).toContainText("Sem responsável");
});

test("tempo da edição e da ordem pessoal no Kanban",async({page,baseURL},info)=>{
  test.setTimeout(180000);
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const api="/api/operations/";
  const stageId=crypto.randomUUID();
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:{
    action:"create",title:"Ordem pessoal",participants:{},
    stages:[{id:stageId,title:"Entrada"},{id:crypto.randomUUID(),title:"Revisão"}],
  }})).json();
  for(const title of ["Alfa","Beta"]){
    expect((await page.request.post(api+"items",{data:[{
      action:"create",kind:"task",taskType:"operational",offerId:null,pipelineId,stageId,title,
    }]})).status()).toBe(201);
  }
  await page.goto("/operacoes/esteiras?esteira="+pipelineId);
  const samples:Record<string,number[]>={};
  const measure=async(action:string,target:Locator,selector:string,value:string)=>{
    const keyboard=action==="ordem";
    const saved=page.waitForResponse(r=>r.url().endsWith(api+"items")&&r.request().method()==="PATCH");
    await target.evaluate((element,{selector,value,keyboard})=>{
      function begin(event:Event){
        if(event instanceof KeyboardEvent && event.key!=="ArrowUp")return;
        element.removeEventListener(event.type,begin,true);
        const start=performance.now();
        performance.clearMeasures("ação");
        function frame(){
          if(document.querySelector(selector)?.textContent?.includes(value)){
            requestAnimationFrame(()=>performance.measure("ação",{start}));
          }else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      }
      element.addEventListener(keyboard?"keydown":"pointerdown",begin,true);
    },{selector,value,keyboard});
    if(keyboard)await target.press("Alt+ArrowUp");else await target.click();
    expect((await saved).status()).toBe(200);
    const duration=await page.waitForFunction(()=>performance.getEntriesByName("ação")[0]?.duration,null,{timeout:5000});
    (samples[action]??=[]).push(await duration.jsonValue());
    await duration.dispose();
  };
  for(let i=0;i<30;i++){
    for(const [field,value] of [["Etapa",i%2?"Entrada":"Revisão"],["Responsável",i%2?"Sem responsável":"Ana Teste"]]){
      const name=field+" de Alfa";
      const choice=page.getByRole("combobox",{name,exact:true});
      await choice.click();
      await measure(field,page.getByRole("option",{name:value,exact:true}),'[role="combobox"][aria-label="'+name+'"]',value);
      await expect(choice).toBeEnabled();
    }
  }
  expect((await page.request.patch(api+"pipelines",{data:{action:"preferences",id:pipelineId,
    preferences:{tabs:[{id:"todas",name:"Todas",layout:"kanban",filters:{}}]}}})).status()).toBe(200);
  await page.reload();
  const cards=page.getByRole("region",{name:"Kanban por etapa"}).getByRole("listitem");
  await expect(cards).toContainText(["Alfa","Beta"]);
  for(let i=0;i<30;i++){
    const target=cards.last().getByRole("button").first();
    await expect(target).toBeEnabled();
    await measure("ordem",target,'[aria-keyshortcuts*="Alt+ArrowUp"]',i%2?"Alfa":"Beta");
  }
  await expect(cards.first().getByRole("button").first()).toBeEnabled();
  await page.reload();
  await expect(cards).toContainText(["Alfa","Beta"]);
  const report=Object.fromEntries(Object.entries(samples).map(([field,values])=>{
    values.sort((a,b)=>a-b);
    return [field,{n:values.length,p50:Math.round(values[14]),p95:Math.round(values[28])}];
  }));
  const deviations=compareTargets(report,{Etapa:100,Responsável:100,ordem:50});
  console.log({report,deviations});
  await writeFile(info.outputPath("edicoes.json"),JSON.stringify({report,deviations},null,2));
});

test("retorno preserva aba e rolagem sem expor dados a outra empresa",async({page,browser,baseURL})=>{
  test.setTimeout(100000);
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const api="/api/operations/";
  const stageId=crypto.randomUUID();
  const board="Retorno ao quadro";
  await page.setViewportSize({width:1440,height:650});
  const {id:pipelineId}=await (await page.request.post(api+"pipelines",{data:{
    action:"create",title:board,participants:{},stages:[{id:stageId,title:"Entrada"}],
  }})).json();
  const tabs=[{id:"todas",name:"Todas",layout:"lista"},{id:crypto.randomUUID(),name:"Conferência",layout:"lista"}];
  expect((await page.request.patch(api+"pipelines",{data:{action:"preferences",id:pipelineId,preferences:{tabs}}})).status()).toBe(200);
  for(let i=0;i<18;i++){
    expect((await page.request.post(api+"items",{data:[{
      action:"create",kind:"task",taskType:"operational",offerId:null,pipelineId,stageId,title:"Conferência "+i,
    }]})).status()).toBe(201);
  }
  const path="/operacoes/esteiras?esteira="+pipelineId;
  await page.goto(path);
  const tab=page.getByRole("tab",{name:"Conferência",exact:true});
  await tab.click();
  const main=page.getByRole("main");
  await main.evaluate(el=>el.scrollTop=160);
  await expect.poll(()=>main.evaluate(el=>el.scrollTop)).toBe(160);
  const never=Promise.withResolvers<void>();
  try {
    await page.route("**/api/operations/pipelines?include=items",async route=>{
      await never.promise;
      await route.continue();
    });
    await page.getByRole("link",{name:"Biblioteca",exact:true}).click();
    await expect(page).toHaveURL(/ativos-de-gestao/);
    await page.getByRole("link",{name:board,exact:true}).click();
    await expect(tab).toHaveAttribute("aria-selected","true");
    await expect.poll(()=>main.evaluate(el=>el.scrollTop)).toBe(160);
    await expect(page.getByRole("button",{name:"Conferência 0",exact:true})).toBeEnabled();
  } finally {never.resolve();}
  const other=await browser.newPage({baseURL,storageState:process.env.DIRECTSCAL_E2E_OTHER_ORG_STATE});
  try {
    await other.goto(path);
    await expect(other.getByText(/Esteira indisponível para esta conta/)).toBeVisible();
    await expect(other.getByText("Conferência 0",{exact:true})).toHaveCount(0);
  } finally { await other.close(); }
});
