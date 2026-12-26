import { notFound, redirect } from "next/navigation";
import { canManageOrganization } from "@/lib/auth/access-control";
import { getCurrentAuthSession } from "@/lib/auth/session";

export default async function AgentPage({ params }: { params: Promise<{ agent: string }> }) {
  const session = await getCurrentAuthSession();
  if (!session) redirect("/entrar");
  if (!canManageOrganization(session.user)) redirect(session.user.role === "superadmin" ? "/admin" : "/inicio");
  const { agent } = await params;
  if (agent !== "projetos" && agent !== "rotinas") notFound();
  redirect(`/agentes?agente=${agent}`);
}
