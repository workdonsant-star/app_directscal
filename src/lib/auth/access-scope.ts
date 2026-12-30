import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { UserAccessSnapshot } from "./access-snapshot";

// Route handlers não têm o dispatcher de cache dos Server Components.
// O contexto existe apenas durante a resolução de identidade e vínculo.
const accesses = new AsyncLocalStorage<Map<string, Promise<UserAccessSnapshot | null>>>();

export function withAccessScope<T>(resolve: () => Promise<T>) {
  return accesses.run(new Map(), resolve);
}

export function scopedAccess(userId: string, load: (id: string) => Promise<UserAccessSnapshot | null>) {
  const current = accesses.getStore();
  if (!current) return load(userId);
  const pending = current.get(userId);
  if (pending) return pending;
  const result = load(userId);
  current.set(userId, result);
  return result;
}
