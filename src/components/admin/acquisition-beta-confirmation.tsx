import Link from "next/link";
import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { buttonVariants } from "@/components/ui/button";

export function BetaConfirmation({ period, signedIn }: { period: string; signedIn: boolean }) {
  return <AuthPageShell contentAlignment="center" visualVariant="app" title="Inscrição recebida"
    description="Sua conta foi criada. A equipe da DirectScal vai avaliar o fluxo escolhido e combinar a conversa com você.">
    <div className="grid gap-4">
      <div className="space-y-1 text-sm">
        <p className="font-medium">Preferência de horário · {period}</p>
        <p className="text-muted-foreground">Horário de Brasília. Aguarde a confirmação da equipe antes de reservar o horário.</p>
      </div>
      <Link className={buttonVariants()} href={signedIn ? "/omdx" : "/entrar"}>
        {signedIn ? "Acessar Maturidade" : "Entrar com a conta criada"}
      </Link>
    </div>
  </AuthPageShell>;
}
