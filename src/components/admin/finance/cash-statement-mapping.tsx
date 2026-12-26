import { useId } from "react";

import { CashField } from "@/components/admin/finance/cash-ui";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  statementColumns, suggestStatementMapping, type AmountMode, type CsvSeparator, type DateOrder,
  type DecimalSeparator, type StatementColumn, type StatementMapping, type StatementSource,
} from "@/lib/finance/statement-csv";

const separators = { ",": "Vírgula", ";": "Ponto e vírgula", "\t": "Tabulação", "|": "Barra vertical" } satisfies Record<CsvSeparator, string>;
const dateOrders = { auto: "Automático", dmy: "Dia/mês/ano", mdy: "Mês/dia/ano" } satisfies Record<DateOrder, string>;
const decimals = { auto: "Automático", comma: "Vírgula (1.234,56)", dot: "Ponto (1,234.56)", cents: "Centavos inteiros" } satisfies Record<DecimalSeparator, string>;
const amountModes = {
  auto: "Automático",
  signed: "Positivo é entrada",
  reversed: "Positivo é saída",
  typed: "Valor e coluna de tipo",
  split: "Colunas separadas de entrada e saída",
  incoming: "Todos são entradas",
  outgoing: "Todos são saídas",
} satisfies Record<AmountMode, string>;

function MappingSelect({ id, label, value, options, onChange, disabled }: {
  id: string; label: string; value: string; options: [string, string][]; onChange: (value: string) => void; disabled: boolean;
}) {
  return (
    <CashField id={id} label={label}>
      <Select value={value} disabled={disabled} onValueChange={(next) => { if (next !== null) onChange(next); }}>
        <SelectTrigger id={id} className="w-full"><SelectValue>{options.find(([key]) => key === value)?.[1] ?? "Selecionar"}</SelectValue></SelectTrigger>
        <SelectContent className="max-w-[calc(100vw-2rem)]">
          {options.map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}
        </SelectContent>
      </Select>
    </CashField>
  );
}

export function StatementMappingFields({ separator, source, mapping, disabled, onSeparator, onMapping }: {
  separator: CsvSeparator;
  source: StatementSource | null;
  mapping: StatementMapping | null;
  disabled: boolean;
  onSeparator: (separator: CsvSeparator) => void;
  onMapping: (mapping: StatementMapping) => void;
}) {
  const id = useId();
  const columns = source && mapping ? statementColumns(source, mapping) : [];
  const columnOptions: [string, string][] = [
    ["-1", "Nenhuma coluna"],
    ...columns.map(({ label, example }, index): [string, string] => [
      String(index), `${index + 1}. ${label.slice(0, 45)}${example ? ` · ${example.slice(0, 35)}` : ""}`,
    ]),
  ];
  const keys: [StatementColumn, string][] = [["date", "Data"], ["description", "Descrição"], ["identifier", "Identificador"], ["currency", "Moeda"]];
  if (mapping?.amountMode !== "split") keys.push(["amount", "Valor"]);
  if (mapping?.amountMode === "auto" || mapping?.amountMode === "split") keys.push(["incoming", "Entrada"], ["outgoing", "Saída"]);
  if (mapping?.amountMode === "auto" || mapping?.amountMode === "typed") keys.push(["direction", "Tipo da movimentação"]);

  return (
    <div className="grid gap-3">
      <MappingSelect id={`${id}-separator`} label="Separador de colunas" value={separator} options={Object.entries(separators)}
        onChange={(value) => onSeparator(value as CsvSeparator)} disabled={disabled} />
      {source && mapping && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <CashField id={`${id}-first`} label="Primeiro registro">
              <Input id={`${id}-first`} type="number" min={1} max={source.records.length} step={1}
                value={mapping.first + 1} disabled={disabled} onChange={(event) => {
                  const first = Number(event.target.value) - 1;
                  if (Number.isInteger(first) && first >= 0 && first < source.records.length) {
                    onMapping({ ...suggestStatementMapping(source, first), last: Math.max(first, mapping.last) });
                  }
                }} />
            </CashField>
            <CashField id={`${id}-last`} label="Último registro">
              <Input id={`${id}-last`} type="number" min={mapping.first + 1} max={source.records.length} step={1}
                value={mapping.last + 1} disabled={disabled} onChange={(event) => {
                  const last = Number(event.target.value) - 1;
                  if (Number.isInteger(last) && last >= mapping.first && last < source.records.length) onMapping({ ...mapping, last });
                }} />
            </CashField>
          </div>
          <p className="text-xs text-muted-foreground">O arquivo tem {source.records.length} registros preenchidos. Se houver títulos ou totais fora da tabela, selecione só o intervalo de movimentações.</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={mapping.hasHeader} disabled={disabled || mapping.first === 0}
              onChange={(event) => onMapping({ ...suggestStatementMapping(source, mapping.first, event.target.checked), last: mapping.last })} />
            O registro anterior contém os nomes das colunas
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <MappingSelect id={`${id}-date-order`} label="Formato da data" value={mapping.dateOrder} options={Object.entries(dateOrders)}
              disabled={disabled} onChange={(value) => onMapping({ ...mapping, dateOrder: value as DateOrder })} />
            <MappingSelect id={`${id}-decimal`} label="Formato do valor" value={mapping.decimal} options={Object.entries(decimals)}
              disabled={disabled} onChange={(value) => onMapping({ ...mapping, decimal: value as DecimalSeparator })} />
          </div>
          <MappingSelect id={`${id}-amount-mode`} label="Como identificar entradas e saídas" value={mapping.amountMode} options={Object.entries(amountModes)}
            disabled={disabled} onChange={(value) => onMapping({ ...mapping, amountMode: value as AmountMode })} />
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {keys.map(([key, label]) => (
              <MappingSelect key={key} id={`${id}-${key}`} label={label} value={String(mapping.columns[key])} options={columnOptions}
                disabled={disabled} onChange={(value) => onMapping({ ...mapping, columns: { ...mapping.columns, [key]: Number(value) } })} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
