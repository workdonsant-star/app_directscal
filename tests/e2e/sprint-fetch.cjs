// Preload exclusivo do servidor temporário de testes. Só aceita a API e o app locais.
const api = new URL(process.env.SUPABASE_URL);
const app = new URL(process.env.AUTH_URL);
for (const url of [api, app]) {
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.pathname !== "/")
    throw new Error("Servidor de teste fora do loopback.");
}
const providers = [
  ["https://oauth2.googleapis.com/token", "/google/token"],
  ["https://www.googleapis.com/oauth2/v3/userinfo", "/google/account"],
  ["https://www.googleapis.com/calendar/v3/calendars/primary/events", "/google/events"],
  ["https://meet.googleapis.com/v2/", "/google/meet/"],
  ["https://api.resend.com/emails", "/test-mail"],
  ["https://slack.com/api/", "/slack/"],
  ["https://minhareceita.org/", "/registro/"],
  ["https://api.openai.com/", "/mock-ai/"],
];
const localFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin === api.origin || url.origin === app.origin) return localFetch(input, init);
  const provider = providers.find(([prefix]) => url.href.startsWith(prefix));
  if (!provider || (input instanceof Request && input.body))
    return Promise.reject(new Error("Saída externa recusada no ensaio da candidata."));
  const [prefix, path] = provider;
  const target = api.origin + path + url.href.slice(prefix.length);
  return localFetch(input instanceof Request ? new Request(target, input) : target, { ...init, redirect: "error" });
};
