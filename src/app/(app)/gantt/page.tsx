import { redirect } from "next/navigation";

// Rota legada: Rotinas vive em /action-points.
export default function LegacyGanttPage() {
  redirect("/action-points");
}
