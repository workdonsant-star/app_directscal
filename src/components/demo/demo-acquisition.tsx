"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AcquisitionProgressiveForm, type AcquisitionProgressiveFormValues } from "@/components/admin/acquisition-progressive-form";
import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { Button } from "@/components/ui/button";
import { demoAdminSnapshot, demoBetaCampaign, demoCampaigns } from "@/lib/data/demo/demo-admin-data";
import { demoBetaIdentity, registerDemoLead, restartDemoBeta } from "@/lib/data/demo/demo-acquisition";
import { updateDemoPublication, useDemo } from "./demo-store";

export function DemoAcquisition({ slug, googleCompletion = false }: { slug: string; googleCompletion?: boolean }) {
  const router = useRouter();
  const { state } = useDemo();
  const campaign = demoCampaigns(state).find(item => item.slug === slug);
  const selectedModule = demoAdminSnapshot.modules.find(module => module.id === campaign?.moduleId);
  const beta = campaign?.id === demoBetaCampaign.id;
  const [googleTest, setGoogleTest] = useState(false);
  const google = googleCompletion || googleTest;
  const [opened, setOpened] = useState(false);
  const [failLogin, setFailLogin] = useState(false);
  const [step, setStep] = useState<"choice" | "email">(googleCompletion ? "email" : "choice");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!campaign || !selectedModule) return <AuthPageShell title="Link inválido" description="Este link de aquisição não foi encontrado ou não está disponível." visualVariant="app"><p className="text-xs text-muted-foreground">Solicite um novo link para a equipe Directscal.</p></AuthPageShell>;
  if (campaign.status === "pausado") return <AuthPageShell title="Campanha pausada" description="Este link existe, mas a campanha não está ativa neste momento." visualVariant="app"><p className="text-xs text-muted-foreground">A equipe Directscal pode reativar o acesso ou enviar um novo link.</p></AuthPageShell>;
  const lead = beta ? state.adminLeads?.find(row=>row.campaignId===demoBetaCampaign.id && row.email===demoBetaIdentity.email) : undefined;
  const restart = async () => {
    await updateDemoPublication(restartDemoBeta);
    setSubmitted(false);
    setGoogleTest(false);
    setFailLogin(false);
    setError(null);
    setStep("choice");
    setOpened(false);
    if (googleCompletion) router.replace(`/demo/a/${slug}`);
  };
  if (beta && !opened && !googleCompletion) return (
    <AuthPageShell title="Teste o Symbach com a sua equipe" visualVariant="app" contentAlignment="center"
      description="Escolha um fluxo da operação para avaliar com a DirectScal. A participação no Beta depende da análise da equipe.">
      <div className="grid gap-4">
        <p className="text-sm text-muted-foreground">Anúncio fictício · {campaign.name}</p>
        <Button size="lg" onClick={()=>setOpened(true)}>Conhecer o Beta</Button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={failLogin} onChange={event=>setFailLogin(event.target.checked)}
            className="size-4 accent-primary" />
          Simular falha na entrada automática
        </label>
        {lead && <Button variant="outline" onClick={restart}>Reiniciar inscrição de teste</Button>}
      </div>
    </AuthPageShell>
  );
  if (beta && submitted && lead) return (
    <AuthPageShell title="Inscrição recebida" visualVariant="app" contentAlignment="center"
      description="Na simulação, a equipe avalia o fluxo escolhido e combina a conversa com você.">
      <div className="grid gap-4">
        <div className="space-y-1 text-sm">
          <p>{lead.fieldValues.foco_beta} · {lead.source}</p>
          <p className="font-medium">Preferência de horário · {lead.fieldValues.periodo_preferido}</p>
          <p className="text-muted-foreground">Horário de Brasília. Nenhuma reunião foi marcada e nenhum convite foi enviado.</p>
        </div>
        {failLogin && <p role="alert" className="text-sm">A entrada automática falhou na simulação. Sua inscrição está salva. Entre com os dados fictícios sem repetir o cadastro.</p>}
        <Button nativeButton={false} render={<Link href={failLogin ? "/demo/entrar" : "/demo"} />}>
          {failLogin ? "Entrar com a conta de teste" : "Abrir a demo"}
        </Button>
        <Button variant="ghost" onClick={restart}>Reiniciar inscrição de teste</Button>
      </div>
    </AuthPageShell>
  );
  if (submitted && !beta) return <AuthPageShell title="Cadastro recebido na demo" description="O lead fictício foi adicionado à apresentação, sem criar uma conta ou enviar dados a serviços externos." visualVariant="app"><Button nativeButton={false} render={<Link href="/demo" />}>Abrir a demo</Button></AuthPageShell>;

  async function submit({ values }: AcquisitionProgressiveFormValues) {
    setSubmitting(true);
    setError(null);
    try {
      await updateDemoPublication(current => registerDemoLead(current, slug, values, google ? "google" : "password"));
      setSubmitted(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível registrar o lead fictício.");
    } finally {
      setSubmitting(false);
    }
  }

  return <AuthPageShell contentAlignment="center" title={step === "choice" ? beta ? "Participe do Beta do Symbach" : `Crie seu acesso ao ${selectedModule.shortName}` : google ? "Complete seu acesso" : "Continue com e-mail"} description={beta ? step === "choice" ? "Escolha o fluxo e indique sua preferência para conversar. A equipe ainda precisa confirmar o horário." : "Use apenas os dados fictícios abaixo. Nenhuma conta real será criada." : step === "choice" ? "Escolha como continuar para liberar seu ambiente de cliente." : "Preencha os dados da campanha para experimentar o fluxo da apresentação."} visualVariant="app">
    {step === "choice" ? <div className="grid gap-5">
      <div className="grid gap-3">
        <Button type="button" variant="outline" size="lg" className="h-[45px] w-full gap-2.5 bg-background text-sm font-normal" onClick={() => {
          if (!beta) return router.push(`/demo/a/${slug}/completar`);
          setGoogleTest(true);
          setStep("email");
        }}><Image src="/auth-figma-google.svg" alt="" width={18} height={18} className="size-4" aria-hidden="true" />Continuar com Google (simulação)</Button>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 text-xs text-foreground/80 dark:text-muted-foreground"><div className="h-px bg-border" /><span>ou</span><div className="h-px bg-border" /></div>
        <Button type="button" size="lg" className="h-[45px] w-full text-sm font-medium" onClick={() => setStep("email")}>Continuar com e-mail</Button>
      </div>
      <p className="text-xs text-muted-foreground">Este formulário usa apenas dados fictícios nesta apresentação.</p>
      <p className="text-xs text-muted-foreground">Já tem uma conta? <Link href="/demo/entrar" className="underline underline-offset-2">Entrar</Link></p>
    </div> : <div className="grid gap-4">
      {beta && <div className="space-y-1 text-sm text-muted-foreground">
        <p>{demoBetaIdentity.nome} · {demoBetaIdentity.email}</p>
        <p>CNPJ · {demoBetaIdentity.cnpj}</p>
        {!google && <p>Senha fictícia · TesteBeta123</p>}
      </div>}
      <AcquisitionProgressiveForm fields={[...campaign.fields].sort((a, b) => a.order - b.order)} includePassword={!google} isSubmitting={submitting} onFirstBack={() => {
        if (googleCompletion) return router.push(`/demo/a/${slug}`);
        setGoogleTest(false);
        setError(null);
        setStep("choice");
      }} onSubmit={submit} submitError={error} submittingLabel="Registrando na demo" />
      {beta && error && lead && <div className="grid gap-2">
        <Button nativeButton={false} render={<Link href="/demo/entrar" />}>Entrar com a conta de teste</Button>
        <Button variant="ghost" onClick={restart}>Reiniciar inscrição de teste</Button>
      </div>}
      {!beta && <p className="text-xs text-muted-foreground">Nenhum acesso real será criado.</p>}
    </div>}
  </AuthPageShell>;
}
