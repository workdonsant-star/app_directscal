"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { demoDrPipelineMembership, demoDrPipelinePeople, setDemoDrPipelineMembership } from "@/lib/data/demo/demo-state";
import { demoDrBoardIdentity, type DemoDrPipelineId } from "@/lib/data/demo/demo-dr-operations";
import { demoUser } from "@/lib/data/demo/demo-workspaces";
import { DemoDrAvatar } from "./demo-dr-person";
import { demoDrCurrentAuthor, updateDemo, useDemo } from "./demo-store";

const roles = [
  { value: "excluded", label: "Fora da esteira" },
  { value: "member", label: "Membro" },
  { value: "leader", label: "Líder" },
] as const;

export function DemoDrPipelineSettings({ pipeline, name, onClose, finalFocus }: {
  pipeline: DemoDrPipelineId;
  name: string;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const { state } = useDemo();
  const [membership, setMembership] = useState(() => demoDrPipelineMembership(state, pipeline));
  const [editingMode, setEditingMode] = useState(state.drPipelineSettings?.copywriting?.editingMode ?? "batch");
  const participants = Object.values(membership);
  const leaders = participants.filter((role) => role === "leader").length;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent finalFocus={finalFocus} className="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Configurações da esteira</DialogTitle>
          <DialogDescription>{name}</DialogDescription>
        </DialogHeader>
        {pipeline === "copywriting" && (
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium">Envio para edição em {demoDrBoardIdentity("video", state.drBoardViews).name}</legend>
            {([
              ["batch", "Mover a tarefa inteira", "Ao concluir a tarefa, todos os criativos seguem juntos em um único cartão."],
              ["individual", "Mover os criativos individualmente", "Cada criativo concluído vira um cartão. Concluir a tarefa envia os restantes."],
            ] as const).map(([mode, label, hint]) => (
              <label key={mode} className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input type="radio" name="editingMode" value={mode} checked={editingMode === mode}
                  onChange={() => setEditingMode(mode)}
                  className="mt-0.5 size-4 shrink-0 accent-primary focus-visible:ring-2 focus-visible:ring-ring" />
                <span>{label}<span className="mt-0.5 block text-muted-foreground">{hint}</span></span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-medium">Participantes e líderes</h3>
            <p className="mt-1 text-sm text-muted-foreground">Defina quem faz parte da esteira. Líderes podem registrar decisões nas tarefas desta esteira.</p>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{participants.length} {participants.length === 1 ? "participante" : "participantes"} · {leaders} {leaders === 1 ? "líder" : "líderes"}</span>
            <span>Papel na esteira</span>
          </div>
          <ul className="divide-y divide-border">
            {demoDrPipelinePeople.map((person) => {
              const isProfile = person.id === demoUser.id;
              const displayName = isProfile ? demoDrCurrentAuthor(state) : person.name;
              return (
                <li key={person.id} className="flex min-h-13 items-center justify-between gap-3 py-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <DemoDrAvatar name={person.name} className="size-8" />
                    <span className="truncate text-sm">{displayName}{isProfile && <span className="ml-1 text-xs text-muted-foreground">(você)</span>}</span>
                  </div>
                  <Select<(typeof roles)[number]["value"]> items={roles} value={membership[person.id] ?? "excluded"} onValueChange={(role) => {
                    if (!role) return;
                    setMembership((current) => {
                      const next = { ...current };
                      if (role === "excluded") delete next[person.id];
                      else next[person.id] = role;
                      return next;
                    });
                  }}>
                    <SelectTrigger aria-label={`Papel de ${displayName}`} className="w-40 shrink-0 gap-2"><SelectValue /></SelectTrigger>
                    <SelectContent>{roles.map((role) => <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>)}</SelectContent>
                  </Select>
                </li>
              );
            })}
          </ul>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => { updateDemo((current) => setDemoDrPipelineMembership(current, pipeline, membership, editingMode)); onClose(); }}>Salvar configurações</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
