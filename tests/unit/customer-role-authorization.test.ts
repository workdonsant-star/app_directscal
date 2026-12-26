import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMock = vi.hoisted(() => ({
  memberships: [
    {
      organization_id: "22222222-2222-4222-8222-222222222222",
      role: "superadmin" as const,
    },
    {
      organization_id: "33333333-3333-4333-8333-333333333333",
      role: "cliente" as const,
    },
  ],
  tablesRead: [] as string[],
  denyModules: false,
}));

vi.mock("@/lib/auth/access-snapshot", () => ({ getUserAccessSnapshot: vi.fn(async () => null) }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentAuthSession: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => ({
    from(table: string) {
      supabaseMock.tablesRead.push(table);

      return {
        eq() {
          return this;
        },
        in() { return this; },
        order() {
          return this;
        },
        returns() {
          return Promise.resolve({
            data:
              table === "organization_members"
                ? supabaseMock.memberships
                : [],
            error: table === "organization_module_access" && supabaseMock.denyModules ? {code: "42501",message:"permission denied for table organization_module_access"} : null,
          });
        },
        select() {
          return this;
        },
      };
    },
  }),
}));

import {
  getAccessibleOrganizationIdsForUser,
  userCanAccessModule,
  getEnabledModuleIdsForUser,
  userCanAccessOrganization,
} from "@/lib/auth/authorization";

const superadminUserId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  supabaseMock.tablesRead.length = 0;
});

describe("customer role authorization", () => {
  it("does not turn a superadmin membership into global organization access", async () => {
    await expect(
      getAccessibleOrganizationIdsForUser(superadminUserId),
    ).resolves.toEqual({
      isSuperadmin: true,
      organizationIds: [],
      primaryOrganizationId: null,
    });

    expect(supabaseMock.tablesRead).not.toContain("organizations");
  });

  it("recusa a consulta direta e a lista quando o acesso aos módulos falha", async () => {
    const global = supabaseMock.memberships.shift()!;
    try {
      expect(await userCanAccessModule(superadminUserId, "module_omdx")).toBe(true);
      supabaseMock.denyModules = true;
      await expect(userCanAccessModule(superadminUserId, "module_omdx")).rejects.toThrow("verificar os módulos");
      await expect(getEnabledModuleIdsForUser(superadminUserId)).rejects.toThrow("verificar os módulos");
    } finally {
      supabaseMock.memberships.unshift(global);
      supabaseMock.denyModules = false;
    }
  });

  it("denies customer organizations and modules to a superadmin", async () => {
    await expect(
      userCanAccessOrganization(
        superadminUserId,
        "22222222-2222-4222-8222-222222222222",
      ),
    ).resolves.toBe(false);
    await expect(
      userCanAccessModule(superadminUserId, "module_omdx"),
    ).resolves.toBe(false);
  });
});
