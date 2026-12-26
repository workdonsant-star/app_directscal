"use client";

import { useEffect, useRef, useState } from "react";
import {
  projectResponse,
  projectSessionConflict,
  type ProjectCommand,
  type SharedProject,
} from "@/lib/contracts/initiative-projects";

const endpoint = "/api/operations/projects";
type Loaded = { key: string; scope: string; projects: SharedProject[]; actor: string };
type WithoutRequest<T> = T extends unknown ? Omit<T, "requestId"> : never;
type Mutation = WithoutRequest<ProjectCommand>;

export function useSharedProjects(context: string, id?: string) {
  const key = context + "/" + (id ?? "");
  const [loaded, setLoaded] = useState<Loaded>();
  const data = loaded?.key === key ? loaded : undefined;
  const [error, setError] = useState("");
  const [blockedKey, setBlockedKey] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const writing = useRef(false);
  const attempt = useRef<{ body: string; requestId: string } | null>(null);
  const sequence = useRef(0);
  function deny(blocked: string, message: string) {
    attempt.current = null;
    setLoaded(undefined);
    setBlockedKey(blocked);
    setError(message);
  }
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (writing.current || document.hidden) return;
      const current = ++sequence.current;
      try {
        const response = await fetch(endpoint + (id ? "?id=" + encodeURIComponent(id) : ""), {
          cache: "no-store",
          signal: controller.signal,
          headers: { "X-Initiative-Context": context },
        });
        const result = await response.json().catch(() => null);
        if (current !== sequence.current || controller.signal.aborted) return;
        const scope = response.headers.get("X-Project-Scope");
        if (!response.ok || !scope) {
          if (response.status === 401 || response.status === 403 || response.status === 409) {
            deny(key, result?.message ?? "Acesso indisponível. Recarregue a página.");
            return;
          }
          setLoaded(undefined);
          setError(result?.message ?? "Projetos indisponíveis.");
          return;
        }
        setLoaded({ key, scope, ...projectResponse.parse(result) });
        setBlockedKey(undefined);
        setError("");
      } catch {
        if (current === sequence.current && !controller.signal.aborted) {
          setLoaded(undefined);
          setError("Não foi possível atualizar os projetos. Confira sua conexão.");
        }
      }
    }
    void load();
    const timer = window.setInterval(load, 30000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [context, id, key, refresh]);
  async function write(command: Mutation) {
    if (!data || writing.current) return;
    writing.current = true;
    sequence.current++;
    setBusy(true);
    setError("");
    const body = JSON.stringify([key, command]);
    if (attempt.current?.body !== body) attempt.current = { body, requestId: crypto.randomUUID() };
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Project-Scope": data.scope,
          "X-Initiative-Context": context,
        },
        body: JSON.stringify({ ...command, requestId: attempt.current.requestId }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 403 || response.status === 401 ||
          (response.status === 409 && projectSessionConflict.safeParse(result).success)) {
          deny(key, result?.message ?? "Acesso indisponível. Recarregue a página.");
          return;
        }
        setError(result?.message ?? "Não foi possível salvar.");
        return;
      }
      const next = projectResponse.parse(result);
      const project = next.projects[0];
      if (!project) throw new Error();
      attempt.current = null;
      setLoaded({
        ...data,
        projects: id ? [project] : [...data.projects.filter((p) => p.id !== project.id), project],
      });
      return project;
    } catch {
      setError("Sem confirmação. Repita o mesmo pedido para conferir o resultado.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return { data, write, busy, error, blocked: blockedKey === key, reload: () => setRefresh((n) => n + 1) };
}
