import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AiChatWorkspace } from "@/components/ai-chat/ai-chat-workspace";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { AppTopbar } from "@/components/app-topbar";
import { canAccessCustomerApp } from "@/lib/auth/access-control";
import { getCurrentAuthSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Agente — Directscal",
};

export default async function AssistantPage() {
  const session = await getCurrentAuthSession();

  if (!session) {
    redirect("/entrar");
  }

  if (!canAccessCustomerApp(session.user)) {
    redirect("/admin/operacao");
  }

  return (
    <>
      <AppTopbar actions={<Link href="/docs" className="text-sm underline underline-offset-4">Guia de uso</Link>} />

      <AppPage className="h-[calc(100svh-3.5rem)] min-h-0 gap-5">
        <AppPageHeader title="Assistente" description="Tire dúvidas sobre os processos e documentos publicados pela empresa." />
        <AiChatWorkspace
          user={{ id: session.user.id, name: session.user.name, avatar: session.user.avatarUrl ?? undefined }}
        />
      </AppPage>
    </>
  );
}
