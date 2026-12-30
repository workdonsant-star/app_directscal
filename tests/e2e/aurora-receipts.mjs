import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// A consulta usa os dois pedidos vistos no navegador, sem escolher o último da fila.
const receipts = `
  select o.request_id, o.channel, o.offer_id, b.batch, b.ordinal,
    b.receipts->0->>'id' as parent, p.id as piece, r.round_number, d.id as decision, d.answer,
    h.video_id, e.comment_id, h.decision_id is not null as transferred,
    h.completed_at >= h.received_at and h.returned_at is null and r.delivery='completed' as finished,
    i.outcome->>'status'='prepared' and i.outcome->>'intent'='request'
      and i.outcome->>'offerId'=o.offer_id::text and i.outcome#>>'{runtime,provider}'='openai'
      and i.outcome#>>'{runtime,requested}'='aurora-local'
      and i.outcome#>>'{runtime,effective}'='aurora-local' as local_model,
    case when o.channel='panel' then j.id is null
      else j.status='concluido' and j.delivered_ts='2000.000001' and j.question->>'kind'='direct'
        and j.question->>'channel'='DAURORA' and j.event_id='order-fixture' end as delivery
  from app_private.project_orders o
  join app_private.project_intents i on i.organization_id=o.organization_id
    and i.request_id=o.request_id and i.actor_id=o.actor_id
  left join app_private.slack_delivery_jobs j on j.organization_id=o.organization_id and j.id=o.request_id
  left join app_private.project_batch_positions b on b.organization_id=o.organization_id
    and b.request_id=o.request_id and b.offer_id=o.offer_id and b.pipeline_id=o.pipeline_id
  left join lateral jsonb_array_elements(b.receipts) with ordinality a(item,n) on a.n>1
  left join app_private.work_items p on p.organization_id=o.organization_id and p.id=(a.item->>'id')::uuid
    and p.pipeline_id=o.pipeline_id and p.offer_id=o.offer_id and p.batch=b.batch and p.task_type='creative'
    and p.parent_id=(b.receipts->0->>'id')::uuid
  left join app_private.project_copy_reviews r on r.organization_id=o.organization_id and r.item_id=p.id
  left join app_private.project_decisions d on d.organization_id=o.organization_id
    and d.item_id=p.id and d.id=r.decision_id and d.action='copy' and d.decided_by<>d.requester
  left join app_private.project_handoffs h on h.organization_id=o.organization_id
    and h.decision_id=d.id and h.source_id=p.id
  left join app_private.project_team_events e on e.organization_id=o.organization_id
    and e.item_id=h.video_id and e.actor_id=h.editor and e.action='finishEdit' and e.moved
  where o.organization_id=$1 and o.request_id in ($2,$3)
  order by b.ordinal,a.n,r.round_number`;

const ref = id => createHash("sha256").update(id).digest("hex").slice(0,16);

function reconcile(orders, rows, trace, messages) {
  const used = new Set();
  function unique(id) {
    assert.ok(id && !used.has(id), "Identificador ausente ou repetido");
    used.add(id);
    return ref(id);
  }
  assert.equal(rows.length,10,"Esperadas cinco decisões por pedido");
  assert.equal(trace.length,40,"Percurso incompleto ou repetido");
  const deliveries = messages.filter(m => orders.some(o => o.requestId === m.client_msg_id));
  assert.ok(deliveries.length === 1 && deliveries[0].channel === "DAURORA" &&
    deliveries[0].client_msg_id === orders[1].requestId, "Resposta duplicada, ausente ou fora da DM");
  return orders.map(({ channel, requestId, batches, offerId }, index) => {
    assert.ok(channel === ["panel","slack"][index] && offerId === orders[0].offerId, "Origem divergente");
    const events = trace.filter(t => t.channel === channel && t.requestId === requestId);
    const saved = rows.filter(r => r.request_id === requestId);
    assert.ok(events.length === 20 && saved.length === 5 && saved.every(r =>
      r.channel === channel && r.offer_id === offerId && r.local_model && r.delivery),
    "Pedido, modelo efetivo ou entrega divergente");
    assert.ok(events[0].action === "pedido" && events[1].action === "alteração durante a pausa" &&
      events[1].conflict === 409 && events[1].id === batches[0].parent.id, "Pausa sem conflito registrado");
    const pieces = batches.flatMap(b => b.pieces);
    assert.ok(batches.length === 2 && batches.every((b,i) => b.batch === events[0].batches[i] && b.pieces.length === 2) &&
      events[0].pieces.every((id,i) => id === pieces[i]?.id) && events[0].pieces.length === 4,
      "Peças diferentes do pedido");
    const decisions = events.filter(t => t.role === "revisor");
    const reviews = events.filter(t => t.role === "copywriter");
    assert.ok(decisions.length === 5 && reviews.length === 5, "Revisões incompletas");
    const checks = saved.map((row,i) => {
      const pieceIndex = Math.max(0,i-1);
      const batchIndex = Math.floor(pieceIndex/2);
      const batch = batches[batchIndex];
      const answer = i === 0 ? "adjust" : "approve";
      assert.ok(row.ordinal === batchIndex+1 && row.batch === batch.batch && row.parent === batch.parent.id &&
        row.piece === pieces[pieceIndex].id && row.round_number === (i === 1 ? 2 : 1) &&
        row.answer === answer && decisions[i].action === answer && reviews[i].action === "revisão" &&
        [reviews[i],decisions[i]].every(t => t.id === row.decision && t.piece === row.piece),
      "Leva, peça ou revisão divergente");
      const decision = unique(row.decision);
      if (answer === "adjust") {
        assert.ok(!row.transferred, "Passagem antes da aprovação");
        return { decisao:decision, ajusteDe:ref(row.piece) };
      }
      const handoff = events.filter(t => t.role === "editor" && t.sourceId === row.piece);
      assert.ok(row.finished && handoff.length === 2 && handoff[0].action === "recebimento" &&
        handoff[1].action === "conclusão" && handoff.every(t => t.videoId === row.video_id) &&
        handoff[1].comment === row.comment_id, "Conclusão de Vídeo divergente");
      return { decisao:decision, aprovada:unique(row.piece), video:unique(row.video_id), conclusao:unique(row.comment_id) };
    });
    return { canal:channel, pedido:unique(requestId), levas:batches.map(b => unique(b.parent.id)), revisoes:checks };
  });
}

export async function checkAuroraReceipts(db, org, other, { orders, evidence }, { build, accessFallback, messages }) {
  const trace = readFileSync(join(evidence,"percurso.jsonl"),"utf8").trim().split("\n").map(s => JSON.parse(s));
  assert.equal(orders.length,2);
  const ids = orders.map(order => order.requestId);
  assert.equal((await db.query(receipts,[other,...ids])).rows.length,0,"Pedido em outra empresa");
  const { rows } = await db.query(receipts,[org,...ids]);
  const pedidos = reconcile(orders,rows,trace,messages);

  // Simule divergências só nas cópias em memória. Não repita nenhuma ação no banco ou no transporte.
  const changed = patch => rows.map((r,i) => i === rows.length-1 ? { ...r,...patch } : r);
  for (const patch of [{ local_model:false }, { delivery:false }, { channel:"outro" }]) {
    assert.throws(() => reconcile(orders,changed(patch),trace,messages), /Pedido, modelo efetivo ou entrega/);
  }
  assert.throws(() => reconcile(orders,changed({ finished:false }),trace,messages), /Conclusão de Vídeo/);
  assert.throws(() => reconcile(orders,rows,trace,[...messages,...messages]), /Resposta duplicada/);
  assert.throws(() => reconcile(orders,rows,trace,[{ client_msg_id:ids[1], channel:"CCOPY" }]), /fora da DM/);
  assert.match(build,/^[a-zA-Z0-9_-]{1,64}$/);
  const report = {
    build, ambiente:"PostgreSQL local descartável", leituraDeSessao:accessFallback ? "alternativa" : "consolidada",
    modeloSimulado:"aurora-local",
    slack:"Transporte simulado", retomada:"Relógio do navegador adiantado para o dia seguinte",
    aceiteHumano:false, publicacaoAutorizada:false, pedidos,
  };
  const file = join(evidence,"recibos.json");
  writeFileSync(file,JSON.stringify(report,null,2)+"\n",{ mode:0o600, flag:"wx" });
  console.log("Recibos dos dois pedidos conferidos com o PostgreSQL local em",file);
}
