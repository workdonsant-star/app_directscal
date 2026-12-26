import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { vector } from "@electric-sql/pglite/vector";
import { expect, it } from "vitest";
import { installEditorial } from "./editorial-database";
import { installAssetFolders } from "./asset-folders-database";

it("transfere arquivos, rascunhos e arquivados sem alterar relatórios ou outra empresa", async () => {
  const db = new PGlite({extensions:{vector,unaccent}});
  try {
    const base = readFileSync("supabase/migrations/20260517000100_production_base_auth.sql","utf8");
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls;" +
      base.slice(base.indexOf("create schema"),base.indexOf("create table if not exists public.diagnostic_templates")) +
      "grant select on public.organization_members to service_role;");
    await db.exec(readFileSync("supabase/migrations/20261223195000_method_catalog.sql","utf8"));
    await installEditorial(db);
    await installAssetFolders(db);
    const [org,other,owner,admin] = Array.from({length:4},()=>crypto.randomUUID());
    await db.query("insert into public.organizations(id,name) values($1,'A'),($2,'B')",[org,other]);
    await db.query("insert into next_auth.users(id) values($1),($2)",[owner,admin]);
    await db.query("insert into public.organization_members(organization_id,user_id,role) values($1,$2,'cliente'),($1,$3,'admin')",[org,owner,admin]);
    await db.query(`insert into public.management_assets(organization_id,type,title,status,category)
      values($1,'sop','Minuta','rascunho','Cultura'),($1,'sop','Antigo','arquivado','Cultura')`,[org]);
    await db.exec("set role service_role");
    const upload = (company:string,path:string,key:string|null) => db.query(`insert into public.customer_documents
      (organization_id,kind,category_key,title,file_name,storage_path,mime_type,byte_size)
      values($1,$2,$3,'Guia','Guia.pdf',$4,'application/pdf',512)`,[company,key?"asset":"report",key,path]);
    await upload(org,"a","cultura");
    await upload(other,"b","cultura");
    await upload(org,"r",null);
    const count = (actor:string,key:string) => db.query<{total:number}>("select app_private.management_asset_category_document_count($1,$2,$3) as total",[org,actor,key]);
    const remove = (actor:string,title:string|null) => db.query<{result:{destinationKey:string;movedCount:number}}>(
      "select app_private.delete_management_asset_category($1,$2,'cultura','Cultura',null,$3) as result",[org,actor,title]);
    await expect(count(admin,"cultura")).rejects.toMatchObject({code:"42501"});
    await expect(remove(admin,"Equipe")).rejects.toMatchObject({code:"42501"});
    await expect(remove(owner,null)).rejects.toMatchObject({code:"22023"});
    await expect(remove(owner,"Comunicação")).rejects.toMatchObject({code:"23505"});
    expect(Number((await count(owner,"cultura")).rows[0].total)).toBe(3);
    const {destinationKey,movedCount} = (await remove(owner,"Equipe")).rows[0].result;
    expect(movedCount).toBe(3);
    expect(Number((await count(owner,destinationKey)).rows[0].total)).toBe(3);
    await expect(upload(org,"atrasado","cultura")).rejects.toMatchObject({code:"PT409"});
    expect((await db.query("select storage_path,category_key from public.customer_documents order by storage_path")).rows)
      .toEqual([{storage_path:"a",category_key:destinationKey},{storage_path:"b",category_key:"cultura"},{storage_path:"r",category_key:null}]);
    expect((await db.query("select category from public.management_assets")).rows).toEqual([{category:"Equipe"},{category:"Equipe"}]);
    expect((await db.query<{client:boolean}>("select has_function_privilege('authenticated','app_private.folder_file_ids(uuid,text)','execute') as client")).rows[0].client).toBe(false);
  } finally { await db.close(); }
},30000);

it("remove a cópia do envio se a pasta mudar antes de registrar o arquivo",async()=>{
  const {vi} = await import("vitest");
  const remove = vi.fn().mockResolvedValue({error:null});
  const upload = vi.fn().mockResolvedValue({error:null});
  const single = vi.fn().mockResolvedValue({error:{code:"PT409"}});
  vi.doMock("server-only",()=>({}));
  vi.doMock("@/lib/auth/authorization",()=>({}));
  vi.doMock("@/lib/data/asset-navigation-data-source",()=>({getAssetNavigationPreferences:async()=>({categories:[]})}));
  vi.doMock("@/lib/supabase/server",()=>({createSupabaseAdminClient:()=>({
    storage:{from:()=>({upload,remove})},
    from:()=>({insert:()=>({select:()=>({single})})}),
  })}));
  try {
    const {uploadCustomerDocument} = await import("@/lib/data/customer-documents-data-source");
    const file = new File(["%PDF-1.4"],"guia.pdf",{type:"application/pdf"});
    await expect(uploadCustomerDocument({organizationId:"teste",actorId:"autor",title:"Guia",kind:"asset",categoryKey:"cultura",file})).rejects.toMatchObject({status:409});
    expect(upload).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
  } finally {
    vi.doUnmock("@/lib/supabase/server");
    vi.doUnmock("@/lib/auth/authorization");
    vi.doUnmock("@/lib/data/asset-navigation-data-source");
    vi.doUnmock("server-only");
  }
});
