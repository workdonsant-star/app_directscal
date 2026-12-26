import {
  cashPeriod, normalizeText, UNCATEGORIZED,
  type CashData, type CashTransaction,
} from "@/lib/finance/model";

import type { StatementDraft, StatementRow } from "@/lib/finance/statement-csv";

export function categoryRuleKey({ amount, description }: StatementRow) {
  return `${amount < 0 ? "-" : "+"}:${normalizeText(description)}`;
}

function suggestCategory(row: StatementRow) {
  const description = normalizeText(row.description);
  if (/\b(fatura|pgto cartao)\b/.test(description)) return "Cartão de crédito";
  if (/\b(tarifa|iof)\b/.test(description)) return "Tarifas";
  if (/\b(darf|simples nacional|receita federal|das mei)\b/.test(description)) return "Impostos";
  if (/\b(rendimento|rendimentos)\b/.test(description)) return "Rendimentos";
  return UNCATEGORIZED;
}

export function reviewStatement(data: CashData, draft: StatementDraft, today: string) {
  if (!cashPeriod.safeParse(draft.period).success || draft.period.through > today) {
    throw new Error("Informe um período de extrato válido, com término até hoje.");
  }
  const existing = new Map(data.transactions.map((item) => [item.id, item]));
  const rules = new Map(data.rules.map(({ key, category }) => [key, category]));
  const additions: CashTransaction[] = [];
  const transactionIds = new Set<string>();

  for (const row of draft.rows) {
    if (row.date < draft.period.from || row.date > draft.period.through) {
      throw new Error("O período informado precisa incluir todas as movimentações do arquivo.");
    }
    const previous = existing.get(row.id);
    if (previous && (previous.date !== row.date || previous.amount !== row.amount)) {
      throw new Error("O CSV tem um identificador bancário com data ou valor diferente de outro lançamento. Confira o arquivo.");
    }
    transactionIds.add(row.id);
    if (previous) continue;
    const item = { ...row, category: rules.get(categoryRuleKey(row)) ?? suggestCategory(row) };
    existing.set(row.id, item);
    additions.push(item);
  }
  const sameStatement = additions.length === 0 && data.statements.some(({ period, transactionIds: ids }) =>
    period.from === draft.period.from && period.through === draft.period.through
    && ids.length === transactionIds.size && ids.every((id) => transactionIds.has(id)));

  return { additions, transactionIds: [...transactionIds], sameStatement };
}

export function removeStatement(data: CashData, id: string): CashData {
  const statements = data.statements.filter((item) => item.id !== id);
  const referenced = new Set(statements.flatMap((item) => item.transactionIds));
  return { ...data, statements, transactions: data.transactions.filter((item) => referenced.has(item.id)) };
}
