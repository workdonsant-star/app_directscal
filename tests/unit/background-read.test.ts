import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { backgroundRead } from "@/components/operations/background-read";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", Object.assign(new EventTarget(),{setTimeout,clearTimeout}));
  vi.stubGlobal("document", Object.assign(new EventTarget(),{hidden:false}));
  vi.stubGlobal("navigator", {onLine:true});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("agrupa eventos, espera a consulta em curso e cancela ao desmontar", async () => {
  const gate=Promise.withResolvers<void>();
  const action=vi.fn<(signal: AbortSignal)=>Promise<void>>(()=>gate.promise);
  const job=backgroundRead(action);
  await vi.advanceTimersByTimeAsync(1);
  job.refresh();
  job.refresh();
  window.dispatchEvent(new Event("focus"));
  await vi.advanceTimersByTimeAsync(30000);
  expect(action).toHaveBeenCalledTimes(1);
  gate.resolve();
  await vi.advanceTimersByTimeAsync(151);
  expect(action).toHaveBeenCalledTimes(2);
  job.dispose();
  expect(action.mock.calls[1][0].aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(60000);
  expect(action).toHaveBeenCalledTimes(2);
});

it("reduz consultas após erro e retoma uma vez ao voltar à aba", async () => {
  const action=vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(undefined);
  const job=backgroundRead(action);
  await vi.advanceTimersByTimeAsync(29999);
  expect(action).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(2);
  expect(action).toHaveBeenCalledTimes(2);
  Object.assign(document,{hidden:true});
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(60000);
  expect(action).toHaveBeenCalledTimes(2);
  Object.assign(document,{hidden:false});
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("focus"));
  await vi.advanceTimersByTimeAsync(100);
  expect(action).toHaveBeenCalledTimes(3);
  job.dispose();
});

it("uma leitura de 20 s não reinicia a cada 15 s nem se sobrepõe à retomada", async () => {
  let active=0, peak=0, completed=0;
  const read=vi.fn(async () => {
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setTimeout(resolve,20000));
    active--;
    completed++;
  });
  const job=backgroundRead(read);
  await vi.advanceTimersByTimeAsync(59999);
  expect(read).toHaveBeenCalledTimes(2);
  expect(completed).toBe(2);
  expect(peak).toBe(1);
  Object.assign(navigator,{onLine:false});
  await vi.advanceTimersByTimeAsync(60000);
  expect(read).toHaveBeenCalledTimes(2);
  Object.assign(navigator,{onLine:true});
  window.dispatchEvent(new Event("online"));
  window.dispatchEvent(new Event("focus"));
  await vi.advanceTimersByTimeAsync(100);
  expect(read).toHaveBeenCalledTimes(3);
  job.dispose();
});
