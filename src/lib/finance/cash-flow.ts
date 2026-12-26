import { addDays, addMonths, endOfMonth, type CashData, type CashPeriod, type CashPlan } from "@/lib/finance/model";

export function mergePeriods(periods: CashPeriod[]) {
  const merged: CashPeriod[] = [];
  for (const period of [...periods].sort((a, b) => a.from.localeCompare(b.from))) {
    const previous = merged.at(-1);
    if (previous && period.from <= addDays(previous.through, 1)) {
      if (period.through > previous.through) previous.through = period.through;
    } else {
      merged.push({ ...period });
    }
  }
  return merged;
}

export function movementTotals(movements: { amount: number }[]) {
  let incoming = 0;
  let outgoing = 0;
  for (const { amount } of movements) {
    if (amount > 0) incoming += amount;
    if (amount < 0) outgoing -= amount;
  }
  return { incoming, outgoing, net: incoming - outgoing };
}

function lastOccurrenceBy(plan: CashPlan, date: string) {
  const through = plan.endDate && plan.endDate < date ? plan.endDate : date;
  if (through < plan.firstDate) return -1;
  const months = (Number(through.slice(0, 4)) - Number(plan.firstDate.slice(0, 4))) * 12
    + Number(through.slice(5, 7)) - Number(plan.firstDate.slice(5, 7));
  const index = Math.floor(months / plan.interval);
  const last = addMonths(plan.firstDate, index * plan.interval) <= through ? index : index - 1;
  return plan.occurrences === null ? last : Math.min(last, plan.occurrences - 1);
}

function planMovements(plans: CashPlan[], from: string, through: string) {
  return plans.flatMap((plan) => {
    const start = lastOccurrenceBy(plan, addDays(from, -1)) + 1;
    const end = lastOccurrenceBy(plan, through);
    return Array.from({ length: Math.max(0, end - start + 1) }, (_, offset) => {
      const index = start + offset;
      return {
        ...plan,
        date: addMonths(plan.firstDate, index * plan.interval),
        installment: index + 1,
      };
    });
  }).sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description));
}

export function createCashFlow(data: CashData, today: string, extraPlan?: CashPlan) {
  const periods = mergePeriods(data.statements.map((statement) => statement.period));
  const latest = periods.at(-1)?.through ?? null;
  const anchor = data.settings.balance;
  const referenceDate = [latest, anchor?.date].filter((date): date is string => Boolean(date)).sort().at(-1) ?? null;
  const forecastStart = referenceDate ? addDays(referenceDate, 1) : today;
  const plans = extraPlan ? [...data.plans, extraPlan] : data.plans;
  const transactions = [...data.transactions].sort((a, b) => a.date.localeCompare(b.date));
  const prefix = [0];
  for (const item of transactions) prefix.push(prefix[prefix.length - 1] + item.amount);

  function transactionIndex(date: string) {
    let low = 0;
    let high = transactions.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (transactions[middle].date <= date) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  function isCovered(from: string, through = from) {
    return periods.some((period) => period.from <= from && period.through >= through);
  }

  function realizedBalance(date: string) {
    if (!anchor) return null;
    if (date === anchor.date) return anchor.amount;
    const [from, through] = date < anchor.date ? [date, anchor.date] : [anchor.date, date];
    if (!isCovered(addDays(from, 1), through)) return null;
    return anchor.amount + prefix[transactionIndex(date)] - prefix[transactionIndex(anchor.date)];
  }

  const referenceBalance = referenceDate ? realizedBalance(referenceDate) : null;

  function projected(from: string, through: string) {
    return planMovements(plans, from > forecastStart ? from : forecastStart, through);
  }

  function balanceAt(date: string) {
    if (date < forecastStart) return realizedBalance(date);
    if (referenceBalance === null) return null;
    const beforeForecast = addDays(forecastStart, -1);
    return plans.reduce((balance, plan) =>
      balance + plan.amount * (lastOccurrenceBy(plan, date) - lastOccurrenceBy(plan, beforeForecast)), referenceBalance);
  }

  function realized(from: string, through: string) {
    return transactions.slice(transactionIndex(addDays(from, -1)), transactionIndex(through));
  }

  function month(month: string) {
    const from = `${month}-01`;
    const through = endOfMonth(month);
    return {
      actual: movementTotals(realized(from, through)),
      hasStatement: periods.some((period) => period.from <= through && period.through >= from),
      completeStatement: isCovered(from, through),
      forecast: movementTotals(projected(from, through)),
      balance: balanceAt(through),
      isForecast: through >= forecastStart,
    };
  }

  function days(month: string) {
    const from = `${month}-01`;
    const through = endOfMonth(month);
    const statementRows = realized(from, through);
    const plannedRows = projected(from, through);
    return Array.from({ length: Number(through.slice(8)) }, (_, offset) => {
      const date = addDays(from, offset);
      const isForecast = date >= forecastStart;
      const items = (isForecast ? plannedRows : statementRows).filter((row) => row.date === date);
      return {
        date,
        items,
        ...movementTotals(items),
        balance: balanceAt(date),
        status: isForecast ? "Previsto" : isCovered(date) ? "Realizado" : "Sem extrato",
      };
    });
  }

  return { periods, latest, forecastStart, referenceDate, referenceBalance, realized, projected, balanceAt, month, days };
}

export type CashFlow = ReturnType<typeof createCashFlow>;

export function simulateCashPlan(data: CashData, plan: CashPlan, today: string) {
  const baseline = createCashFlow(data, today);
  if (plan.firstDate < baseline.forecastStart || plan.occurrences === null) return null;
  const scenario = createCashFlow(data, today, plan);
  const last = addMonths(plan.firstDate, (plan.occurrences - 1) * plan.interval);
  const start = scenario.forecastStart > today ? scenario.forecastStart : today;
  const through = last > start ? last : start;
  const dates = new Set([start, through, ...scenario.projected(start, through).map((item) => item.date)]);
  const balances = [...dates].flatMap((date) => {
    const amount = scenario.balanceAt(date);
    return amount === null ? [] : [{ date, amount }];
  }).sort((a, b) => a.amount - b.amount || a.date.localeCompare(b.date));

  return {
    last,
    baseline: baseline.balanceAt(through),
    closing: scenario.balanceAt(through),
    lowest: balances[0] ?? null,
  };
}
