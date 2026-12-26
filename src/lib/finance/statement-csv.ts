import { cashDate, cashTransaction, normalizeText, parseCents, UNCATEGORIZED, type CashPeriod, type CashTransaction } from "@/lib/finance/model";

export type StatementRow = Omit<CashTransaction, "category">;

export type StatementDraft = {
  filename: string;
  period: CashPeriod;
  rows: StatementRow[];
};

export const SEPARATORS = [",", ";", "\t", "|"] as const;
export type CsvSeparator = typeof SEPARATORS[number];

type CsvRecord = { line: number; fields: string[] };

export type StatementSource = { filename: string; separator: CsvSeparator; records: CsvRecord[] };

const MAX_ROWS = 20_000;
const MAX_COLUMNS = 100;

function csvRecords(text: string, separator: CsvSeparator, sampleLimit?: number) {
  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let value = "";
  let quoted = false;
  let closedQuote = false;
  let line = 1;
  let recordLine = 1;

  for (let index = 0; index <= text.length; index++) {
    const character = text[index] ?? "\n";
    if (quoted && character === '"') {
      if (text[index + 1] === '"') {
        value += '"';
        index++;
      } else {
        quoted = false;
        closedQuote = true;
      }
    } else if (quoted) {
      value += character;
      if (character === "\n" || (character === "\r" && text[index + 1] !== "\n")) line++;
    } else if (character === separator || character === "\n" || character === "\r") {
      fields.push(value.trim());
      if (fields.length > MAX_COLUMNS) throw new Error("O extrato excede 100 colunas.");
      value = "";
      closedQuote = false;
      if (character === separator) continue;
      if (fields.some(Boolean)) records.push({ line: recordLine, fields });
      if (sampleLimit && records.length >= sampleLimit) return records;
      if (records.length > MAX_ROWS + 100) throw new Error("O extrato excede 20 mil movimentações.");
      fields = [];
      if (character === "\r" && text[index + 1] === "\n") index++;
      recordLine = ++line;
    } else if (character === '"' && !value.trim() && !closedQuote) {
      value = "";
      quoted = true;
    } else if (closedQuote ? character.trim() !== "" : character === '"') {
      throw new Error(`O CSV contém aspas em posição inválida na linha ${line}.`);
    } else if (!closedQuote) {
      value += character;
    }
  }

  if (quoted) throw new Error(`O CSV contém um campo entre aspas sem fechamento na linha ${recordLine}.`);
  return records;
}

const aliases = {
  date: ["data", "dia", "data lancamento", "data de lancamento", "data movimento", "data do movimento", "data da movimentacao",
    "data transacao", "data da transacao", "data contabil", "data efetivacao", "data pagamento",
    "dt lancamento", "dt movimento", "date", "transaction date", "posting date", "posted date", "booking date", "date posted"],
  amount: ["valor", "valor r", "valor brl", "valor lancamento", "valor do lancamento", "valor transacao",
    "valor da transacao", "valor movimentacao", "valor liquido", "montante", "quantia", "vlr", "value", "amount", "amount brl", "transaction amount", "net amount", "total"],
  description: ["descricao", "historico", "descricao da transacao", "descricao do lancamento", "descricao da movimentacao",
    "detalhe", "detalhes", "memorando", "narrativa", "nome", "beneficiario", "favorecido", "contraparte", "lancamento",
    "description", "transaction description", "details", "memo", "payee", "merchant", "name", "title"],
  identifier: ["identificador", "id", "id transacao", "id da transacao", "id lancamento", "transaction id",
    "transaction identifier", "fitid", "nsu", "codigo transacao", "codigo da transacao", "id da movimentacao", "end to end"],
  incoming: ["credito", "creditos", "valor credito", "valor de credito", "valor creditado", "entrada", "entradas",
    "credit", "credits", "credit amount", "deposit", "deposits", "money in", "received"],
  outgoing: ["debito", "debitos", "valor debito", "valor de debito", "valor debitado", "saida", "saidas",
    "debit", "debits", "debit amount", "withdrawal", "withdrawals", "money out", "paid out"],
  direction: ["c d", "d c", "debito credito", "debit credit", "natureza", "tipo", "tipo de movimento", "tipo movimentacao",
    "tipo transacao", "tipo de transacao", "tipo lancamento", "tipo de lancamento", "operacao",
    "type", "transaction type", "direction", "credit debit", "debit or credit", "dr cr"],
  currency: ["moeda", "currency", "cod moeda", "iso currency"],
} satisfies Record<string, string[]>;

export type StatementColumn = keyof typeof aliases;

const columnNames = Object.keys(aliases) as StatementColumn[];
const headerName = (value: string) => normalizeText(value).replace(/[^a-z0-9]+/g, " ").trim();
const centHeader = / (?:(?:em |in )?(?:centavos|cents))$/;
const monetaryHeader = (value: string) => value.replace(/ (?:r|brl|reais)$/, "").replace(centHeader, "");

function mapHeaders(fields: string[]) {
  const normalized = fields.map(headerName);
  return Object.fromEntries(columnNames.map((key) => {
    const matches = normalized.flatMap((name, index) =>
      aliases[key].includes(name) || (["incoming", "outgoing", "amount"].includes(key) && aliases[key].includes(monetaryHeader(name))) ? [index] : []);
    return [key, matches.length === 1 ? matches[0] : -1];
  })) as Record<StatementColumn, number>;
}

function scoreSeparator(text: string, separator: CsvSeparator) {
  const records = csvRecords(text, separator, 40);
  const widths = new Map<number, number>();
  let headerScore = 0;
  let datedRecords = 0;
  for (const { fields } of records) {
    if (fields.length < 2) continue;
    widths.set(fields.length, (widths.get(fields.length) ?? 0) + 1);
    if (fields.some((value) => dateCandidates(value).some((date) => cashDate.safeParse(date).success))) datedRecords++;
    const mapped = mapHeaders(fields);
    if (mapped.date >= 0 && [mapped.amount, mapped.incoming, mapped.outgoing].some((index) => index >= 0)) {
      headerScore = Math.max(headerScore, columnNames.filter((key) => mapped[key] >= 0).length);
    }
  }
  return headerScore * 1000 + datedRecords * 3 + Math.max(0, ...widths.values());
}

export function inspectStatementCsv(text: string, filename: string, chosenSeparator?: CsvSeparator): StatementSource {
  const clean = text.replace(/^\uFEFF/, "");
  const directive = /^sep=([,;\t|])(?:\r\n|\n|\r)/i.exec(clean);
  const separatorFromFile = directive?.[1] as CsvSeparator | undefined;
  const content = directive ? clean.slice(directive[0].length) : clean;
  let separator = chosenSeparator ?? separatorFromFile;
  if (!separator) {
    let highest = 0;
    let failure: unknown;
    for (const option of SEPARATORS) {
      try {
        const score = scoreSeparator(content, option);
        if (score > highest) {
          highest = score;
          separator = option;
        }
      } catch (error) {
        failure ??= error;
      }
    }
    if (!separator && failure) throw failure;
  }
  const records = csvRecords(content, separator ?? ",");
  if (!records.length) throw new Error("O arquivo está vazio.");
  if (directive) for (const record of records) record.line++;

  return { filename: filename.trim().slice(0, 255), separator: separator ?? ",", records };
}

export type DateOrder = "auto" | "dmy" | "mdy";
export type DecimalSeparator = "auto" | "comma" | "dot" | "cents";
export type AmountMode = "auto" | "signed" | "reversed" | "typed" | "split" | "incoming" | "outgoing";

export type StatementMapping = {
  first: number;
  last: number;
  hasHeader: boolean;
  columns: Record<StatementColumn, number>;
  dateOrder: DateOrder;
  decimal: DecimalSeparator;
  amountMode: AmountMode;
};

export function statementColumns(source: StatementSource, { first, hasHeader }: StatementMapping) {
  const fields = source.records[first]?.fields ?? [];
  const header = (hasHeader ? source.records[first - 1]?.fields : undefined) ?? [];
  return Array.from({ length: Math.max(fields.length, header.length) }, (_, index) => ({
    label: header[index] || `Coluna ${index + 1}`, example: fields[index] ?? "",
  }));
}

function dateCandidates(value: string): [string, string] {
  const cleaned = value.replace(/(?:T|\s)\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i, "").trim();
  const yearFirst = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(cleaned) ?? /^(\d{4})(\d{2})(\d{2})$/.exec(cleaned);
  const local = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(cleaned);
  const iso = (year: string, month: string, day: string) => `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  if (yearFirst) {
    const date = iso(yearFirst[1], yearFirst[2], yearFirst[3]);
    return [date, date];
  }
  if (local) {
    const year = local[3].length === 4 ? local[3] : String(Number(local[3]) + (Number(local[3]) >= 70 ? 1900 : 2000));
    return [iso(year, local[2], local[1]), iso(year, local[1], local[2])];
  }
  return ["", ""];
}

export function suggestStatementMapping(source: StatementSource, first?: number, hasHeader?: boolean): StatementMapping {
  const { records } = source;
  const recognizedHeader = records.slice(0, 40).findIndex(({ fields }) => {
    const mapped = mapHeaders(fields);
    return mapped.date >= 0 && [mapped.amount, mapped.incoming, mapped.outgoing].some((index) => index >= 0);
  });
  const firstData = records.slice(0, 40).findIndex(({ fields }) =>
    fields.some((value, index) => dateCandidates(value).some((date) => cashDate.safeParse(date).success)
      && fields.some((amount, amountIndex) => amountIndex !== index && amountValue(amount, "auto").amount !== null)));
  const headerBeforeData = recognizedHeader >= 0 && (firstData < 0 || recognizedHeader < firstData);
  let startsAt = first ?? (headerBeforeData ? recognizedHeader + 1 : Math.max(0, firstData));
  if (first === undefined && !headerBeforeData) {
    const possibleMovement = records.slice(0, startsAt).findIndex(({ fields }) => fields.length > 1
      && (fields.some((value) => dateCandidates(value)[0] !== "")
        || (fields.length === records[startsAt].fields.length && fields.some((value) => amountValue(value, "auto").amount !== null))));
    if (possibleMovement >= 0) startsAt = possibleMovement;
  }
  const dataWidth = records[startsAt]?.fields.length ?? 0;
  const header = records[startsAt - 1]?.fields;
  const usesHeader = startsAt > 0 && (hasHeader ?? Boolean(recognizedHeader === startsAt - 1 || header?.length === dataWidth));
  const columns = mapHeaders(usesHeader ? header ?? [] : []);
  let last = records.length - 1;
  while (last >= startsAt) {
    const { fields } = records[last];
    const labeledTotal = /^(?:total|totais|total geral|total do periodo|saldo final|saldo de fechamento|closing balance|ending balance|grand total)$/
      .test(headerName(fields.find(Boolean) ?? ""));
    if (!labeledTotal || fields.some((value) => dateCandidates(value).some((date) => cashDate.safeParse(date).success))) break;
    last--;
  }
  const sample = records.slice(startsAt, Math.min(startsAt + 30, last + 1));
  const indices = Array.from({ length: dataWidth }, (_, index) => index);
  if (columns.date < 0) {
    const dates = indices.filter((index) => sample.length && sample.every(({ fields }) =>
      dateCandidates(fields[index] ?? "").some((date) => cashDate.safeParse(date).success)));
    if (dates.length === 1) columns.date = dates[0];
  }
  const available = () => indices.filter((index) => !Object.values(columns).includes(index)
    && !/\b(?:saldo|balance)\b/.test(headerName(usesHeader ? header?.[index] ?? "" : "")));
  if (columns.amount < 0 && columns.incoming < 0 && columns.outgoing < 0) {
    const amounts = available().filter((index) => sample.length && sample.every(({ fields }) =>
      amountValue(fields[index] ?? "", "auto").amount !== null));
    if (amounts.length === 1) columns.amount = amounts[0];
  }
  if (columns.description < 0) {
    const descriptions = available().filter((index) =>
      sample.some(({ fields }) => fields[index] && amountValue(fields[index], "auto").amount === null
        && !dateCandidates(fields[index]).some((date) => cashDate.safeParse(date).success)));
    if (descriptions.length === 1) columns.description = descriptions[0];
  }
  return { first: startsAt, last, hasHeader: usesHeader, columns, dateOrder: "auto", decimal: "auto", amountMode: "auto" };
}

function chooseDates(records: CsvRecord[], source: StatementSource, mapping: StatementMapping) {
  const candidates = records.map(({ fields }) => dateCandidates(fields[mapping.columns.date] ?? ""));
  let order = mapping.dateOrder;
  if (order === "auto") {
    const firstInvalid = candidates.findIndex((pair) => pair.every((date) => !cashDate.safeParse(date).success));
    if (firstInvalid >= 0) throw new Error(`Registro ${records[firstInvalid].line} inválido. Confira a data ou o intervalo de registros.`);
    const dayFirst = candidates.every(([date]) => cashDate.safeParse(date).success);
    const monthFirst = candidates.every(([, date]) => cashDate.safeParse(date).success);
    const heading = mapping.hasHeader ? source.records[mapping.first - 1]?.fields[mapping.columns.date] ?? "" : "";
    if (dayFirst && (!monthFirst || /^(?:data|dia|dt)\b/.test(headerName(heading)) || candidates.every(([a, b]) => a === b))) order = "dmy";
    else if (monthFirst && !dayFirst) order = "mdy";
    else throw new Error("Confira a ordem das datas. Em Ajustar leitura, escolha dia/mês/ano ou mês/dia/ano.");
  }
  return candidates.map((pair) => pair[order === "dmy" ? 0 : 1]);
}

function movementSign(text: string) {
  const value = headerName(text);
  if (/^(?:c|cr|crdt|creditos?|credit|entrada|in|deposito|deposit|recebido|pix recebido)$/.test(value)) return 1;
  if (/^(?:d|dr|dbit|debitos?|debit|saida|out|saque|withdrawal|enviado|pix enviado)$/.test(value)) return -1;
  return null;
}

function amountValue(raw: string, decimal: DecimalSeparator) {
  let value = raw.replace(/\u2212/g, "-").trim();
  const tag = /(CR|DR|C|D)$/i.exec(value);
  if (tag) value = value.slice(0, tag.index).trim();
  let signed = /^[+-]/.test(value) || /[+-]$/.test(value) || /^\(.*\)$/.test(value);
  const tagSign = tag ? movementSign(tag[1]) : null;
  let sign: number | null = null;
  if (value.startsWith("(") && value.endsWith(")")) {
    sign = -1;
    value = value.slice(1, -1).trim();
  }
  value = value.replace(/^(?:R\$|BRL)\s*/i, "").replace(/\s*(?:R\$|BRL)$/i, "");
  signed ||= /^[+-]/.test(value);
  if (/^[+-]/.test(value)) {
    sign = value.startsWith("-") ? -1 : 1;
    value = value.slice(1).trim();
  } else if (/[+-]$/.test(value)) {
    sign = value.endsWith("-") ? -1 : 1;
    value = value.slice(0, -1).trim();
  }
  value = value.replace(/^(?:R\$|BRL)\s*/i, "");
  if (tagSign !== null && sign !== null && tagSign !== sign) return { amount: null, signed: true };
  if (/^\d{1,3}(?:[ \u00a0\u202f]\d{3})+([.,]\d{1,2})?$/.test(value)) value = value.replace(/[ \u00a0\u202f]/g, "");
  if (decimal === "cents") {
    return { amount: /^\d+$/.test(value) ? Number(value) * (sign ?? tagSign ?? 1) : null, signed: signed || tagSign !== null };
  }
  const read = (dot: boolean) => {
    const format = dot ? /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/
      : /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/;
    if (!format.test(value)) return null;
    const normalized = dot ? value.replaceAll(",", "") : value.replaceAll(".", "").replace(",", ".");
    return parseCents(normalized);
  };
  const comma = decimal === "dot" ? null : read(false);
  const dot = decimal === "comma" ? null : read(true);
  const amount = comma ?? dot;
  return { amount: amount === null ? null : amount * (sign ?? tagSign ?? 1), signed: signed || tagSign !== null };
}

export function buildStatementDraft(source: StatementSource, mapping: StatementMapping): StatementDraft {
  const { columns, first, last, decimal } = mapping;
  if (first === source.records.length || last < 0) throw new Error("O arquivo está sem movimentações.");
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 0 || last >= source.records.length || first > last) {
    throw new Error("Confira o primeiro e o último registro em Ajustar leitura.");
  }
  const records = source.records.slice(first, last + 1);
  if (records.length > MAX_ROWS) throw new Error("O extrato excede 20 mil movimentações.");
  const width = (mapping.hasHeader ? source.records[first - 1]?.fields.length : undefined) ?? records[0].fields.length;
  const uneven = records.find(({ fields }) => fields.length !== width);
  if (uneven) throw new Error(`Registro ${uneven.line} tem uma quantidade diferente de colunas. Confira o separador, as aspas e o intervalo de registros.`);
  if (columns.date < 0) throw new Error("Em Ajustar leitura, escolha a coluna de data.");

  let mode = mapping.amountMode;
  if (mode === "auto") {
    const split = columns.incoming >= 0 || columns.outgoing >= 0;
    if (split && columns.amount >= 0) throw new Error("O arquivo tem valor e colunas de entrada ou saída. Escolha como contabilizar em Ajustar leitura.");
    if (split) mode = "split";
    else if (columns.direction >= 0 && records.some(({ fields }) => movementSign(fields[columns.direction] ?? "") !== null)) mode = "typed";
  }
  if (mode === "split" ? columns.incoming < 0 && columns.outgoing < 0 : columns.amount < 0) {
    throw new Error("Em Ajustar leitura, escolha as colunas de valor.");
  }
  if (mode === "typed" && columns.direction < 0) throw new Error("Em Ajustar leitura, escolha a coluna de entrada e saída.");
  const relevant = mode === "split" ? [columns.incoming, columns.outgoing] : mode === "typed" ? [columns.amount, columns.direction] : [columns.amount];
  const positions = [columns.date, columns.description, columns.identifier, columns.currency, ...relevant].filter((index) => index >= 0);
  if (new Set(positions).size !== positions.length) throw new Error("Escolha uma coluna diferente para cada campo em Ajustar leitura.");

  const dates = chooseDates(records, source, mapping);
  const header = mapping.hasHeader ? source.records[first - 1]?.fields : undefined;
  const formats = new Map(relevant.map((index) => [
    index, decimal === "auto" && centHeader.test(headerName(header?.[index] ?? "")) ? "cents" : decimal,
  ] as const));
  const readAmount = (fields: string[], index: number) => amountValue(fields[index] ?? "", formats.get(index) ?? decimal);
  const amounts = mode === "split" ? [] : records.map(({ fields }) => readAmount(fields, columns.amount));
  if (mode === "auto" && !amounts.some(({ signed }) => signed)
    && amounts.every(({ amount }) => amount !== null) && amounts.some(({ amount }) => amount !== 0)) {
    throw new Error("Os valores vieram sem sinal. Em Ajustar leitura, indique como distinguir entradas de saídas.");
  }

  const occurrences = new Map<string, number>();
  const rows = records.map(({ fields, line }, index) => {
    const date = dates[index];
    const identifier = fields[columns.identifier];
    const description = fields[columns.description] || "Movimentação bancária";
    let amount = amounts[index]?.amount ?? null;
    if (mode === "split") {
      const credit = fields[columns.incoming] ? readAmount(fields, columns.incoming).amount : 0;
      const debit = fields[columns.outgoing] ? readAmount(fields, columns.outgoing).amount : 0;
      amount = credit === null || debit === null || credit < 0 || (credit !== 0 && debit !== 0) || (!fields[columns.incoming] && !fields[columns.outgoing])
        ? null : credit - Math.abs(debit);
    } else if (mode === "typed" && amount !== null) {
      const sign = movementSign(fields[columns.direction] ?? "");
      amount = sign === null ? null : Math.abs(amount) * sign;
    } else if (amount !== null) {
      if (mode === "reversed") amount = -amount;
      if (mode === "incoming") amount = Math.abs(amount);
      if (mode === "outgoing") amount = -Math.abs(amount);
    }

    const currency = fields[columns.currency];
    if (currency && !["brl", "real", "reais", "r"].includes(headerName(currency))) {
      throw new Error(`Registro ${line} está em outra moeda. O Caixa da DSC usa valores em reais.`);
    }
    // Mantém as chaves dos extratos já existentes e usa a ocorrência quando há linhas idênticas sem identificador.
    const signature = JSON.stringify([date, amount, normalizeText(description)]);
    const occurrence = (occurrences.get(signature) ?? 0) + 1;
    if (!identifier) occurrences.set(signature, occurrence);
    const id = identifier ? `bank:${amount !== null && amount < 0 ? "-" : "+"}:${identifier}` : `row:${occurrence}:${signature}`;
    const parsed = cashTransaction.safeParse({ id, date, amount, description, category: UNCATEGORIZED });
    const missingColumn = positions.some((position) => position >= fields.length && position !== columns.incoming && position !== columns.outgoing);
    if (!parsed.success || missingColumn || (identifier?.length ?? 0) > 200) {
      throw new Error(`Registro ${line} inválido. Confira as colunas, a data, o valor e o sentido da movimentação.`);
    }
    return { id, date, amount: parsed.data.amount, description };
  });
  const datesInOrder = rows.map(({ date }) => date).sort();
  return { filename: source.filename, period: { from: datesInOrder[0], through: datesInOrder[datesInOrder.length - 1] }, rows };
}

export function readStatementCsv(text: string, filename: string): StatementDraft {
  const source = inspectStatementCsv(text, filename);
  return buildStatementDraft(source, suggestStatementMapping(source));
}

export async function readStatementText(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
