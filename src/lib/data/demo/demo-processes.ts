import { recordedMeetingSchema } from "@/lib/contracts/organizational-memory";
import { processCommand, processText, processWorkspace, type ProcessCommand, type ProcessWorkspaceData } from "@/lib/contracts/process-workspace";
import type { ProcessMap } from "@/lib/contracts/process-map";

export const processInterviews = recordedMeetingSchema.array().parse([
  {
    id: "06010000-0000-4000-8000-000000000001", title: "Entrevista de Copy", date: "2026-12-20", minutes: 24,
    participants: ["Redação", "Coordenação de Copy"],
    transcript: { excerpt: `Entrevistadora: Como o briefing vira um roteiro aprovado? Quem confere e quantos voltam para ajuste?
Redação: Minha etapa é escrever o roteiro. Recebo o briefing aprovado. Entrego o roteiro para revisão. Faço 40 vezes por mês. Hoje levo 45 minutos. Registro 6 devoluções por mês.
Coordenação de Copy: Minha etapa é escrever o roteiro. Recebo o briefing aprovado. Entrego o roteiro para revisão. Faço 40 vezes por mês. Hoje levo 60 minutos. Registro 6 devoluções por mês.
Coordenação de Copy: Minha etapa é revisar o roteiro. Recebo o roteiro para revisão. Entrego o roteiro aprovado. Exige aprovação.` },
  },
  {
    id: "06010000-0000-4000-8000-000000000002", title: "Entrevista de Vídeo", date: "2026-12-19", minutes: 18,
    participants: ["Produção", "Edição"],
    transcript: { excerpt: `Entrevistadora: Quem recebe o roteiro aprovado? Como o material chega à edição e quem entrega o anúncio?
Produção: Minha etapa é separar os arquivos. Recebo o roteiro aprovado. Entrego os arquivos de gravação. Faço 40 vezes por mês. Hoje levo 10 minutos. Registro 0 devoluções por mês.
Edição: Minha etapa é editar o vídeo. Recebo os arquivos de gravação. Entrego o anúncio para aprovação. Faço 40 vezes por mês. Registro 4 devoluções por mês. Exige aprovação.` },
  },
]);

export const interviewSources = processWorkspace.shape.meetings.parse(processInterviews.map(meeting => ({
  source: meeting.id, title: meeting.title, startedAt: meeting.date + "T12:00:00Z",
})));

export function readProcessInterview(source: string) {
  const meeting = processInterviews.find(row => row.id === source);
  return processText.parse({ content: meeting?.transcript?.excerpt }).content;
}

export function recordDemoDiagnosis(history: ProcessWorkspaceData["diagnoses"], map: ProcessMap, input: ProcessCommand) {
  const command = processCommand.parse(input);
  if (command.action !== "diagnose" || command.processId !== map.id || command.revision !== history.length)
    throw new Error("A referência mudou. Reabra o processo para conferir a última revisão.");
  return processWorkspace.shape.diagnoses.parse([...history, {
    id: crypto.randomUUID(), recordedAt: new Date().toISOString(), snapshot: map,
    version: history.filter(row => row.snapshot.id === map.id).length + 1, evidence: command.evidence,
  }]);
}
