import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentAuthSession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: vi.fn() }));

import { POST as ask } from "@/app/api/assistant/ask/route";
import { POST as feedback } from "@/app/api/assistant/feedback/route";
import { recordAssetAnswerFeedback } from "@/lib/agent/asset-question-service";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const auditId = "00000000-0000-4000-8000-000000000001";
const organizationId = "00000000-0000-4000-8000-000000000002";
const vote = { auditId, organizationId, value: "util" as const, externalUserId: "T1:U1" };

beforeEach(() => vi.resetAllMocks());

it.each(["acquisition", "leadershipInvitation"])("bloqueia sessão temporária de %s", async flag => {
  vi.mocked(getCurrentAuthSession).mockResolvedValue({
    [flag]: true, token:"fixture", createdAt:"2026-12-25T10:00:00Z", expiresAt:"2026-12-25T11:00:00Z",
    user: {id:auditId,role:"cliente",name:"Exemplo",email:"teste@example.invalid",company:"Exemplo"},
  });
  for (const route of [ask,feedback]) {
    expect((await route(new Request("https://example.invalid",{method:"POST"}))).status).toBe(403);
  }
  expect(createSupabaseAdminClient).not.toHaveBeenCalled();
});

it("recusa avaliação sem identidade ou com duas origens", async () => {
  expect(await recordAssetAnswerFeedback({...vote,externalUserId:null})).toBe(false);
  expect(await recordAssetAnswerFeedback({...vote,userId:auditId})).toBe(false);
  expect(createSupabaseAdminClient).not.toHaveBeenCalled();
});

it("restringe o voto do Slack à instalação e pessoa originais mesmo em concorrência", async () => {
  const audit = {
    select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),
    maybeSingle:vi.fn().mockResolvedValue({data:{id:auditId},error:null}),
  };
  const votes = {
    update:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),select:vi.fn().mockReturnThis(),
    maybeSingle:vi.fn().mockResolvedValueOnce({data:null,error:null}).mockResolvedValueOnce({data:{id:"voto"},error:null}),
    insert:vi.fn().mockResolvedValue({error:{code:"23505"}}),
  };
  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from:(name:string)=>name==="asset_question_audits" ? audit : votes,
  } as unknown as ReturnType<typeof createSupabaseAdminClient>);
  expect(await recordAssetAnswerFeedback(vote)).toBe(true);
  expect(audit.eq).toHaveBeenCalledWith("channel","slack");
  for (const query of [audit,votes]) {
    expect(query.eq).toHaveBeenCalledWith("external_user_id","T1:U1");
    expect(query.eq).toHaveBeenCalledWith("organization_id",organizationId);
  }
  expect(votes.eq).toHaveBeenCalledWith("question_audit_id",auditId);
  expect(votes.insert).toHaveBeenCalledWith(expect.objectContaining({external_user_id:"T1:U1",user_id:null}));
  expect(votes.update).toHaveBeenCalledTimes(2);
});
