import { acquisitionCampaignSchema } from "@/lib/contracts/admin";
import { qualifyBeta } from "@/lib/contracts/acquisition-beta";
import { mapAdminDeliveryFromReport, adminActionPointTemplates } from "@/lib/data/admin-delivery-domain";
import { buildInitialReport } from "@/components/admin/delivery/delivery-draft";
import type { AdminSpecialist } from "@/lib/contracts/admin-operations";
import type { AdminDataSnapshot } from "@/lib/data/admin-snapshot";
import type { AdminCompanyContext } from "@/lib/data/admin-snapshot";
import { adminModules, acquisitionCampaigns, acquisitionLeads } from "@/lib/mock-data";
import { DEMO_COMPANY, DEMO_DATE, demoReports } from "./demo-data";

export const DEMO_ORGANIZATION_ID = "demo-vertex";

export const demoBetaCampaign = acquisitionCampaignSchema.parse({
  id: "demo-beta-teste",
  moduleId: "module_omdx",
  name: "Beta do Symbach",
  source: "Anúncio fictício",
  status: "ativo",
  slug: "beta-teste",
  publicPath: "/a/beta-teste",
  createdAt: DEMO_DATE,
  updatedAt: DEMO_DATE,
  visits: 0,
  fields: qualifyBeta(acquisitionCampaigns[0].fields.filter(field=>["nome","email","cnpj"].includes(field.id))),
});

export function demoCampaigns(state: import("./demo-state").DemoState) {
  const saved = state.adminCampaigns ?? acquisitionCampaigns;
  if (saved.length >= 50 || saved.some(c => c.id === demoBetaCampaign.id || c.slug === demoBetaCampaign.slug)) return saved;
  return [...saved,demoBetaCampaign];
}

export const demoAdminSnapshot: AdminDataSnapshot = {
  modules: adminModules,
  campaigns: [...acquisitionCampaigns,demoBetaCampaign],
  leads: acquisitionLeads,
  companies: [{
    id: DEMO_ORGANIZATION_ID,
    organizationId: DEMO_ORGANIZATION_ID,
    name: DEMO_COMPANY,
    users: [{ name: "Marina Costa", email: "marina@vertex.example" }],
    companySize: "51–200 pessoas",
    employeeCount: 84,
    leadCount: 0,
    moduleNames: ["Maturidade"],
    sources: ["Apresentação"],
    moduleAccess: [{ moduleId: "module_omdx", enabled: true, updatedAt: DEMO_DATE }],
    firstLeadAt: null,
    lastLeadAt: null,
  }],
};

export function demoAdminSnapshotForState(state: import("./demo-state").DemoState): AdminDataSnapshot {
  return {
    ...demoAdminSnapshot,
    campaigns: demoCampaigns(state),
    leads: state.adminLeads ?? demoAdminSnapshot.leads,
    companies: demoAdminSnapshot.companies.filter(company => !state.deletedCompanyIds?.includes(company.id)),
  };
}

export const demoAdminSpecialists: (AdminSpecialist & { archived: boolean })[] = [{
  id: "demo-specialist-clara",
  name: "Clara Mendes",
  email: "clara@directscal.example",
  title: "Consultora de estruturação",
  location: "São Paulo, SP",
  status: "ativo",
  companyCount: 1,
  activeDeliveryCount: 1,
  createdAt: DEMO_DATE,
  archived: false,
}];

type AdminState = import("./demo-state").DemoState;

function principal(state: AdminState) {
  const id = state.adminAssignedSpecialistId === undefined ? demoAdminSpecialists[0].id : state.adminAssignedSpecialistId;
  return (state.adminSpecialists ?? demoAdminSpecialists).find(item =>
    item.id === id && item.status === "ativo" && !item.archived)?.id ?? null;
}

export function demoAdminCompanyContext(state: AdminState): AdminCompanyContext {
  return {
    company: demoAdminSnapshot.companies[0],
    modules: demoAdminSnapshot.modules,
    operations: {
      assignment: { specialistId: principal(state), updatedAt: state.adminAssignmentUpdatedAt ?? DEMO_DATE },
      deliveries: demoAdminDeliveries(state).map(delivery => ({
        id: delivery.id,
        diagnosticName: delivery.diagnosticName,
        closedAt: delivery.closedAt,
        specialistId: delivery.specialistId,
        status: delivery.status,
        responseCount: delivery.responseCount,
        canAnalyze: true,
      })),
    },
  };
}

export function demoAdminDeliveries(state: AdminState) {
  return demoReports.map(report => {
    const publication = demoAdminPublication(state, report.diagnostic.id);
    return { ...mapAdminDeliveryFromReport(report), companyId: DEMO_ORGANIZATION_ID,
      specialistId: publication.specialistId, status: publication.status };
  });
}

export function demoAdminPublication(state: AdminState, diagnosticId: string) {
  const specialistId = principal(state);
  return state.adminPublications?.find(item => item.diagnosticId === diagnosticId) ?? {
    diagnosticId, organizationId: DEMO_ORGANIZATION_ID, specialistId,
    status: specialistId ? "em_analise" as const : "sem_especialista" as const, report: buildInitialReport(), dimensionReadings: {},
    selectedActionPointIds: adminActionPointTemplates.slice(0, 3).map(item => item.id), publishedAt: null, updatedAt: DEMO_DATE,
  };
}
