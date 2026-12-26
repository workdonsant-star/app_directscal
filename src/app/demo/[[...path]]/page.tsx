import { DemoCosts } from "@/components/demo/demo-shell";
import { z } from "zod";
import { localDemoServices } from "./local-services";
import { DemoAgents } from "@/components/demo/demo-project-dialogue";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { AppTopbar } from "@/components/app-topbar";
import { ActionPointsPeopleView } from "@/components/action-points/action-points-people-view";
import { ActionPointsDownload } from "@/components/action-points/action-points-download";
import { AiChatWorkspace } from "@/components/ai-chat/ai-chat-workspace";
import { DemoAssets } from "@/components/demo/demo-assets";
import { DemoOrganizationalMemory } from "@/components/demo/demo-organizational-memory";
import { DemoEvolution } from "@/components/demo/demo-evolution";
import { evolutionSelection } from "@/lib/contracts/demo-evolution";
import { DemoOverview } from "@/components/demo/demo-overview";
import { DemoResponse, DemoSurveys } from "@/components/demo/demo-surveys";
import { DemoSettings } from "@/components/demo/demo-settings";
import { DemoAdminCompany } from "@/components/demo/demo-admin-company";
import { DemoUploadedReports } from "@/components/demo/demo-uploaded-reports";
import { DemoAdminDelivery } from "@/components/demo/demo-admin-delivery";
import { ProductGuide } from "@/components/help/product-guide";
import { DemoMethodLibrary } from "@/components/demo/demo-method-library";
import { DemoAdmin } from "@/components/demo/demo-admin";
import { DemoAiEngines } from "@/components/demo/demo-ai-engines";
import { DemoAcquisition } from "@/components/demo/demo-acquisition";
import { DemoAuth } from "@/components/demo/demo-auth";
import { DemoComingSoon } from "@/components/demo/demo-home";
import { DemoProjects } from "@/components/demo/demo-projects";
import { DemoDrOfferPage } from "@/components/demo/demo-dr-offer-page";
import { DemoDrOperations } from "@/components/demo/demo-dr-operations";
import { GeneratorBriefingWorkspace } from "@/components/admin/generators/generator-briefing-workspace";
import { isGeneratorKind } from "@/components/admin/generators/generator-config";
import { AnalyticsOverview } from "@/components/omdx/analytics/analytics-overview";
import { PublicResponseThankYou } from "@/components/omdx/public-response-thank-you";
import { ReportWorkspace } from "@/components/reports/report-workspace";
import { demoAssets, demoBoard, demoReportEditorial, demoReports } from "@/lib/data/demo/demo-data";
import { demoUser } from "@/lib/data/demo/demo-workspaces";
import { DemoDrReadyAds } from "@/components/demo/demo-dr-ready-ads";
import { demoDrPipelineIdSchema, resolveDemoDrArea } from "@/lib/data/demo/demo-dr-operations";
import { buildAnalyticsExample } from "@/lib/data/analytics-example";
import { isDimensionId } from "@/lib/data/omdx-domain";

type DemoRouteProps = {
 params: Promise<{ path?: string[] }>;
 searchParams: Promise<{
  processo?: string | string[]; base?: string | string[]; ate?: string | string[];
  agente?: string | string[]; diagnostico?: string; pesquisa?: string; secao?: string; meta?: string; dimensao?: string;
  oferta?: string | string[]; pergunta?: string | string[];
 }>;
};

export async function generateMetadata({ params }: Pick<DemoRouteProps, "params">): Promise<Metadata> {
 return (await params).path?.length ? {} : { title: { absolute: "Symbach — Vertex Logistics" } };
}

export default async function DemoPage({ params, searchParams }: DemoRouteProps) {
 const path = (await params).path ?? [];
 const section = path.join("/");
 const query = await searchParams;
 const { localOrigin, recordingEnabled } = localDemoServices();
 if (section === "evolucao") return <AppPage><DemoEvolution initialTab={query.secao} selection={evolutionSelection.parse(query)} /></AppPage>;
 if (section === "memoria-organizacional") {
  return <AppPage><DemoOrganizationalMemory recordingEnabled={recordingEnabled} /></AppPage>;
 }
 if (path[0] === "agentes" && path.length === 2 && (path[1] === "projetos" || path[1] === "rotinas")) {
  redirect(`/demo/agentes?agente=${path[1]}`);
 }
 if (section === "agentes") return <DemoAgents selected={query.agente} />;
 if (path[0] === "admin") {
  if (path[1] === "metodologia" && path.length === 2) return <AppPage><DemoMethodLibrary /></AppPage>;
  if (path[1] === "geradores" && path.length === 3 && isGeneratorKind(path[2])) return <><AppTopbar /><AppPage><GeneratorBriefingWorkspace key={path[2]} kind={path[2]} /></AppPage></>;
  if (path[1] === "motores-de-ia" && path.length === 2) return <><AppTopbar /><AppPage><DemoAiEngines /></AppPage></>;
  if (path[1] === "empresas" && path[2] === "demo-vertex") {
   if (path[3] === "relatorio" && path.length === 4) return <DemoAdminCompany section="reports" />;
   if (path[3] === "rotinas" && path.length === 4) return <DemoAdminCompany section="routines" />;
   if (path[3] === "action-points" && path.length === 4) return <DemoAdminCompany section="action-points" />;
   if (path[3] === "criacao-dos-ativos" && path.length <= 5) return <DemoAdminCompany section={path[4] === "perguntas" ? "questions" : "assets"} assetId={path[4] === "perguntas" ? undefined : path[4]} />;
  }
  if (path[1] === "entregas" && demoReports.some(report => report.diagnostic.id === path[2]) && path.length <= 5 && (!path[3] || ["dados", "relatorio", "action-points", "ativos", "publicar"].includes(path[3])) && (!path[4] || path[3] === "ativos")) {
   if (!path[3] || path[3] === "dados") redirect(`/demo/admin/entregas/${path[2]}/relatorio`);
   return <DemoAdminDelivery deliveryId={path[2]} step={path[3]} assetId={path[4]} />;
  }
  if (path[1] === "guia" && path.length === 2) return <><AppTopbar /><AppPage><ProductGuide audience="operation" /></AppPage></>;

  const adminSection = path.length === 1 ? "home"
   : path.length === 2 && ["empresas", "especialistas", "operacao", "perfil", "campanhas", "leads"].includes(path[1]) ? path[1]
   : path.length === 3 && path[1] === "leads" ? "lead-detail"
   : path.length === 3 && path[1] === "empresas" && path[2] === "demo-vertex" ? "empresa"
   : path.length === 4 && path[1] === "empresas" && path[2] === "demo-vertex" && path[3] === "operacao" ? "empresa-operacao"
   : null;
  if (!adminSection) notFound();
  const breadcrumb = adminSection === "empresa" || adminSection === "empresa-operacao" ? [{ label: "Empresas", href: "/demo/admin/empresas" }, { label: "Vertex Logistics" }] : adminSection === "lead-detail" ? [{ label: "Leads", href: "/demo/admin/leads" }, { label: "Detalhe" }] : undefined;
  return <><AppTopbar breadcrumb={breadcrumb} /><AppPage><DemoAdmin diagnosticId={query.diagnostico} leadId={adminSection === "lead-detail" ? path[2] : undefined} section={adminSection as "home" | "empresas" | "especialistas" | "operacao" | "empresa" | "empresa-operacao" | "perfil" | "campanhas" | "leads" | "lead-detail"} /></AppPage></>;
 }
 if (section === "entrar") return <DemoAuth mode="login" />;
 if (section === "criar-conta") return <DemoAuth mode="signup" />;
 if (section === "recuperar-senha") return <DemoAuth mode="reset" />;
 if (path[0] === "a" && path[1] && (path.length === 2 || (path.length === 3 && path[2] === "completar"))) return <DemoAcquisition slug={path[1]} googleCompletion={path[2] === "completar"} />;
 if (section === "pesquisas") return <DemoSurveys />;
 if (section === "projetos") return <><AppTopbar /><AppPage><DemoProjects /></AppPage></>;
 if (path[0] === "operacoes") {
  if (path[1] === "ofertas" && path.length === 3) return <DemoDrOfferPage offerId={decodeURIComponent(path[2])} />;
  if (section === "operacoes/esteiras/ads-prontos") return <DemoDrReadyAds localOrigin={localOrigin} />;
  const pipeline = path.length === 3 && path[1] === "esteiras"
   ? demoDrPipelineIdSchema.safeParse(path[2]).data
   : undefined;
  const area = pipeline ? "esteiras" : resolveDemoDrArea(path.slice(1));
  if (!area) notFound();
  return <DemoDrOperations area={area} pipelineId={pipeline} offerId={query.oferta} questionId={query.pergunta} />;
 }
 if (section === "equipe" || section === "evolucao") return <><AppTopbar /><AppPage><DemoComingSoon area={section} /></AppPage></>;
 if (section === "responder") return <DemoResponse token={`${query.pesquisa ?? "demo-survey-active"}~operacao`} />;
 if (path[0] === "r" && path[1]) return path[2] === "obrigado" ? <PublicResponseThankYou /> : <DemoResponse token={decodeURIComponent(path[1])} />;
 if (section === "configuracoes/custos") return <AppPage><DemoCosts /></AppPage>;
 if (section === "configuracoes" || section === "perfil") return <DemoSettings localOrigin={localOrigin} result={query.meta} section={query.secao} personal={section === "perfil"} />;
 if (path[0] === "insights" && isDimensionId(path[1])) {
  const params = new URLSearchParams({ dimensao: path[1] });
  if (query.diagnostico) params.set("diagnostico", query.diagnostico);
  redirect(`/demo/pesquisas/resultados?${params.toString()}#nivel-perguntas`);
 }
 if (section === "ativos" || path[0] === "ativos-de-gestao") {
  const assetId = path.length >= 3 && ["sops", "playbooks", "governanca", "matriz-raci"].includes(path[1]) ? path[2] : undefined;
  if (assetId && (path.length !== 3 || (!demoAssets.some(a => a.id === assetId) && !z.uuid().safeParse(assetId).success))) notFound();
  return <DemoAssets assetId={assetId} categoryHref={assetId ? undefined : `/${section}`} />;
 }
 if (path[0] === "ativos" && path[1] && demoAssets.some(a => a.id === path[1])) return <DemoAssets assetId={path[1]} />;
 if (section === "relatorio" || (path[0] === "relatorios" && path[1])) {
  const report = section === "relatorio" ? demoReports[1] : demoReports.find(r => r.diagnostic.id === path[1]);
  if (!report) notFound();
  return <ReportWorkspace compact report={report} editorial={demoReportEditorial(report)} specialist={{ name: "Clara Mendes", email: "clara@directscal.example", title: "Consultora de estruturação", location: "São Paulo, SP", avatarUrl: null }} reportsHref="/demo/relatorios" actionPointsHref={`/demo/action-points?diagnostico=${report.diagnostic.id}`} downloadHref={`/demo/relatorio/download?diagnostico=${report.diagnostic.id}`} />;
 }
 if (!section) return <AppPage><DemoOverview /></AppPage>;
 let content;
 if (section === "action-points") content = <ActionPointsPeopleView board={demoBoard} overview />;
 else if (section === "pesquisas/resultados") content = <AnalyticsOverview {...buildAnalyticsExample(query.diagnostico)} processUsage={null} showProcessUsage={false} initialDimension={{ cultura: "Cultura", visao: "Visão", comunicacao: "Comunicação", processos: "Processos", lideranca: "Liderança", performance: "Performance" }[query.dimensao ?? "cultura"] ?? "Cultura"} />;
 else if (section === "agente") return <><AppTopbar /><AppPage className="min-h-0 gap-5"><AppPageHeader title="Assistente" description="Tire dúvidas sobre os processos e documentos publicados pela empresa." /><AiChatWorkspace user={{ ...demoUser, avatar: demoUser.avatarUrl }} /></AppPage></>;
 else if (section === "relatorios") content = <section aria-labelledby="reports-title" className="space-y-6"><AppPageHeader title="Diagnósticos" titleId="reports-title" description="Consulte os diagnósticos em PDF enviados pela Directscal." /><DemoUploadedReports /></section>;
 else notFound();
 return <><AppTopbar actions={section === "action-points" && demoBoard.source ? <ActionPointsDownload diagnosticId={demoBoard.source.diagnosticId} /> : undefined} /><AppPage>{content}</AppPage></>;
}
