"use client";

import Link from "next/link";
import { useState } from "react";
import { AppPage } from "@/components/app-page";
import { AppTopbar } from "@/components/app-topbar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useInitiatives, type Initiative } from "@/lib/initiatives/storage";
import { InitiativeForm } from "./initiatives-workspace";
import { SharedProjectPage } from "./shared-project-page";
import { ProjectWorkspace } from "./project-workspace";

export function InitiativeProjectPage(props: { id: string; scope: string; userName: string }) {
  if (/^compartilhado-[a-f0-9-]{36}$/.test(props.id))
    return (
      <SharedProjectPage
        key={props.scope + props.id}
        scope={props.scope}
        id={props.id.slice("compartilhado-".length)}
      />
    );
  return <LocalProjectPage {...props} />;
}

function LocalProjectPage({ id, scope, userName }: { id: string; scope: string; userName: string }) {
  const { initiatives, save, isLoaded, storageError } = useInitiatives(scope);
  const initiative = initiatives.find((item) => item.id === id);
  const [editing, setEditing] = useState<{ scope: string; original: Initiative } | null>(null);
  const original = editing?.scope === scope && editing.original.id === id ? editing.original : null;
  const conflict = original !== null && JSON.stringify(original) !== JSON.stringify(initiative);
  const [notice, setNotice] = useState("");
  function persist(item: Initiative) {
    if (!original || conflict || item.id !== original.id) return;
    if (save(initiatives.map((current) => (current.id === item.id ? item : current)))) {
      setEditing(null);
      setNotice("");
    } else
      setNotice(
        "Não foi possível salvar. Confira se outra aba alterou os dados ou se o navegador bloqueou o armazenamento.",
      );
  }
  return (
    <>
      <AppTopbar
        breadcrumb={[
          { label: "Iniciativas", href: "/iniciativas" },
          { label: initiative?.title ?? "Detalhe" },
        ]}
      />
      <AppPage>
        {!isLoaded ? (
          <div role="status" aria-label="Carregando iniciativa" className="space-y-4">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : initiative ? (
          <ProjectWorkspace
            key={`${scope}:${id}`}
            initiative={initiative}
            userName={userName}
            onEdit={() => {
              setNotice("");
              setEditing({ scope, original: initiative });
            }}
          />
        ) : (
          <section className="space-y-3">
            <h1 className="text-ui-page">
              {storageError
                ? "Não foi possível ler as iniciativas deste navegador"
                : "Iniciativa não encontrada"}
            </h1>
            <Link href="/iniciativas" className="text-sm text-primary underline">
              Voltar para iniciativas
            </Link>
          </section>
        )}
      </AppPage>
      {original && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        >
          <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Editar projeto</DialogTitle>
              <DialogDescription>
                Atualize o objetivo, o responsável e o prazo desta iniciativa.
              </DialogDescription>
            </DialogHeader>
            <InitiativeForm initial={original} disabled={conflict} onSave={persist} />
            {conflict ? (
              <p role="alert" className="text-sm text-destructive">
                {storageError
                  ? "Não foi possível ler o cadastro."
                  : "O projeto mudou ou foi removido em outra aba."}{" "}
                Copie seu rascunho antes de fechar. Reabra o projeto para editar a versão atual.
              </p>
            ) : (
              <p role="status" className="text-sm text-destructive">
                {notice}
              </p>
            )}
            <DialogClose render={<Button variant="ghost" />}>Cancelar</DialogClose>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
