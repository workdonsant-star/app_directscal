// No ensaio automático, a próxima camada ainda redireciona o Google para a ponte local.
const upstream = globalThis.fetch;
const local = [process.env.SUPABASE_URL, process.env.AUTH_URL].map(value => {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.pathname !== "/")
    throw new Error("O ensaio de login exige servidores locais.");
  return url.origin;
});
const endpoints = new Map([
  ["https://accounts.google.com/.well-known/openid-configuration", "GET"],
  ["https://oauth2.googleapis.com/token", "POST"],
  ["https://www.googleapis.com/oauth2/v3/certs", "GET"],
  ["https://www.googleapis.com/oauth2/v3/userinfo", "GET"],
]);
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  if (!local.includes(url.origin) && endpoints.get(url.href) !== method)
    throw new Error("Destino recusado no ensaio de login.");
  return upstream(input, { ...init, redirect: "error" });
};
