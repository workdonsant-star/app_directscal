import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { request } from "@playwright/test";

const production = "12da1881a308bbfaecb64b6294c522ece748ef72";

export async function runRollback(cluster, db, baseline, launch) {
  assert.ok(process.env.SYMBACH_ROLLBACK_DIR, "Indique uma cópia limpa e separada de 12da188");
  const legacy = realpathSync(process.env.SYMBACH_ROLLBACK_DIR);
  const git = (...args) => execFileSync("git", ["-C", legacy, ...args], { encoding: "utf8" }).trim();
  assert.notEqual(legacy, realpathSync("."));
  assert.equal(git("rev-parse", "HEAD"), production);
  assert.equal(git("status", "--porcelain"), "");
  const { organization_id: org, user_id: owner, id: asset, current_published_version_id: version } =
    baseline.find(row => row.content);
  const other = baseline.find(row => !row.content).organization_id;
  const admin = randomUUID();
  const requestId = randomUUID();
  const email = "operacao@example.invalid";
  const actor = { sub: admin, id: admin, userId: admin, name: "Equipe", email, role: "superadmin",
    company: "Empresa fictícia", organizationId: org };
  db.exec(`
    insert into next_auth.users(id,name,email) values('${admin}','Equipe','${email}');
    insert into public.organization_members(organization_id,user_id,role) values('${org}','${admin}','superadmin');
    insert into public.acquisition_campaigns(id,module_id,name,source,token,public_path,visits)
      values('test','module_omdx','Teste Beta','Ensaio','beta-teste','/a/beta-teste',17);
    insert into public.acquisition_campaign_fields(campaign_id,id,label,type,required,order_index)
      values ('test','nome','Nome','text',true,1),('test','email','E-mail','email',true,2),('test','cnpj','CNPJ','text',true,3);
    insert into app_private.agent_provider_connections(provider,model,selected) values('anthropic','fixture',true);
    set role service_role;
    select app_private.change_agent_connection('${admin}','anthropic',
      jsonb_build_object('anthropic',revision,'gemini',null,'openai',null),'modelo-revisado',null,true,false)
      from app_private.agent_provider_connections where provider='anthropic';
    insert into app_private.admin_company_action_points
      (organization_id,asset_id,asset_version_id,slack_team_id,slack_user_id,title,reason,action,continuity,created_by,updated_by)
      values('${org}','${asset}','${version}','T1','U1','Conferência mensal','Controle','Conferir','Repetir','${admin}','${admin}');
    select app_private.reserve_manual_followup(gen_random_uuid(),organization_id,'${admin}',id,updated_at,null,null,'Tudo certo?')
      from app_private.admin_company_action_points where organization_id='${org}';
    update app_private.manual_action_point_followups set status='incerto' where status='preparado';
  `);

  const snapshot = database => database.exec(`select jsonb_build_array(
    (select to_jsonb(c) from public.acquisition_campaigns c where id='test'),
    (select jsonb_agg(f order by order_index) from public.acquisition_campaign_fields f where campaign_id='test'),
    (select to_jsonb(p) from app_private.agent_provider_connections p where provider='anthropic'),
    (select to_jsonb(f) from app_private.manual_action_point_followups f),
    (select count(*) from app_private.slack_delivery_jobs where event_id <> 'rollback-hold'),
    (select jsonb_build_object('job',to_jsonb(j),'receipt',e.receipt,'item',to_jsonb(i),
       'policy',to_jsonb(p),'incident',to_jsonb(c))
     from app_private.slack_delivery_jobs j
     join app_private.project_executions e on e.organization_id=j.organization_id
     join app_private.work_items i on i.organization_id=e.organization_id and i.id=e.item_id
     join app_private.project_pilots p on p.organization_id=j.organization_id
     join app_private.project_incidents c on c.organization_id=j.organization_id
     where j.event_id='rollback-hold' and e.request_id='${requestId}'));`);

  let revision;
  function current(resume) {
    return async (baseURL, issue, calls) => {
      const api = await request.newContext({ baseURL, storageState: await issue(actor) });
      try {
        const read = async () => {
          const response = await api.get("/api/admin/acquisition");
          assert.equal(response.status(), 200);
          const { campaigns } = await response.json();
          const matches = campaigns.filter(item => item.id === "test");
          assert.equal(matches.length, 1);
          return matches[0];
        };
        const active = await read();
        assert.equal(active.visits, 17);
        if (resume) assert.deepEqual(active, revision);
        else assert.equal(active.name, "Teste Beta");
        const change = { ...active, name: resume ? "Retomada" : "Campanha revisada", visits: 0,
          fields: active.fields.map((field, i) => i ? field : { ...field, label: "Nome da revisão" }) };
        const save = data => api.put("/api/admin/campaigns", { data });
        assert.equal((await save(change)).status(), 200);
        assert.ok(calls.has("/rpc/save_acquisition_campaign 200"));
        const saved = await read();
        assert.equal(saved.visits, 17);
        assert.equal(saved.name, change.name);
        assert.equal(saved.fields[0].label, "Nome da revisão");
        assert.notEqual(saved.updatedAt, active.updatedAt);
        if (resume) {
          assert.equal((await save({ ...revision, name: "Versão antiga" })).status(), 409);
          assert.ok(calls.has("/rpc/save_acquisition_campaign 409"));
          assert.deepEqual(await read(), saved);
        } else revision = saved;
      } finally {
        await api.dispose();
      }
    };
  }

  await launch(db, cluster.dir, { run: current(false) });
  db.exec(`
    insert into app_private.slack_installations(team_id,organization_id,bot_token,scope)
      values('TROLLBACK','${org}','fixture','im:history,chat:write');
    set role service_role;
    do $$
    declare
      stage uuid:=gen_random_uuid(); board uuid; offer uuid; job uuid;
    begin
      perform app_private.project_pilot('${org}','${admin}','{"mode":"admin","revision":0,"flags":["panel","read"]}');
      board:=app_private.write_work_pipeline('${org}','${owner}',jsonb_build_object(
        'action','create','title','Copywriting','participants','{}'::jsonb,'stages',jsonb_build_array(
          jsonb_build_object('id',stage,'title','Entrada'),
          jsonb_build_object('id',gen_random_uuid(),'title','Fim','completed',true))));
      offer:=(app_private.write_editing_items('${org}','${owner}',jsonb_build_array(jsonb_build_object(
        'action','create','title','Aurora','description','','kind','offer','pipelineId',board,'stageId',stage)))->0->>'id')::uuid;
      perform app_private.project_execution('${org}','${owner}','${requestId}',jsonb_build_object(
        'action','inspect','itemId',offer,'pipelineId',board,'version',i.version,'boardVersion',p.version))
        from app_private.work_items i join app_private.work_pipelines p on p.id=i.pipeline_id and p.organization_id=i.organization_id
        where i.organization_id='${org}' and i.id=offer;
      job:=app_private.enqueue_slack_delivery('rollback-hold','TROLLBACK','{"kind":"direct","teamId":"TROLLBACK","text":"Aurora"}');
      perform app_private.project_monitor('${org}','${admin}','{"event":"duplicate","revision":0}');
      assert app_private.claim_slack_delivery(job) is null;
    end $$;
  `);
  const before = snapshot(db);
  const held = JSON.parse(before)[5];
  assert.equal(held.item.title, "Aurora");
  assert.equal(held.item.id, held.receipt.evidence.itemId);
  assert.equal(held.receipt.actorId, owner);
  assert.equal(held.incident.event, "duplicate");
  assert.deepEqual(held.policy.granted, []);
  assert.equal(held.job.status, "recebido");
  assert.equal(held.job.attempts, 0);
  assert.equal(db.exec("select count(*) from cron.job where active;"), "0");
  console.log("✓ Campanha revisada pela candidata, 17 visitas e entrega incerta");
  const replica = cluster.standby();
  try {
    assert.equal(snapshot(replica), before);
    assert.throws(() => replica.exec(`set role service_role;
      update public.acquisition_campaigns set visits=0 where id='test';`),
    error => /ERROR:\s+25006:/.test(error.stderr));
    await launch(replica, replica.dir, {
      legacy,
      testEnv: async issue => ({
        DIRECTSCAL_E2E_ROLLBACK: "true", DIRECTSCAL_E2E_COMPANIES: JSON.stringify([org, other]),
        DIRECTSCAL_E2E_SUPERADMIN_STATE: await issue(actor),
        DIRECTSCAL_E2E_OWNER_STATE: await issue({ sub: owner, id: owner, userId: owner, name: "Dona",
          email: "cliente@example.invalid", role: "cliente", company: "Empresa fictícia", organizationId: org }),
      }),
    });
    assert.equal(snapshot(replica), before);
    console.log("✓ 12da188 leu a réplica. Escritas recusadas no PostgREST e diretamente no SQL");
  } finally {
    replica.close();
  }
  assert.equal(snapshot(db), before);
  await launch(db, cluster.dir, { run: current(true) });
  db.exec(`set role service_role;
    do $$ begin
      assert app_private.claim_slack_delivery('${held.job.id}') is null;
      assert not app_private.project_allowed('${org}',array['read']);
    end $$;
    do $$ begin
      perform app_private.reserve_manual_followup(gen_random_uuid(),p.organization_id,'${admin}',p.id,
        p.updated_at,f.id,null,'Repetir?') from app_private.admin_company_action_points p
        join app_private.manual_action_point_followups f on f.action_point_id=p.id;
      raise exception 'Reserva repetida';
    exception when sqlstate 'PT409' then null;
    end $$;`);
  const [, fields, provider, followup, jobs, resumed] = JSON.parse(snapshot(db));
  assert.deepEqual(resumed, held);
  assert.equal(db.exec("select count(*) from cron.job where active;"), "0");
  console.log("✓ Aurora, recibo, incidente e job sem tentativa preservados na réplica e após a retomada");
  const [, previousFields, previousProvider, previousFollowup] = JSON.parse(before);
  assert.deepEqual(fields.map(f => f.label), previousFields.map(f => f.label));
  assert.deepEqual(provider, previousProvider);
  assert.deepEqual(followup, previousFollowup);
  assert.equal(followup.status, "incerto");
  assert.equal(jobs, 0);
  console.log("✓ Retomada pela candidata, conflito HTTP 409 e reserva duplicada recusada sem enfileirar");
}
