import type { RefObject } from "react";
import { TableSelectionCheckbox } from "@/components/ui/table-selection";

type AssetCheckboxProps = {
  anchor?: RefObject<HTMLInputElement | null>;
  label: string;
  checked: boolean;
  mixed?: boolean;
  disabled?: boolean;
  onChange: () => void;
};

export function AssetCheckbox({ anchor: anchorRef, label, checked, mixed = false, disabled, onChange }: AssetCheckboxProps) {
  return <TableSelectionCheckbox
    aria-label={label}
    checked={checked}
    disabled={disabled}
    onChange={onChange}
    ref={node => {
      if (node) node.indeterminate = mixed;
      if (anchorRef) anchorRef.current = node;
    }}
  />;
}
