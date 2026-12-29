import { MetaReadyAds } from "./meta-ready-ads";
import { cookies } from "next/headers";
import { integrationBreadcrumb } from "@/components/settings/settings-navigation";
import { AppPageHeader } from "@/components/app-page-header";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { metaPath, readMetaAccounts } from "@/lib/integrations/meta-ads";
import { getPublicAppUrl } from "@/lib/env";
import { additionalMetaCookie, metaConfigured, metaCookie, metaOwner, openMeta } from "@/lib/integrations/meta-session";

const messages = new Map([
  ["falha", "Não foi possível conectar. Tente novamente em alguns minutos."],
  ["expirado", "A autorização expirou ou não corresponde a esta sessão. Inicie a conexão novamente."],
  ["cancelado", "Autorização cancelada."],
  ["vazia", "Não encontramos contas de anúncios. Entre na Meta com um perfil que tenha acesso às contas da empresa."],
  ["invalido", "Não foi possível concluir a solicitação. Tente novamente."],
  ["desconectado", "Conexão removida deste navegador."],
]);

export async function MetaSettings({ result, accountId }: { result?: string; accountId?: string }) {
  const owner = await metaOwner();
  const stored = (await cookies()).get(metaCookie)?.value;
  const token = owner && await openMeta(owner, metaCookie, stored);
  const accounts = token ? await readMetaAccounts(token).catch(() => null) : null;
  const account = accounts?.find(item => item.account_id === accountId);
  if (token && account) return MetaReadyAds({ token, account });
  const configured = metaConfigured();
  const local = configured && process.env.NODE_ENV==="development" &&
    ["localhost","127.0.0.1"].includes(new URL(getPublicAppUrl()).hostname);
  const additional = local && owner && await openMeta(owner,additionalMetaCookie,(await cookies()).get(additionalMetaCookie)?.value);
  const message = messages.get(result ?? "");
  return <>
    <AppPageHeader breadcrumb={integrationBreadcrumb("Meta Ads")} title="Meta Ads" description="Consulte suas contas de anúncios no Symbach. Nenhum anúncio será criado ou alterado." />
    {!owner ? <p>Somente o dono da empresa pode conectar a Meta.</p> : <>
      {accountId && <p role="alert">Conta indisponível. Confira a conexão e escolha uma conta autorizada.</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {token && <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">{accounts ? `Contas de anúncios (${accounts.length})` : "Acesso indisponível"}</h2>
          <form method="post" action={metaPath} className="flex items-center gap-3">
            <a className="text-sm underline" href="?secao=meta">Atualizar</a>
            <Button type="submit" variant="outline" name="action" value="disconnect">Desconectar</Button>
          </form>
        </div>
        {!accounts ? <p role="alert">Falha ao atualizar. Tente novamente ou renove a autorização.</p> :
          <Table variant="operational">
            <TableHeader><TableRow>{["Conta", "ID da conta", "Portfólio empresarial", "Moeda", "Status", "Anúncios"].map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{accounts.map(account => <TableRow key={account.account_id}>
              <TableCell>{account.name}</TableCell><TableCell className="tabular-nums">{account.account_id}</TableCell>
              <TableCell>{account.business?.name || account.business?.id || "Não informado"}</TableCell>
              <TableCell>{account.currency ?? "—"}</TableCell>
              <TableCell>{account.account_status === 1 ? "Ativa" : account.account_status === 2 ? "Desativada" : account.account_status == null ? "—" : `Código ${account.account_status}`}</TableCell>
              <TableCell><a className="underline" href={`?secao=meta&conta=${account.account_id}`}>Ads prontos</a></TableCell>
            </TableRow>)}</TableBody>
          </Table>}
      </section>}
      {local && <section className="space-y-2 text-sm">
        <h2 className="font-medium">Testes locais em Ads prontos</h2>
        <p>Conecte um perfil adicional por até uma hora para criar testes pausados. A conexão principal permanece disponível.</p>
        <form action={metaPath} method="post" className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="outline" name="action" value="connect-board">{additional?"Trocar conexão adicional":"Conectar outra conta"}</Button>
          {additional && <Button type="submit" variant="ghost" name="action" value="disconnect-board">Desconectar adicional</Button>}
          <a className="underline" href="/operacoes/esteiras?quadro=ads-prontos">Abrir Ads prontos</a>
        </form>
      </section>}
      {configured ? <MetaConnect authorized={!!token} hasAccounts={!!accounts?.length} /> : <p role="status" className="text-sm text-muted-foreground">
        A conexão com a Meta ainda não está disponível. A equipe da DirectScal precisa ativar a integração.
      </p>}
    </>}
  </>;
}

export function MetaConnect({ authorized = false, hasAccounts = false }: { authorized?: boolean; hasAccounts?: boolean }) {
  return <form action={metaPath} method="post" className="space-y-3 text-sm">
        {!authorized && <p>Entre na Meta e confirme o acesso. Você voltará ao Symbach automaticamente.</p>}
        <Button type="submit" variant={hasAccounts ? "outline" : "default"} name="action" value="connect">
          {hasAccounts ? "Trocar conta da Meta" : authorized ? "Reconectar com a Meta" : "Conectar com a Meta"}
        </Button>
        <p className="text-muted-foreground">A conexão dura até uma hora neste navegador.</p>
      </form>;
}
