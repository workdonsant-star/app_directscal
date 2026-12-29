"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agentSessionChanged } from "@/lib/contracts/local-agents";
import { projectReadiness, type ProjectReadiness } from "@/lib/contracts/project-contacts";

const identityMessage = {
  missing: "Peça à pessoa para vincular o Slack pelo perfil.",
  mismatch: "O vínculo é de outro workspace. Confirme a conexão e refaça o vínculo.",
  linked: "Vínculo registrado. A conta será conferida no envio.",
  active: "Conta ativa no Slack.",
  inactive: "Conta indisponível no Slack. Confirme o acesso com a administração do workspace.",
  unavailable: "Não foi possível consultar o Slack. Tente novamente.",
};
const deliveryMessage = {
  sent: "Entrega confirmada.", queued: "Aguardando processamento.",
  failed: "O envio falhou. Peça à DirectScal para revisar a fila.",
  uncertain: "Entrega incerta. Confira a conversa antes de tentar novamente.",
  skipped: "Contato descartado antes do envio.",
};

export function ProjectReadinessPanel({ context, deny }: {
  context: string; deny: (message: string) => void;
}) {
  const [data, setData] = useState<ProjectReadiness>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const people = data?.people.filter(person =>
    person.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR"))) ?? [];
  async function check(person?: string) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/operations/project-contacts?readiness=1" + (person ? "&person=" + person : ""), {
        headers: { "X-Agent-Scope": context }, cache: "no-store",
      });
      if (response.status === 401 || response.status === 409 ||
          (response.ok && response.headers.get("X-Agent-Scope") !== context)) return deny(agentSessionChanged.message);
      if (!response.ok) throw new Error();
      setData(projectReadiness.parse(await response.json()));
    } catch {
      setData(undefined);
      setError("Confira as permissões do Gestor e tente consultar novamente.");
    } finally {
      setPending(false);
    }
  }
  return <section aria-label="Condições de contato" className="space-y-4 rounded-lg bg-card p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Condições de contato</h2>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => check()}>
        {pending ? "Consultando…" : "Conferir contatos"}
      </Button>
    </div>
    <p className="text-muted-foreground">Confira as permissões e a última entrega de cada pessoa. A consulta não envia mensagens.</p>
    {error && <p role="alert">{error}</p>}
    {data && <>
      <ul className="space-y-1">
        {!data.oauth && <li>A DirectScal precisa habilitar o OAuth para novas conexões.</li>}
        {!data.connected ? <li>Conecte o Slack em Configurações → Integrações.</li> :
          !data.scopes ? <li>Reconecte o Slack para conceder as permissões necessárias.</li> :
          <li>Workspace conectado com as permissões de contato.</li>}
        {(!data.integration || !data.contact) && <li>Revise as permissões de integração, alteração e contato do Gestor.</li>}
        {!data.policy ? <li>Solicite à DirectScal a ativação da política de contato.</li> :
          !data.window && <li>Fora do horário autorizado. Aguarde a próxima janela de contato.</li>}
        {data.companyQuota && <li>A empresa atingiu a cota diária. Aguarde o próximo dia autorizado.</li>}
        {!data.workerConfigured ? <li>Peça à DirectScal para configurar a agenda e o consumidor da fila.</li> :
          (!data.scheduler || !data.consumer) ? <li>Sem confirmação nos últimos 15 minutos. Peça à DirectScal para conferir
            {!data.scheduler && !data.consumer ? " a agenda e o consumidor da fila." :
              !data.scheduler ? " a agenda." : " o consumidor da fila."}</li> :
            <li>Agenda e consumidor da fila executados nos últimos 15 minutos.</li>}
      </ul>
      <Input type="search" value={search} onChange={event => setSearch(event.target.value)}
        placeholder="Buscar pessoa" aria-label="Buscar pessoa nos contatos" />
      {!people.length && <p role="status">Nenhuma pessoa encontrada.</p>}
      {people.map(person => <div key={person.id} className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">{person.name}</h3>
          {data.integration && data.connected && data.scopes && !["missing", "mismatch"].includes(person.identity) &&
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => check(person.id)}
              aria-label={"Verificar no Slack · " + person.name}>Verificar no Slack</Button>}
        </div>
        <p>{identityMessage[person.identity]}{" "}
          {!person.board && "Inclua a pessoa em uma esteira. "}
          {data.policy && !person.sector && "Confira o setor e a autorização na política de contato. "}
          {person.quota && "Cota individual atingida. Aguarde o próximo dia autorizado."}</p>
        <p className="text-muted-foreground tabular-nums">
          {person.lastContact ? "Último contato confirmado em " + new Date(person.lastContact).toLocaleString("pt-BR", {
            dateStyle: "short", timeStyle: "short",
          }) + " (hora local)." : "Sem contato confirmado neste workspace."}{" "}
          {person.delivery && person.delivery !== "sent" && deliveryMessage[person.delivery]}
        </p>
      </div>)}
    </>}
  </section>;
}
