// Só para leituras em segundo plano. Eventos de escrita durante uma leitura
// exigem uma única atualização posterior, mesmo em rajadas.
export function backgroundRead(read: (signal: AbortSignal) => Promise<void>, interval = 15000) {
  let timer: number;
  let running = false;
  let pending = false;
  let disposed = false;
  let delay = interval;
  let controller: AbortController | undefined;
  function schedule(ms: number) {
    window.clearTimeout(timer);
    if (!disposed && !document.hidden && navigator.onLine) timer = window.setTimeout(run, ms);
  }
  async function run() {
    if (disposed || running || document.hidden || !navigator.onLine) return;
    running = true;
    controller = new AbortController();
    try {
      await read(controller.signal);
      delay = interval;
    } catch {
      delay = Math.min(120000, delay * 2);
    } finally {
      running = false;
      schedule(pending ? 150 : delay);
      pending = false;
    }
  }
  function resume() {
    if (!running) schedule(80);
  }
  function refresh() {
    if (running) pending = true;
    else schedule(150);
  }
  schedule(0);
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("focus", resume);
  window.addEventListener("online", resume);
  function dispose() {
    disposed = true;
    window.clearTimeout(timer);
    controller?.abort();
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("focus", resume);
    window.removeEventListener("online", resume);
  }
  return { refresh, dispose };
}
