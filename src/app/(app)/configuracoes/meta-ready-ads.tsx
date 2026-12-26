import { AppPageHeader } from "@/components/app-page-header";
import { MetaAdsTable } from "@/components/meta-ads-table";
import type { MetaAccount } from "@/lib/contracts/meta-ads";
import { readMetaAds } from "@/lib/integrations/meta-ads";

export async function MetaReadyAds({ token, account }: { token: string; account: MetaAccount }) {
  const rows = await readMetaAds(token, account).catch(() => null);
  return <>
    <AppPageHeader title="Ads prontos" description={`${account.name} · Meta Ads · Últimos 30 dias`} />
    <div className="flex items-center justify-between text-sm">
      <a href="?secao=meta" className="underline">Contas de anúncios</a>
      <a href={`?secao=meta&conta=${account.account_id}`} className="underline">Atualizar</a>
    </div>
    <MetaAdsTable rows={rows} />
  </>;
}
