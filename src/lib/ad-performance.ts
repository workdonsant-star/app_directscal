export const adColumns = [
  { id: "adSpend", label: "Custo" }, { id: "adRevenue", label: "Receita" },
  { id: "adRoas", label: "ROAS" }, { id: "adRoi", label: "ROI" },
] as const;

export function adPerformance(adSpend: number, adRevenue: number | undefined, currency: string) {
  const adRoas = adSpend > 0 && adRevenue !== undefined ? adRevenue / adSpend : undefined;
  return { adSpend, adRevenue, currency, adRoas, adRoi: adRoas === undefined ? undefined : adRoas - 1 };
}

export function formatAdValue(field: typeof adColumns[number]["id"], metrics?: { currency: string } & Partial<Record<typeof adColumns[number]["id"], number>>) {
  const value = metrics?.[field];
  if (value === undefined || !metrics) return "—";
  if (field === "adRoas") return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "x";
  if (field === "adRoi") return value.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 2 });
  return value.toLocaleString("pt-BR", { style: "currency", currency: metrics.currency });
}
