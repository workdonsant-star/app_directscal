"use client";

import { Icon, type IconNode } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { boardIconNames, resolveBoardIconName } from "@/lib/asset-navigation-icons";
import catalog from "@/lib/lucide-icon-catalog.json";
import { cn } from "@/lib/utils";
import styles from "./demo/demo-dr-task-dialog.module.css";

const colors = ["gray", "blue", "purple", "teal", "orange", "red"] as const;
type IconColor = typeof colors[number];

// Catálogo Lucide já usado nas pastas dos ativos (mesma versão instalada, licença ISC).
const iconNodes = catalog as unknown as Record<string, IconNode>;
const pageSize = 120;

const iconTone: Record<IconColor, string> = {
  gray: styles.iconGray, blue: styles.iconBlue, purple: styles.iconPurple,
  teal: styles.iconTeal, orange: styles.iconOrange, red: styles.iconRed,
};
const swatchTone: Record<IconColor, string> = {
  gray: styles.tagGray, blue: styles.tagBlue, purple: styles.tagPurple,
  teal: styles.tagTeal, orange: styles.tagOrange, red: styles.tagRed,
};
const colorLabel: Record<IconColor, string> = {
  gray: "Cinza", blue: "Azul", purple: "Roxo", teal: "Verde", orange: "Laranja", red: "Vermelho",
};

export function BoardIcon({ offer, className }: { offer: { icon: string; color: IconColor }; className?: string }) {
  return <Icon iconNode={iconNodes[resolveBoardIconName(offer.icon)] ?? iconNodes.target} aria-hidden="true" data-icon-color={offer.color === "gray" ? undefined : offer.color}
    className={cn("size-4 shrink-0", iconTone[offer.color], className)} />;
}

export function BoardIconPicker({ value, onChange }: {
  value: { icon: string; color: IconColor };
  onChange: (change: Partial<{ icon: string; color: IconColor }>) => void;
}) {
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const query = search.trim().toLocaleLowerCase("pt-BR");
  const selected = resolveBoardIconName(value.icon);
  const matching = query ? boardIconNames.filter((entry) => entry.includes(query)) : boardIconNames;

  return (
    <div className="space-y-2">
      <div role="group" aria-label="Cor do ícone" className="flex items-center gap-1 px-1">
        {colors.map((color) => (
          <button key={color} type="button" aria-pressed={color === value.color} aria-label={colorLabel[color]}
            title={colorLabel[color]} onClick={() => onChange({ color })}
            className={cn(
              "inline-flex size-7 cursor-pointer items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
              swatchTone[color], color === value.color && "ring-2 ring-foreground/30",
            )}>
            <BoardIcon offer={{ icon: value.icon, color }} />
          </button>
        ))}
      </div>
      <Input value={search} aria-label="Buscar ícone" placeholder="Buscar ícone (em inglês)"
        onChange={(event) => { setSearch(event.target.value); setVisibleCount(pageSize); }} />
      <div className="max-h-56 overflow-y-auto" onScroll={(event) => {
        const area = event.currentTarget;
        if (area.scrollHeight - area.scrollTop - area.clientHeight < 80) {
          setVisibleCount((count) => Math.min(count + pageSize, matching.length));
        }
      }}>
        <div className="grid grid-cols-7 gap-0.5" aria-label="Ícones Lucide">
          {matching.slice(0, visibleCount).map((icon) => (
            <button key={icon} type="button" aria-label={icon} title={icon} aria-pressed={icon === selected}
              onClick={() => onChange({ icon })}
              className={cn(
                "inline-flex size-8 cursor-pointer items-center justify-center rounded-md outline-none hover:bg-action-neutral-hover focus-visible:ring-2 focus-visible:ring-ring",
                icon === selected && "bg-action-neutral-hover",
              )}>
              <BoardIcon offer={{ icon, color: value.color }} />
            </button>
          ))}
        </div>
        {!matching.length && <p className="py-4 text-center text-sm text-muted-foreground">Nenhum ícone encontrado.</p>}
      </div>
    </div>
  );
}
