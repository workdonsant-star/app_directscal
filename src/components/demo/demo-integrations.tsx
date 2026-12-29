"use client";

import { useSearchParams } from "next/navigation";
import { integrationApps } from "@/components/settings/integration-apps";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
import { IntegrationCatalog, type Integrations } from "@/components/settings/integration-catalog";
import { initialMeta } from "@/lib/data/demo/demo-meta";
import { updateDemo, useDemo } from "./demo-store";
import { MetaProfiles } from "./demo-meta";
import { LocalMetaSettings } from "./local-meta-ads";

const permissions = {
  slack: "Consultar o diretório da equipe e enviar mensagens sobre rotinas.",
  notion: "Ler as páginas e bases de dados que você escolher compartilhar.",
  clickup: "Ler listas, tarefas e responsáveis dos espaços selecionados.",
  meet: "Consultar a agenda principal e ler transcrições das reuniões que você organiza.",
  drive: "Criar e organizar arquivos na pasta selecionada para as ofertas.",
};

type SimulatedApp = keyof typeof permissions;

function ConnectionPanel({ id, connected }: { id: SimulatedApp; connected: boolean }) {
  function changeConnection() {
    updateDemo(current => {
      if (current.previewPersonId) return current;
      return id === "slack"
        ? { ...current, slackConnected: !connected }
        : { ...current, simulatedConnections: { ...current.simulatedConnections, [id]: !connected } };
    });
  }
  return (
    <>
      <dl className="grid gap-4 rounded-lg bg-muted p-4 text-sm">
        <div>
          <dt className="text-muted-foreground">{connected ? "Conta conectada" : "Conta de demonstração"}</dt>
          <dd className="mt-1 font-medium">Vertex Logistics</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{connected ? "Permissões" : "Acesso solicitado"}</dt>
          <dd className="mt-1">{permissions[id]}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">Simulação neste navegador. Nenhum dado será enviado ou importado.</p>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancelar</DialogClose>
        <DialogClose render={<Button variant={connected ? "destructive" : "default"} />} onClick={changeConnection}>
          {connected ? "Desconectar" : "Conectar na demo"}
        </DialogClose>
      </DialogFooter>
    </>
  );
}

export function DemoIntegrations({ localOrigin }: { localOrigin?: string }) {
  const { state } = useDemo();
  const appId = useSearchParams().get("app");
  const app = integrationApps.find(entry => entry.id === appId);
  function simulated(id: SimulatedApp): Integrations[SimulatedApp] {
    const connected = id === "slack" ? state.slackConnected : !!state.simulatedConnections?.[id];
    return {
      status: connected ? "connected" : "available",
      panel: <ConnectionPanel id={id} connected={connected} />,
    };
  }
  const hasProfile = (state.metaAds ?? initialMeta).profiles.some(profile => profile.connected);
  return (
    <IntegrationCatalog
      key={app?.id}
      initialQuery={app?.name}
      description={localOrigin
        ? "A Meta usa contas reais neste ambiente. As demais conexões são simuladas."
        : "Simule a conexão dos aplicativos da empresa. Os dados ficam neste navegador."}
      integrations={{
        meta: localOrigin
          ? { status: "local", panel: <LocalMetaSettings origin={localOrigin} /> }
          : { status: hasProfile ? "connected" : "available", panel: <MetaProfiles /> },
        slack: simulated("slack"),
        notion: simulated("notion"),
        clickup: simulated("clickup"),
        meet: simulated("meet"),
        drive: simulated("drive"),
      }}
    />
  );
}
