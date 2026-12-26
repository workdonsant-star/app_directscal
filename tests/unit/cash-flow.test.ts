import { describe, expect, it } from "vitest";

import { createCashFlow, simulateCashPlan } from "@/lib/finance/cash-flow";
import { cashDataSchema, EMPTY_CASH_DATA, parseCents, type CashData, type CashPlan } from "@/lib/finance/model";
import { categoryRuleKey, removeStatement, reviewStatement } from "@/lib/finance/statement";
import { buildStatementDraft, inspectStatementCsv, readStatementCsv, suggestStatementMapping } from "@/lib/finance/statement-csv";

const TODAY = "2026-11-29";
const EXTRACT = 'Data,Valor,Identificador,Descrição\r\n01/11/2026,123.45,x1,"Recebimento, cliente"\r\n02/11/2026,-12.30,x2,"Tarifa ""mensal"""';

function imported(data: CashData, csv: string, id: string, period?: { from: string; through: string }): CashData {
  const draft = readStatementCsv(csv, `${id}.csv`);
  if (period) draft.period = period;
  const { additions, transactionIds, sameStatement } = reviewStatement(data, draft, TODAY);
  if (sameStatement) return data;
  return cashDataSchema.parse({
    ...data,
    transactions: [...data.transactions, ...additions],
    statements: [...data.statements, {
      id, filename: draft.filename, period: draft.period, transactionIds, importedAt: "2026-11-29T15:00:00Z",
    }],
  });
}

const plan: CashPlan = {
  id: "tool", description: "Ferramenta", amount: -10_000, category: "Ferramentas",
  firstDate: "2026-10-31", occurrences: null, interval: 1, endDate: null,
};

describe("importação de extratos do caixa", () => {
  it("interpreta centavos, descrições entre aspas, separadores e datas locais", () => {
    const parsed = imported(EMPTY_CASH_DATA, EXTRACT, "statement");
    expect(parsed.transactions.map(({ amount, description, category }) => [amount, description, category])).toEqual([
      [12345, "Recebimento, cliente", "Sem categoria"], [-1230, "Tarifa \"mensal\"", "Tarifas"],
    ]);
    expect(readStatementCsv('\uFEFFData;Histórico;Valor\n2026-11-03;"Linha\ncontinua";-1.234,50', "statement.csv").rows[0]).toMatchObject({
      date: "2026-11-03", amount: -123450, description: "Linha\ncontinua",
    });
    expect(parseCents("0,29")).toBe(29);
    expect(parseCents("-R$ 1.200,50")).toBe(-120050);
    expect(parseCents("9,875")).toBeNull();
  });

  it("rejeita lote inválido, identificador conflitante ou cobertura fora das datas", () => {
    expect(() => readStatementCsv("Data;Valor;Descrição\n30/02/2026;20;Cliente", "unreadable.csv")).toThrow(/Registro 2/);
    expect(() => readStatementCsv('Data,Valor,Descrição\n2026-11-03,-30,"inválido', "unreadable.csv")).toThrow(/aspas/);
    const data = imported(EMPTY_CASH_DATA, EXTRACT, "one");
    const changed = EXTRACT.replace("123.45", "124.45");
    expect(() => imported(data, changed, "changed")).toThrow(/identificador bancário/);
    expect(() => imported(data, EXTRACT, "bad", { from: "2026-11-02", through: TODAY })).toThrow(/incluir todas/);
    expect(() => imported(data, EXTRACT, "future", { from: "2026-11-01", through: "2026-12-01" })).toThrow(/até hoje/);
    expect(data.transactions).toHaveLength(2);
  });

  it("preserva ambos os sinais de um ID e as repetições legítimas sem ID", () => {
    const csv = "Data;Valor;Descrição;Identificador\n2026-11-01;100;Crédito;A\n2026-11-01;-100;Débito;A\n2026-11-02;-2;Tarifa;\n2026-11-02;-2;Tarifa;";
    const first = imported(EMPTY_CASH_DATA, csv, "one");
    expect(first.transactions).toHaveLength(4);
    expect(imported(first, csv, "same")).toBe(first);
    expect(imported(first, csv.replace(/\n2026-11-02;-2;Tarifa;$/, ""), "subset").transactions).toHaveLength(4);
  });

  it("preserva categorias corrigidas, aprende futuras e retém lançamentos compartilhados", () => {
    const first = imported(EMPTY_CASH_DATA, EXTRACT, "one");
    first.transactions[0].category = "Clientes";
    first.rules.push({ key: categoryRuleKey(first.transactions[0]), category: "Clientes" });
    const csv = EXTRACT.replace('02/11/2026,-12.30,x2,"Tarifa ""mensal"""', '03/11/2026,+210,x3,"Recebimento, cliente"');
    const subsequent = imported(first, csv, "two");
    expect(subsequent.transactions.map((item) => item.category)).toEqual(["Clientes", "Tarifas", "Clientes"]);
    expect(removeStatement(subsequent, "one").transactions.map((item) => item.category)).toEqual(["Clientes", "Clientes"]);
    expect(cashDataSchema.safeParse({ ...subsequent, transactions: [] }).success).toBe(false);
  });
});

describe("conciliação e projeção de caixa", () => {
  it("reconstrói o saldo para trás e para frente a partir de um fechamento conciliado", () => {
    const data = imported(EMPTY_CASH_DATA, EXTRACT, "one", { from: "2026-11-01", through: "2026-11-10" });
    const flow = createCashFlow({ ...data, settings: { balance: { date: "2026-11-02", amount: 50_000 }, reserve: 0 } }, TODAY);
    expect(flow.balanceAt("2026-10-31")).toBe(38_885);
    expect(flow.balanceAt("2026-11-01")).toBe(51_230);
    expect(flow.referenceBalance).toBe(50_000);
    expect(flow.month("2026-11")).toMatchObject({
      actual: { incoming: 12_345, outgoing: 1_230, net: 11_115 },
      hasStatement: true, completeStatement: false,
    });
    expect(flow.month("2026-10").hasStatement).toBe(false);
  });

  it("mantém o saldo indeterminado quando há lacuna e não mistura projeção com realizado", () => {
    const first = imported(EMPTY_CASH_DATA, EXTRACT, "one", { from: "2026-11-01", through: "2026-11-10" });
    const data = imported(first, "Data,Valor,Descrição\n2026-11-12,+50,Nova entrada", "three");
    const flow = createCashFlow({
      ...data,
      settings: { balance: { date: "2026-11-02", amount: 50_000 }, reserve: 0 },
      plans: [plan, { ...plan, id: "once", occurrences: 1, firstDate: "2026-11-02" }],
    }, TODAY);
    expect(flow.referenceBalance).toBeNull();
    expect(flow.days("2026-11")[10]).toMatchObject({ status: "Sem extrato", balance: null });
    expect(flow.projected("2026-11-01", "2026-12-31").map(({ date }) => date)).toEqual(["2026-11-30", "2026-12-31"]);
    expect(flow.balanceAt("2026-12-31")).toBeNull();
  });

  it("calcula parcelas em fins de mês e simula uma saída sem editar o cenário original", () => {
    const data: CashData = { ...EMPTY_CASH_DATA, plans: [plan], settings: { balance: { date: TODAY, amount: 50_000 }, reserve: 8_500 } };
    const candidate: CashPlan = { ...plan, id: "equipment", amount: -11_000, firstDate: "2026-12-31", occurrences: 2 };
    const simulated = simulateCashPlan(data, candidate, TODAY);
    expect(simulated).toMatchObject({
      last: "2027-01-31", baseline: 20_000, closing: -2_000, lowest: { date: "2027-01-31", amount: -2_000 },
    });
    const shortMonth = createCashFlow({ ...data, plans: [{ ...plan, firstDate: "2027-01-31", occurrences: 3 }] }, TODAY);
    expect(shortMonth.projected("2027-01-01", "2027-03-31").map(({ date }) => date)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(data.plans).toEqual([plan]);
  });
});

describe("formatos flexíveis de extrato", () => {
  it("reconhece separador declarado, metadados, crédito e débito em colunas próprias", () => {
    const csv = [
      "sep=;", "Extrato de conta", "Cliente;DSC fictícia", "Data contábil;Histórico;Crédito (R$);Débito (R$);Saldo",
      "13/11/26;Recebimento;1.234,56;;2.345,67", "20261114;Fornecedor;;120,50;2.225,17",
    ].join("\r\n");
    const draft = readStatementCsv(csv, "layout-banco.csv");
    expect(draft.rows.map(({ date, amount }) => [date, amount])).toEqual([
      ["2026-11-13", 123456], ["2026-11-14", -12050],
    ]);
  });

  it("reconhece tabulação, datas com horário, moeda e tipo em inglês", () => {
    const csv = [
      "Transaction Date\tDetails\tAmount\tType\tCurrency\tTransaction ID",
      "11/13/2026 20:00\tService\t1,234.56\tCRDT\tBRL\ta",
      "11/14/2026\tVendor\t75.50\tDBIT\tBRL\tb",
    ].join("\n");
    const draft = readStatementCsv(csv, "payout.tsv");
    expect(draft.rows.map(({ date, amount, id }) => [date, amount, id])).toEqual([
      ["2026-11-13", 123456, "bank:+:a"], ["2026-11-14", -7550, "bank:-:b"],
    ]);
    expect(() => readStatementCsv(csv.replace("BRL", "USD"), "payout.tsv")).toThrow(/em outra moeda/);
  });

  it("reconhece barra vertical, parênteses, sinais finais e sufixos de débito ou crédito", () => {
    const csv = [
      "Dia|Narrativa|Montante",
      "15-11-2026|Compra|(R$ 42,50)",
      "16.11.2026|Taxa|5,10-",
      "17/11/2026|Crédito|1 234,20 CR",
      "18/11/2026|Débito|5.15 D",
    ].join("\n");
    expect(readStatementCsv(csv, "bank.csv").rows.map(({ amount }) => amount)).toEqual([-4250, -510, 123420, -515]);
  });

  it("permite mapear manualmente colunas sem cabeçalho e excluir totais explícitos", () => {
    const source = inspectStatementCsv("DSC\n2026/11/18|8,23|CXYZ\n2026/11/19|33,74|CABC\nResumo|41,97|", "manual.csv");
    const suggested = suggestStatementMapping(source);
    const draft = buildStatementDraft(source, {
      ...suggested,
      last: 2,
      amountMode: "outgoing",
      columns: { ...suggested.columns, date: 0, amount: 1, description: 2 },
    });
    expect(draft.rows.map(({ amount, description }) => [amount, description])).toEqual([[-823, "CXYZ"], [-3374, "CABC"]]);
    expect(() => buildStatementDraft(source, { ...suggested, columns: { ...suggested.columns, date: 0, amount: 1 } })).toThrow(/Registro 4/);
  });

  it("pede definição de datas e valores ambíguos antes de produzir os lançamentos", () => {
    const source = inspectStatementCsv("Date;Description;Amount\n11/01/2026;Vendor;39,90\n11/02/2026;Vendor;9,90", "ambiguous.csv");
    const mapping = suggestStatementMapping(source);
    expect(() => buildStatementDraft(source, mapping)).toThrow(/ordem das datas/);
    expect(() => buildStatementDraft(source, { ...mapping, dateOrder: "mdy" })).toThrow(/sem sinal/);
    expect(buildStatementDraft(source, { ...mapping, dateOrder: "mdy", amountMode: "outgoing" }).rows[0])
      .toMatchObject({ date: "2026-11-01", amount: -3990 });
  });

  it("infere colunas de um arquivo sem cabeçalho e descarta um total identificado", () => {
    const csv = "2026-11-20|-17,95|Fornecedor\n2026-11-21|+55|Cliente\nSaldo final|37,05|";
    const draft = readStatementCsv(csv, "sem-cabecalho.csv");
    expect(draft.rows.map(({ amount, description }) => [amount, description])).toEqual([[-1795, "Fornecedor"], [5500, "Cliente"]]);
  });

  it("reconhece valores em centavos quando o cabeçalho declara a unidade", () => {
    const csv = "Data;Descrição;Valor em centavos\n2026-11-20;Fornecedor;-1795\n2026-11-21;Cliente;5500";
    expect(readStatementCsv(csv, "centavos.csv").rows.map(({ amount }) => amount)).toEqual([-1795, 5500]);
  });

  it("recusa vírgula decimal sem aspas em arquivo delimitado por vírgulas", () => {
    expect(() => readStatementCsv("Data,Valor,Descrição\n2026-11-19,-12,34,Fornecedor", "bad.csv")).toThrow(/quantidade diferente de colunas/);
  });

  it("mantém a chave de um lançamento em layouts diferentes com o mesmo identificador", () => {
    const data = imported(EMPTY_CASH_DATA, EXTRACT, "original");
    const alternative = "Transaction date|Details|Credit|Debit|Transaction ID\n2026-11-01|Cliente|123.45||x1\n2026-11-02|Tarifa||12.30|x2";
    expect(imported(data, alternative, "alternative")).toBe(data);
  });
});
