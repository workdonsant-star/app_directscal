"use client";

import { useEffect, useState } from "react";
import { Plus, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { localMetaResult, metaCreated, metaDestinations, type LocalMetaResult } from "@/lib/contracts/meta-ads";

const endpoint = "/configuracoes/meta-local";
const settings = "/demo/configuracoes?secao=meta";
const board = "/demo/operacoes/esteiras/ads-prontos";
const messages = new Map([
  [401, "Entre como dono da empresa no Symbach."],
  [403, "Conta indisponível. Atualize as contas."],
  [409, "Conecte uma conta da Meta."],
  [502, "Falha na consulta à Meta. Atualize ou reconecte."],
]);

export function useLocalMeta(origin?: string | { authenticated: true }, accountsOnly = false) {
  const [request, setRequest] = useState<{ id?: string }>({});
  const [data, setData] = useState<LocalMetaResult>();
  const [error, setError] = useState<number>();
  const [loading, setLoading] = useState(!!origin);

  function refresh(id?: string) {
    setRequest({ id });
    setLoading(true);
    setError(undefined);
    setData(undefined);
  }

  useEffect(() => {
    if (!origin) return;
    const controller = new AbortController();
    async function load() {
      try {
        if (typeof origin==="string" && location.origin !== origin) throw 421;
        const query = accountsOnly ? "?lista=contas" : request.id ? "?conta=" + request.id : "";
        const response = await fetch((typeof origin==="object" ? "/configuracoes/meta-ads" : endpoint) + query, {
          cache: "no-store", signal: controller.signal, redirect: "error",
        });
        if (!response.ok) throw response.status;
        const result = localMetaResult.parse(await response.json());
        if (!controller.signal.aborted) setData(result);
      } catch (reason) {
        if (!controller.signal.aborted) setError(typeof reason === "number" ? reason : 502);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [origin, request, accountsOnly]);

  const account = data?.accounts.find(a => a.account_id === data.selected);
  return { data, account, loading, error, refresh };
}

type LocalMeta = ReturnType<typeof useLocalMeta>;

export function LocalMetaControls({ meta, origin }: { meta: LocalMeta; origin?: string }) {
  const { data, error, loading, refresh } = meta;
  if (origin && error === 421) return <a className="text-sm underline" href={origin + board}>Abrir no endereço da conexão</a>;
  if (loading) return <span role="status" className="px-2 text-sm text-muted-foreground">Consultando a Meta…</span>;
  const choices = data?.accounts.map(a => ({ value: a.account_id, label: a.name + " · " + a.account_id })) ?? [];
  return <>
    {choices.length ? <Select items={choices} value={data?.selected ?? null} onValueChange={id => { if (id) refresh(id); }}>
      <SelectTrigger aria-label="Conta de anúncios" className="h-8 max-w-64"><SelectValue placeholder="Escolha a conta de anúncios" /></SelectTrigger>
      <SelectContent>{choices.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
    </Select> : !origin ? (error && error!==409 ? <span role="alert" className="text-xs">{messages.get(error)??"Meta indisponível"}</span> : null) : <a className="px-2 text-sm font-medium" href={settings}>
      {error && error !== 409 && error !== 401 ? messages.get(error) ?? "Gerenciar conexão" : "Conectar conta da Meta"}
    </a>}
    {origin && choices.length > 0 && <a href={settings} title="Conectar outra conta" aria-label="Conectar outra conta"
      className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-4" /></a>}
    {(origin || choices.length>0 || (error && error!==409)) && <Button variant="ghost" size="icon-sm" aria-label="Atualizar anúncios da Meta" onClick={() => refresh(data?.selected ?? undefined)}>
      <RefreshCw />
    </Button>}
  </>;
}

export function LocalMetaSettings({ origin, result }: { origin: string; result?: string }) {
  const { data, error, loading, refresh } = useLocalMeta(origin, true);
  if (error === 421) return <a className="underline" href={origin + settings}>Abrir no endereço da conexão</a>;
  return <section className="space-y-4 text-sm">
    <h2 className="font-medium">Contas reais da Meta</h2>
    {result && <p role="status">{result === "conectado" ? "Conexão concluída." : result === "desconectado" ? "Conexão adicional removida." :
      result === "vazia" ? "Nenhuma conta autorizada pelo perfil." : "A autorização não foi concluída. A conexão anterior foi mantida."}</p>}
    {loading && <p role="status">Consultando contas…</p>}
    {error && <p role="status">{messages.get(error) ?? "Conexão indisponível."}</p>}
    {data?.accounts.map(a => <p key={a.account_id} className="tabular-nums">{a.name} · {a.account_id}</p>)}
    <div className="flex flex-wrap items-center gap-3">
      {error === 401 ? <a href="/configuracoes?secao=meta" target="_blank" rel="noopener noreferrer" className="underline">Entrar no Symbach</a> :
        !loading && <form action="/api/integrations/meta" method="post" className="flex gap-2">
          <Button type="submit" name="action" value="connect-local">{data?.additional ? "Trocar conexão adicional" : data?.accounts.length ? "Conectar outra conta" : "Conectar com a Meta"}</Button>
          {data?.additional && <Button variant="outline" type="submit" name="action" value="disconnect-local">Desconectar adicional</Button>}
        </form>}
      <Button variant="ghost" disabled={loading} onClick={() => refresh()}><RefreshCw />Atualizar</Button>
      <a href={board} className="underline">Abrir Ads prontos</a>
    </div>
    <p className="text-muted-foreground">A conexão adicional dura até uma hora neste navegador e preserva a conta principal. Autorize a gestão de anúncios para criar testes pausados.</p>
  </section>;
}

export function LocalMetaPublish({ meta, title, className }: { meta: LocalMeta; title: string; className: string }) {
  const { account } = meta;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("image");
  const [sets, setSets] = useState<{ value: string; label: string }[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const id = account?.account_id;
  useEffect(() => {
    if (!open || !id) return;
    const controller = new AbortController();
    async function destinations() {
      try {
        const response = await fetch(endpoint + "?lista=destinos&conta=" + id, { signal: controller.signal, cache: "no-store", redirect: "error" });
        if (!response.ok) throw response.status;
        const result = metaDestinations.parse(await response.json());
        if (!controller.signal.aborted) setSets(result.sets.map(s => ({ value: s.id, label: [s.campaign?.name, s.name, s.id].filter(Boolean).join(" · ") })));
      } catch {
        if (!controller.signal.aborted) setError("Não foi possível carregar os conjuntos. Confira o acesso à conta e reconecte a Meta.");
      }
    }
    void destinations();
    return () => controller.abort();
  }, [open, id]);

  async function submit(form: FormData) {
    if (!id || busy || created || uncertain) return;
    form.set("conta", id);
    form.set("mode", mode);
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", body: form, redirect: "error" });
      if (response.status === 422) {
        const { stage } = await response.json();
        setError(stage === "adimages" ? "A Meta recusou a imagem. Confira o arquivo e a permissão de gestão." :
          stage === "adcreatives" ? "Imagem enviada. A Meta recusou o criativo. Confira página, texto e destino." :
          "A Meta recusou o anúncio. Confira as permissões e a compatibilidade do criativo com o conjunto. Arquivos já enviados podem permanecer na conta.");
      } else if (response.status === 400) setError("Confira os campos e o formato da imagem.");
      else if (response.status === 413) setError("Escolha uma imagem de até 5 MB.");
      else if ([401, 403, 409].includes(response.status)) setError("Confira a conexão, a conta e o conjunto de anúncios.");
      else if (response.status === 201) setCreated(metaCreated.parse(await response.json()).id);
      else throw response.status;
    } catch {
      setUncertain(true);
      setError("Resultado incerto. Confira o Gerenciador de Anúncios antes de repetir o envio.");
    } finally {
      setBusy(false);
    }
  }

  return <Sheet open={open} onOpenChange={next => {
    if (busy) return;
    setOpen(next);
    if (!next && (created || uncertain)) meta.refresh(id);
    if (next) { setError(""); setSets(undefined); }
  }}>
    <SheetTrigger render={<button type="button" className={className} />}><Upload />Subir anúncio</SheetTrigger>
    <SheetContent className="overflow-y-auto p-6 sm:max-w-lg">
      <SheetHeader className="p-0">
        <SheetTitle>Teste de anúncio</SheetTitle>
        <SheetDescription>{account ? account.name + " · " + id : "Escolha a conta de anúncios na tabela ou conecte uma conta real."}</SheetDescription>
      </SheetHeader>
      {!account ? <a href={settings} className="text-sm underline">Gerenciar contas da Meta</a> :
        created ? <p role="status">Anúncio pausado criado na Meta. ID {created}</p> :
        <form onSubmit={event => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }} className="space-y-4 text-sm">
          <label className="grid gap-1.5">Nome do anúncio<Input required name="name" defaultValue={title} maxLength={255} /></label>
          <label className="grid gap-1.5">Campanha e conjunto
            <Select name="adset" required items={sets ?? []}>
              <SelectTrigger className="w-full min-w-0" aria-label="Conjunto de anúncios"><SelectValue placeholder={sets ? sets.length ? "Escolha o conjunto" : "Nenhum conjunto disponível" : error ? "Indisponível" : "Carregando…"} /></SelectTrigger>
              <SelectContent>{sets?.map(set => <SelectItem key={set.value} value={set.value}>{set.label}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <fieldset className="space-y-2">
            <legend className="font-medium">Criativo</legend>
            <label className="flex gap-2"><input type="radio" checked={mode === "image"} onChange={() => setMode("image")} />Enviar imagem</label>
            <label className="flex gap-2"><input type="radio" checked={mode === "creative"} onChange={() => setMode("creative")} />Usar criativo existente na Meta</label>
          </fieldset>
          {mode === "image" ? <>
            <label className="grid gap-1.5">Imagem JPG ou PNG de até 5 MB<Input required name="image" type="file" accept="image/jpeg,image/png" /></label>
            <label className="grid gap-1.5">ID da página do Facebook<Input required name="page" pattern="[0-9]+" /></label>
            <label className="grid gap-1.5">Texto do anúncio<textarea required name="message" maxLength={2000} className="rounded-md border p-2" /></label>
            <label className="grid gap-1.5">URL de destino<Input required type="url" name="link" placeholder="https://" pattern="https://.+" /></label>
          </> : <label className="grid gap-1.5">ID do criativo da Meta<Input required name="creative" pattern="[0-9]+" /></label>}
          <p className="text-muted-foreground">O envio cria um anúncio real pausado. A campanha, o orçamento e o conjunto permanecem como estão.</p>
          <Button disabled={busy || uncertain || !sets?.length} type="submit">{busy ? "Enviando…" : "Criar anúncio pausado"}</Button>
        </form>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </SheetContent>
  </Sheet>;
}
