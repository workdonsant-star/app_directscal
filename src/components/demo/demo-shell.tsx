"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppRuntimeProvider, useAppRuntime } from "@/components/app-runtime";
import { AppSidebar } from "@/components/app-sidebar";
import { DemoSidebarTools } from "./demo-sidebar-tools";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { DemoDrNavigation } from "./demo-dr-navigation";
import { canOpenDemoMethods, rememberDemoView, getDemoState, updateDemo, updateDemoPublication, resetDemo, useDemo } from "./demo-store";
import { CostWorkspace } from "@/components/operations/cost-workspace";
import { demoMonthlyCosts } from "@/lib/data/demo/demo-monthly-costs";
import { applyDemoEditorial, demoEditorialRows } from "@/lib/data/demo/demo-editorial";
import { applyDemoRequest } from "@/lib/data/demo/demo-request";
import { handleDemoDocumentRequest } from "./demo-document-requests";
import { demoHref, demoPathname } from "@/lib/data/demo/demo-routes";
import { demoUser } from "@/lib/data/demo/demo-workspaces";
import { useDemoFollowup } from "./use-demo-followup";

const subscribeView = () => () => {};

function DemoUtilities() {
 const [confirm, setConfirm] = useState(false);
 const router = useRouter();
 const pathname = usePathname();
 const isAdminDemo = pathname === "/demo/admin" || pathname.startsWith("/demo/admin/");
 return <><DropdownMenu><DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>Demo</DropdownMenuTrigger><DropdownMenuContent align="end" className="min-w-48">
  <DropdownMenuItem render={<Link href={isAdminDemo ? "/demo" : "/demo/admin"} />}>{isAdminDemo ? "Visão do cliente" : "Visão de superadmin"}</DropdownMenuItem>
  {!isAdminDemo ? <><DropdownMenuSeparator />
  <DropdownMenuItem render={<Link href="/demo/agente" />}>Consultar processos</DropdownMenuItem></> : null}
  <DropdownMenuSeparator />
  <DropdownMenuItem onClick={() => setConfirm(true)}>Reiniciar demo</DropdownMenuItem>
 </DropdownMenuContent></DropdownMenu>
 <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent><DialogTitle>Reiniciar demo?</DialogTitle><DialogDescription>As alterações desta apresentação serão removidas deste navegador.</DialogDescription><DialogFooter><Button variant="secondary" onClick={() => setConfirm(false)}>Cancelar</Button><Button onClick={() => { resetDemo(); setConfirm(false); router.push(isAdminDemo ? "/demo/admin" : "/demo"); router.refresh(); }}>Reiniciar demo</Button></DialogFooter></DialogContent></Dialog></>;
}
const runtime = {
 href: demoHref, pathname: demoPathname,
 sidebarRail: true,
 async request(url: string, init?: RequestInit) {
  if (url === "/api/operations/costs" || url.startsWith("/api/operations/costs?")) {
   const write = init?.method === "PUT";
   if ((!write && init?.method !== "GET") || (write && typeof init.body !== "string"))
     return Response.json({}, { status: 400 });
   const input = write ? JSON.parse(String(init.body)) : undefined;
   const month = write ? input?.sheet?.month : new URL(url, "https://demo.invalid").searchParams.get("month");
   let response: Response | undefined;
   await updateDemoPublication(current => {
     const result = demoMonthlyCosts(current, month, input);
     response = Response.json(result.body, { status: result.status });
     return result.state;
   });
   if (!response) throw new Error("Custos indisponíveis.");
   return response;
  }
  if (url === "/api/admin/methods/drafts") {
   const denied = () => Response.json({ message: "Acesso indisponível." }, { status: 403 });
   if (!canOpenDemoMethods() || getDemoState().previewPersonId) return denied();
   if (init?.method === "GET") return Response.json(demoEditorialRows(getDemoState()));
   if (init?.method !== "POST" || typeof init.body !== "string") return denied();
   try {
    const command = JSON.parse(init.body);
    await updateDemoPublication(current => {
      if (!canOpenDemoMethods() || current.previewPersonId) throw new Error("Acesso indisponível.");
      return applyDemoEditorial(current, command);
    });
    return Response.json(demoEditorialRows(getDemoState()).filter(row => row.id === command.id));
   } catch (error) {
    return Response.json({ message: error instanceof Error && error.name === "Error" ? error.message : "Revise o modelo e a proposta." }, { status: 409 });
   }
  }
  const documentResponse = await handleDemoDocumentRequest(url, init);
  if (documentResponse) return documentResponse;
  if ((["/api/assistant/ask", "/api/assistant/feedback"].includes(url) && init?.method === "POST") ||
      (url === "/api/admin/companies/demo-vertex/routine-contact-policy" && init?.method === "POST") ||
      (url === "/api/admin/companies/demo-vertex" && init?.method === "PATCH") ||
      (url === "/api/admin/campaigns" && (init?.method === "POST" || init?.method === "PUT"))) {
   let response: Response | undefined;
   await updateDemoPublication(current => {
    const result = applyDemoRequest(current, url, init);
    response = Response.json(result.body, { status: result.status ?? 200 });
    return result.state;
   });
   if (!response) throw new Error("Não foi possível atualizar a demonstração.");
   return response;
  }
  const current = getDemoState();
  const result = applyDemoRequest(current, url, init);
  if (result.state !== current) updateDemo(() => result.state);
  return Response.json(result.body, { status: result.status ?? 200 });
 },
 async signOut() { resetDemo(); window.location.assign("/demo"); },
 utilities: <DemoUtilities />,
};

export function DemoCosts() {
 const { state } = useDemo();
 if (state.previewPersonId) return <p>Área restrita ao dono da empresa. Saia da prévia para continuar.</p>;
 return <CostWorkspace demo />;
}

export function DemoHeaderControls({ inline = false }: { inline?: boolean } = {}) {
 const { utilities } = useAppRuntime();
 if (inline) return <>
  <SidebarTrigger aria-label="Abrir navegação" className="order-first -ml-1 md:hidden" />
  {utilities}
 </>;
 return (
  <>
   <SidebarTrigger aria-label="Abrir navegação" className="-ml-1 mb-2 md:hidden" />
   <div className="absolute right-6 top-[26px] lg:right-10">{utilities}</div>
  </>
 );
}

export function DemoShell({ children }: { children: ReactNode }) {
 const pathname = usePathname();
 useDemoFollowup();
 const { state, persistent } = useDemo();
 const profile = state.profile;
 const isAdminDemo = pathname === "/demo/admin" || pathname.startsWith("/demo/admin/");
 const methods = pathname === "/demo/admin/metodologia";
 const router = useRouter();
 const allowed = useSyncExternalStore(subscribeView, () => methods ? canOpenDemoMethods() : false, () => false);
 const denied = methods && (!allowed || Boolean(state.previewPersonId));
 useEffect(() => {
  if (!methods) rememberDemoView(isAdminDemo && !state.previewPersonId);
  else if (!canOpenDemoMethods() || state.previewPersonId) router.replace("/demo");
 }, [isAdminDemo, methods, router, state.previewPersonId]);
 if (denied) return null;
 const clientUser = profile ? { ...demoUser, name: profile.name, company: profile.companyDetails.socialName ?? profile.companyDetails.officialName, avatarUrl: profile.avatarUrl } : demoUser;
 const user = isAdminDemo
  ? { id: "demo-superadmin", name: state.adminProfile?.name ?? "Admin Directscal", company: "Directscal", role: "superadmin" as const, initials: "DS", avatarUrl: state.adminProfile?.avatarUrl ?? null }
  : clientUser;
 const storageNotice = !persistent && <p role="status" className="px-6 py-2 text-xs text-muted-foreground">As alterações duram somente nesta aba porque o armazenamento está indisponível.</p>;
 const isPublic = pathname.startsWith("/demo/r/") || pathname.startsWith("/demo/a/") || ["/demo/responder", "/demo/entrar", "/demo/criar-conta", "/demo/recuperar-senha"].includes(pathname);
 return (
  <AppRuntimeProvider value={runtime}>
   {isPublic ? children : (
    <AppShell sidebar={<AppSidebar user={user} demoMode hideDemoCosts={!!state.previewPersonId} acquisitionEnabled
      headerTools={<DemoSidebarTools />}
      operationsNavigation={!isAdminDemo ? <Suspense fallback={null}><DemoDrNavigation pathname={pathname} /></Suspense> : undefined} />}>
     {storageNotice}
     {children}
    </AppShell>
   )}
  </AppRuntimeProvider>
 );
}
