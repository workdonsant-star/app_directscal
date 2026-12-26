"use client";

import { DemoCheckout } from "./demo-checkout";
import { useState } from "react";
import { ChartNoAxesCombined, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { demoMetaSchema, type DemoMeta, type MetaPublication } from "@/lib/contracts/demo-meta";
import { destinations, initialMeta, metaMetrics, metaProfile, planMeta, publicationResults } from "@/lib/data/demo/demo-meta";
import type { DemoDrTask } from "@/lib/data/demo/demo-dr-operations";
import { demoUser } from "@/lib/data/demo/demo-workspaces";
import { demoDrCurrentAuthor, updateDemoPublication, updateDemo, useDemo } from "./demo-store";
import { readyAdFields } from "./demo-dr-subtasks";
import { useDemoDrOffers } from "./demo-dr-offer-picker";

function save(change: (meta: DemoMeta) => DemoMeta) {
  updateDemo((state) => ({ ...state, metaAds: demoMetaSchema.parse(change(state.metaAds ?? initialMeta)) }));
}

export function MetaProfiles() {
  const { state } = useDemo();
  const { profiles } = state.metaAds ?? initialMeta;
  const [name, setName] = useState("");
  const duplicate = profiles.some((p) => p.name.toLowerCase() === name.trim().toLowerCase());
  return (
    <div className="space-y-5 text-sm">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || duplicate) return;
          save((m) => ({
            ...m,
            profiles: [...m.profiles, { ...metaProfile(name.trim(), m.profiles.length), publish: false }],
          }));
          setName("");
        }}
      >
        <Input
          aria-label="Nome do perfil"
          placeholder="Nome do perfil fictício"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" disabled={!name.trim() || duplicate}>
          Conectar perfil
        </Button>
      </form>
      {duplicate && <p role="alert">Este perfil já está cadastrado.</p>}
      {profiles.map((p) => {
        function toggle(field: "connected" | "publish") {
          save((m) => ({
            ...m,
            profiles: m.profiles.map((item) => {
              if (item.name !== p.name || item.connected !== p.connected) return item;
              if (field === "connected") return { ...item, connected: !p.connected, publish: false };
              return item.connected ? { ...item, publish: !p.publish } : item;
            }),
          }));
        }
        return (
          <section key={p.name} aria-label={p.name} className="space-y-2 border-b pb-4">
            <div className="flex items-center justify-between gap-2">
              <strong className="break-all">{p.name}</strong>
              <Button variant="outline" size="sm" onClick={() => toggle("connected")}>
                {p.connected ? "Desconectar" : "Reconectar"}
              </Button>
            </div>
            {p.businesses.map((b) => (
              <p key={b.name} className="text-muted-foreground">
                {b.name} · {b.accounts.join(", ")}
              </p>
            ))}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!p.connected}
                checked={p.publish}
                onChange={() => toggle("publish")}
              />
              Permitir publicação por este perfil
            </label>
          </section>
        );
      })}
    </div>
  );
}

const countLabel = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Results({ meta }: { meta: DemoMeta }) {
  const groups = publicationResults(meta);
  return (
    <>
      <p className="mb-4 text-muted-foreground">
        Valores fictícios acumulados. CPA e ROAS usam vendas aprovadas no checkout. As compras atribuídas pela
        Meta aparecem separadamente.
      </p>
      {groups.some(group => !group.complete) && (
        <p role="alert" className="mb-4 text-sm">
          Mídia incompleta. Reconecte o perfil de origem para consultar os totais afetados.
        </p>
      )}
      <Table variant="operational" density="compact" aria-label="Performance por criativo e oferta">
        <TableHeader>
          <TableRow>
            {["Criativo", "Gasto", "Meta", "Vendas", "Receita", "CPA", "ROAS"].map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map(({ key, items, metrics: m, updated, complete }) => {
            return (
              <TableRow key={key} className="tabular-nums">
                <TableCell>
                  {items[0].title}
                  <div className="text-xs text-muted-foreground">
                    {items[0].offer} · {countLabel(new Set(items.map((i) => i.account)).size, "conta")}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {complete ? "Atualização" : "Mídia incompleta"} · {new Date(updated).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
                    })} (Brasília)
                  </div>
                </TableCell>
                <TableCell>{m.spend === null ? "—" : money(m.spend)}</TableCell>
                <TableCell>{m.attributed ?? "—"}</TableCell>
                <TableCell>{m.orders}</TableCell>
                <TableCell>{money(m.revenue)}</TableCell>
                <TableCell>{m.cpa === null ? "—" : money(m.cpa)}</TableCell>
                <TableCell>{m.roas === null ? "—" : m.roas.toFixed(2).replace(".", ",") + "x"}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </>
  );
}

function canManage(state: DemoMeta, row: MetaPublication) {
  return destinations(state).some(
    (d) => d.profile === row.profile && d.business === row.business && d.account === row.account,
  );
}

function PublicationControl({ row }: { row: MetaPublication }) {
  const [review, setReview] = useState(false);
  const [approved, setApproved] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [saving, setSaving] = useState(false);
  const action = row.active ? "Pausar" : "Ativar";
  async function apply(mode: "change" | "sync" | "external") {
    if (saving || (mode === "change" && (!review || (!row.active && !approved)))) return;
    setSaving(true);
    try {
      await updateDemoPublication((state) => {
        const current = state.metaAds;
        if (!current) return state;
        const publications = current.publications.map((item) => {
          if (
            item.id !== row.id ||
            !canManage(current, item) ||
            item.history?.length !== row.history?.length ||
            item.active !== row.active ||
            item.uncertain !== row.uncertain
          )
            return item;
          const remote = item.remoteActive ?? item.active;
          if (mode === "external" && !item.uncertain)
            return { ...item, remoteActive: !remote, uncertain: true };
          const sync = mode === "sync" || remote !== item.active || item.uncertain;
          const next = sync ? remote : !remote;
          const pending = !sync && uncertain;
          const result = pending
            ? "Resposta incerta"
            : sync
              ? next
                ? "Ativo na origem"
                : "Pausado na origem"
              : next
                ? "Ativado"
                : "Pausado";
          const entry = { at: new Date().toISOString(), author: demoDrCurrentAuthor(state), result };
          return {
            ...item,
            active: pending ? item.active : next,
            remoteActive: next,
            started: item.started || (!pending && next),
            uncertain: pending,
            history: [entry, ...(item.history ?? [])],
          };
        });
        return { ...state, metaAds: demoMetaSchema.parse({ ...current, publications }) };
      });
    } finally {
      setSaving(false);
      setReview(false);
    }
  }
  if (row.uncertain)
    return (
      <Button variant="outline" size="sm" disabled={saving} onClick={() => apply("sync")}>
        Conferir resultado
      </Button>
    );
  if (!review)
    return (
      <Button variant="outline" size="sm" onClick={() => setReview(true)}>
        {action}
      </Button>
    );
  return (
    <div className="space-y-2 py-2 text-sm">
      <p>
        {action} somente este anúncio em {row.account} pelo perfil {row.profile}?
      </p>
      {!row.active && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
          Confirmo a permissão e o orçamento fictício da simulação
        </label>
      )}
      <details>
        <summary className="cursor-pointer">Simular mudança ou falha</summary>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={uncertain} onChange={(e) => setUncertain(e.target.checked)} />
          Simular resposta incerta
        </label>
        <Button variant="outline" size="sm" disabled={saving} onClick={() => apply("external")}>
          Alterar na origem simulada
        </Button>
      </details>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={saving}
          onClick={() => {
            setReview(false);
            setApproved(false);
            setUncertain(false);
          }}
        >
          Cancelar
        </Button>
        <Button size="sm" disabled={saving || (!row.active && !approved)} onClick={() => apply("change")}>
          {row.active ? "Confirmar pausa" : "Confirmar ativação"}
        </Button>
      </div>
    </div>
  );
}

function Publications({ meta }: { meta: DemoMeta }) {
  return (
    <div className="divide-y">
      {!!meta.failures?.length && (
        <details className="py-2">
          <summary className="cursor-pointer">Falhas de criação ({meta.failures.length})</summary>
          {meta.failures.map((f) => (
            <p className="py-1 text-xs" key={f.id}>
              {f.title} · {f.account} · {f.profile} · {f.model} ·{" "}
              {new Date(f.created).toLocaleString("pt-BR")}
            </p>
          ))}
        </details>
      )}
      {meta.publications.map((row) => {
        const m = metaMetrics([row]);
        return (
          <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 flex-1 basis-64 space-y-1 break-words">
              <p className="font-medium">
                {row.title} · {row.uncertain ? "A confirmar" : row.active ? "Ativo" : "Pausado"}
              </p>
              <p>
                {row.profile} / {row.business} / {row.account}
              </p>
              <p className="text-xs text-muted-foreground">
                {row.model} · {row.offer} · {row.author} · {new Date(row.created).toLocaleString("pt-BR")}
              </p>
              <p className="text-xs tabular-nums">
                {money(m.spend)} gastos · {m.orders} vendas · {money(m.revenue)} em receita
              </p>
              <p className="break-all text-xs text-muted-foreground">ID simulado · {row.id}</p>
              {row.material && (
                <details className="text-xs">
                  <summary className="cursor-pointer">Material da publicação</summary>
                  <p>
                    {row.creative} · {row.material.files.length} arquivos · {row.material.urls.length} links
                  </p>
                  {row.material.files.map((f) => (
                    <p key={f.id}>{f.name}</p>
                  ))}
                  {row.material.urls.map((u) => (
                    <p key={u.id}>{u.url}</p>
                  ))}
                </details>
              )}
              {!!row.history?.length && (
                <details className="text-xs">
                  <summary className="cursor-pointer">Histórico ({row.history.length})</summary>
                  {row.history.map((entry, i) => (
                    <p key={i}>
                      {entry.result} · {entry.author} · {new Date(entry.at).toLocaleString("pt-BR")}
                    </p>
                  ))}
                </details>
              )}
              {!canManage(meta, row) && <p>Reconecte ou habilite o perfil de origem.</p>}
            </div>
            {canManage(meta, row) ? (
              <PublicationControl
                key={JSON.stringify([row.history?.length, row.active, row.uncertain])}
                row={row}
              />
            ) : (
              <Button variant="outline" size="sm" disabled>
                {row.uncertain ? "Conferir resultado" : row.active ? "Pausar" : "Ativar"}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

type Destination = ReturnType<typeof destinations>[number];
function DestinationPicker({
  available,
  selected,
  onChange,
}: {
  available: Destination[];
  selected: Destination[];
  onChange: (destinations: Destination[]) => void;
}) {
  const accounts = new Map<string, Destination[]>();
  for (const route of available) {
    const routes = accounts.get(route.account) ?? [];
    if (!routes.some((d) => d.profile === route.profile && d.business === route.business)) {
      routes.push(route);
      accounts.set(route.account, routes);
    }
  }
  const shared = [...accounts].filter(([, routes]) => routes.length > 1);
  const groups = new Map<string, Map<string, Destination[]>>();
  for (const routes of accounts.values()) {
    if (routes.length !== 1) continue;
    const [route] = routes;
    const businesses = groups.get(route.profile) ?? new Map<string, Destination[]>();
    const entries = businesses.get(route.business) ?? [];
    entries.push(route);
    businesses.set(route.business, entries);
    groups.set(route.profile, businesses);
  }
  function choose(account: string, route?: Destination) {
    const others = selected.filter((item) => item.account !== account);
    onChange(route ? [...others, route] : others);
  }
  return (
    <>
      {!!shared.length && (
        <fieldset className="space-y-2">
          <legend className="font-medium">Contas compartilhadas</legend>
          {shared.map(([account, routes]) => {
            const current = selected.find((item) => item.account === account);
            const choices = [
              { value: "", label: "Não incluir" },
              ...routes.map((route) => ({
                value: JSON.stringify([route.profile, route.business]),
                label: route.profile + " · " + route.business,
              })),
            ];
            return (
              <div key={account} className="flex flex-wrap items-center justify-between gap-2">
                <span>{account}</span>
                <Select
                  items={choices}
                  value={current ? JSON.stringify([current.profile, current.business]) : ""}
                  onValueChange={(value) => {
                    const index = choices.findIndex((item) => item.value === value);
                    if (index >= 0) choose(account, routes[index - 1]);
                  }}
                >
                  <SelectTrigger aria-label={`Perfil de origem de ${account}`} className="w-64 max-w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {choices.map((choice) => (
                      <SelectItem key={choice.value} value={choice.value}>
                        {choice.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          })}
        </fieldset>
      )}
      {[...groups].map(([profile, businesses]) => (
        <fieldset key={profile}>
          <legend className="mb-2 font-medium">{profile}</legend>
          {[...businesses].map(([business, routes]) => (
            <div key={business} className="flex flex-wrap items-center gap-4 py-2">
              <span className="w-14 text-muted-foreground">{business}</span>
              {routes.map((route) => (
                <label key={route.account} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selected.some((item) => item.account === route.account)}
                    onChange={(e) => choose(route.account, e.target.checked ? route : undefined)}
                  />
                  {route.account}
                </label>
              ))}
            </div>
          ))}
        </fieldset>
      ))}
    </>
  );
}

function Publish({ tasks, meta, done }: { tasks: DemoDrTask[]; meta: DemoMeta; done: () => void }) {
  const offers = useDemoDrOffers();
  const [selected, select] = useState<Destination[]>([]);
  const [model, setModel] = useState<MetaPublication["model"]>("Teste");
  const { state } = useDemo();
  const [review, setReview] = useState("");
  const [scenario, setScenario] = useState("normal");
  const [notice, setNotice] = useState("");
  const pieces = tasks.map((t) => {
    const fields = readyAdFields(state, t.id);
    const material = {
      files: Object.values(fields.files ?? {}).flat(),
      urls: Object.values(fields.urls ?? {}).flat(),
    };
    return {
      creative: t.id,
      offerId: t.offerId,
      title: t.title,
      offer: offers.find((o) => o.id === t.offerId)?.name ?? "Sem oferta",
      material,
    };
  });
  const available = destinations(meta);
  const valid = selected.filter((s) =>
    available.some((a) => a.account === s.account && a.profile === s.profile && a.business === s.business),
  );
  const plan = planMeta(meta, pieces, valid, model);
  const fingerprint = JSON.stringify(plan);
  const reviewing = review === fingerprint && plan.length > 0;
  const skipped = valid.length * tasks.length - plan.length;
  return (
    <div className="space-y-5">
      {!reviewing && (
        <>
          <details>
            <summary className="cursor-pointer font-medium">Revisar criativos ({tasks.length})</summary>
            {pieces.map((p) => (
              <p key={p.creative} className="mt-1">
                {p.title} · {p.offer}
              </p>
            ))}
          </details>
          <fieldset className="flex gap-5">
            <legend className="mb-2 font-medium">Campanha por oferta</legend>
            {(["Teste", "Remarketing"] as const).map((v) => (
              <label key={v} className="flex items-center gap-2">
                <input type="radio" name="model" checked={v === model} onChange={() => setModel(v)} />
                {v}
              </label>
            ))}
          </fieldset>
          {!available.length && <p>Habilite um perfil na aba Perfis para publicar.</p>}
          <DestinationPicker available={available} selected={valid} onChange={select} />
        </>
      )}
      <div className="space-y-2 border-t bg-popover py-4">
        <p aria-live="polite">
          {countLabel(tasks.length, "criativo")} × {countLabel(valid.length, "conta")} ·{" "}
          {countLabel(plan.length, "anúncio")} para criar
        </p>
        {!!skipped && <p>Já publicados nesta campanha · {skipped}</p>}
        {notice && <p role="status">{notice}</p>}
        {review && !reviewing && <p role="alert">O lote mudou. Revise os destinos e materiais novamente.</p>}
        {!reviewing ? (
          <Button
            disabled={!plan.length}
            onClick={() => {
              setReview(fingerprint);
              setNotice("");
            }}
          >
            Revisar lote
          </Button>
        ) : (
          <>
            <div className="max-h-[30vh] overflow-auto" tabIndex={0} aria-label="Prévia do lote">
              {plan.map((item) => {
                const material = pieces.find((p) => p.creative === item.creative)!.material;
                return (
                  <div className="py-2" key={JSON.stringify([item.account, item.creative])}>
                    <p className="font-medium">
                      {item.title} · {item.account}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.offer} · {item.model} · {item.profile} / {item.business}
                    </p>
                    <p className="text-xs">
                      {material.files.length} arquivos · {material.urls.length} links
                    </p>
                  </div>
                );
              })}
            </div>
            <details>
              <summary className="cursor-pointer">Simular retorno da primeira combinação</summary>
              {["normal", "falha", "incerta"].map((value, index) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="retorno"
                    checked={scenario === value}
                    onChange={() => setScenario(value)}
                  />
                  {["Criado", "Falha antes da criação", "Resposta incerta"][index]}
                </label>
              ))}
            </details>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setReview("")}>
                Voltar
              </Button>
              <Button
                onClick={() => {
                  const created = new Date().toISOString();
                  let accepted = false;
                  save((m) => {
                    const current = planMeta(m, pieces, valid, model);
                    if (JSON.stringify(current) !== review) return m;
                    accepted = true;
                    const rows = current.flatMap((item, index) =>
                      index === 0 && scenario === "falha"
                        ? []
                        : [
                            {
                              ...item,
                              created,
                              author: demoUser.name,
                              id: crypto.randomUUID(),
                              active: false,
                              started: false,
                              uncertain: index === 0 && scenario === "incerta",
                            },
                          ],
                    );
                    const failures =
                      scenario === "falha"
                        ? [
                            { ...current[0], id: crypto.randomUUID(), created, author: demoUser.name },
                            ...(m.failures ?? []),
                          ]
                        : m.failures;
                    return { ...m, failures, publications: [...rows, ...m.publications] };
                  });
                  setReview("");
                  setScenario("normal");
                  if (!accepted) setNotice("O lote mudou. Confira a seleção.");
                  else if (scenario === "falha")
                    setNotice("Uma combinação falhou. Revise apenas a pendente.");
                  else done();
                }}
              >
                Simular publicação em pausa
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function MetaAds({
  tasks,
  className,
  simulated,
}: {
  simulated?: boolean;
  tasks?: DemoDrTask[];
  className?: string;
}) {
  const { state } = useDemo();
  const meta = state.metaAds ?? initialMeta;
  const [tab, setTab] = useState("profiles");
  return (
    <Sheet
      onOpenChange={(open) => {
        if (open) setTab(tasks ? "publish" : meta.publications.length ? "results" : "profiles");
      }}
    >
      <SheetTrigger
        render={tasks ? <button type="button" className={className} /> : <Button variant="ghost" size="sm" />}
      >
        {tasks ? (
          <>
            <Upload />
            Publicar
          </>
        ) : (
          <>
            <ChartNoAxesCombined />
            {simulated ? "Simulação" : "Meta Ads"}
          </>
        )}
      </SheetTrigger>
      <SheetContent
        className={
          tab === "results"
            ? "data-[side=right]:w-[920px] data-[side=right]:sm:max-w-[920px]"
            : "data-[side=right]:w-[580px] data-[side=right]:sm:max-w-[580px]"
        }
      >
        <SheetHeader className="px-6 pt-6 pb-0">
          <SheetTitle>Meta Ads</SheetTitle>
          <SheetDescription>
            Simulação local com dados fictícios. Nenhum anúncio será enviado e não haverá cobrança.
          </SheetDescription>
        </SheetHeader>
        <Tabs className="min-h-0 flex-1 gap-5 px-6" value={tab} onValueChange={(v) => setTab(String(v))}>
          <TabsList variant="selector" className="max-w-full overflow-x-auto">
            {tasks && <TabsTrigger value="publish">Publicar</TabsTrigger>}
            <TabsTrigger value="publications">Publicações</TabsTrigger>
            <TabsTrigger value="results">Performance</TabsTrigger>
            <TabsTrigger value="profiles">Perfis</TabsTrigger>
          </TabsList>
          <div className="min-h-0 flex-1 overflow-auto pb-6">
            {tasks && (
              <TabsContent value="publish">
                <Publish
                  key={JSON.stringify(destinations(meta))}
                  tasks={tasks}
                  meta={meta}
                  done={() => setTab("publications")}
                />
              </TabsContent>
            )}
            {["publications", "results"].map((value) => (
              <TabsContent key={value} value={value} keepMounted={value === "results"}>
                {!meta.publications.length && !(value === "publications" && meta.failures?.length) ? (
                  <p>Selecione criativos em Ads prontos e clique em Publicar.</p>
                ) : value === "results" ? (
                  <Results meta={meta} />
                ) : (
                  <Publications meta={meta} />
                )}
                {value === "results" && <DemoCheckout />}
              </TabsContent>
            ))}
            <TabsContent value="profiles">
              <MetaProfiles />
            </TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
