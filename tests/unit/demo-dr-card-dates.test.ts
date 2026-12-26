import { expect, it } from "vitest";
import { formatDemoDrCardDates, formatDemoDrDateRange } from "@/components/demo/demo-dr-date-range";

it.each([
  ["2026-12-15", "2026-12-18", "15–18 dez"],
  ["2026-12-15", "2026-12-15", "15 dez"],
  ["2026-11-30", "2026-12-02", "30 nov – 02 dez"],
  ["2026-12-30", "2027-01-02", "30 dez 2026 – 02 jan 2027"],
  ["2026-12-15", null, "A partir de 15 dez"],
  [null, "2026-12-18", "Até 18 dez"],
  [null, null, null],
])("compacta o intervalo de %s a %s no cartão", (startOn, dueOn, expected) => {
  expect(formatDemoDrCardDates({ startOn, dueOn, startTime: null, dueTime: null })).toBe(expected);
});

it("preserva o formato do seletor de datas", () => {
  expect(formatDemoDrDateRange({ startOn: "2026-12-15", dueOn: "2026-12-18", startTime: null, dueTime: null }))
    .toBe("15 dez → 18 dez");
});
