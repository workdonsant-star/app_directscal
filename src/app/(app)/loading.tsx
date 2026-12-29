import { AppPageHeaderSkeleton } from "@/components/app-page-header";
import { AppPage } from "@/components/app-page";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <AppPage className="gap-6">
      <AppPageHeaderSkeleton />
      <div role="status" aria-label="Carregando informações" className="flex flex-col gap-6">
        <div aria-hidden="true" className="flex flex-col gap-4">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    </AppPage>
  );
}
