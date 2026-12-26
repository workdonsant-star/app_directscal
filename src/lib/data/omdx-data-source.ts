import { evolutionCollections, selectCollectionForOverview } from "@/lib/data/collection-comparison";
import { cache } from "react";

import { getAccessibleOrganizationIdsForUser } from "@/lib/auth/authorization";
import { getDiagnosticAccessDecision } from "@/lib/auth/diagnostic-access";
import { getCurrentAuthSession } from "@/lib/auth/session";
import {
  dashboardSummarySchema,
  diagnosticActionPlanSchema,
  diagnosticResponseWorkspaceSchema,
  diagnosticReportSchema,
  diagnosticShareLinkSchema,
  diagnosticShareWorkspaceSchema,
  dimensionQuestionResultSchema,
  diagnosticSchema,
  diagnosticTemplateSchema,
  dimensionInsightSummarySchema,
  dimensionSchema,
  type DashboardSummary,
  type Diagnostic,
  type DiagnosticActionPlan,
  type DiagnosticActionPoint,
  type DiagnosticActionPointOwner,
  type DiagnosticActionPointPriority,
  type DiagnosticReport,
  type DiagnosticReportDimension,
  type DiagnosticReportMisalignment,
  type DiagnosticReportQuestion,
  type DiagnosticShareLink,
  type DiagnosticShareWorkspace,
  type DiagnosticResponseWorkspace,
  type DiagnosticTemplate,
  type Dimension,
  type DimensionId,
  type DimensionInsightSummary,
  type DimensionQuestionResult,
  type RespondentGroup,
  type ResponsesByGroup,
} from "@/lib/contracts";
import {
  canGenerateDiagnosticActionPlan,
  canGenerateDiagnosticReport,
  classifyScore,
  getRespondentGroups,
  isDimensionId,
  omdxTemplateSlug,
  suggestedMessages,
} from "@/lib/data/omdx-domain";
import {
  buildOmdxOverviewComparisonFromReports,
  buildOmdxOverviewAnalyticsFromReports,
  type OverviewAnalytics,
} from "@/lib/data/omdx-overview-analytics";
import { hasAnalysisBase } from "@/lib/data/omdx-production-rules";
import { getPublicAppUrl } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

export {
  canGenerateDiagnosticActionPlan,
  canGenerateDiagnosticReport,
  classifyScore,
  getRespondentGroups,
  isDimensionId,
};

type OrganizationRow = Database["public"]["Tables"]["organizations"]["Row"];
type DiagnosticRow = Database["public"]["Tables"]["diagnostics"]["Row"];
type DiagnosticTemplateRow =
  Database["public"]["Tables"]["diagnostic_templates"]["Row"];
type DimensionRow = Database["public"]["Tables"]["dimensions"]["Row"];
type QuestionRow = Database["public"]["Tables"]["questions"]["Row"];
type LikertScalePointRow =
  Database["public"]["Tables"]["likert_scale_points"]["Row"];
type DiagnosticShareLinkRow =
  Database["public"]["Tables"]["diagnostic_share_links"]["Row"];
type OrganizationMemberRow =
  Database["public"]["Tables"]["organization_members"]["Row"];
type OrganizationPersonRow =
  Database["public"]["Tables"]["organization_people"]["Row"];
type OrganizationSectorRow =
  Database["public"]["Tables"]["organization_sectors"]["Row"];
type DiagnosticSectorScopeRow =
  Database["public"]["Tables"]["diagnostic_sector_scopes"]["Row"];
type DiagnosticLeaderAssignmentRow =
  Database["public"]["Tables"]["diagnostic_leader_assignments"]["Row"];
type NextAuthUserRow = Database["next_auth"]["Tables"]["users"]["Row"];
type ResponseSessionRow = Omit<
  Database["public"]["Tables"]["response_sessions"]["Row"],
  "respondent_id"
>;
type ResponseCountRow = Pick<
  ResponseSessionRow,
  "diagnostic_id" | "group_id"
>;
type LikertAnswerRow = Database["public"]["Tables"]["likert_answers"]["Row"];
type OmdxQuestionAggregateRow =
  Database["public"]["Functions"]["omdx_question_aggregates"]["Returns"][number];

type OmdxModel = {
  dimensions: Dimension[];
  dimensionsByDbId: Map<string, Dimension>;
  questions: QuestionRow[];
  template: DiagnosticTemplate;
  templateRow: DiagnosticTemplateRow;
};

type QuestionAccumulator = {
  byGroup: Record<RespondentGroup, number[]>;
  values: number[];
};

type DiagnosticComputation = {
  generalScore: number | null;
  reportDimensions: DiagnosticReportDimension[] | null;
  responses: ResponsesByGroup;
};

const reportThreshold = 3;
const highGapThreshold = 1;
const mediumScoreThreshold = 3.5;
const varianceThreshold = 0.6;
const diagnosticSelectColumns =
  "id,organization_id,template_id,name,description,status,created_at,updated_at,activated_at,closed_at,deadline,general_score,created_by_user_id";

function getSupabase() {
  return createSupabaseAdminClient();
}

function getEmptyResponses(): ResponsesByGroup {
  return {
    total: 0,
    fundador: 0,
    lideranca: 0,
    operacao: 0,
  };
}

function roundReportScore(value: number) {
  return Number(value.toFixed(1));
}

function roundReportNumber(value: number) {
  return Number(value.toFixed(2));
}

function roundReportScoreOrNull(value: number | null) {
  return value === null ? null : roundReportScore(value);
}

function average(values: number[]) {
  return values.reduce((acc, value) => acc + value, 0) / values.length;
}

function averageOrNull(values: Array<number | null>) {
  const numericValues = values.filter((value): value is number => value !== null);

  return numericValues.length > 0 ? average(numericValues) : null;
}

function variance(values: number[]) {
  const valueAverage = average(values);

  return average(values.map((value) => (value - valueAverage) ** 2));
}

function calculateMisalignment(
  scores: Record<RespondentGroup, number | null>,
): DiagnosticReportMisalignment | null {
  const entries = (Object.entries(scores) as [
    RespondentGroup,
    number | null,
  ][])
    .filter((entry): entry is [RespondentGroup, number] => entry[1] !== null)
    .sort(([, a], [, b]) => b - a);

  if (entries.length < 2) return null;

  const highest = entries[0];
  const lowest = entries[entries.length - 1];

  return {
    highestGroup: highest[0],
    lowestGroup: lowest[0],
    value: roundReportScore(highest[1] - lowest[1]),
  };
}

function calculateLayerGap(scores: Record<RespondentGroup, number | null>) {
  const values = Object.values(scores).filter(
    (value): value is number => value !== null,
  );

  if (values.length < 2) return null;

  return Math.max(...values) - Math.min(...values);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function calculatePriorityIndex(score: number, gap: number | null) {
  return clamp(Math.round((((5 - score) + (gap ?? 0)) / 5) * 100), 0, 100);
}

function toDimension(row: DimensionRow): Dimension {
  if (!isDimensionId(row.slug)) {
    throw new Error(`Dimensão de Maturidade inválida no banco: ${row.slug}`);
  }

  return dimensionSchema.parse({
    id: row.slug,
    number: row.number,
    name: row.name,
    shortName: row.short_name,
    question: row.question,
    description: row.description,
  });
}

function toLikertScalePoint(row: LikertScalePointRow) {
  return {
    value: row.value,
    label: row.label,
  };
}

const loadDimensionRows = cache(async function loadDimensionRows() {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("dimensions")
    .select("id,slug,number,name,short_name,question,description")
    .order("number", { ascending: true })
    .returns<DimensionRow[]>();

  if (error) throw error;

  return data;
});

function toFiniteNumber(value: number | string | null): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "string") {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? numericValue : null;
  }

  return null;
}

function toInteger(value: number | string | null) {
  return Math.trunc(toFiniteNumber(value) ?? 0);
}

const loadOmdxModel = cache(async function loadOmdxModel(): Promise<OmdxModel> {
  const supabase = getSupabase();
  const { data: templateRow, error: templateError } = await supabase
    .from("diagnostic_templates")
    .select("id,slug,version,name,description,is_locked,created_at")
    .eq("slug", omdxTemplateSlug)
    .eq("is_locked", true)
    .single<DiagnosticTemplateRow>();

  if (templateError) throw templateError;

  const [dimensionRows, scaleResult, questionsResult] = await Promise.all([
    loadDimensionRows(),
    supabase
      .from("likert_scale_points")
      .select("id,template_id,value,label")
      .eq("template_id", templateRow.id)
      .order("value", { ascending: true })
      .returns<LikertScalePointRow[]>(),
    supabase
      .from("questions")
      .select("id,template_id,dimension_id,order_index,text,is_locked")
      .eq("template_id", templateRow.id)
      .order("order_index", { ascending: true })
      .returns<QuestionRow[]>(),
  ]);

  if (scaleResult.error) throw scaleResult.error;
  if (questionsResult.error) throw questionsResult.error;

  const dimensions = dimensionRows.map(toDimension);
  const dimensionsByDbId = new Map(
    dimensionRows.map((row, index) => [row.id, dimensions[index]]),
  );
  const template = diagnosticTemplateSchema.parse({
    id: templateRow.slug,
    name: templateRow.name,
    description: templateRow.description,
    dimensions: dimensions.map((dimension) => dimension.id),
    scale: scaleResult.data.map(toLikertScalePoint),
  });
  const questions = [...questionsResult.data].sort((a, b) => {
    const dimensionA = dimensionsByDbId.get(a.dimension_id);
    const dimensionB = dimensionsByDbId.get(b.dimension_id);

    if ((dimensionA?.number ?? 0) !== (dimensionB?.number ?? 0)) {
      return (dimensionA?.number ?? 0) - (dimensionB?.number ?? 0);
    }

    return a.order_index - b.order_index;
  });

  return {
    dimensions,
    dimensionsByDbId,
    questions,
    template,
    templateRow,
  };
});

const loadAuthorizedOrganizationRows = cache(
  async function loadAuthorizedOrganizationRows(userId: string) {
    const access = await getAccessibleOrganizationIdsForUser(userId);

    if (access.organizationIds.length === 0) {
      return [] as OrganizationRow[];
    }

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("organizations")
      .select("id,name,employee_count,domain,created_at,updated_at")
      .in("id", access.organizationIds)
      .order("name", { ascending: true })
      .returns<OrganizationRow[]>();

    if (error) throw error;

    return data;
  },
);

type DiagnosticAccessMetadata = {
  assignedSectorIds: string[];
  canManage: boolean;
  canView: boolean;
  canViewAllTeamLinks: boolean;
  canViewFounderLink: boolean;
  creator: {
    userId: string;
    name: string;
    avatarUrl: string | null;
    role: "cliente" | "admin";
  } | null;
  sectors: Array<{
    id: string;
    name: string;
    leaderIds: string[];
  }>;
};

async function loadDiagnosticAccessMetadata(
  diagnosticRows: DiagnosticRow[],
  userId: string,
) {
  const metadataByDiagnosticId = new Map<string, DiagnosticAccessMetadata>();

  if (diagnosticRows.length === 0) return metadataByDiagnosticId;

  const supabase = getSupabase();
  const diagnosticIds = diagnosticRows.map((diagnostic) => diagnostic.id);
  const organizationIds = [
    ...new Set(diagnosticRows.map((diagnostic) => diagnostic.organization_id)),
  ];
  const creatorIds = [
    ...new Set(
      diagnosticRows
        .map((diagnostic) => diagnostic.created_by_user_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  // Tudo o que depende só dos diagnósticos sai em uma rodada; as atribuições,
  // que dependem dos escopos, em uma segunda.
  const [
    viewerMembershipsResult,
    scopesResult,
    peopleResult,
    sectorsResult,
    creatorUsersResult,
    creatorMembershipsResult,
    creatorProfilesResult,
  ] = await Promise.all([
    supabase
      .from("organization_members")
      .select("id,organization_id,user_id,role,created_at,updated_at")
      .eq("user_id", userId)
      .in("organization_id", organizationIds)
      .returns<OrganizationMemberRow[]>(),
    supabase
      .from("diagnostic_sector_scopes")
      .select("id,organization_id,diagnostic_id,sector_id,created_at")
      .in("diagnostic_id", diagnosticIds)
      .returns<DiagnosticSectorScopeRow[]>(),
    supabase
      .from("organization_people")
      .select(
        "id,organization_id,auth_user_id,email,normalized_email,name,avatar_url,position,status,verified_at,created_at,updated_at",
      )
      .in("organization_id", organizationIds)
      .returns<OrganizationPersonRow[]>(),
    supabase
      .from("organization_sectors")
      .select(
        "id,organization_id,name,normalized_name,active,created_at,updated_at",
      )
      .in("organization_id", organizationIds)
      .returns<OrganizationSectorRow[]>(),
    creatorIds.length > 0
      ? supabase
          .schema("next_auth")
          .from("users")
          .select("id,name,email,emailVerified,image")
          .in("id", creatorIds)
          .returns<NextAuthUserRow[]>()
      : Promise.resolve({ data: [] as NextAuthUserRow[], error: null }),
    creatorIds.length > 0
      ? supabase
          .from("organization_members")
          .select("id,organization_id,user_id,role,created_at,updated_at")
          .in("user_id", creatorIds)
          .in("organization_id", organizationIds)
          .returns<OrganizationMemberRow[]>()
      : Promise.resolve({ data: [] as OrganizationMemberRow[], error: null }),
    creatorIds.length > 0
      ? supabase
          .from("account_profiles")
          .select("user_id,name,avatar_url")
          .in("user_id", creatorIds)
      : Promise.resolve({ data: [] as Array<{ user_id: string; name: string; avatar_url: string | null }>, error: null }),
  ]);

  if (viewerMembershipsResult.error) throw viewerMembershipsResult.error;
  if (scopesResult.error) throw scopesResult.error;
  if (peopleResult.error) throw peopleResult.error;
  if (sectorsResult.error) throw sectorsResult.error;
  if (creatorUsersResult.error) throw creatorUsersResult.error;
  if (creatorMembershipsResult.error) throw creatorMembershipsResult.error;
  if (creatorProfilesResult.error) throw creatorProfilesResult.error;

  const scopeIds = scopesResult.data.map((scope) => scope.id);
  const [assignmentsResult, slackAssignmentsResult] = scopeIds.length > 0
    ? await Promise.all([
        supabase
          .from("diagnostic_leader_assignments")
          .select(
            "id,organization_id,diagnostic_sector_scope_id,person_id,assigned_by_user_id,created_at",
          )
          .in("diagnostic_sector_scope_id", scopeIds)
          .returns<DiagnosticLeaderAssignmentRow[]>(),
        supabase.schema("app_private").from("diagnostic_slack_leader_assignments")
          .select("diagnostic_sector_scope_id,slack_leader_id").in("diagnostic_sector_scope_id", scopeIds)
          .in("organization_id", organizationIds),
      ])
    : [
        { data: [] as DiagnosticLeaderAssignmentRow[], error: null },
        { data: [] as Array<{ diagnostic_sector_scope_id: string; slack_leader_id: string }>, error: null },
      ];

  if (assignmentsResult.error) throw assignmentsResult.error;
  if (slackAssignmentsResult.error) throw slackAssignmentsResult.error;

  const viewerRoleByOrganizationId = new Map(
    viewerMembershipsResult.data.map((membership) => [
      membership.organization_id,
      membership.role,
    ]),
  );
  const peopleById = new Map(
    peopleResult.data.map((person) => [person.id, person]),
  );
  const sectorsById = new Map(
    sectorsResult.data.map((sector) => [sector.id, sector]),
  );
  // Mesma precedência de getAccountProfile: perfil persistido vence a conta Google.
  const creatorProfilesById = new Map(
    creatorProfilesResult.data.map((profile) => [profile.user_id, profile]),
  );
  const creatorsById = new Map(
    creatorUsersResult.data.map((creator) => {
      const profile = creatorProfilesById.get(creator.id);
      return [creator.id, profile ? { ...creator, name: profile.name, image: profile.avatar_url } : creator] as const;
    }),
  );
  const creatorRoleByOrganizationAndUser = new Map(
    creatorMembershipsResult.data.map((membership) => [
      `${membership.organization_id}:${membership.user_id}`,
      membership.role,
    ]),
  );
  const assignmentsByScopeId = assignmentsResult.data.reduce(
    (acc, assignment) => {
      acc.set(assignment.diagnostic_sector_scope_id, [
        ...(acc.get(assignment.diagnostic_sector_scope_id) ?? []),
        assignment,
      ]);
      return acc;
    },
    new Map<string, DiagnosticLeaderAssignmentRow[]>(),
  );
  const scopesByDiagnosticId = scopesResult.data.reduce((acc, scope) => {
    acc.set(scope.diagnostic_id, [
      ...(acc.get(scope.diagnostic_id) ?? []),
      scope,
    ]);
    return acc;
  }, new Map<string, DiagnosticSectorScopeRow[]>());

  for (const diagnostic of diagnosticRows) {
    const viewerRole = viewerRoleByOrganizationId.get(
      diagnostic.organization_id,
    );
    const scopes = scopesByDiagnosticId.get(diagnostic.id) ?? [];
    const assignedToViewer = scopes.some((scope) =>
      (assignmentsByScopeId.get(scope.id) ?? []).some(
        (assignment) => peopleById.get(assignment.person_id)?.auth_user_id === userId,
      ),
    );
    const assignedSectorIds = scopes
      .filter((scope) =>
        (assignmentsByScopeId.get(scope.id) ?? []).some(
          (assignment) =>
            peopleById.get(assignment.person_id)?.auth_user_id === userId,
        ),
      )
      .map((scope) => scope.sector_id);
    const access = getDiagnosticAccessDecision({
      assignedToViewer,
      creatorUserId: diagnostic.created_by_user_id,
      viewerRole: viewerRole ?? null,
      viewerUserId: userId,
    });
    const creatorUser = diagnostic.created_by_user_id
      ? creatorsById.get(diagnostic.created_by_user_id)
      : undefined;
    const creatorRole = diagnostic.created_by_user_id
      ? creatorRoleByOrganizationAndUser.get(
          `${diagnostic.organization_id}:${diagnostic.created_by_user_id}`,
        )
      : undefined;

    metadataByDiagnosticId.set(diagnostic.id, {
      assignedSectorIds,
      canManage: access.canManage,
      canView: access.canView,
      canViewAllTeamLinks: access.canViewAllTeamLinks,
      canViewFounderLink: access.canViewFounderLink,
      creator:
        diagnostic.created_by_user_id && creatorUser
          ? {
              userId: diagnostic.created_by_user_id,
              name: creatorUser.name ?? creatorUser.email ?? "Usuário removido",
              avatarUrl: creatorUser.image,
              role: creatorRole === "cliente" ? "cliente" : "admin",
            }
          : null,
      sectors: scopes.flatMap((scope) => {
        const sector = sectorsById.get(scope.sector_id);
        if (!sector) return [];

        return [
          {
            id: sector.id,
            name: sector.name,
            leaderIds: [...(assignmentsByScopeId.get(scope.id) ?? []).map(
              (assignment) => assignment.person_id,
            ), ...(slackAssignmentsResult.data ?? [])
              .filter((assignment) => assignment.diagnostic_sector_scope_id === scope.id)
              .map((assignment) => assignment.slack_leader_id)],
          },
        ];
      }),
    });
  }

  return metadataByDiagnosticId;
}

const loadAuthorizedDiagnosticRows = cache(
  async function loadAuthorizedDiagnosticRows(userId: string, id = "") {
    const access = await getAccessibleOrganizationIdsForUser(userId);

    if (access.organizationIds.length === 0) {
      return {
        diagnosticRows: [] as DiagnosticRow[],
        organizationRows: [] as OrganizationRow[],
        metadataByDiagnosticId: new Map<string, DiagnosticAccessMetadata>(),
      };
    }

    // Empresas e diagnósticos dependem só dos vínculos: buscados juntos.
    const supabase = getSupabase();
    let query = supabase
      .from("diagnostics")
      .select(diagnosticSelectColumns)
      .in("organization_id", access.organizationIds)
      .order("updated_at", { ascending: false });

    if (id) query = query.eq("id", id);

    const [organizationRows, { data: diagnosticData, error }] = await Promise.all([
      loadAuthorizedOrganizationRows(userId),
      query.returns<DiagnosticRow[]>(),
    ]);

    if (error) throw error;

    const organizationIds = new Set(organizationRows.map((organization) => organization.id));
    const data = diagnosticData.filter((diagnostic) => organizationIds.has(diagnostic.organization_id));

    const metadataByDiagnosticId = await loadDiagnosticAccessMetadata(
      data,
      userId,
    );

    return {
      diagnosticRows: data.filter(
        (diagnostic) => metadataByDiagnosticId.get(diagnostic.id)?.canView,
      ),
      organizationRows,
      metadataByDiagnosticId,
    };
  },
);

async function loadAuthorizedDiagnostics(id?: string) {
  const session = await getCurrentAuthSession();

  if (!session) {
    return {
      diagnosticRows: [] as DiagnosticRow[],
      organizationRows: [] as OrganizationRow[],
      metadataByDiagnosticId: new Map<string, DiagnosticAccessMetadata>(),
    };
  }

  return loadAuthorizedDiagnosticRows(session.user.id, id ?? "");
}

const loadDiagnosticResponseCounts = cache(
  async function loadDiagnosticResponseCounts(diagnosticIdsKey: string) {
    const diagnosticIds = diagnosticIdsKey.split(",").filter(Boolean);
    const responsesByDiagnosticId = new Map<string, ResponsesByGroup>(
      diagnosticIds.map((diagnosticId) => [diagnosticId, getEmptyResponses()]),
    );

    if (diagnosticIds.length === 0) return responsesByDiagnosticId;

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("response_sessions")
      .select("diagnostic_id,group_id")
      .in("diagnostic_id", diagnosticIds)
      .eq("status", "concluido")
      .returns<ResponseCountRow[]>();

    if (error) throw error;

    data.forEach((session) => {
      const responses =
        responsesByDiagnosticId.get(session.diagnostic_id) ??
        getEmptyResponses();

      responses.total += 1;
      responses[session.group_id] += 1;
      responsesByDiagnosticId.set(session.diagnostic_id, responses);
    });

    return responsesByDiagnosticId;
  },
);

function createResponseMap(diagnostics: DiagnosticRow[]) {
  return new Map(
    diagnostics.map((diagnostic) => [diagnostic.id, getEmptyResponses()]),
  );
}

function createQuestionAccumulator(): QuestionAccumulator {
  return {
    values: [],
    byGroup: {
      fundador: [],
      lideranca: [],
      operacao: [],
    },
  };
}

function buildQuestionSummary({
  accumulator,
  diagnosticId,
  dimensionId,
  question,
}: {
  accumulator: QuestionAccumulator | undefined;
  diagnosticId: string;
  dimensionId: DimensionId;
  question: QuestionRow;
}): DiagnosticReportQuestion | null {
  if (!accumulator || accumulator.values.length === 0) return null;

  const layerScores = getRespondentGroups().reduce(
    (acc, group) => {
      const values = accumulator.byGroup[group.id];

      acc[group.id] =
        values.length > 0 ? roundReportScore(average(values)) : null;

      return acc;
    },
    {} as Record<RespondentGroup, number | null>,
  );

  const score = roundReportScore(average(accumulator.values));

  return {
    id: question.id,
    diagnosticId,
    dimensionId,
    text: question.text,
    score,
    variance: roundReportNumber(variance(accumulator.values)),
    responses: accumulator.values.length,
    layerScores: {
      fundador: layerScores.fundador,
      lideranca: layerScores.lideranca,
      operacao: layerScores.operacao,
    },
  };
}

function buildReportDimensions({
  diagnosticId,
  dimensions,
  dimensionsByDbId,
  questionAccumulatorByKey,
  questions,
  responses,
}: {
  diagnosticId: string;
  dimensions: Dimension[];
  dimensionsByDbId: Map<string, Dimension>;
  questionAccumulatorByKey: Map<string, QuestionAccumulator>;
  questions: QuestionRow[];
  responses: ResponsesByGroup;
}) {
  if (!hasAnalysisBase(responses)) return null;

  const reportDimensions = dimensions
    .map((dimension) => {
      const dimensionQuestions = questions.filter((question) => {
        const questionDimension = dimensionsByDbId.get(question.dimension_id);

        return questionDimension?.id === dimension.id;
      });
      const questionSummaries = dimensionQuestions
        .map((question) =>
          buildQuestionSummary({
            accumulator: questionAccumulatorByKey.get(
              `${diagnosticId}:${question.id}`,
            ),
            diagnosticId,
            dimensionId: dimension.id,
            question,
          }),
        )
        .filter(
          (question): question is DiagnosticReportQuestion =>
            question !== null,
        );

      if (
        dimensionQuestions.length === 0 ||
        questionSummaries.length !== dimensionQuestions.length
      ) {
        return null;
      }

      const score = roundReportScore(
        average(questionSummaries.map((question) => question.score)),
      );
      const layerScores = getRespondentGroups().reduce(
        (acc, group) => {
          const score = averageOrNull(
            questionSummaries.map((question) => question.layerScores[group.id]),
          );

          acc[group.id] = score === null ? null : roundReportScore(score);

          return acc;
        },
        {} as Record<RespondentGroup, number | null>,
      );

      return {
        ...dimension,
        score,
        classification: classifyScore(score),
        variance: roundReportNumber(
          average(questionSummaries.map((question) => question.variance)),
        ),
        responses: responses.total,
        layerScores,
        misalignment: calculateMisalignment(layerScores),
        questions: questionSummaries,
      };
    })
    .filter(
      (dimension): dimension is DiagnosticReportDimension => dimension !== null,
    );

  return reportDimensions.length === dimensions.length
    ? reportDimensions
    : null;
}

const loadDiagnosticComputations = cache(async function loadDiagnosticComputations(
  diagnostics: DiagnosticRow[],
  model: OmdxModel,
) {
  const responsesByDiagnosticId = createResponseMap(diagnostics);
  const computations = new Map<string, DiagnosticComputation>();
  const diagnosticIds = diagnostics.map((diagnostic) => diagnostic.id);

  if (diagnosticIds.length === 0) return computations;

  const supabase = getSupabase();
  const { data: sessions, error: sessionsError } = await supabase
    .from("response_sessions")
    .select(
      "id,diagnostic_id,share_link_id,group_id,status,started_at,submitted_at",
    )
    .in("diagnostic_id", diagnosticIds)
    .eq("status", "concluido")
    .returns<ResponseSessionRow[]>();

  if (sessionsError) throw sessionsError;

  sessions.forEach((session) => {
    const responses =
      responsesByDiagnosticId.get(session.diagnostic_id) ?? getEmptyResponses();

    responses.total += 1;
    responses[session.group_id] += 1;
    responsesByDiagnosticId.set(session.diagnostic_id, responses);
  });

  const sessionIds = sessions.map((session) => session.id);
  const questionAccumulatorByKey = new Map<string, QuestionAccumulator>();

  if (sessionIds.length > 0) {
    const { data: answers, error: answersError } = await supabase
      .from("likert_answers")
      .select("id,response_session_id,question_id,value,created_at")
      .in("response_session_id", sessionIds)
      .returns<LikertAnswerRow[]>();

    if (answersError) throw answersError;

    const sessionById = new Map(sessions.map((session) => [session.id, session]));
    const questionById = new Map(
      model.questions.map((question) => [question.id, question]),
    );

    answers.forEach((answer) => {
      const session = sessionById.get(answer.response_session_id);
      const question = questionById.get(answer.question_id);

      if (!session || !question) return;

      const key = `${session.diagnostic_id}:${question.id}`;
      const accumulator =
        questionAccumulatorByKey.get(key) ?? createQuestionAccumulator();

      accumulator.values.push(answer.value);
      accumulator.byGroup[session.group_id].push(answer.value);
      questionAccumulatorByKey.set(key, accumulator);
    });
  }

  diagnostics.forEach((diagnostic) => {
    const responses =
      responsesByDiagnosticId.get(diagnostic.id) ?? getEmptyResponses();
    const reportDimensions = buildReportDimensions({
      diagnosticId: diagnostic.id,
      dimensions: model.dimensions,
      dimensionsByDbId: model.dimensionsByDbId,
      questionAccumulatorByKey,
      questions: model.questions,
      responses,
    });
    const generalScore = reportDimensions
      ? roundReportScore(
          average(reportDimensions.map((dimension) => dimension.score)),
        )
      : null;

    computations.set(diagnostic.id, {
      generalScore,
      reportDimensions,
      responses,
    });
  });

  return computations;
});

function mapDiagnostic({
  computation,
  diagnostic,
  metadata,
  organization,
  template,
}: {
  computation: DiagnosticComputation | undefined;
  diagnostic: DiagnosticRow;
  metadata?: DiagnosticAccessMetadata;
  organization: OrganizationRow;
  template?: Pick<DiagnosticTemplateRow, "slug">;
}): Diagnostic {
  return diagnosticSchema.parse({
    id: diagnostic.id,
    organizationId: diagnostic.organization_id,
    organizationName: organization.name,
    company: organization.name,
    name: diagnostic.name,
    description: diagnostic.description,
    templateId: template?.slug ?? omdxTemplateSlug,
    status: diagnostic.status,
    createdAt: diagnostic.created_at,
    updatedAt: diagnostic.updated_at,
    activatedAt: diagnostic.activated_at,
    closedAt: diagnostic.closed_at,
    deadline: diagnostic.deadline,
    responses: computation?.responses ?? getEmptyResponses(),
    generalScore: computation?.generalScore ?? diagnostic.general_score,
    creator: metadata?.creator ?? null,
    sectors: metadata?.sectors ?? [],
    permissions: {
      canManage: metadata?.canManage ?? false,
      canViewFounderLink: metadata?.canViewFounderLink ?? false,
      canViewAllTeamLinks: metadata?.canViewAllTeamLinks ?? false,
    },
  });
}

function getGroupLabel(group: RespondentGroup) {
  return getRespondentGroups().find((item) => item.id === group)?.label ?? group;
}

function getLayerMainConcern(dimension: DiagnosticReportDimension) {
  const lowest = (Object.entries(dimension.layerScores) as [
    RespondentGroup,
    number | null,
  ][])
    .filter((entry): entry is [RespondentGroup, number] => entry[1] !== null)
    .sort(([, a], [, b]) => a - b)[0];

  return lowest?.[0] ?? "fundador";
}

function getActionPriority(
  dimension: DiagnosticReportDimension,
): DiagnosticActionPointPriority {
  if (
    dimension.score < reportThreshold ||
    (dimension.misalignment?.value ?? 0) >= highGapThreshold
  ) {
    return "Alta";
  }

  if (
    dimension.score <= mediumScoreThreshold ||
    dimension.questions.some((question) => question.variance >= varianceThreshold)
  ) {
    return "Média";
  }

  return "Baixa";
}

function getActionOwner(dimensionId: DimensionId): DiagnosticActionPointOwner {
  return dimensionId === "cultura" || dimensionId === "visao"
    ? "Fundador"
    : "Liderança";
}

function getSuggestedDeadline(priority: DiagnosticActionPointPriority) {
  if (priority === "Alta") return "30 dias";
  if (priority === "Média") return "60 dias";
  return "90 dias";
}

function getDimensionActionText(dimension: DiagnosticReportDimension) {
  const lowestGroup = getGroupLabel(getLayerMainConcern(dimension));

  const copy: Record<
    DimensionId,
    {
      problem: string;
      action: string;
      impact: string;
      indicator: string;
    }
  > = {
    cultura: {
      problem: `A dimensão Cultura mostra baixa segurança para levantar problemas e aprender com falhas, com maior sensibilidade em ${lowestGroup}.`,
      action:
        "Implantar um ritual quinzenal de identificação de bloqueios, decisões travadas e aprendizados operacionais, com registro simples de encaminhamentos.",
      impact:
        "Reduzir custo político de apontar problemas e acelerar correções antes que virem urgência.",
      indicator:
        "Percentual de bloqueios registrados com responsável e encaminhamento definido no mesmo ciclo.",
    },
    visao: {
      problem: `A dimensão Visão indica perda de clareza entre direção e execução, com maior sensibilidade em ${lowestGroup}.`,
      action:
        "Traduzir prioridades estratégicas em três objetivos operacionais do ciclo, conectando cada área a decisões e tradeoffs explícitos.",
      impact:
        "Aumentar autonomia decisória e reduzir realinhamentos causados por prioridade ambígua.",
      indicator:
        "Percentual de áreas com objetivos do ciclo, dono definido e decisão de prioridade registrada.",
    },
    comunicacao: {
      problem: `A dimensão Comunicação indica fricção no fluxo de informação e nos rituais de gestão, com maior sensibilidade em ${lowestGroup}.`,
      action:
        "Padronizar reuniões críticas com pauta, decisões, donos e próximos passos em um registro único de acompanhamento.",
      impact:
        "Diminuir retrabalho e aumentar previsibilidade entre decisão, comunicação e execução.",
      indicator:
        "Percentual de reuniões críticas com decisão registrada e próximo passo acompanhado.",
    },
    processos: {
      problem: `A dimensão Processos mostra dependência de improviso e pessoas-chave, com maior sensibilidade em ${lowestGroup}.`,
      action:
        "Mapear os cinco processos críticos da operação, definir padrão mínimo de execução e criar checklist de qualidade por entrega.",
      impact:
        "Aumentar repetibilidade operacional e reduzir variação de entrega entre pessoas e áreas.",
      indicator:
        "Percentual de processos críticos com dono, padrão documentado e checklist em uso.",
    },
    lideranca: {
      problem: `A dimensão Liderança indica oportunidade de melhorar delegação, autonomia e accountability, com maior sensibilidade em ${lowestGroup}.`,
      action:
        "Definir matriz simples de responsabilidades por frente crítica, com decisões delegadas, limites de autonomia e cadência de acompanhamento.",
      impact:
        "Reduzir concentração de decisão e dar mais clareza para execução sem microgestão.",
      indicator:
        "Percentual de frentes críticas com responsável, autonomia definida e cadência ativa.",
    },
    performance: {
      problem: `A dimensão Performance indica necessidade de proteger foco e cadência de resultado, com maior sensibilidade em ${lowestGroup}.`,
      action:
        "Revisar indicadores do ciclo e reduzir a gestão a poucos sinais operacionais com dono, frequência e decisão esperada.",
      impact:
        "Melhorar foco operacional e transformar indicador em decisão de gestão, não apenas acompanhamento.",
      indicator:
        "Percentual de indicadores críticos revisados dentro da cadência e vinculados a decisões.",
    },
  };

  return copy[dimension.id];
}

function getCriticalQuestions(dimension: DiagnosticReportDimension) {
  return [...dimension.questions]
    .sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return b.variance - a.variance;
    })
    .slice(0, 3);
}

function buildActionPoint(
  dimension: DiagnosticReportDimension,
): DiagnosticActionPoint {
  const priority = getActionPriority(dimension);
  const owner = getActionOwner(dimension.id);
  const lowestGroup = getLayerMainConcern(dimension);
  const text = getDimensionActionText(dimension);
  const involved = Array.from(
    new Set([owner, "Liderança", getGroupLabel(lowestGroup)]),
  );

  return {
    id: `action_${dimension.id}`,
    dimensionId: dimension.id,
    dimensionName: dimension.name,
    problem: text.problem,
    recommendedAction: text.action,
    owner,
    involved,
    suggestedDeadline: getSuggestedDeadline(priority),
    expectedImpact: text.impact,
    successIndicator: text.indicator,
    priority,
    score: dimension.score,
    gap: dimension.misalignment?.value ?? null,
  };
}

function buildReportFromDimensions({
  diagnostic,
  generatedAt,
  reportDimensions,
}: {
  diagnostic: Diagnostic;
  generatedAt: string;
  reportDimensions: DiagnosticReportDimension[];
}) {
  const respondentGroupOptions = getRespondentGroups();
  const layerAverages = respondentGroupOptions.reduce(
    (acc, group) => {
      const score = averageOrNull(
        reportDimensions.map((dimension) => dimension.layerScores[group.id]),
      );

      acc[group.id] = score === null ? null : roundReportScore(score);
      return acc;
    },
    {} as Record<RespondentGroup, number | null>,
  );
  const weakestDimension = [...reportDimensions].sort(
    (a, b) => a.score - b.score,
  )[0];
  const highestMisalignmentDimension = [...reportDimensions]
    .filter((dimension) => dimension.misalignment !== null)
    .sort(
      (a, b) =>
        (b.misalignment?.value ?? 0) - (a.misalignment?.value ?? 0),
    )[0];

  if (diagnostic.generalScore === null) return undefined;

  return diagnosticReportSchema.parse({
    diagnostic,
    generatedAt,
    threshold: reportThreshold,
    generalScore: diagnostic.generalScore,
    classification: classifyScore(diagnostic.generalScore),
    responses: diagnostic.responses,
    layerAverages,
    weakestDimension: {
      id: weakestDimension.id,
      name: weakestDimension.name,
      shortName: weakestDimension.shortName,
      score: weakestDimension.score,
      classification: weakestDimension.classification,
    },
    highestMisalignment: highestMisalignmentDimension?.misalignment
      ? {
          dimensionId: highestMisalignmentDimension.id,
          dimensionName: highestMisalignmentDimension.name,
          ...highestMisalignmentDimension.misalignment,
        }
      : null,
    dimensions: reportDimensions,
  });
}

function isMissingAggregateRpcError(
  error: { code?: string; message?: string } | null,
) {
  return (
    Boolean(error) &&
    (/omdx_question_aggregates|schema cache|could not find the function/i.test(
      error?.message ?? "",
    ) ||
      error?.code === "PGRST202")
  );
}

const loadOmdxQuestionAggregateRows = cache(
  async function loadOmdxQuestionAggregateRows(diagnosticIdsKey: string) {
    const diagnosticIds = diagnosticIdsKey.split(",").filter(Boolean);

    if (diagnosticIds.length === 0) return [] as OmdxQuestionAggregateRow[];

    const supabase = getSupabase();
    const { data, error } = await supabase.rpc("omdx_question_aggregates", {
      diagnostic_ids: diagnosticIds,
    });

    if (isMissingAggregateRpcError(error)) return null;
    if (error) throw error;

    return data;
  },
);

function getDimensionFromAggregateRow(row: OmdxQuestionAggregateRow) {
  return toDimension({
    id: row.dimension_id,
    slug: row.dimension_slug,
    number: row.dimension_number,
    name: row.dimension_name,
    short_name: row.dimension_short_name,
    question: row.dimension_question,
    description: row.dimension_description,
  });
}

function getResponsesFromAggregateRows(
  rows: OmdxQuestionAggregateRow[],
): ResponsesByGroup {
  return rows.reduce(
    (responses, row) => ({
      total: Math.max(responses.total, toInteger(row.response_count)),
      fundador: Math.max(responses.fundador, toInteger(row.founder_count)),
      lideranca: Math.max(responses.lideranca, toInteger(row.leadership_count)),
      operacao: Math.max(responses.operacao, toInteger(row.operation_count)),
    }),
    getEmptyResponses(),
  );
}

function buildQuestionFromAggregateRow({
  dimensionId,
  row,
}: {
  dimensionId: DimensionId;
  row: OmdxQuestionAggregateRow;
}): DiagnosticReportQuestion | null {
  const score = toFiniteNumber(row.score);

  if (score === null || toInteger(row.response_count) === 0) return null;

  return {
    id: row.question_id,
    diagnosticId: row.diagnostic_id,
    dimensionId,
    text: row.question_text,
    score: roundReportScore(score),
    variance: roundReportNumber(toFiniteNumber(row.variance) ?? 0),
    responses: toInteger(row.response_count),
    layerScores: {
      fundador: roundReportScoreOrNull(toFiniteNumber(row.founder_score)),
      lideranca: roundReportScoreOrNull(toFiniteNumber(row.leadership_score)),
      operacao: roundReportScoreOrNull(toFiniteNumber(row.operation_score)),
    },
  };
}

function buildReportDimensionsFromAggregateRows(
  rows: OmdxQuestionAggregateRow[],
  responses: ResponsesByGroup,
) {
  if (!hasAnalysisBase(responses)) return null;

  const rowsByDimensionId = new Map<string, OmdxQuestionAggregateRow[]>();

  rows.forEach((row) => {
    rowsByDimensionId.set(row.dimension_id, [
      ...(rowsByDimensionId.get(row.dimension_id) ?? []),
      row,
    ]);
  });

  const reportDimensions = Array.from(rowsByDimensionId.values())
    .sort((a, b) => a[0].dimension_number - b[0].dimension_number)
    .map((dimensionRows) => {
      const dimension = getDimensionFromAggregateRow(dimensionRows[0]);
      const questionSummaries = dimensionRows
        .sort((a, b) => a.question_order_index - b.question_order_index)
        .map((row) =>
          buildQuestionFromAggregateRow({
            dimensionId: dimension.id,
            row,
          }),
        )
        .filter(
          (question): question is DiagnosticReportQuestion =>
            question !== null,
        );

      if (questionSummaries.length !== dimensionRows.length) return null;

      const score = roundReportScore(
        average(questionSummaries.map((question) => question.score)),
      );
      const layerScores = getRespondentGroups().reduce(
        (acc, group) => {
          const score = averageOrNull(
            questionSummaries.map((question) => question.layerScores[group.id]),
          );

          acc[group.id] = score === null ? null : roundReportScore(score);

          return acc;
        },
        {} as Record<RespondentGroup, number | null>,
      );

      return {
        ...dimension,
        score,
        classification: classifyScore(score),
        variance: roundReportNumber(
          average(questionSummaries.map((question) => question.variance)),
        ),
        responses: responses.total,
        layerScores,
        misalignment: calculateMisalignment(layerScores),
        questions: questionSummaries,
      };
    })
    .filter(
      (dimension): dimension is DiagnosticReportDimension => dimension !== null,
    );

  return reportDimensions.length === rowsByDimensionId.size
    ? reportDimensions
    : null;
}

function buildReportsFromAggregateRows({
  aggregateRows,
  diagnosticRows,
  generatedAt,
  metadataByDiagnosticId,
  organizationRows,
}: {
  aggregateRows: OmdxQuestionAggregateRow[];
  diagnosticRows: DiagnosticRow[];
  generatedAt: string;
  metadataByDiagnosticId?: Map<string, DiagnosticAccessMetadata>;
  organizationRows: OrganizationRow[];
}) {
  const rowsByDiagnosticId = new Map<string, OmdxQuestionAggregateRow[]>();

  aggregateRows.forEach((row) => {
    rowsByDiagnosticId.set(row.diagnostic_id, [
      ...(rowsByDiagnosticId.get(row.diagnostic_id) ?? []),
      row,
    ]);
  });

  return diagnosticRows
    .map((diagnosticRow) => {
      const rows = rowsByDiagnosticId.get(diagnosticRow.id) ?? [];
      const organization = organizationRows.find(
        (item) => item.id === diagnosticRow.organization_id,
      );

      if (!organization || rows.length === 0) return undefined;

      const responses = getResponsesFromAggregateRows(rows);
      const reportDimensions = buildReportDimensionsFromAggregateRows(
        rows,
        responses,
      );

      if (!reportDimensions) return undefined;

      const computedGeneralScore = roundReportScore(
        average(reportDimensions.map((dimension) => dimension.score)),
      );
      const diagnostic = mapDiagnostic({
        computation: {
          generalScore: diagnosticRow.general_score ?? computedGeneralScore,
          reportDimensions,
          responses,
        },
        diagnostic: diagnosticRow,
        metadata: metadataByDiagnosticId?.get(diagnosticRow.id),
        organization,
      });

      return buildReportFromDimensions({
        diagnostic,
        generatedAt,
        reportDimensions,
      });
    })
    .filter((report): report is DiagnosticReport => Boolean(report));
}

function buildDiagnosticReportFromRow({
  computation,
  diagnosticRow,
  generatedAt,
  metadataByDiagnosticId,
  model,
  organizationRows,
}: {
  computation: DiagnosticComputation | undefined;
  diagnosticRow: DiagnosticRow;
  generatedAt: string;
  metadataByDiagnosticId?: Map<string, DiagnosticAccessMetadata>;
  model: OmdxModel;
  organizationRows: OrganizationRow[];
}) {
  if (!computation?.reportDimensions) return undefined;

  const organization = organizationRows.find(
    (item) => item.id === diagnosticRow.organization_id,
  );

  if (!organization) return undefined;

  const diagnostic = mapDiagnostic({
    computation,
    diagnostic: diagnosticRow,
    metadata: metadataByDiagnosticId?.get(diagnosticRow.id),
    organization,
    template: model.templateRow,
  });

  return buildReportFromDimensions({
    diagnostic,
    generatedAt,
    reportDimensions: computation.reportDimensions,
  });
}

async function buildReportsFromRows({
  diagnosticRows,
  generatedAt,
  metadataByDiagnosticId,
  organizationRows,
}: {
  diagnosticRows: DiagnosticRow[];
  generatedAt: string;
  metadataByDiagnosticId?: Map<string, DiagnosticAccessMetadata>;
  organizationRows: OrganizationRow[];
}) {
  const diagnosticIdsKey = diagnosticRows
    .map((diagnostic) => diagnostic.id)
    .join(",");
  const aggregateRows = await loadOmdxQuestionAggregateRows(diagnosticIdsKey);

  if (aggregateRows) {
    return buildReportsFromAggregateRows({
      aggregateRows,
      diagnosticRows,
      generatedAt,
      metadataByDiagnosticId,
      organizationRows,
    });
  }

  const model = await loadOmdxModel();
  const computations = await loadDiagnosticComputations(diagnosticRows, model);

  return diagnosticRows
    .map((diagnosticRow) =>
      buildDiagnosticReportFromRow({
        computation: computations.get(diagnosticRow.id),
        diagnosticRow,
        generatedAt,
        metadataByDiagnosticId,
        model,
        organizationRows,
      }),
    )
    .filter((report): report is DiagnosticReport => Boolean(report));
}

function buildShareLink(
  row: DiagnosticShareLinkRow,
  sectorName: string | null = null,
): DiagnosticShareLink {
  return diagnosticShareLinkSchema.parse({
    id: row.id,
    diagnosticId: row.diagnostic_id,
    group: row.group_id,
    sectorId: row.sector_id,
    sectorName,
    token: row.token,
    publicUrl: `${getPublicAppUrl()}/r/${row.token}`,
    previewPath: `/r/${row.token}`,
    suggestedMessage:
      row.group_id === "operacao" && sectorName
        ? `Compartilhe este link com o time de ${sectorName}. As respostas são anônimas e entram na leitura consolidada da empresa.`
        : suggestedMessages[row.group_id],
  });
}

async function loadShareLinks(diagnosticIds: string[]) {
  if (diagnosticIds.length === 0) {
    return {} as Record<string, DiagnosticShareLink[]>;
  }

  const session = await getCurrentAuthSession();
  if (!session) return {} as Record<string, DiagnosticShareLink[]>;

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("diagnostic_share_links")
    .select("id,diagnostic_id,group_id,sector_id,token,created_at,expires_at")
    .in("diagnostic_id", diagnosticIds)
    .returns<DiagnosticShareLinkRow[]>();

  if (error) throw error;

  const { diagnosticRows, metadataByDiagnosticId } =
    await loadAuthorizedDiagnosticRows(session.user.id);
  const visibleDiagnosticIds = new Set(
    diagnosticRows.map((diagnostic) => diagnostic.id),
  );
  const sectorIds = [
    ...new Set(
      data
        .map((row) => row.sector_id)
        .filter((sectorId): sectorId is string => Boolean(sectorId)),
    ),
  ];
  const sectorsResult =
    sectorIds.length > 0
      ? await supabase
          .from("organization_sectors")
          .select(
            "id,organization_id,name,normalized_name,active,created_at,updated_at",
          )
          .in("id", sectorIds)
          .returns<OrganizationSectorRow[]>()
      : { data: [] as OrganizationSectorRow[], error: null };

  if (sectorsResult.error) throw sectorsResult.error;

  const sectorNamesById = new Map(
    sectorsResult.data.map((sector) => [sector.id, sector.name]),
  );

  return data
    .filter((row) => {
      if (!visibleDiagnosticIds.has(row.diagnostic_id)) return false;

      const metadata = metadataByDiagnosticId.get(row.diagnostic_id);
      if (!metadata) return false;
      if (row.group_id === "fundador") return metadata.canViewFounderLink;
      if (row.group_id === "lideranca") return true;
      if (metadata.canViewAllTeamLinks) return true;

      return Boolean(
        row.sector_id && metadata.assignedSectorIds.includes(row.sector_id),
      );
    })
    .reduce(
    (acc, row) => {
      acc[row.diagnostic_id] = [
        ...(acc[row.diagnostic_id] ?? []),
        buildShareLink(
          row,
          row.sector_id ? sectorNamesById.get(row.sector_id) ?? null : null,
        ),
      ].sort((a, b) => {
        const order = ["fundador", "lideranca", "operacao"];

        const groupOrder = order.indexOf(a.group) - order.indexOf(b.group);
        if (groupOrder !== 0) return groupOrder;

        return (a.sectorName ?? "").localeCompare(b.sectorName ?? "", "pt-BR");
      });

      return acc;
    },
      {} as Record<string, DiagnosticShareLink[]>,
    );
}

export const getDimensions = cache(async function getDimensions(): Promise<Dimension[]> {
  const dimensionRows = await loadDimensionRows();

  return dimensionRows.map(toDimension);
});

export async function getDimensionById(id: DimensionId): Promise<Dimension> {
  const dimensions = await getDimensions();
  const dimension = dimensions.find((item) => item.id === id);

  if (!dimension) throw new Error(`Dimension not found: ${id}`);

  return dimensionSchema.parse(dimension);
}

export const getDefaultDiagnosticTemplate = cache(
  async function getDefaultDiagnosticTemplate(): Promise<DiagnosticTemplate> {
  const model = await loadOmdxModel();

  return model.template;
  },
);

export async function getDiagnosticTemplates(): Promise<DiagnosticTemplate[]> {
  return [await getDefaultDiagnosticTemplate()];
}

/**
 * IDs dos diagnósticos que a sessão pode ver, antes de contar respostas ou
 * montar relatórios. Permite iniciar leituras que dependem só dos IDs
 * (links, entregas) em paralelo com o restante da página.
 */
export const getVisibleDiagnosticIds = cache(async function getVisibleDiagnosticIds(): Promise<string[]> {
  const { diagnosticRows } = await loadAuthorizedDiagnostics();
  return diagnosticRows.map((diagnostic) => diagnostic.id);
});

export const getDiagnostics = cache(async function getDiagnostics(): Promise<Diagnostic[]> {
  const { diagnosticRows, metadataByDiagnosticId, organizationRows } =
    await loadAuthorizedDiagnostics();
  const organizationsById = new Map(
    organizationRows.map((organization) => [organization.id, organization]),
  );
  const responseCounts = await loadDiagnosticResponseCounts(
    diagnosticRows.map((diagnostic) => diagnostic.id).join(","),
  );

  return diagnosticRows
    .map((diagnostic) => {
      const organization = organizationsById.get(diagnostic.organization_id);

      if (!organization) return null;

      return mapDiagnostic({
        computation: {
          generalScore: diagnostic.general_score,
          reportDimensions: null,
          responses:
            responseCounts.get(diagnostic.id) ?? getEmptyResponses(),
        },
        diagnostic,
        metadata: metadataByDiagnosticId.get(diagnostic.id),
        organization,
      });
    })
    .filter((diagnostic): diagnostic is Diagnostic => diagnostic !== null);
});

export const getDiagnosticById = cache(async function getDiagnosticById(
  id: string,
): Promise<Diagnostic | undefined> {
  const { diagnosticRows, metadataByDiagnosticId, organizationRows } =
    await loadAuthorizedDiagnostics(id);
  const diagnostic = diagnosticRows[0];

  if (!diagnostic) return undefined;

  const organization = organizationRows.find(
    (item) => item.id === diagnostic.organization_id,
  );

  if (!organization) return undefined;

  const responseCounts = await loadDiagnosticResponseCounts(diagnostic.id);

  return mapDiagnostic({
    computation: {
      generalScore: diagnostic.general_score,
      reportDimensions: null,
      responses: responseCounts.get(diagnostic.id) ?? getEmptyResponses(),
    },
    diagnostic,
    metadata: metadataByDiagnosticId.get(diagnostic.id),
    organization,
  });
});

export async function getDiagnosticShareLinksByDiagnosticIds(
  diagnosticIds: string[],
): Promise<Record<string, DiagnosticShareLink[]>> {
  return loadShareLinks(diagnosticIds);
}

export async function getDiagnosticShareWorkspace(
  diagnosticId: string,
): Promise<DiagnosticShareWorkspace | undefined> {
  const diagnostic = await getDiagnosticById(diagnosticId);

  if (!diagnostic) return undefined;

  const linksByDiagnosticId = await loadShareLinks([diagnostic.id]);
  const links = linksByDiagnosticId[diagnostic.id] ?? [];

  if (links.length === 0) return undefined;

  return diagnosticShareWorkspaceSchema.parse({
    diagnostic,
    links,
    responses: diagnostic.responses,
  });
}

export async function getDiagnosticByResponseToken(
  token: string,
): Promise<DiagnosticResponseWorkspace | undefined> {
  const supabase = getSupabase();
  const { data: shareLink, error: shareLinkError } = await supabase
    .from("diagnostic_share_links")
    .select("id,diagnostic_id,group_id,sector_id,token,created_at,expires_at")
    .eq("token", token)
    .maybeSingle<DiagnosticShareLinkRow>();

  if (shareLinkError) throw shareLinkError;
  if (!shareLink) return undefined;

  const [{ data: diagnosticRow, error: diagnosticError }, model] =
    await Promise.all([
      supabase
        .from("diagnostics")
        .select(
          "id,organization_id,template_id,name,description,status,created_at,updated_at,activated_at,closed_at,deadline,general_score,created_by_user_id",
        )
        .eq("id", shareLink.diagnostic_id)
        .maybeSingle<DiagnosticRow>(),
      loadOmdxModel(),
    ]);

  if (diagnosticError) throw diagnosticError;
  if (!diagnosticRow) return undefined;

  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("id,name,employee_count,domain,created_at,updated_at")
    .eq("id", diagnosticRow.organization_id)
    .single<OrganizationRow>();

  if (organizationError) throw organizationError;

  const computations = await loadDiagnosticComputations([diagnosticRow], model);
  const group = getRespondentGroups().find(
    (option) => option.id === shareLink.group_id,
  );

  if (!group) return undefined;

  const diagnostic = mapDiagnostic({
    computation: computations.get(diagnosticRow.id),
    diagnostic: diagnosticRow,
    organization,
    template: model.templateRow,
  });

  return diagnosticResponseWorkspaceSchema.parse({
    token: shareLink.token,
    diagnostic,
    expiresAt: shareLink.expires_at,
    group,
    template: model.template,
    dimensions: model.dimensions.map((dimension) => ({
      ...dimension,
      questions: model.questions
        .filter((question) => {
          const questionDimension = model.dimensionsByDbId.get(
            question.dimension_id,
          );

          return questionDimension?.id === dimension.id;
        })
        .map((question) => ({
          id: question.id,
          dimensionId: dimension.id,
          orderIndex: question.order_index,
          text: question.text,
        })),
    })),
  });
}

export const getDiagnosticReport = cache(async function getDiagnosticReport(
  diagnosticId: string,
  generatedAt = new Date().toISOString(),
): Promise<DiagnosticReport | undefined> {
  const { diagnosticRows, metadataByDiagnosticId, organizationRows } =
    await loadAuthorizedDiagnostics(diagnosticId);
  const diagnosticRow = diagnosticRows[0];

  if (!diagnosticRow) return undefined;

  const reports = await buildReportsFromRows({
    diagnosticRows: [diagnosticRow],
    generatedAt,
    metadataByDiagnosticId,
    organizationRows,
  });

  return reports[0];
});

export async function getAdminDiagnosticReports(
  diagnosticId?: string,
  generatedAt = new Date().toISOString(),
  organizationId?: string,
  includeOpen = false,
): Promise<DiagnosticReport[]> {
  const session = await getCurrentAuthSession();

  if (!session || session.user.role !== "superadmin") return [];

  const supabase = getSupabase();
  let diagnosticsQuery = supabase
    .from("diagnostics")
    .select(diagnosticSelectColumns)
    .order("closed_at", { ascending: false });

  if (!includeOpen) {
    diagnosticsQuery = diagnosticsQuery.eq("status", "encerrado");
  }

  if (diagnosticId) {
    diagnosticsQuery = diagnosticsQuery.eq("id", diagnosticId);
  }
  if (organizationId) {
    diagnosticsQuery = diagnosticsQuery.eq("organization_id", organizationId);
  }

  const { data: diagnosticRows, error: diagnosticsError } =
    await diagnosticsQuery.returns<DiagnosticRow[]>();

  if (diagnosticsError) throw diagnosticsError;
  if (diagnosticRows.length === 0) return [];

  const organizationIds = [
    ...new Set(diagnosticRows.map((diagnostic) => diagnostic.organization_id)),
  ];
  const { data: organizationRows, error: organizationsError } = await supabase
    .from("organizations")
    .select("id,name,employee_count,domain,created_at,updated_at")
    .in("id", organizationIds)
    .returns<OrganizationRow[]>();

  if (organizationsError) throw organizationsError;

  return buildReportsFromRows({
    diagnosticRows,
    generatedAt,
    organizationRows,
  });
}

export async function getDiagnosticActionPlan(
  diagnosticId: string,
  generatedAt = new Date().toISOString(),
): Promise<DiagnosticActionPlan | undefined> {
  const report = await getDiagnosticReport(diagnosticId, generatedAt);

  if (!report) {
    return undefined;
  }

  const actionDimensions = report.dimensions.map((dimension) => ({
    id: dimension.id,
    name: dimension.name,
    shortName: dimension.shortName,
    score: dimension.score,
    classification: dimension.classification,
    gap: dimension.misalignment?.value ?? null,
    layerScores: dimension.layerScores,
    criticalQuestions: getCriticalQuestions(dimension),
  }));
  const actionPoints = report.dimensions
    .map(buildActionPoint)
    .sort((a, b) => {
      const priorityWeight: Record<DiagnosticActionPointPriority, number> = {
        Alta: 3,
        Média: 2,
        Baixa: 1,
      };

      if (priorityWeight[a.priority] !== priorityWeight[b.priority]) {
        return priorityWeight[b.priority] - priorityWeight[a.priority];
      }

      if (a.score !== b.score) return a.score - b.score;
      return (b.gap ?? 0) - (a.gap ?? 0);
    });

  return diagnosticActionPlanSchema.parse({
    diagnostic: report.diagnostic,
    generatedAt: report.generatedAt,
    generalScore: report.generalScore,
    classification: report.classification,
    responses: report.responses,
    weakestDimension: report.weakestDimension,
    highestMisalignment: report.highestMisalignment,
    layerAverages: report.layerAverages,
    dimensions: actionDimensions,
    actionPoints,
  });
}

export const getLatestReportableDiagnostic = cache(
  async function getLatestReportableDiagnostic(): Promise<
    Diagnostic | undefined
  > {
    return (await getDiagnostics())
      .filter(canGenerateDiagnosticReport)
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )[0];
  },
);

const getReportsForFilter = cache(
  async function getReportsForFilter(filter: "todos" | string = "todos") {
    const { diagnosticRows, metadataByDiagnosticId, organizationRows } =
      await loadAuthorizedDiagnostics(filter === "todos" ? undefined : filter);

    return buildReportsFromRows({
      diagnosticRows,
      generatedAt: new Date().toISOString(),
      metadataByDiagnosticId,
      organizationRows,
    });
  },
);

export async function getEvolutionCollections(organizationId: string) {
  return evolutionCollections(await getReportsForFilter("todos"), organizationId);
}

export const getDimensionInsightDiagnosticOptions = cache(
  async function getDimensionInsightDiagnosticOptions(): Promise<Diagnostic[]> {
    return (await getReportsForFilter("todos")).map((report) => report.diagnostic);
  },
);

function buildDimensionInsightSummaryFromReports({
  dimensionId,
  filter,
  reports,
}: {
  dimensionId: DimensionId;
  filter: "todos" | string;
  reports: DiagnosticReport[];
}): DimensionInsightSummary {
  const trend = reports
    .map((report) => {
      const dimension = report.dimensions.find((item) => item.id === dimensionId);

      if (!dimension) return null;

      return {
        diagnosticId: report.diagnostic.id,
        diagnosticName: report.diagnostic.name,
        company: report.diagnostic.company,
        createdAt: report.diagnostic.createdAt,
        gap: dimension.misalignment?.value ?? null,
        responses: report.responses.total,
        score: dimension.score,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
  const scores = trend.map((item) => item.score);
  const totalResponses = trend.reduce((acc, item) => acc + item.responses, 0);
  const averageScore =
    scores.length > 0
      ? roundReportScore(scores.reduce((acc, score) => acc + score, 0) / scores.length)
      : null;
  const layerScores = getRespondentGroups().reduce(
    (acc, group) => {
      const values = reports
        .map((report) =>
          report.dimensions.find((dimension) => dimension.id === dimensionId),
        )
        .filter(
          (dimension): dimension is DiagnosticReportDimension =>
            dimension !== undefined,
        )
        .map((dimension) => dimension.layerScores[group.id])
        .filter((value): value is number => value !== null);

      acc[group.id] =
        values.length > 0
          ? roundReportScore(values.reduce((sum, value) => sum + value, 0) / values.length)
          : null;

      return acc;
    },
    { fundador: null, lideranca: null, operacao: null } as Record<
      RespondentGroup,
      number | null
    >,
  );

  return dimensionInsightSummarySchema.parse({
    dimensionId,
    filter,
    totalResponses,
    averageScore,
    diagnosticsWithData: trend.length,
    variation: scores.length > 1 ? Math.max(...scores) - Math.min(...scores) : null,
    layerScores,
    trend,
  });
}

export async function getDimensionInsightSummary(
  dimensionId: DimensionId,
  filter: "todos" | string = "todos",
): Promise<DimensionInsightSummary> {
  const reports = await getReportsForFilter(filter);

  return buildDimensionInsightSummaryFromReports({ dimensionId, filter, reports });
}

function buildDimensionQuestionResultsFromReports({
  dimensionId,
  reports,
}: {
  dimensionId: DimensionId;
  reports: DiagnosticReport[];
}): DimensionQuestionResult[] {
  const questions = reports.flatMap((report) =>
    report.dimensions.flatMap((dimension) =>
      dimension.id === dimensionId ? dimension.questions : [],
    ),
  );
  const groupedQuestions = questions.reduce((acc, question) => {
    const key = `${question.dimensionId}:${question.text}`;
    const group = acc.get(key) ?? [];

    group.push(question);
    acc.set(key, group);

    return acc;
  }, new Map<string, DiagnosticReportQuestion[]>());

  return Array.from(groupedQuestions.entries())
    .map(([key, group]) => {
      const firstQuestion = group[0];
      const score = roundReportScore(
        average(group.map((question) => question.score)),
      );
      const layerScores = getRespondentGroups().reduce(
        (acc, respondentGroup) => {
          const score = averageOrNull(
            group.map((question) => question.layerScores[respondentGroup.id]),
          );

          acc[respondentGroup.id] = score === null ? null : roundReportScore(score);

          return acc;
        },
        {} as Record<RespondentGroup, number | null>,
      );
      const rawGap = calculateLayerGap(layerScores);
      const gap = rawGap === null ? null : roundReportScore(rawGap);

      return dimensionQuestionResultSchema.parse({
        id: key,
        dimensionId,
        text: firstQuestion.text,
        score,
        layerScores,
        gap,
        responses: group.reduce(
          (total, question) => total + question.responses,
          0,
        ),
        classification: classifyScore(score),
        priorityIndex: calculatePriorityIndex(score, gap),
      });
    })
    .sort((a, b) => {
      if (a.priorityIndex !== b.priorityIndex) {
        return b.priorityIndex - a.priorityIndex;
      }

      return a.score - b.score;
    });
}

export async function getDimensionQuestionResults(
  dimensionId: DimensionId,
  filter: "todos" | string = "todos",
): Promise<DimensionQuestionResult[]> {
  const reports = await getReportsForFilter(filter);

  return buildDimensionQuestionResultsFromReports({ dimensionId, reports });
}

export const getDimensionInsightPageData = cache(
  async function getDimensionInsightPageData(
    dimensionId: DimensionId,
    requestedDiagnostic = "todos",
  ) {
    const allReports = await getReportsForFilter("todos");
    const diagnosticOptions = allReports.map((report) => report.diagnostic);
    const selectedDiagnostic = diagnosticOptions.some(
      (diagnostic) => diagnostic.id === requestedDiagnostic,
    )
      ? requestedDiagnostic
      : "todos";
    const reports =
      selectedDiagnostic === "todos"
        ? allReports
        : allReports.filter((report) => report.diagnostic.id === selectedDiagnostic);

    return {
      diagnosticOptions,
      questionResults: buildDimensionQuestionResultsFromReports({
        dimensionId,
        reports,
      }),
      selectedDiagnostic,
      summary: buildDimensionInsightSummaryFromReports({
        dimensionId,
        filter: selectedDiagnostic,
        reports,
      }),
    };
  },
);

export const getOmdxOverviewDiagnosticOptions = cache(
  async function getOmdxOverviewDiagnosticOptions(): Promise<Diagnostic[]> {
    return (await getReportsForFilter("todos")).map((report) => report.diagnostic);
  },
);

export const getOmdxOverviewAnalytics = cache(
  async function getOmdxOverviewAnalytics(
    selectedDiagnostic = "todos",
  ): Promise<OverviewAnalytics> {
    const reports = await getReportsForFilter(selectedDiagnostic);

    return buildOmdxOverviewAnalyticsFromReports(reports);
  },
);

export const getOmdxOverviewPageData = cache(
  async function getOmdxOverviewPageData(requestedDiagnostic?: string) {
    const allReports = await getReportsForFilter("todos");
    const diagnosticOptions = allReports.map((report) => report.diagnostic);
    const selectedDiagnostic = selectCollectionForOverview(allReports, requestedDiagnostic)?.diagnostic.id ?? "todos";
    const { analytics, comparison, reportDiagnostic } =
      buildOmdxOverviewComparisonFromReports(allReports, selectedDiagnostic);

    return {
      analytics,
      comparison,
      diagnosticOptions,
      reportDiagnostic,
      selectedDiagnostic,
    };
  },
);

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const diagnostics = await getDiagnostics();
  const withScore = diagnostics.filter((diagnostic) => diagnostic.generalScore !== null);
  const averageScore =
    withScore.length > 0
      ? average(withScore.map((diagnostic) => diagnostic.generalScore ?? 0))
      : null;
  const latestReportable = await getLatestReportableDiagnostic();
  const latestReport = latestReportable
    ? await getDiagnosticReport(latestReportable.id)
    : undefined;
  const weakestDimension = latestReport?.weakestDimension;

  return dashboardSummarySchema.parse({
    activeDiagnostics: diagnostics.filter((diagnostic) => diagnostic.status === "ativo").length,
    totalResponses: diagnostics.reduce(
      (acc, diagnostic) => acc + diagnostic.responses.total,
      0,
    ),
    averageScore,
    topGap: {
      name: weakestDimension?.shortName ?? "",
      score: weakestDimension?.score ?? 1,
    },
  });
}
