import Image from "next/image";

export function SymbachLogo({ compact = false }: { compact?: boolean }) {
  return compact ? (
    <Image src="/symbach/mark.svg" alt="Symbach" width={90} height={116} className="h-6 w-auto dark:invert" loading="eager" unoptimized />
  ) : (
    <span className="inline-flex shrink-0 items-start gap-1.5 align-middle">
      <Image src="/symbach/logo.svg" alt="Symbach" width={671} height={158} className="h-auto w-24 invert dark:invert-0 sm:w-28" loading="eager" unoptimized />
      <span className="text-ui-label leading-none font-medium text-muted-foreground">beta</span>
    </span>
  );
}
