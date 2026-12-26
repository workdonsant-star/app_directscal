"use client";

import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useCallback,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AdminSpecialist } from "@/lib/contracts/admin-operations";
import { useAppRuntime } from "@/components/app-runtime";

type Specialist = AdminSpecialist & { archived: boolean };
const SpecialistsContext = createContext<Specialist[] | null>(null);

export function useSpecialistDirectory(initialSpecialists: Specialist[]) {
  const runtime = useAppRuntime();
  const [state, setState] = useState({ source: initialSpecialists, specialists: initialSpecialists });
  if (state.source !== initialSpecialists) {
    setState({ source: initialSpecialists, specialists: initialSpecialists });
  }

  const [denied, setDenied] = useState<401 | 403>();
  const [refreshFailed, setRefreshFailed] = useState(false);
  const requests = useRef({ latest: 0 });
  const checkAccess = useCallback((response: Response) => {
    if (response.status !== 401 && response.status !== 403) return true;
    requests.current.latest++;
    setDenied(response.status);
    return false;
  }, []);
  const reload = useCallback(async () => {
    const current = ++requests.current.latest;
    try {
      const response = await runtime.request("/api/admin/specialists", { cache: "no-store" });
      if (current !== requests.current.latest || !checkAccess(response)) return;
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (current !== requests.current.latest) return;
      setState({ source: initialSpecialists, specialists: data.specialists });
      setRefreshFailed(false);
    } catch {
      if (current === requests.current.latest) setRefreshFailed(true);
    }
  }, [initialSpecialists, runtime, checkAccess]);
  useEffect(() => {
    if (denied) return;
    const pending = requests.current;
    function refresh() {
      if (document.visibilityState === "visible") void reload();
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      pending.latest++;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(timer);
    };
  }, [reload, denied]);

  const accessNotice = denied
    ? createElement(
        "p",
        { role: "alert", className: "text-sm" },
        denied === 401 ? "Sua sessão expirou. " : "Você não tem acesso ao diretório. ",
        createElement(
          "a",
          {
            className: "underline underline-offset-2",
            href: runtime.href(denied === 401 ? "/entrar" : "/inicio"),
          },
          denied === 401 ? "Entrar novamente" : "Voltar ao início",
        ),
      )
    : null;
  return { specialists: state.specialists, reload, refreshFailed, checkAccess, accessNotice };
}

export function SpecialistsProvider({
  initialSpecialists,
  children,
}: {
  initialSpecialists: Specialist[];
  children?: ReactNode;
}) {
  const { specialists, accessNotice } = useSpecialistDirectory(initialSpecialists);
  if (accessNotice) return accessNotice;
  return createElement(SpecialistsContext.Provider, { value: specialists }, children);
}

export function useSpecialists() {
  const specialists = useContext(SpecialistsContext);
  if (!specialists) throw new Error("useSpecialists exige um diretório carregado no servidor.");
  return {
    specialists,
    getSpecialist: (id: string | null) => specialists.find((item) => item.id === id) ?? null,
  };
}
