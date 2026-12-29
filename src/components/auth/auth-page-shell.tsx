import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { SymbachLogo } from "@/components/symbach-logo";
import { cn } from "@/lib/utils";

type AuthVisualVariant = "app" | "login";
type AuthContentAlignment = "center" | "start";

const appReviewQuote =
  "“Em termos de capacidade de entrega, controle e gestão da operação, tivemos uma melhora de 100%. Hoje, a maior parte do meu dia já não é mais dedicada a apagar incêndios. Essa é uma transformação completa em relação à realidade que vivíamos antes.”";

function AuthBrand({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn("inline-flex w-fit rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}
    >
      <SymbachLogo />
    </Link>
  );
}

export function AuthPageShell({
  children,
  contentAlignment = "center",
  description,
  footer,
  title,
  visualVariant = "app",
}: {
  children: ReactNode;
  contentAlignment?: AuthContentAlignment;
  description?: string;
  footer?: ReactNode;
  title: ReactNode;
  visualVariant?: AuthVisualVariant;
}) {
  return (
    <main className="min-h-dvh bg-background text-foreground">
      <section className="grid min-h-dvh lg:grid-cols-[42.5%_57.5%]">
        <div className={cn(
          "relative flex min-h-dvh px-6 pb-12 pt-32 sm:px-10 lg:px-12 xl:pl-[clamp(5rem,8.125vw,9.75rem)] xl:pr-16",
          contentAlignment === "start" ? "items-start lg:pt-40" : "items-center lg:py-36",
        )}>
          <AuthBrand className="absolute left-6 top-8 sm:left-10 lg:left-12 lg:top-[88px] xl:left-[clamp(5rem,8.125vw,9.75rem)]" />
          <div className="w-full max-w-[396px]">
            <header className="mb-5">
              <h1 className="max-w-[360px] font-heading text-3xl font-bold tracking-tight wrap-anywhere">{title}</h1>
              {description ? (
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {description}
                </p>
              ) : null}
              <div className="mt-5 h-px bg-border" />
            </header>
            {children}
            {footer ? <div className="mt-6">{footer}</div> : null}
          </div>
        </div>
        <aside className="relative hidden min-h-dvh overflow-hidden bg-muted lg:block">
          {visualVariant === "login" && <Image
            src="/auth/login-collage/background.png"
            alt=""
            fill
            sizes="(min-width: 1024px) 58vw, 100vw"
            className="object-cover object-center"
            priority
          />}
          <div className={cn(
            "absolute z-10 w-[min(432px,65%)] rounded-[9px] bg-[var(--auth-quote-card)] px-[30px] py-8 text-[var(--auth-quote-foreground)]",
            visualVariant === "login" ? "left-[30.4%] top-[33.8%]" : "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2",
          )}>
            <p className="text-[19px] font-bold leading-[1.45]">{appReviewQuote}</p>
            <div className="mt-7 flex items-center gap-3">
              <Image
                src="/auth/login-collage/caio.png"
                alt=""
                width={36}
                height={36}
                className="size-9 rounded-full object-cover"
              />
              <div>
                <p className="text-sm font-medium leading-none">Caio Farah</p>
                <p className="mt-1 text-xs leading-4 text-[var(--auth-quote-muted)]">
                  CEO e Fahto Media Group
                </p>
              </div>
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}
