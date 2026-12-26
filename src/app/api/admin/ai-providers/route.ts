import { NextResponse } from "next/server";
import { z } from "zod";

import { connectionVersions, catalogSchema } from "@/lib/contracts/ai-catalog";
import { getCurrentAuthSession } from "@/lib/auth/session";
import {
  agentProviderSchema,
  adminAiCatalog,
  getAgentProviderOverview,
  changeAgentConnection,
  testAgentProvider,
} from "@/lib/data/agent-provider-data-source";

export const runtime = "nodejs";
export const maxDuration = 60;

const inputSchema = z
  .object({
    provider: agentProviderSchema,
    model: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[a-zA-Z0-9._:-]+$/),
    apiKey: z.string().trim().min(8).max(500).optional(),
    select: z.boolean().optional(),
  })
  .strict();

async function authorized() {
  const session = await getCurrentAuthSession();
  return session?.user.role === "superadmin" &&
    session.token === "authjs:" + session.user.id &&
    !session.acquisition &&
    !session.leadershipInvitation
    ? session
    : null;
}

function failed(error: unknown) {
  const code =
    error instanceof Error && error.cause === "PT409"
      ? "PT409"
      : error && typeof error === "object" && "code" in error
        ? error.code
        : null;
  if (code === "PT409")
    return NextResponse.json(
      { message: "A configuração mudou. Recarregue antes de editar." },
      { status: 409 },
    );
  if (code === "PT403" || code === "42501")
    return NextResponse.json({ message: "Acesso restrito." }, { status: 403 });
  if (code === "PT400") return NextResponse.json({ message: "Revise o catálogo." }, { status: 400 });
  const message =
    error instanceof Error &&
    /^(Chave recusada pelo provedor\.|Modelo não encontrado ou indisponível para esta chave\.|Informe uma chave de API para conectar este provedor\.|O provedor respondeu com status [0-9]{3}\.)$/.test(
      error.message,
    )
      ? error.message
      : "Não foi possível consultar o provedor. Tente novamente.";
  return NextResponse.json({ message }, { status: 502 });
}

export async function GET(request: Request) {
  const session = await authorized();
  if (!session) return NextResponse.json({ message: "Acesso restrito." }, { status: 403 });
  try {
    const result =
      new URL(request.url).searchParams.get("catalog") === "1"
        ? await adminAiCatalog(session.user.id)
        : { providers: await getAgentProviderOverview() };
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failed(error);
  }
}

export async function PATCH(request: Request) {
  const session = await authorized();
  if (!session) return NextResponse.json({ message: "Acesso restrito." }, { status: 403 });
  const parsed = catalogSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ message: "Revise os modelos e as etapas." }, { status: 400 });
  try {
    return NextResponse.json(await adminAiCatalog(session.user.id, parsed.data), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failed(error);
  }
}

export async function POST(request: Request) {
  if (!(await authorized())) return NextResponse.json({ message: "Acesso restrito." }, { status: 403 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ message: "Revise o provedor, modelo e chave." }, { status: 400 });
  try {
    await testAgentProvider(parsed.data.provider, parsed.data.model, parsed.data.apiKey);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}

export async function PUT(request: Request) {
  const session = await authorized();
  if (!session) return NextResponse.json({ message: "Acesso restrito." }, { status: 403 });
  const parsed = inputSchema
    .extend({ versions: connectionVersions })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ message: "Revise o provedor, modelo e chave." }, { status: 400 });
  try {
    await changeAgentConnection({ remove: false, actorId: session.user.id, ...parsed.data });
    return NextResponse.json(
      { providers: await getAgentProviderOverview() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failed(error);
  }
}

export async function DELETE(request: Request) {
  const session = await authorized();
  if (!session) return NextResponse.json({ message: "Acesso restrito." }, { status: 403 });
  const parsed = z
    .object({ provider: agentProviderSchema, versions: connectionVersions })
    .strict()
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Provedor inválido." }, { status: 400 });
  try {
    await changeAgentConnection({ remove: true, actorId: session.user.id, ...parsed.data });
    return NextResponse.json(
      { providers: await getAgentProviderOverview() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failed(error);
  }
}
