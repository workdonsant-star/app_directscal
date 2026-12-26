import { profileScope } from "@/lib/data/profile-scope";
import { personalProfileInputSchema, personalProfileSavedSchema, profileScopeHeader, profileScopeSchema } from "@/lib/contracts/profile";
import { saveAccountProfile } from "@/lib/data/person-profiles-data-source";
import { NextResponse } from "next/server";

import { getCurrentAuthSession } from "@/lib/auth/session";
import { updateProfileCommercialInputSchema } from "@/lib/contracts";
import {
  getProfileSettingsData,
  updateOrganizationPersonPosition,
  updateProfileCommercialData,
} from "@/lib/data/profile-data-source";

function changedProfile() {
  return NextResponse.json(
    { message: "A conta ou a empresa mudou. Recarregue a página antes de salvar." },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const session = await getCurrentAuthSession();

  if (!session) {
    return NextResponse.json(
      { message: "Entre para continuar." },
      { status: 401 },
    );
  }

  if (session.acquisition || session.leadershipInvitation) return changedProfile();
  if (session.user.role === "superadmin") {
    return NextResponse.json(
      { message: "Acesso restrito ao perfil do cliente." },
      { status: 403 },
    );
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = updateProfileCommercialInputSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { message: "Revise as informações comerciais." },
      { status: 400 },
    );
  }

  const scope = profileScopeSchema.safeParse(request.headers.get(profileScopeHeader));
  if (!scope.success) return changedProfile();
  try {
    const profile = await getProfileSettingsData(session.user);
    if (scope.data !== profileScope(session.user, profile.organizationId)) return changedProfile();
    if (session.user.role === "admin") {
      await updateOrganizationPersonPosition(
        session.user.id,
        profile.organizationId,
        parsed.data.position,
      );

      return NextResponse.json({ commercialData: parsed.data, ok: true });
    }

    const commercialData = await updateProfileCommercialData(
      session.user.id,
      profile.organizationId,
      parsed.data,
    );

    return NextResponse.json({ commercialData, ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Não foi possível salvar as informações comerciais.",
      },
      { status: 400 },
    );
  }
}

export async function PUT(request: Request) {
  const session = await getCurrentAuthSession();
  if (!session) return NextResponse.json({ message: "Entre para continuar." }, { status: 401 });
  const parsed = personalProfileInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Revise o nome e a foto." }, { status: 400 });
  const scope = profileScopeSchema.safeParse(request.headers.get(profileScopeHeader));
  if (session.acquisition || session.leadershipInvitation || !scope.success || scope.data !== profileScope(session.user)) {
    return changedProfile();
  }
  try {
    const profile = await saveAccountProfile(session.user.id, parsed.data);
    return NextResponse.json(personalProfileSavedSchema.parse({ profile }), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "Não foi possível salvar o perfil." }, { status: 500 });
  }
}
