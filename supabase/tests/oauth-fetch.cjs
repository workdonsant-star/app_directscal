// A descoberta do Auth.js precisa da URL do emissor. O restante continua
// restrito pelo sprint-fetch.cjs, inclusive os dois endpoints de troca de código.
const local = globalThis.fetch;
const api = new URL(process.env.SUPABASE_URL);
if (api.protocol !== "http:" || api.hostname !== "127.0.0.1" || !api.port)
  throw new Error("A descoberta OIDC exige a ponte local.");

globalThis.fetch = (input, init) => {
  const target = new URL(input instanceof Request ? input.url : input);
  if (target.href === "https://accounts.google.com/.well-known/openid-configuration")
    return local(new URL("/google/discovery", api), { redirect: "error" });
  return local(input, init);
};
