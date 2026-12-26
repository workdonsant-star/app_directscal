import { z } from "zod";

export const CASH_FILE_LIMIT = 5 * 1024 * 1024;
export const BACKUP_FILE_LIMIT = 100 * 1024 * 1024;
export const UNCATEGORIZED = "Sem categoria";

export const CATEGORIES = [
  "Clientes", "Fornecedores", "Equipe", "Pró-labore", "Impostos",
  "Contabilidade", "Ferramentas", "Marketing", "Cartão de crédito",
  "Tarifas", "Rendimentos", "Transferências internas", "Investimentos", "Outros",
];

const label = (max: number) => z.string().trim().min(1).max(max);
export const cashDate = z.iso.date().refine((value) => value >= "1900-01-01" && value <= "2199-12-31");
const cents = z.number().int().min(-10_000_000_000).max(10_000_000_000);
const id = label(650);
const category = label(60);

export const cashPeriod = z.object({ from: cashDate, through: cashDate })
  .refine(({ from, through }) => from <= through);

export const cashTransaction = z.object({
  id,
  date: cashDate,
  amount: cents,
  description: label(500),
  category,
});

const statement = z.object({
  id,
  filename: label(255),
  importedAt: z.iso.datetime(),
  period: cashPeriod,
  transactionIds: z.array(id).min(1).max(20_000),
});

export const cashPlan = z.object({
  id,
  description: label(120),
  amount: cents.min(-1_000_000_000).max(1_000_000_000).refine((value) => value !== 0),
  category,
  firstDate: cashDate,
  interval: z.number().int().min(1).max(12),
  occurrences: z.number().int().min(1).max(360).nullable(),
  endDate: cashDate.nullable(),
}).refine(({ firstDate, endDate }) => !endDate || endDate >= firstDate);

export const cashSettings = z.object({
  balance: z.object({ date: cashDate, amount: cents }).nullable(),
  reserve: cents.min(0),
});

export const cashDataSchema = z.object({
  version: z.literal(1),
  transactions: z.array(cashTransaction).max(100_000),
  statements: z.array(statement).max(1_000),
  plans: z.array(cashPlan).max(1_000),
  rules: z.array(z.object({ key: label(510), category })).max(10_000),
  settings: cashSettings,
}).refine((data) => {
  const transactions = new Map(data.transactions.map((item) => [item.id, item]));
  const referenced = new Set<string>();
  const ids = new Set(data.statements.map((item) => item.id));
  if (transactions.size !== data.transactions.length || ids.size !== data.statements.length) return false;
  for (const item of data.statements) {
    if (new Set(item.transactionIds).size !== item.transactionIds.length) return false;
    for (const key of item.transactionIds) {
      const transaction = transactions.get(key);
      if (!transaction || transaction.date < item.period.from || transaction.date > item.period.through) return false;
      referenced.add(key);
    }
  }
  return referenced.size === transactions.size
    && new Set(data.plans.map((item) => item.id)).size === data.plans.length
    && new Set(data.rules.map((item) => item.key)).size === data.rules.length;
});

export type CashData = z.infer<typeof cashDataSchema>;
export type CashPeriod = z.infer<typeof cashPeriod>;
export type CashTransaction = z.infer<typeof cashTransaction>;
export type CashPlan = z.infer<typeof cashPlan>;

export const EMPTY_CASH_DATA: CashData = {
  version: 1,
  transactions: [],
  statements: [],
  plans: [],
  rules: [],
  settings: { balance: null, reserve: 0 },
};

export function normalizeText(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
}

export function parseCents(value: string) {
  const cleaned = value.trim().replace(/^([+-]?)R\$\s*/i, "$1");
  const parts = /^([+-]?)(\d[\d.,]*)$/.exec(cleaned);
  if (!parts) return null;
  const [, sign, digits] = parts;
  let normalized = digits;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(digits)) {
    normalized = digits.replaceAll(".", "").replace(",", ".");
  } else if (/^\d+(,\d{1,2})?$/.test(digits)) {
    normalized = digits.replace(",", ".");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const amount = (Number(whole) * 100 + Number(fraction.padEnd(2, "0"))) * (sign === "-" ? -1 : 1);
  return cents.safeParse(amount).success ? amount : null;
}

const businessDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});

export function todayInSaoPaulo(now = new Date()) {
  return businessDate.format(now);
}

export function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function addMonths(date: string, months: number) {
  const value = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + months + 1, 0);
  value.setUTCDate(Math.min(value.getUTCDate(), Number(date.slice(8))));
  return value.toISOString().slice(0, 10);
}

export function endOfMonth(month: string) {
  return addDays(addMonths(`${month}-01`, 1), -1);
}
