import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "@playwright/test";

const queue = "/api/operations/overview?team=1";
const decisions = "/api/operations/agents/decisions";
const items = "/api/operations/items";

async function call(page, path, data, expected = 200) {
  const scope = (await page.request.get("/api/operations/pipelines")).headers()["x-agent-scope"];
  const headers = { "X-Agent-Scope": scope };
  const result = data ? await page.request.post(path,{ headers, data }) : await page.request.get(path,{ headers });
  assert.equal(result.status(), expected, path + " · " + (data?.action ?? "consulta") + " · " + result.status());
  return result.json();
}

async function send(page, task, filename) {
  const upload = await page.request.post("/api/operations/attachments?itemId=" + task.id, {
    headers: { "Content-Type":"text/plain", "X-File-Name":filename,
      "X-Agent-Scope":(await page.request.get("/api/operations/pipelines")).headers()["x-agent-scope"] },
    data: Buffer.from("Texto fictício de Aurora"),
  });
  assert.equal(upload.status(),201);
  const [{id:attachmentId}] = await upload.json();
  const data = { action:"review", id:task.id, version:task.version, boardVersion:task.boardVersion, requestId:randomUUID(), attachmentId };
  const receipt = await call(page,queue,data);
  assert.deepEqual(await call(page,queue,data),receipt);
  return receipt.reviewId;
}

export async function checkChannelCycle({ owner, outside, team, orders, open, workspace, write, reschedule, readPlan, evidence }) {
  const copy = await open(team[5],"light");
  const reviewer = await open(team[1],"dark");
  const editor = await open(team[8],"light");
  const current = await workspace(owner);
  const video = current.pipelines.find(b => b.title === "Vídeo");
  const tomorrow = new Date(Date.now()+86400000);
  const day = new Intl.DateTimeFormat("sv-SE",{ timeZone:"America/Sao_Paulo" }).format(tomorrow);
  const morning = new Date(day + "T09:00:00-03:00");
  const mobile = await open(team[8],"dark",true);
  await mobile.clock.setFixedTime(morning);
  await call(owner,"/api/operations/agents/guidance",{
    action:"add",explicit:true,eventId:randomUUID(),ruleId:randomUUID(),pipelineId:video.id,
    offerId:orders[0].offerId,batchId:null,taskType:"creative",value:{type:"prefer",personId:team[8].id,until:null},
  });
  const seen = new Set();
  for (const order of orders) {
    const { channel, requestId } = order;
    const record = (role,action,ids) => appendFileSync(join(evidence,"percurso.jsonl"),
      JSON.stringify({ channel,requestId,role,action,...ids })+"\n");
    assert.equal(order.batches.length,2);
    const pieces = order.batches.flatMap(row => row.pieces);
    assert.equal(pieces.length,4);
    for (const item of pieces) {
      assert.ok(!seen.has(item.id));
      seen.add(item.id);
    }
    record("dono","pedido",{ batches:order.batches.map(b=>b.batch), pieces:pieces.map(p=>p.id) });
    for (const batch of order.batches) {
      const parent = current.rows.find(row => row.id===batch.parent.id);
      if (batch === order.batches[0]) {
        const contacts = "/api/operations/project-contacts";
        const policy = await call(owner,contacts + "?pilot=1");
        const headers = { "X-Agent-Scope":(await owner.request.get("/api/operations/pipelines")).headers()["x-agent-scope"] };
        const change = async (revision,flags) => {
          const reply = await owner.request.patch(contacts,{ headers,data:{revision,flags} });
          assert.equal(reply.status(),200);
          return reply.json();
        };
        const paused = await change(policy.revision,[...policy.blocked,"read"]);
        await call(owner,contacts,null,403);
        await write(owner,items,reschedule(parent,"2031-02-05"),"patch");
        await change(paused.revision,policy.blocked);
        await call(owner,contacts);
        const stale = await owner.request.patch(items,{data:reschedule(parent,"2031-02-06")});
        assert.equal(stale.status(),409);
        const kept = (await workspace(owner)).rows.find(row => row.id===parent.id);
        assert.equal(kept.deadline,"2031-02-05");
        record("dono","alteração durante a pausa",{id:parent.id,version:kept.version,conflict:stale.status()});
      } else {
        await write(owner,items,reschedule(parent,"2031-02-05"),"patch");
      }
      for (const piece of batch.pieces) {
        const read = async () => (await call(copy,queue)).tasks.find(t=>t.id===piece.id);
        for (const answer of piece===pieces[0] ? ["adjust","approve"] : ["approve"]) {
          const task = await read();
          assert.ok(task?.mine && task.copyReview && !task.done,"Peça indisponível para o copywriter");
          const filename = channel + "-" + task.version + "-" + piece.id.slice(0,8) + ".txt";
          const id = await send(copy,task,filename);
          record("copywriter","revisão",{ piece:piece.id,version:task.version,id });
          const proposal = (await call(reviewer,decisions)).entries.find(e=>e.id===id);
          assert.ok(proposal?.mine && proposal.itemId===piece.id && proposal.state==="open");
          const data = { action:"respond",id,revision:proposal.revision,version:proposal.version,requestId:randomUUID(),
            answer,reason:answer==="adjust" ? "Ajustar a abertura." : "Texto conferido." };
          await call(outside,decisions,data,403);
          const response = await call(reviewer,decisions,data);
          assert.equal(response.state,"answered");
          record("revisor",answer,{ piece:piece.id,id });
        }
      }
    }
    const view = await call(owner,"/api/operations/agents/conversations",{ action:"open",requestId:randomUUID(),offerId:order.offerId });
    const transfers = view.work.transfers.filter(t=>pieces.some(item=>item.id===t.sourceId));
    assert.equal(new Set(transfers.map(t=>t.videoId)).size,4,"Passagem para Vídeo incompleta");
    for (const {sourceId,videoId} of transfers) {
      const task = (await call(editor,queue)).tasks.find(t=>t.id===videoId);
      assert.ok(task?.mine && task.editing && !task.done,"Atribuição da edição");
      record("editor","recebimento",{sourceId,videoId});
      const plan = await readPlan(team[8].id, day);
      assert.ok(plan.some(item=>item.id===videoId && !item.done));
      if (sourceId===pieces[0].id) {
        await mobile.goto("/inicio");
        const link = mobile.getByRole("region",{name:"Suas prioridades"}).getByRole("link",{name:task.title,exact:true});
        await expect(link).toBeVisible();
        await link.scrollIntoViewIfNeeded();
        await mobile.screenshot({ path:join(evidence,"retorno-" + channel + ".png"), animations:"disabled" });
      }
      const data = { action:"finishEdit",id:videoId,version:task.version,boardVersion:task.boardVersion,
        requestId:randomUUID(),text:"Abertura e vídeo conferidos." };
      const receipt = await call(mobile,queue,data);
      assert.deepEqual(await call(mobile,queue,data), receipt);
      assert.ok(!(await readPlan(team[8].id,day)).some(item=>item.id===videoId));
      record("editor","conclusão",{sourceId,videoId,day,comment:receipt.commentId});
    }
    console.log("Aurora em",channel,"· duas levas, quatro peças aprovadas, quatro edições e retomada em outro aparelho.");
  }
}
