import { AppPage } from "@/components/app-page";
import { ProductGuide } from "@/components/help/product-guide";

export const metadata = { title: "Guia de operação — Directscal" };

export default function OperationGuidePage() {
  return <AppPage><ProductGuide audience="operation" /></AppPage>;
}
