import type { WorkItem } from "@/lib/contracts/mappers";
import type { WorkAttachment } from "@/lib/contracts/work-attachments";
import type { WorkConversation } from "@/lib/contracts/work-comments";
import { AccessDenied, request } from "./client";

type Parts = {
  detalhes: WorkItem;
  comentários: WorkConversation;
  anexos: WorkAttachment[];
};
type Part = keyof Parts;
type Entry = {
  values: Partial<Parts>;
  pending: Map<Part, { controller: AbortController; promise: Promise<Parts[Part]> }>;
  version: number;
  expires: number;
};

export class MissingTask extends Error {}

export function readPart<K extends Part>(row: WorkItem, part: K, signal: AbortSignal): Promise<Parts[K]>;
export async function readPart(row: WorkItem, part: Part, signal: AbortSignal) {
  if (part === "comentários") return request<WorkConversation>("comments?itemId=" + row.id, "GET", undefined, undefined, signal);
  if (part === "anexos") return request<WorkAttachment[]>("attachments?itemId=" + row.id, "GET", undefined, undefined, signal);
  const [item] = await request<WorkItem[]>(`items?pipelineId=${row.pipelineId}&id=${row.id}`, "GET", undefined, undefined, signal);
  if (!item || item.id !== row.id || item.pipelineId !== row.pipelineId) throw new MissingTask();
  return item;
}

// Uma instância por quadro confirmado. O layout remonta ao trocar de conta ou empresa.
export class CopyTaskCache {
  private entries = new Map<string, Entry>();
  private warming = 0;
  private resume?: () => void;

  constructor(private denied: (error: AccessDenied) => void) {}

  private drop(id: string) {
    this.entries.get(id)?.pending.forEach(read => read.controller.abort());
    this.entries.delete(id);
  }

  clear() {
    for (const id of this.entries.keys()) this.drop(id);
  }

  invalidate(id: string, part: Part) {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.pending.get(part)?.controller.abort();
    entry.pending.delete(part);
    delete entry.values[part];
  }

  confirm<K extends Part>(id: string, part: K, value: Parts[K]) {
    const entry = this.entries.get(id);
    if (entry) entry.values[part] = value;
  }

  // Um recibo de edição simples muda o histórico, sem invalidar conversa e arquivos.
  confirmEdit(row: WorkItem) {
    const entry = this.entries.get(row.id);
    if (!entry) return;
    if (row.version !== entry.version + 1) return this.drop(row.id);
    this.invalidate(row.id, "detalhes");
    entry.version = row.version;
  }

  reconcile(rows: WorkItem[]) {
    const versions = new Map(rows.map(row => [row.id, row.version]));
    for (const [id, entry] of this.entries) {
      if (versions.get(id) !== entry.version) this.drop(id);
    }
  }

  // O quadro confirmou novamente as mesmas tarefas e permissões.
  renewAccess() {
    for (const entry of this.entries.values()) {
      if (entry.values.comentários && entry.values.anexos) entry.expires = Date.now() + 30000;
    }
  }

  peek(id: string) {
    const entry = this.entries.get(id);
    if (entry && entry.expires > Date.now()) return entry.values;
  }

  read<K extends Part>(row: WorkItem, part: K): Promise<Parts[K]> {
    let entry = this.entries.get(row.id);
    if (!entry || (!entry.pending.size && entry.expires <= Date.now())) {
      entry = { version: row.version, values: {}, pending: new Map(), expires: Date.now() + 30000 };
    }
    this.entries.delete(row.id);
    this.entries.set(row.id, entry);
    if (this.entries.size > 16) this.drop(this.entries.keys().next().value!);
    const current = entry.pending.get(part);
    if (current) return current.promise as Promise<Parts[K]>;

    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
    const promise = readPart(row, part, signal).then(value => {
      signal.throwIfAborted();
      entry.values[part] = value;
      if (part === "comentários") entry.expires = Date.now() + 30000;
      return value;
    }).catch(error => {
      if (!controller.signal.aborted && error instanceof AccessDenied) {
        this.clear();
        this.denied(error);
      }
      if (!controller.signal.aborted && error instanceof MissingTask) this.drop(row.id);
      throw error;
    }).finally(() => {
      if (entry.pending.get(part)?.controller === controller) entry.pending.delete(part);
    });
    entry.pending.set(part, { controller, promise });
    return promise;
  }

  async prepare(row: WorkItem) {
    const cached = this.peek(row.id);
    const [thread, files] = await Promise.allSettled([
      cached?.comentários ?? this.read(row, "comentários"),
      cached?.anexos ?? this.read(row, "anexos"),
    ]);
    return { thread, files };
  }

  observe(root: HTMLElement, rows: WorkItem[]) {
    const visible = new Set<Element>();
    const attempted = new Set<string>();
    const byId = new Map(rows.map(row => [row.id, row]));
    let intent: Element | null = null;
    let timer: number;
    let stopped = false;
    const candidate = (element: Element | null) => {
      const id = element?.getAttribute("data-work-task");
      if (!id || this.entries.get(id)?.pending.size) return;
      const cached = this.peek(id);
      if (cached?.comentários && cached.anexos) return;
      return byId.get(id);
    };
    const schedule = (delay: number) => {
      window.clearTimeout(timer);
      if (!stopped) timer = window.setTimeout(next, delay);
    };
    const next = () => {
      if (stopped || document.hidden || !navigator.onLine || document.querySelector('[role="dialog"]')) return;
      while (this.warming < 2) {
        let row = intent && root.contains(intent) ? candidate(intent) : undefined;
        intent = null;
        if (!row) {
          for (const element of Array.from(visible).slice(0, 12)) {
            if (!root.contains(element)) continue;
            const task = candidate(element);
            if (task && !attempted.has(task.id)) {
              row = task;
              break;
            }
          }
        }
        if (!row) return;
        attempted.add(row.id);
        this.warming++;
        void this.prepare(row).finally(() => {
          this.warming--;
          this.resume?.();
        });
      }
    };
    this.resume = () => schedule(20);
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else {
          visible.delete(entry.target);
          attempted.delete(entry.target.getAttribute("data-work-task") ?? "");
        }
      }
      schedule(0);
    });
    root.querySelectorAll("[data-work-task]").forEach(element => observer.observe(element));
    function prioritize(event: Event) {
      intent = event.target instanceof Element ? event.target.closest("[data-work-task]") : null;
      if (intent) schedule(event.type === "pointerover" ? 35 : 0);
    }
    function resume() { schedule(0); }
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    function leave() { intent = null; }
    root.addEventListener("pointerleave", leave);
    root.addEventListener("pointerover", prioritize);
    root.addEventListener("pointerdown", prioritize);
    root.addEventListener("focusin", prioritize);
    return () => {
      stopped = true;
      this.resume = undefined;
      observer.disconnect();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.clearTimeout(timer);
      root.removeEventListener("pointerleave", leave);
      root.removeEventListener("pointerover", prioritize);
      root.removeEventListener("pointerdown", prioritize);
      root.removeEventListener("focusin", prioritize);
    };
  }
}
