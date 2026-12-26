import { Input } from "@/components/ui/input";
import { fields, numeric, requiredFields, type Field, type Rule, type Values } from "@/lib/contracts/nomenclature";

export function NamingInputs({ rules, linked, generated = [], values, onChange }: {
  rules: (Rule | undefined)[];
  linked: Values;
  generated?: Field[];
  values: Values;
  onChange: (values: Values) => void;
}) {
  const required = [...new Set(rules.flatMap(requiredFields))];
  return required.map(field => linked[field] || generated.includes(field) || field === "custom" || field === "offer" ? null : (
    <label key={field} className="block space-y-1 text-sm font-medium">
      {field === "batch" && <span>{fields[field]}</span>}
      <Input aria-label={fields[field]} placeholder={fields[field]} maxLength={numeric(field) ? 9 : 60}
        inputMode={numeric(field) ? "numeric" : "text"} value={values[field] ?? ""}
        onChange={event => onChange({ ...values, [field]: event.target.value })} />
    </label>
  ));
}
