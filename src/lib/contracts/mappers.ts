import type {
  DbDiagnostic,
  DbOrganization,
  Diagnostic,
  Organization,
} from "./omdx";
import type { DbUserProfile, UserProfile } from "./profile";

export function mapDbOrganizationToOrganization(
  organization: DbOrganization,
): Organization {
  return {
    id: organization.id,
    name: organization.name,
    employeeCount: organization.employee_count,
    createdAt: organization.created_at,
    updatedAt: organization.updated_at,
  };
}

export function mapDbDiagnosticToDiagnostic(
  diagnostic: DbDiagnostic,
  organization: Organization,
): Diagnostic {
  return {
    id: diagnostic.id,
    organizationId: diagnostic.organization_id,
    organizationName: organization.name,
    company: organization.name,
    name: diagnostic.name,
    description: diagnostic.description,
    templateId: diagnostic.template_id,
    status: diagnostic.status,
    createdAt: diagnostic.created_at,
    updatedAt: diagnostic.updated_at,
    activatedAt: diagnostic.activated_at,
    closedAt: diagnostic.closed_at,
    deadline: diagnostic.deadline,
    responses: {
      total: diagnostic.responses_total,
      fundador: diagnostic.responses_fundador,
      lideranca: diagnostic.responses_lideranca,
      operacao: diagnostic.responses_operacao,
    },
    generalScore: diagnostic.general_score,
  };
}

export function mapDbUserProfileToUserProfile(
  user: DbUserProfile,
  organization: Organization,
): UserProfile {
  return {
    id: user.id,
    organizationId: organization.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatar_url,
    company: organization.name,
    employeeCount: organization.employeeCount,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
}

import type { DbWorkItem } from "./work-items";

function workSnapshot(row: Omit<DbWorkItem, "events" | "transfer">) {
  return {
    schedule: row.schedule ?? null,
    adStatus: row.ad_status ?? null,
    id: row.id, pipelineId: row.pipeline_id, kind: row.kind, title: row.title,
    code: row.code, namingVersion: row.naming_version, batch: row.batch, ad: row.ad, hook: row.hook,
    properties: row.properties, description: row.description, stageId: row.stage_id, offerId: row.offer_id,
    productId: row.product_id, parentId: row.parent_id, assigneeId: row.assignee_id,
    taskType: row.task_type, priority: row.priority, deadline: row.deadline,
    archived: row.archived, version: row.version, createdBy: row.created_by, createdAt: row.created_at,
  };
}

export function mapWorkItem(row: DbWorkItem) {
  const links = new Map(row.link_history?.map(link => [link.version, link]));
  return {
    creativeBrief: row.creative_brief ?? null,
    relatedTaskIds: row.related_task_ids ?? [],
    ...workSnapshot(row), completedAt: row.completed_at ?? null, transfer: row.transfer,
    events: row.events.map(event => ({
      relation: links.get(event.version) ?? null,
      version: event.version, actorId: event.actor_id, recordedAt: event.recorded_at,
      previousStage: event.previous_stage, currentStage: event.current_stage,
      stageTitle: event.stage_title, completed: event.completed, snapshot: workSnapshot(event.snapshot),
    })),
  };
}
export type WorkItem = ReturnType<typeof mapWorkItem>;
