import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const production = "12da1881a308bbfaecb64b6294c522ece748ef72";
const campaign = {
  id:"test", name:"Campanha revisada", source:"Ensaio", moduleId:"module_omdx",
  slug:"beta-teste", status:"ativo",
  fields:["nome","email","cnpj"].map((id,index) => ({
    id, label:["Nome da revisão","E-mail","CNPJ"][index],
    type:index===1 ? "email" : "text",required:true,options:null,placeholder:null,
  })),
};

async function edit(db, admin, name, updatedAt) {
  const { rows } = await db.query(
    "select app_private.save_acquisition_campaign($1,false,$2) as result",
    [admin,JSON.stringify({...campaign,name,updatedAt})],
  );
  return rows[0].result;
}

export async function prepareRollback(db,root,app,admin,org) {
  const archive = join(root,"production.tar");
  execFileSync("git",["archive","--format=tar","--output="+archive,production,"src","auth.ts",
    "tsconfig.json","next.config.ts","postcss.config.mjs","package.json","public/auth",
    "public/directscal-logo.svg","public/auth-figma-google.svg","public/auth-caio-farah.png"]);
  mkdirSync(app);
  execFileSync("tar",["-xf",archive,"-C",app]);
  await db.exec("update public.acquisition_campaigns set visits=17 where id='test'");
  const { rows } = await db.query("select updated_at::text as stamp from public.acquisition_campaigns where id='test'");
  const saved = await edit(db,admin,campaign.name,rows[0].stamp);
  assert.equal(saved.visits,17);
  await db.query(`select app_private.change_agent_connection($1,'anthropic',
    jsonb_build_object('anthropic',revision,'gemini',null,'openai',null),'modelo-revisado',null,true,false)
    from app_private.agent_provider_connections where provider='anthropic'`,[admin]);
  const asset = (await db.query(`insert into public.management_assets(organization_id,type,title,category)
    values($1,'sop','Guia de teste','Comunicação') returning id`,[org])).rows[0].id;
  const version = (await db.query(`insert into public.management_asset_versions(asset_id,organization_id,version_number,content_format,content)
    values($1,$2,'1','json','{"type":"doc"}') returning id`,[asset,org])).rows[0].id;
  await db.query("update public.management_assets set status='publicado', current_published_version_id=$1 where id=$2",[version,asset]);
  await db.query(`insert into app_private.admin_company_action_points
    (organization_id,asset_id,asset_version_id,slack_team_id,slack_user_id,title,reason,action,continuity,created_by,updated_by)
    values($1,$2,$3,'T1','U1','Conferência mensal','Controle','Conferir','Repetir',$4,$4)`,[org,asset,version,admin]);
  await db.query(`select app_private.reserve_manual_followup(gen_random_uuid(),organization_id,$1,id,updated_at,null,null,'Tudo certo?')
    from app_private.admin_company_action_points where organization_id=$2`,[admin,org]);
  await db.exec("update app_private.manual_action_point_followups set status='incerto' where status='preparado'");
  await db.exec("set default_transaction_read_only=on");
  console.log("✓ Campanha e conexão atualizadas. Iniciando 12da188 com banco local em modo de leitura");
}

export async function verifyResumption(db,admin) {
  const { rows } = await db.query(`select name,visits,updated_at::text as stamp,
    (select array_agg(label order by order_index) from public.acquisition_campaign_fields where campaign_id='test') labels
    from public.acquisition_campaigns where id='test'`);
  assert.equal(rows[0].name,campaign.name);
  assert.equal(rows[0].visits,17);
  assert.deepEqual(rows[0].labels,campaign.fields.map(field=>field.label));
  await db.exec("set default_transaction_read_only=off");
  await assert.rejects(db.query(`select app_private.reserve_manual_followup(gen_random_uuid(),p.organization_id,$1,p.id,
    p.updated_at,f.id,null,'Nova pergunta?') from app_private.admin_company_action_points p
    join app_private.manual_action_point_followups f on f.action_point_id=p.id`,[admin]),{code:"PT409"});
  assert.deepEqual((await db.query("select status from app_private.manual_action_point_followups")).rows,[{status:"incerto"}]);
  assert.equal((await db.query("select count(*)::int total from app_private.slack_delivery_jobs")).rows[0].total,0);
  const resumed = await edit(db,admin,"Retomada",rows[0].stamp);
  assert.equal(resumed.name,"Retomada");
  assert.equal(resumed.visits,17);
  await assert.rejects(edit(db,admin,"Formulário antigo",rows[0].stamp),{code:"PT409"});
  console.log("✓ Dados preservados, edição retomada e versão obsoleta recusada");
}
