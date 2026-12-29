import Link from "next/link";
import { integrationBreadcrumb } from "@/components/settings/settings-navigation";
import { AppPageHeader } from "@/components/app-page-header";
import { Button } from "@/components/ui/button";
import { profileScope } from "@/lib/data/profile-scope";
import { meetConfigured, meetDb, meetOwner } from "@/lib/integrations/meet-store";

const MemoryLink = process.env.NODE_ENV === "development" ? "a" : Link;

const messages = new Map([
  ["conectado", "Conta conectada. Sincronize agora para verificar a agenda."],
  ["atualizado", "Sincronização concluída."],
  ["desconectado", "Conexão removida. Os textos já importados continuam na Memória."],
  ["cancelado", "Autorização cancelada."],
  ["sessao", "A conta ou a empresa mudou. Nenhuma ação foi realizada. Confira a conta antes de tentar novamente."],
  ["conta", "Selecione a mesma conta usada no Symbach."],
  ["permissao", "A conexão precisa de todas as permissões solicitadas."],
  ["indisponivel", "Conexão indisponível neste ambiente."],
  ["falha", "Não foi possível concluir. Confira as permissões do Google Workspace e tente novamente."],
]);

export async function MeetSettings({ result }: { result?: string }) {
  const { panel } = await meetIntegration(result);
  return <>
    <AppPageHeader breadcrumb={integrationBreadcrumb("Google Meet")} title="Google Meet"
      description="Importe para a Memória as transcrições das reuniões que você organiza na agenda principal." />
    {panel}
  </>;
}

export async function meetIntegration(result?: string) {
  const actor = meetConfigured() ? await meetOwner() : null;
  const connection = actor ? await meetDb().from("meet_connections")
    .select("automatic,ai_notes,last_success,failed").match(actor.owner).maybeSingle() : null;
  const row = connection?.data;
  if (!actor || !connection || connection.error) {
    return {
      status: connection?.error ? "error" as const : "unavailable" as const,
      panel: <p role="status" className="text-sm">A conexão com o Google Meet está indisponível. Confira seu acesso com a equipe da DirectScal.</p>,
    };
  }
  return {
    status: row?.failed ? "attention" as const : row ? "connected" as const : "available" as const,
    panel: (
      <div className="min-w-0 max-w-2xl space-y-4 text-sm wrap-anywhere">
          <h2 className="text-base font-medium">{row ? "Conta conectada" : "Conectar Google Agenda e Meet"}</h2>
          <p>{actor.email}</p>
          <p className="text-muted-foreground">Só você pode consultar os textos aqui. Eventos marcados como privados ou confidenciais são ignorados. A importação começa na data da conexão e depende da transcrição do Meet.</p>
          {row && <p>{row.automatic ? "Início automático autorizado" : "Somente importação"} · {row.last_success ? "Última sincronização em " + new Date(row.last_success).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) + " (Brasília)" : "Aguardando sincronização"}</p>}
          {row?.failed && <p role="alert">Há reuniões que não puderam ser sincronizadas. Verifique o plano e as permissões do Google.</p>}
          {result && messages.has(result) && <p role="status">{messages.get(result)}</p>}
          <form action="/api/integrations/google-meet" method="post" className="space-y-5">
            <input type="hidden" name="profileScope" value={profileScope({ id: actor.owner.user_id, role: "cliente" }, actor.owner.organization_id)} />
            {process.env.GROQ_API_KEY && <label className="flex items-start gap-2">
              <input type="checkbox" name="ai_notes" defaultChecked={row?.ai_notes} className="mt-1" />
              Ao conectar ou mudar de modo, enviar novas transcrições à Groq para sugerir um resumo, decisões e tarefas.
            </label>}
            <div className="flex flex-wrap items-center gap-3">
              {row ? <>
                <Button type="submit" name="action" value="sync">Sincronizar agora</Button>
                <MemoryLink href="/memoria-organizacional" className="underline">Abrir Memória</MemoryLink>
                <Button type="submit" variant="outline" name="action" value={row.automatic ? "automatic" : "connect"}>Atualizar autorização</Button>
                <Button type="submit" variant="ghost" name="action" value="disconnect">Desconectar</Button>
              </> : <Button type="submit" name="action" value="connect">Conectar para importar</Button>}
            </div>
            <h2 className="text-base font-medium">Início automático da transcrição</h2>
            <p className="text-muted-foreground">Com sua autorização, o Symbach ativa a transcrição nas salas das próximas 24 horas a cada sincronização. O Meet avisa os participantes. A configuração vale para a sala inteira, inclusive se o link for reutilizado. Desconectar ou mudar de modo não desfaz ajustes anteriores. Revise essas salas no Google Agenda.</p>
            <Button type="submit" className="h-auto min-h-8 whitespace-normal" variant="outline" name="action" value={row?.automatic ? "connect" : "automatic"}>
              {row?.automatic ? "Voltar a apenas importar" : "Autorizar início automático e importação"}
            </Button>
          </form>
      </div>
    ),
  };
}
