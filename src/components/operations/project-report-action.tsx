"use client";

import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ActivityEvent } from "@/lib/contracts/project-activity";

export function ReportAction({ target, title }: {
  target: Pick<ActivityEvent, "actionId" | "itemId" | "version">; title: string; scope: string;
}) {
  return <Dialog>
    <DialogTrigger render={<Button type="button" variant="ghost" size="icon" aria-label="Reportar ação"
      title="Reportar ação" data-action-id={target.actionId} data-version={target.version} />}>
      <Flag aria-hidden />
    </DialogTrigger>
    <DialogContent>
      <DialogTitle>Reportar ação</DialogTitle>
      <DialogDescription className="wrap-anywhere">{title} · Versão {target.version}</DialogDescription>
      <p className="text-sm">Referência da ação</p>
      <code className="select-all text-xs wrap-anywhere">{target.actionId}</code>
      <p className="text-sm text-muted-foreground">Envio à DirectScal ainda indisponível.</p>
    </DialogContent>
  </Dialog>;
}
