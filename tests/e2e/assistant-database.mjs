import assert from "node:assert/strict";

export async function installAssistant(db, sql, org, owner) {
  const assets = sql("20260925190000_management_asset_search_index");
  const editorial = sql("20261001120000_management_asset_editorial_agent");
  await db.exec(
    assets.slice(assets.indexOf("create table if not exists public.asset_question_audits"),
      assets.indexOf("create index if not exists management_assets_org_status_idx")) +
    editorial.slice(editorial.indexOf("alter table public.asset_question_audits"),
      editorial.indexOf("create index if not exists asset_question_audits_status_created_idx")) +
    `alter table public.asset_question_audits enable row level security;
     alter table public.asset_answer_feedback enable row level security;
     grant select,insert on public.asset_question_audits to service_role;
     grant select,insert,update on public.asset_answer_feedback to service_role;
     alter table public.asset_answer_feedback add constraint simulate_failure check (comment <> 'falha simulada');`
  );
  await db.query(`insert into public.asset_question_audits
    (id,organization_id,user_id,external_user_id,channel,question,answer,answer_status,confidence)
    values('00000000-0000-4000-8000-000000000101',$1,$2,'T1:U1','slack','Pergunta no Slack','Resposta','respondida','alta')`, [org,owner]);
}

export async function assistantRequest(db, key, method, params, args) {
  const eq = field => {
    const value = params.get(field);
    assert.ok(value?.startsWith("eq."), "Filtro ausente " + field);
    return value.slice(3);
  };
  if (key === "search_management_asset_chunks_for_organization" && method === "POST") {
    assert.equal(args.query_embedding,null);
    return (await db.query("select * from public.search_management_asset_chunks_for_organization($1,$2,$3)",
      [args.query_text,args.target_organization_id,args.result_limit])).rows;
  }
  if (key === "asset_question_audits") {
    if (method === "POST") {
      return (await db.query(`insert into public.asset_question_audits
        (organization_id,user_id,channel,question,answer,answer_status,confidence,source_version_ids,citations,provider,model,latency_ms)
        select organization_id,user_id,channel,question,answer,answer_status,confidence,source_version_ids,citations,provider,model,latency_ms
        from jsonb_populate_record(null::public.asset_question_audits,$1) returning id`,[JSON.stringify(args)])).rows[0];
    }
    const scope = [eq("organization_id"),eq("user_id"),eq("channel")];
    if (params.has("id")) {
      return (await db.query(`select id from public.asset_question_audits where organization_id=$1
        and user_id=$2 and channel=$3 and id=$4`,[...scope,eq("id")])).rows;
    }
    assert.equal(params.get("order"),"created_at.desc,id.desc");
    assert.equal(params.get("limit"),"26");
    return (await db.query(`select id,question,answer,answer_status,citations,created_at
      from public.asset_question_audits where organization_id=$1 and user_id=$2 and channel=$3
      order by created_at desc,id desc limit 26`,scope)).rows;
  }
  if (key === "asset_answer_feedback" && method === "PATCH") {
    const rows = (await db.query(`update public.asset_answer_feedback set value=$1,comment=$2
      where organization_id=$3 and question_audit_id=$4 and user_id=$5 returning id`,
      [args.value,args.comment,eq("organization_id"),eq("question_audit_id"),eq("user_id")])).rows;
    return rows;
  }
  if (key === "asset_answer_feedback" && method === "POST") {
    await db.query(`insert into public.asset_answer_feedback
      (question_audit_id,organization_id,user_id,value,comment) values($1,$2,$3,$4,$5)`,
      [args.question_audit_id,args.organization_id,args.user_id,args.value,args.comment]);
    return null;
  }
  throw new Error("Operação inesperada do assistente");
}

export async function verifyAssistant(db) {
  const result = await db.query(`select f.value,f.comment,a.channel,a.user_id=f.user_id and a.organization_id=f.organization_id as own
    from public.asset_answer_feedback f join public.asset_question_audits a on a.id=f.question_audit_id`);
  assert.deepEqual(result.rows,[{value:"nao_util",comment:"conferido",channel:"app",own:true}]);
  console.log("✓ Avaliação preservada após falha, sem duplicata e vinculada à consulta original");
}
