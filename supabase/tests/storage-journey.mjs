import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, request } from "@playwright/test";
import jwt from "jsonwebtoken";

async function startStorage(db, dir, key, start) {
  assert.ok(process.env.SYMBACH_STORAGE_DIR && process.env.SYMBACH_STORAGE_NODE,
    "Defina SYMBACH_STORAGE_DIR e SYMBACH_STORAGE_NODE para o serviço local compilado.");
  const root = realpathSync(process.env.SYMBACH_STORAGE_DIR);
  const binary = realpathSync(process.env.SYMBACH_STORAGE_NODE);
  assert.ok(!readdirSync(root).some(name => name === ".env" || name === ".env.production"));
  assert.equal(db.exec("select current_database()"), "copia");
  assert.equal(db.exec("show data_directory").replace(/^\/private\/tmp\//, "/tmp/"), join(dir, "cluster"));
  // O catálogo mínimo guarda apenas a configuração definida nas migrações do aplicativo.
  db.exec(`
    alter schema storage rename to storage_fixture;
    alter table storage_fixture.buckets rename to bucket_config;
    create schema storage;
    grant usage on schema storage to anon, authenticated, service_role;
    alter default privileges in schema storage grant all on tables to service_role;
    alter default privileges in schema storage grant select on tables to anon, authenticated;
    alter default privileges in schema storage grant all on sequences to service_role;
  `);
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  const files = join(dir, "objects");
  mkdirSync(files, { mode: 0o700 });
  const child = start(binary, ["dist/start/server.js"], {
    HOME: dir, NODE_ENV: "production", TENANT_ID: "symbach", SERVER_HOST: "127.0.0.1",
    SERVER_PORT: String(port), AUTH_JWT_SECRET: key, DB_INSTALL_ROLES: "false",
    DATABASE_URL: "postgresql://postgres@localhost/copia?host=" + encodeURIComponent(dir),
    STORAGE_BACKEND: "file", STORAGE_FILE_BACKEND_PATH: files, STORAGE_S3_BUCKET: "local",
    FILE_SIZE_LIMIT: "10485760", LOG_LEVEL: "error", AWS_EC2_METADATA_DISABLED: "true",
  }, root);
  for (let n = 0; n < 200; n++) {
    assert.equal(child.exitCode, null, "Storage encerrou na inicialização");
    const status = await fetch("http://127.0.0.1:" + port + "/status", { redirect: "error" }).catch(() => null);
    if (status?.ok) break;
    if (n === 199) throw new Error("Storage indisponível");
    await delay(100);
  }
  db.exec(`insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    select id,name,public,file_size_limit,allowed_mime_types from storage_fixture.bucket_config;`);
  assert.equal(db.exec("select public,file_size_limit from storage.buckets where id='customer-documents'"), "f|10485760");
  console.log("✓ Supabase Storage local com bucket privado no banco restaurado");
  return port;
}

export async function prepareStorage(db, dir, baseline, key, start, issue) {
  const port = await startStorage(db, dir, key, start);
  const owners = [baseline.find(row => row.content), baseline.find(row => !row.content)];
  const companies = owners.map(row => row.organization_id);
  const admin = randomUUID();
  const viewer = randomUUID();
  db.exec(`insert into next_auth.users(id,name,email) values ('${admin}','Operação','equipe@example.invalid');
    insert into next_auth.users(id,name,email) values ('${viewer}','Leitura','leitura@example.invalid');
    insert into public.organization_members(organization_id,user_id,role) values('${companies[0]}','${viewer}','admin');
    insert into public.organization_members(organization_id,user_id,role) values('${companies[0]}','${admin}','superadmin');
    insert into app_private.client_onboarding_completions(organization_id,completed_by)
      select organization_id,user_id from public.organization_members where role='cliente';`);
  const session = (id, email, role, index) => issue({ sub: id, id, userId: id, name: "Pessoa",
    email, role, company: "Empresa fictícia", organizationId: companies[index] });
  const testEnv = {
    DIRECTSCAL_E2E_COMPANIES: JSON.stringify(companies),
    DIRECTSCAL_E2E_SUPERADMIN_STATE: await session(admin, "equipe@example.invalid", "superadmin", 0),
    DIRECTSCAL_E2E_OWNER_STATE: await session(owners[0].user_id, "cliente@example.invalid", "cliente", 0),
    DIRECTSCAL_E2E_OTHER_ORG_STATE: await session(owners[1].user_id, "outra@example.invalid", "cliente", 1),
  };
  const methods = new Set();
  const files = () => readdirSync(join(dir, "objects"), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name));
  async function expectEmpty() {
    for (let n=0; n<50 && files().length; n++) await delay(100);
    assert.equal(files().length, 0, "Objeto ainda presente em disco");
    assert.equal(db.exec("select count(*) from storage.objects"), "0");
    assert.equal(db.exec("select count(*) from public.customer_documents"), "0");
  }
  let removeDuringUpload = false;
  return {
    port, testEnv,
    record(method, status) {
      if (status >= 200 && status < 300) methods.add(method);
      if (method === "POST" && status === 200 && removeDuringUpload) {
        removeDuringUpload = false;
        db.exec(`select app_private.delete_management_asset_category(
          '${companies[1]}','${owners[1].user_id}','cultura','Cultura',null,null)`);
      }
    },
    async verify(url) {
      for (const method of ["POST","GET","DELETE"]) assert.ok(methods.has(method), method);
      await expectEmpty();
      console.log("✓ Relatório baixado nos dois painéis e retirado do bucket");
      const [operation, owner, other, anonymous, reader] = await Promise.all([
        testEnv.DIRECTSCAL_E2E_SUPERADMIN_STATE, testEnv.DIRECTSCAL_E2E_OWNER_STATE,
        testEnv.DIRECTSCAL_E2E_OTHER_ORG_STATE, undefined,
        await session(viewer, "leitura@example.invalid", "admin", 0),
      ].map(storageState => request.newContext({ baseURL: url, storageState })));
      try {
        const endpoint = index => "/api/admin/companies/company_" + companies[index] + "/documents";
        const file = makeDocx(dir);
        const upload = index => operation.post(endpoint(index), {
          multipart: { title: "Manual interno", kind: "asset", categoryKey: "cultura", file },
        });
        removeDuringUpload = true;
        assert.equal((await upload(1)).status(), 409);
        assert.equal(removeDuringUpload, false);
        await expectEmpty();
        console.log("✓ Pasta retirada entre envio e publicação, sem arquivo órfão");
        const result = await upload(0);
        assert.equal(result.status(), 201);
        const { document } = await result.json();
        assert.equal(document.fileName, file.name);
        assert.equal(document.byteSize, file.buffer.length);
        assert.equal(document.organizationId, companies[0]);
        assert.ok(!("storage_path" in document || "storagePath" in document));
        const path = "/api/customer-documents/" + document.id;
        const storagePath = companies[0] + "/" + document.id + ".docx";
        const object = () => db.exec("select id,name,version from storage.objects where bucket_id='customer-documents'");
        const before = object();
        assert.equal(before.split("|")[1], storagePath);
        assert.equal(files().length, 1);
        assert.ok(readFileSync(files()[0]).equals(file.buffer));
        assert.equal((await anonymous.get(path)).status(), 401);
        assert.equal((await other.get(path)).status(), 404);
        const objects = "http://127.0.0.1:" + port + "/object/";
        const direct = await fetch(objects + "public/customer-documents/" + storagePath);
        assert.ok([400,404].includes(direct.status));
        const readDirect = claims => fetch(objects + "authenticated/customer-documents/" + storagePath,
          { redirect: "error", headers: { Authorization: "Bearer " + jwt.sign(claims, key, { expiresIn: "1m" }) } });
        const allowed = await readDirect({ role: "service_role" });
        assert.equal(allowed.status, 200);
        assert.ok(Buffer.from(await allowed.arrayBuffer()).equals(file.buffer));
        const privateObject = await readDirect({ role: "authenticated", sub: owners[0].user_id });
        assert.ok([400,403,404].includes(privateObject.status));
        const verifyDownload = async () => {
          const download = await owner.get(path);
          assert.equal(download.status(), 200);
          assert.equal(download.headers()["cache-control"], "private, no-store");
          assert.equal(download.headers()["content-type"], file.mimeType);
          assert.equal(download.headers()["x-content-type-options"], "nosniff");
          assert.equal(download.headers()["content-disposition"],
            "attachment; filename=\"Operacao _ revisao (1).docx\"; filename*=UTF-8''Opera%C3%A7%C3%A3o%20%E2%80%93%20revis%C3%A3o%20%281%29.docx");
          assert.ok((await download.body()).equals(file.buffer));
        };
        await verifyDownload();
        assert.equal((await reader.get(path)).status(), 200);
        db.exec(`delete from public.organization_members where user_id='${viewer}' and organization_id='${companies[0]}'`);
        const revoked = await reader.get(path);
        assert.ok([401,403,404].includes(revoked.status()));
        assert.ok(!(await revoked.body()).equals(file.buffer));
        console.log("✓ Sem leitura pública, direta, de outra empresa ou após revogar o vínculo");
        const categories = "/api/settings/asset-categories";
        assert.equal((await owner.delete(categories, { data: { key: "cultura" } })).status(), 409);
        const moved = await owner.delete(categories, { data: { key: "cultura", destinationKey: "governanca" } });
        assert.equal(moved.status(), 200);
        assert.equal((await moved.json()).movedCount, 1);
        assert.equal(db.exec("select category_key from public.customer_documents"), "governanca");
        assert.equal(object(), before);
        await verifyDownload();
        await checkLibrary(url, testEnv.DIRECTSCAL_E2E_OWNER_STATE, file);
        assert.equal((await operation.delete(endpoint(0), { data: { documentId: document.id } })).status(), 200);
        assert.equal((await owner.get(path)).status(), 404);
        console.log("✓ DOCX privado transferido sem duplicação, URL antiga bloqueada após retirada");
      } finally {
        await Promise.all([operation, owner, other, anonymous, reader].map(context => context.dispose()));
      }
      await expectEmpty();
    },
  };
}

async function checkLibrary(baseURL, storageState, file) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL, storageState, serviceWorkers: "block" });
    await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    await page.goto("/ativos-de-gestao");
    await page.getByRole("tab", { name: "Governança", exact: true }).click();
    await page.reload();
    const [received] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Manual interno", exact: true }).click(),
    ]);
    assert.equal(received.suggestedFilename(), file.name);
    assert.ok(readFileSync(await received.path()).equals(file.buffer));
  } finally {
    await browser.close();
  }
}

function makeDocx(dir) {
  const mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const schema = "http://schemas.openxmlformats.org/";
  const parts = {
    "[Content_Types].xml": `<Types xmlns="${schema}package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Override PartName="/word/document.xml" ContentType="${mimeType}.main+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${schema}package/2006/relationships">
      <Relationship Id="rId1" Type="${schema}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": `<w:document xmlns:w="${schema}wordprocessingml/2006/main">
      <w:body><w:p><w:r><w:t>Manual fictício</w:t></w:r></w:p></w:body></w:document>`,
  };
  const cwd = join(dir, "docx");
  for (const folder of ["_rels", "word"]) mkdirSync(join(cwd, folder), { recursive: true });
  for (const [part, content] of Object.entries(parts)) writeFileSync(join(cwd, part), content);
  const buffer = execFileSync("zip", ["-q", "-", ...Object.keys(parts)], { cwd });
  return { name: "Operação – revisão (1).docx", mimeType, buffer };
}
