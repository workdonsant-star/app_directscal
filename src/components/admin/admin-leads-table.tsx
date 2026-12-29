"use client";

import { AppPageHeader } from "@/components/app-page-header";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAppRuntime } from "@/components/app-runtime";

import { useAdminDataSnapshot } from "@/components/admin/use-admin-data";
import type { AdminDataSnapshot } from "@/lib/data/admin-data-source";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AcquisitionLeadStatus } from "@/lib/types";

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const leadStatusLabel: Record<AcquisitionLeadStatus, string> = {
  account_created: "Conta criada",
  lead: "Lead",
  pending_company: "Empresa pendente",
};

export function AdminLeadsTable({ initialSnapshot }: { initialSnapshot: AdminDataSnapshot }) {
  const { leads } = useAdminDataSnapshot(initialSnapshot);
  const router = useRouter();
  const runtime = useAppRuntime();

  return (
    <section className="flex flex-col gap-4">
      <AppPageHeader
        title="Leads capturados"
        description="Lista unificada dos cadastros feitos pelos links de aquisição."
        actions={<Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<Link href={runtime.href("/admin/campanhas")} />}
        >
          Ver campanhas
        </Button>}
      />

      <div className="min-w-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Lead</TableHead>
              <TableHead>Empresa</TableHead>
              <TableHead>Campanha</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Objetivo</TableHead>
              <TableHead className="text-right">Criado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {leads.map((lead) => {
              const detailPath = `/admin/leads/${lead.id}`;

              return (
                <TableRow
                  key={lead.id}
                  className="cursor-pointer"
                  onClick={() => router.push(runtime.href(detailPath))}
                >
                  <TableCell>
                    <div className="flex flex-col">
                      <Link
                        href={runtime.href(detailPath)}
                        className="font-medium text-foreground underline-offset-4 hover:underline"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {lead.name}
                      </Link>
                      <span className="text-muted-foreground text-xs">
                        {lead.email}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="text-foreground">
                        {lead.companyName}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {lead.companySize ?? "Tamanho não informado"}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {lead.campaignName}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {lead.source}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {leadStatusLabel[lead.status]}
                  </TableCell>
                  <TableCell className="max-w-[18rem] text-muted-foreground">
                    <span className="line-clamp-2">
                      {lead.objective || "—"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">
                    {formatDateTime(lead.createdAt)}
                  </TableCell>
                </TableRow>
              );
            })}

            {leads.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-12 text-center text-sm text-muted-foreground"
                >
                  Nenhum lead capturado até agora.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
