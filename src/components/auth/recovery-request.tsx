import Link from "next/link";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type RecoveryRequestProps = {
  demo?: boolean;
  email: string;
  onEmailChange: (email: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  pending?: boolean;
  message: string | null;
  error?: string | null;
};

export function RecoveryRequest({
  demo = false,
  email,
  onEmailChange,
  onSubmit,
  pending,
  message,
  error,
}: RecoveryRequestProps) {
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-2">
        <label htmlFor="recovery-email" className="text-sm font-medium">
          E-mail
        </label>
        <Input
          id="recovery-email"
          type="email"
          autoComplete="email"
          maxLength={320}
          value={email}
          onChange={(event) => onEmailChange(event.target.value)}
          required
          disabled={pending}
        />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Processando" : "Solicitar recuperação"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      <Link href={demo ? "/demo/entrar" : "/entrar"} className="text-sm underline underline-offset-2">
        Voltar para entrar
      </Link>
      <p className="text-xs text-muted-foreground">
        {demo
          ? "Fluxo ilustrativo, sem e-mail ou conta real."
          : "Se você usa Google, gerencie a senha na sua conta Google."}
      </p>
    </form>
  );
}
