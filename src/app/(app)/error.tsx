"use client";

import { AppPageHeader } from "@/components/app-page-header";
import { AppPage } from "@/components/app-page";
import { Button } from "@/components/ui/button";

export default function Error({ unstable_retry }: { unstable_retry: () => void }) {
  return (
    <AppPage>
      <div role="alert" className="flex flex-col gap-3">
        <AppPageHeader title="Não foi possível carregar as informações" description="Tente novamente para consultar os dados atualizados." />
        <Button className="self-start" variant="outline" onClick={unstable_retry}>Tentar novamente</Button>
      </div>
    </AppPage>
  );
}
