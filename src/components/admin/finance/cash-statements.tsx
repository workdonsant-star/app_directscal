import { useId, useRef, useState, type FormEvent } from "react";
import { FileUp, Search, SquarePen, Trash2 } from "lucide-react";

import { StatementMappingFields } from "@/components/admin/finance/cash-statement-mapping";
import { CashEmpty, CashError, CashField, CashPagination, CategoryOptions, countLabel, dateLabel, dayLabel, money, periodLabel, type SaveCash } from "@/components/admin/finance/cash-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { movementTotals, type CashFlow } from "@/lib/finance/cash-flow";
import { CASH_FILE_LIMIT, endOfMonth, normalizeText, UNCATEGORIZED, type CashData, type CashTransaction } from "@/lib/finance/model";
import { categoryRuleKey, removeStatement, reviewStatement } from "@/lib/finance/statement";
import {
  buildStatementDraft, inspectStatementCsv, readStatementText, suggestStatementMapping,
  type CsvSeparator, type StatementDraft, type StatementMapping, type StatementSource,
} from "@/lib/finance/statement-csv";

function periodInputLabel(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join("/") : value;
}

function readPeriodInput(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const digits = value.replace(/\D/g, "").slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)];
  return digits.length === 8 ? parts.reverse().join("-") : parts.filter(Boolean).join("/");
}

export function CashImport({ data, today, saving, save, onImported }: {
  data: CashData; today: string; saving: boolean; save: SaveCash; onImported: (month: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<StatementDraft | null>(null);
  const [uploaded, setUploaded] = useState<{ text: string; filename: string } | null>(null);
  const [source, setSource] = useState<StatementSource | null>(null);
  const [mapping, setMapping] = useState<StatementMapping | null>(null);
  const [separator, setSeparator] = useState<CsvSeparator>(",");
  const [adjusting, setAdjusting] = useState(false);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  let preview: ReturnType<typeof reviewStatement> | null = null;
  let previewError = "";

  if (draft) {
    try {
      preview = reviewStatement(data, draft, today);
    } catch (error) {
      previewError = (error as Error).message;
    }
  }

  function resetFile() {
    setUploaded(null);
    setSource(null);
    setMapping(null);
    setSeparator(",");
    setDraft(null);
    setError("");
    setAdjusting(false);
  }

  function toggle(value: boolean) {
    if (saving || reading) return;
    setOpen(value);
    if (!value) resetFile();
  }

  function prepare(file: { text: string; filename: string }, chosen?: CsvSeparator) {
    setDraft(null);
    setSource(null);
    setMapping(null);
    setError("");
    if (chosen) setSeparator(chosen);
    try {
      const nextSource = inspectStatementCsv(file.text, file.filename, chosen);
      const nextMapping = suggestStatementMapping(nextSource);
      setSource(nextSource);
      setSeparator(nextSource.separator);
      setMapping(nextMapping);
      setDraft(buildStatementDraft(nextSource, nextMapping));
    } catch (error) {
      setAdjusting(true);
      setError(error instanceof Error ? error.message : "Não foi possível ler o extrato.");
    }
  }

  async function read(file?: File) {
    resetFile();
    if (!file) return;
    if (!/\.(csv|tsv)$/i.test(file.name) || file.size > CASH_FILE_LIMIT) {
      setError("Escolha um arquivo CSV ou TSV de até 5 MB.");
      return;
    }
    setReading(true);
    try {
      const uploadedFile = { text: await readStatementText(file), filename: file.name };
      setUploaded(uploadedFile);
      prepare(uploadedFile);
    } catch {
      setError("Não foi possível abrir o arquivo.");
    } finally {
      setReading(false);
    }
  }

  function updatePreview() {
    if (!source || !mapping) return;
    setError("");
    try {
      setDraft(buildStatementDraft(source, mapping));
    } catch (error) {
      setDraft(null);
      setError(error instanceof Error ? error.message : "Não foi possível montar a prévia.");
    }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!draft || !preview || preview.sameStatement || saving) return;
    const saved = await save((current) => {
      const verified = reviewStatement(current, draft, today);
      if (verified.sameStatement) return current;
      return {
        ...current,
        transactions: [...current.transactions, ...verified.additions],
        statements: [{
          id: crypto.randomUUID(),
          filename: draft.filename,
          importedAt: new Date().toISOString(),
          period: draft.period,
          transactionIds: verified.transactionIds,
        }, ...current.statements],
      };
    }, "Extrato importado.", setError);
    if (saved) {
      onImported(draft.period.through.slice(0, 7));
      setOpen(false);
      resetFile();
    }
  }

  const totals = preview ? movementTotals(preview.additions) : null;
  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger render={<Button disabled={saving} />}>
        <FileUp data-icon="inline-start" aria-hidden /> Importar extrato
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar extrato bancário</DialogTitle>
          <DialogDescription>Selecione o CSV da conta em reais da DSC. O arquivo é processado no navegador.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={confirm}>
          <CashField id={`${id}-file`} label="Arquivo CSV">
            <input type="file" hidden ref={fileInput} id={`${id}-file`} accept=".csv,.tsv,text/csv,text/tab-separated-values"
              onChange={(event) => {
                const selected = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                void read(selected);
              }} />
            <Button type="button" variant="outline" className="w-fit" disabled={reading || saving}
              aria-describedby={`${id}-help`} onClick={() => fileInput.current?.click()}>Selecionar arquivo</Button>
          </CashField>
          <p id={`${id}-help`} className="text-xs leading-relaxed text-muted-foreground">
            O caixa sugere a leitura do arquivo. Confira a amostra e, se necessário, ajuste as colunas, as datas e o sentido dos valores.
          </p>
          {reading && <p role="status" className="text-sm text-muted-foreground">Lendo extrato…</p>}
          <CashError>{error}</CashError>
          {uploaded && (
            <div className="grid gap-3 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 break-all text-sm font-medium">{uploaded.filename}</p>
                <Button variant="outline" type="button" size="sm" aria-expanded={adjusting} disabled={saving}
                  onClick={() => setAdjusting(!adjusting)}>{adjusting ? "Recolher ajustes" : "Ajustar leitura"}</Button>
              </div>
              {adjusting && (
                <>
                  <StatementMappingFields separator={separator} source={source} mapping={mapping} disabled={saving}
                    onSeparator={(next) => prepare(uploaded, next)}
                    onMapping={(next) => { setMapping(next); setDraft(null); setError(""); }} />
                  {source && mapping && <Button variant="outline" type="button" className="w-fit" disabled={saving}
                    onClick={updatePreview}>Atualizar prévia</Button>}
                </>
              )}
            </div>
          )}
          {draft && (
            <>
              <div className="grid gap-2">
                <p className="text-sm text-muted-foreground">Confira o período coberto pelo arquivo, incluindo dias sem movimentação.</p>
                <div className="grid grid-cols-2 gap-3">
                  <CashField id={`${id}-from`} label="Início do extrato">
                    <Input id={`${id}-from`} inputMode="numeric" required placeholder="DD/MM/AAAA" value={periodInputLabel(draft.period.from)} disabled={saving}
                      onChange={(event) => setDraft({ ...draft, period: { ...draft.period, from: readPeriodInput(event.target.value) } })} />
                  </CashField>
                  <CashField id={`${id}-through`} label="Fim do extrato">
                    <Input id={`${id}-through`} inputMode="numeric" required placeholder="DD/MM/AAAA" value={periodInputLabel(draft.period.through)} disabled={saving}
                      onChange={(event) => setDraft({ ...draft, period: { ...draft.period, through: readPeriodInput(event.target.value) } })} />
                  </CashField>
                </div>
              </div>
              <div className="grid gap-2">
                <p className="text-sm font-medium">Amostra interpretada</p>
                <Table variant="operational">
                  <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Descrição</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
                  <TableBody>{draft.rows.slice(0, 3).map((row, index) => (
                    <TableRow key={index}>
                      <TableCell className="tabular-nums">{dateLabel(row.date)}</TableCell>
                      <TableCell className="max-w-56 whitespace-normal break-words">{row.description}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(row.amount, true)}</TableCell>
                    </TableRow>
                  ))}</TableBody>
                </Table>
              </div>
              {preview && totals && (
                <div className="grid gap-2 rounded-lg border bg-muted/40 p-3 text-sm tabular-nums">
                  <p>{countLabel(preview.additions.length, "nova movimentação", "novas movimentações")} · {countLabel(draft.rows.length - preview.additions.length, "duplicada", "duplicadas")}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                    <span>Entradas {money(totals.incoming)}</span><span>Saídas {money(totals.outgoing)}</span>
                  </div>
                  {preview.sameStatement && <p role="status">Este extrato já foi importado.</p>}
                  {!preview.sameStatement && preview.additions.length === 0 && <p>Somente a cobertura do período será atualizada.</p>}
                </div>
              )}
            </>
          )}
          <CashError>{previewError}</CashError>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" disabled={reading || saving} />}>Cancelar</DialogClose>
            <Button type="submit" disabled={!preview || preview.sameStatement || reading || saving}>{saving ? "Importando…" : "Confirmar importação"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoryEditor({ transaction, data, save, saving, onClose }: {
  transaction: CashTransaction; data: CashData; save: SaveCash; saving: boolean; onClose: () => void;
}) {
  const id = useId();
  const [category, setCategory] = useState(transaction.category);
  const [learn, setLearn] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next = category.trim();
    if (!next) return;
    setError("");
    if (await save((current) => {
      if (!current.transactions.some((item) => item.id === transaction.id)) throw new Error("O lançamento foi removido.");
      const key = categoryRuleKey(transaction);
      return {
        ...current,
        transactions: current.transactions.map((item) => item.id === transaction.id ? { ...item, category: next } : item),
        rules: learn ? [...current.rules.filter((rule) => rule.key !== key), { key, category: next }] : current.rules,
      };
    }, "Categoria atualizada.", setError)) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Editar categoria</DialogTitle><DialogDescription className="break-words">{transaction.description}</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <CashField id={`${id}-category`} label="Categoria">
            <Input id={`${id}-category`} list={`${id}-categories`} required maxLength={60} value={category}
              onChange={(event) => setCategory(event.target.value)} />
            <CategoryOptions id={`${id}-categories`} data={data} />
          </CashField>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 accent-primary" checked={learn} onChange={(event) => setLearn(event.target.checked)} />
            Usar esta categoria em novas importações com a mesma descrição e direção
          </label>
          <CashError>{error}</CashError>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" disabled={saving} />}>Cancelar</DialogClose>
            <Button type="submit" disabled={saving || !category.trim()}>Salvar categoria</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const PAGE_SIZE = 15;

export function CashStatements({ data, flow, month, saving, save }: {
  data: CashData; flow: CashFlow; month: string; saving: boolean; save: SaveCash;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const [importPage, setImportPage] = useState(0);
  const [editing, setEditing] = useState<CashTransaction | null>(null);
  const [removalError, setRemovalError] = useState("");
  const [removing, setRemoving] = useState<CashData["statements"][number] | null>(null);
  const search = normalizeText(query);
  const filterLabels: Record<string, string> = { all: "Todos os lançamentos", incoming: "Entradas", outgoing: "Saídas", uncategorized: "Sem categoria" };
  const rows = flow.realized(`${month}-01`, endOfMonth(month)).reverse().filter((item) =>
    (filter === "all" || (filter === "incoming" && item.amount > 0) || (filter === "outgoing" && item.amount < 0) ||
      (filter === "uncategorized" && item.category === UNCATEGORIZED))
    && (!search || normalizeText(`${item.description} ${item.category}`).includes(search)));
  const safePage = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1));
  const safeImportPage = Math.min(importPage, Math.max(0, Math.ceil(data.statements.length / PAGE_SIZE) - 1));

  return (
    <div className="grid gap-8">
      <section className="grid gap-3" aria-labelledby="cash-transactions">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="cash-transactions" className="font-heading text-ui-title">Movimentações importadas</h2>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute top-2 left-2 size-4 text-muted-foreground" aria-hidden />
              <Input type="search" className="w-52 pl-8" aria-label="Buscar movimentações" placeholder="Buscar movimentações"
                value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} />
            </div>
            <Select value={filter} onValueChange={(value) => { setFilter(value ?? "all"); setPage(0); }}>
              <SelectTrigger aria-label="Filtrar movimentações"><SelectValue>{filterLabels[filter]}</SelectValue></SelectTrigger>
              <SelectContent align="end">{Object.entries(filterLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        {rows.length > 0 ? (
          <>
            <Table variant="operational" className="min-w-[520px]">
              <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Descrição</TableHead><TableHead>Categoria</TableHead>
                <TableHead className="text-right">Valor</TableHead><TableHead className="w-12"><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
              <TableBody>
                {rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE).map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="tabular-nums">{dayLabel(item.date)}</TableCell>
                    <TableCell className="max-w-lg whitespace-normal break-words">{item.description}</TableCell>
                    <TableCell className="text-muted-foreground">{item.category}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(item.amount, true)}</TableCell>
                    <TableCell><Button type="button" variant="ghost" size="icon-sm" aria-label={`Editar categoria de ${item.description}`} onClick={() => setEditing(item)}><SquarePen aria-hidden /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <CashPagination page={safePage} count={rows.length} size={PAGE_SIZE} onChange={setPage} />
          </>
        ) : <CashEmpty title="Nenhuma movimentação encontrada">Confira o mês selecionado ou ajuste a busca e o filtro.</CashEmpty>}
      </section>
      <section className="grid gap-3" aria-labelledby="cash-imports">
        <h2 id="cash-imports" className="font-heading text-ui-title">Histórico de importações</h2>
        {data.statements.length > 0 ? (
          <>
            <Table variant="operational" className="min-w-[510px]">
              <TableHeader><TableRow><TableHead>Arquivo</TableHead><TableHead>Período</TableHead><TableHead className="text-right">Movimentações</TableHead>
                <TableHead className="w-12"><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
              <TableBody>
                {data.statements.slice(safeImportPage * PAGE_SIZE, (safeImportPage + 1) * PAGE_SIZE).map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="max-w-md whitespace-normal break-all">{item.filename}</TableCell>
                    <TableCell className="tabular-nums">{periodLabel(item.period)}</TableCell>
                    <TableCell className="text-right tabular-nums">{item.transactionIds.length}</TableCell>
                    <TableCell><Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover ${item.filename}`} onClick={() => { setRemovalError(""); setRemoving(item); }}><Trash2 aria-hidden /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <CashPagination page={safeImportPage} count={data.statements.length} size={PAGE_SIZE} onChange={setImportPage} />
          </>
        ) : <CashEmpty title="Nenhum extrato importado" />}
      </section>
      {editing && <CategoryEditor key={editing.id} transaction={editing} data={data} saving={saving} save={save} onClose={() => setEditing(null)} />}
      <Dialog open={Boolean(removing)} onOpenChange={(open) => { if (!open && !saving) setRemoving(null); }}>
        {removing && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Remover extrato</DialogTitle>
              <DialogDescription className="break-words">Remover {removing.filename} e suas movimentações exclusivas? Movimentações presentes em outros extratos ficam no caixa.</DialogDescription>
            </DialogHeader>
            <CashError>{removalError}</CashError>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" disabled={saving} />}>Cancelar</DialogClose>
              <Button type="button" variant="destructive" disabled={saving} onClick={async () => {
                if (await save((current) => removeStatement(current, removing.id), "Extrato removido.", setRemovalError)) setRemoving(null);
              }}>Remover extrato</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
