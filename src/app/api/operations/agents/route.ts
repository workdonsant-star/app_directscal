import {
  agentRequest,
  agentSessionChanged,
  agentSnapshot,
  builtIns,
  defaults,
  type AgentSnapshot,
} from "@/lib/contracts/local-agents";
import { checkWorkError, getWorkContext, squadScope, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  try {
    const context = await getWorkContext();
    const scope = squadScope(context.p_org, context.p_actor);
    const client = createSupabaseAdminClient().schema("app_private");
    async function call(input?: AgentSnapshot) {
      const { data, error } = await client.rpc("agent_profiles", { ...context, p_input: input ?? {} });
      checkWorkError(error);
      return agentSnapshot.parse(data);
    }
    if (new URL(request.url).search) throw new WorkError(400, "Consulta inválida.");
    const current = await call();
    const expected = request.headers.get("X-Agent-Scope");
    if ((request.method === "POST" || expected !== null) && expected !== scope)
      return Response.json(agentSessionChanged, { status: 409, headers });
    const prefix = scope + "/";
    function respond({ revision, catalog }: AgentSnapshot) {
      const imports = catalog.imports
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length));
      return Response.json(
        { revision, catalog: { ...catalog, imports } },
        { headers: { ...headers, "X-Agent-Scope": scope } },
      );
    }
    if (request.method === "GET") return respond(current);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new WorkError(415, "Envie os dados em JSON.");
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 1_000_000) throw new WorkError(413, "Dados acima de 1 MB.");
    const parsed = agentRequest.safeParse(await new Response(text).json().catch(() => null));
    if (!parsed.success) throw new WorkError(400, "Revise o perfil e as rotinas.");
    const { revision, change } = parsed.data;
    const { profiles, routines, imports } = current.catalog;
    if (change.action === "import") {
      const source = change.source;
      const key = prefix + (source.type === "custom" ? source.profile.id : source.id);
      if (imports.includes(key)) return respond(current);
      imports.push(key);
    }
    if (revision !== current.revision)
      throw new WorkError(409, "O catálogo mudou em outra aba ou sessão. Copie as alterações e recarregue.");
    function checkName(name: string, except?: string) {
      if (
        [...builtIns, ...profiles].some(
          (p) => p.id !== except && p.name.localeCompare(name, "pt-BR", { sensitivity: "accent" }) === 0,
        )
      )
        throw new WorkError(409, "Já existe um agente com esse nome.");
    }
    if (change.action === "create") {
      checkName(change.profile.name);
      profiles.push({ ...change.profile, id: crypto.randomUUID(), active: true, revision: 1 });
    } else if (change.action === "edit") {
      const profile = profiles.find((p) => p.id === change.id);
      if (!profile) throw new WorkError(403, "Perfil indisponível.");
      checkName(change.profile.name, change.id);
      Object.assign(profile, change.profile, { active: change.active, revision: profile.revision + 1 });
    } else if (change.action === "routine") {
      const native = builtIns.some((p) => p.id === change.id);
      if (!native && !profiles.some((p) => p.id === change.id && p.active))
        throw new WorkError(403, "Perfil indisponível.");
      const rows = routines[change.id] ?? (native ? [defaults(change.id === "projetos")] : []);
      const row = rows.find((r) => r.id === change.routine.id);
      if (row) Object.assign(row, change.routine);
      else rows.push(change.routine);
      routines[change.id] = rows;
    } else {
      const source = change.source;
      const id = source.type === "native" ? source.id : crypto.randomUUID();
      if (source.type === "custom") {
        checkName(source.profile.name);
        profiles.push({ ...source.profile, id, active: false, revision: 1 });
      }
      const existing = routines[id] ?? (source.type === "native" ? [defaults(id === "projetos")] : []);
      routines[id] = [
        ...existing,
        ...source.routines.map((row) => ({ ...row, id: crypto.randomUUID(), active: false })),
      ];
    }
    return respond(await call(current));
  } catch (error) {
    const failure =
      error instanceof WorkError
        ? error
        : new WorkError(503, "Não foi possível acessar os agentes da empresa.");
    return Response.json({ message: failure.message }, { status: failure.status, headers });
  }
}
export { handle as GET, handle as POST };
