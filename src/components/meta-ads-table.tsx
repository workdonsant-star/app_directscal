import type { LocalMetaResult } from "@/lib/contracts/meta-ads";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { adColumns, formatAdValue } from "@/lib/ad-performance";
export const metaStatuses: Record<string, string> = {
  ACTIVE: "Ativo", PAUSED: "Pausado", ARCHIVED: "Arquivado", DELETED: "Excluído",
  CAMPAIGN_PAUSED: "Campanha pausada", ADSET_PAUSED: "Conjunto pausado",
  DISAPPROVED: "Reprovado", PENDING_REVIEW: "Em análise", WITH_ISSUES: "Com problemas",
  IN_PROCESS: "Em processamento", PENDING_BILLING_INFO: "Pagamento pendente",
  PREAPPROVED: "Pré-aprovado",
};

export function MetaAdsTable({ rows }: { rows: LocalMetaResult["rows"] | null }) {
  return <>
    {!rows ? <p role="alert">Não foi possível consultar os anúncios. Atualize ou reconecte a conta em Meta Ads.</p> :
      !rows.length ? <p>Nenhum anúncio com dados neste período.</p> :
      <Table variant="operational" density="compact" aria-label="Ads prontos">
        <TableHeader><TableRow>
          <TableHead>Anúncio</TableHead><TableHead>Status</TableHead>
          {adColumns.map(c => <TableHead key={c.id} className="text-right">{c.label}</TableHead>)}
        </TableRow></TableHeader>
        <TableBody>{rows.map(row => <TableRow key={row.id}>
          <TableCell title={`ID ${row.id}`}>{row.name}</TableCell>
          <TableCell>{metaStatuses[row.status] ?? "Não informado"}</TableCell>
          {adColumns.map(c => <TableCell key={c.id} className="text-right tabular-nums">{formatAdValue(c.id, row.metrics)}</TableCell>)}
        </TableRow>)}</TableBody>
      </Table>}
    <p className="text-xs text-muted-foreground">Receita de compras atribuídas pela Meta. O ROI considera apenas o custo de mídia. O traço indica dado indisponível ou cálculo sem base.</p>
  </>;
}
