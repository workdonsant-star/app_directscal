import Link from "next/link";
import { redirect } from "next/navigation";
import { AppPage } from "@/components/app-page";
import { AppPageHeader } from "@/components/app-page-header";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { MemoryList } from "./memory-list";
import { meetDb, meetOwner } from "@/lib/integrations/meet-store";
import { importedTranscript } from "@/lib/contracts/google-meet";

export const metadata = { title: "Memória — Symbach" };

export default async function MemoryPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const actor = await meetOwner();
  if (!actor) redirect("/inicio");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const page = Math.min(10000, Math.max(1, Math.floor(Number(params.page)) || 1));
  const { data, error } = await meetDb().rpc("memory_search", {
    p_org: actor.owner.organization_id, p_actor: actor.owner.user_id, p_query: q, p_page: page,
  });
  const records = importedTranscript.array().safeParse(data);
  const rows = records.success ? records.data : [];
  const href = (n: number) => `/memoria-organizacional?page=${n}&q=${encodeURIComponent(q)}`;
  return <AppPage className="min-w-0 gap-6">
      <AppPageHeader variant="cover" leading={<SidebarTrigger className="mb-4 md:hidden" />}
        className="bg-linear-to-b from-muted/75 to-background" title="Memória"
        description="Reuniões gravadas, decisões e transcrições da operação." />
      <MemoryList key={actor.owner.organization_id + actor.owner.user_id}
        query={q} page={page} rows={rows.slice(0,20)} more={rows.length>20} failed={!!error || !records.success}
        recording={process.env.NODE_ENV === "development" && !!process.env.GROQ_API_KEY?.trim()} />
      <p className="text-sm text-muted-foreground">Somente você tem acesso às suas transcrições. <Link href="/configuracoes?secao=meet" className="underline">Configurar Google Meet</Link></p>
      <nav className="flex gap-4 text-sm underline" aria-label="Paginação">
        {page > 1 && <Link href={href(page - 1)}>Anterior</Link>}
        {rows.length > 20 && <Link href={href(page + 1)}>Próxima</Link>}
      </nav>
    </AppPage>;
}
