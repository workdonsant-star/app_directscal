"use client";

import { AdminActionPointsWorkspace } from "@/components/admin/admin-action-points-workspace";
import type { AdminCompanyActionPoint, AdminCompanyActionPointInput } from "@/lib/contracts/admin-company-action-points";
import { getDemoAdminAssets } from "@/lib/data/demo/demo-admin-assets";
import { demoRoutineUsers, demoRoutineWorkspace } from "@/lib/data/demo/demo-admin-routines";
import { DEMO_DATE } from "@/lib/data/demo/demo-data";
import type { DemoActionPoint, DemoState } from "@/lib/data/demo/demo-state";
import { updateDemoPublication, useDemo } from "./demo-store";

function seedActionPoints(state: DemoState): DemoActionPoint[] {
  const [first, second] = getDemoAdminAssets(state);
  if (!first || !second) return [];
  return [
    { id: "demo-ap-1", title: "Sustentar o ritual semanal de prioridades", assetId: first.id, leaderUserId: demoRoutineUsers[0]?.userId ?? "", deadline: null, frequency: "semanal", weekdays: [1], sendTime: "09:00", scheduleStartsOn: "2026-11-02", reason: "Comunicação teve a maior divergência entre camadas: a operação não reconhece as prioridades definidas pela liderança.", action: "Conduzir o ritual toda segunda e registrar prioridades e impedimentos no canal da área.", continuity: `${first.title} define pauta, participantes e registro. O agente usa esse padrão para acompanhar o ritual no Slack.` },
    { id: "demo-ap-2", title: "Aplicar o padrão de resultados semanais", assetId: second.id, leaderUserId: demoRoutineUsers[1]?.userId ?? "", deadline: "2026-11-30", frequency: "semanal", weekdays: [5], sendTime: "16:00", scheduleStartsOn: "2026-11-02", reason: "Performance tem indicadores sem dono e revisões sem regularidade.", action: "Atualizar os resultados da semana e registrar desvios com a causa.", continuity: `${second.title} é a referência única do acompanhamento. Desvios recorrentes indicam que ele precisa de revisão.` },
  ];
}

function lastTest(state: DemoState, point: DemoActionPoint) {
  return point.lastTest ?? (state.adminTestedActionPoints?.includes(point.id)
    ? { id: "demo-followup-" + point.id, createdAt: DEMO_DATE } : null);
}

function checkLinks(state: DemoState, point: DemoActionPoint) {
  if (!state.slackConnected || !demoRoutineUsers.some(user => user.userId === point.leaderUserId)
    || !getDemoAdminAssets(state).some(asset => asset.id === point.assetId && !asset.archivedAt && asset.status === "publicado")) {
    throw new Error("Revise o ativo publicado e o líder da rotina.");
  }
}

export function DemoAdminActionPoints() {
  const { state } = useDemo();
  const assets = getDemoAdminAssets(state).filter(asset => !asset.archivedAt && asset.status === "publicado");
  const points = state.adminActionPoints ?? seedActionPoints(state);
  const manual = {
    items: points.map(point => {
      const test = lastTest(state, point);
      const leader = demoRoutineUsers.find(user => user.userId === point.leaderUserId);
      return {
        ...point,
        assetTitle: assets.find(asset => asset.id === point.assetId)?.title ?? "Ativo indisponível",
        leaderName: leader?.name ?? "Sem líder",
        leaderAvatarUrl: leader?.avatarUrl ?? null,
        updatedAt: point.updatedAt ?? DEMO_DATE,
        followup: test ? { ...test, status: "enviado" as const, reports: [] } : null,
      };
    }),
    assets: assets.map(asset => ({ id: asset.id, title: asset.title })),
    leaders: demoRoutineUsers.map(user => ({ userId: user.userId, name: user.name, avatarUrl: user.avatarUrl ?? null })),
    slackConnected: state.slackConnected,
  };

  function saveManual(input: AdminCompanyActionPointInput) {
    const item: DemoActionPoint = {
      id: input.id, title: input.title, assetId: input.assetId, leaderUserId: input.leaderUserId,
      deadline: input.deadline, frequency: input.frequency, weekdays: input.weekdays,
      sendTime: input.sendTime, scheduleStartsOn: input.scheduleStartsOn,
      reason: input.reason, action: input.action, continuity: input.continuity,
    };
    return updateDemoPublication(current => {
      const list = current.adminActionPoints ?? seedActionPoints(current);
      const previous = list.find(entry => entry.id === item.id);
      const revision = previous ? previous.updatedAt ?? DEMO_DATE : null;
      if (revision !== input.expectedUpdatedAt) throw new Error("A rotina mudou. Recarregue antes de salvar novamente.");
      checkLinks(current, item);
      item.updatedAt = new Date(Math.max(Date.now(), revision ? Date.parse(revision) + 1 : 0)).toISOString();
      item.lastTest = previous?.lastTest;
      return { ...current, adminActionPoints: previous ? list.map(entry => entry.id === item.id ? item : entry) : [...list, item] };
    });
  }

  function testManual(item: AdminCompanyActionPoint) {
    return updateDemoPublication(current => {
      const list = current.adminActionPoints ?? seedActionPoints(current);
      const saved = list.find(point => point.id === item.id);
      if (!saved || (saved.updatedAt ?? DEMO_DATE) !== item.updatedAt || lastTest(current, saved)?.id !== item.followup?.id) {
        throw new Error("A rotina ou o acompanhamento mudou. Atualize a página e confira o último envio.");
      }
      checkLinks(current, saved);
      const test = { id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      return { ...current, adminActionPoints: list.map(point => point.id === item.id ? { ...point, lastTest: test } : point) };
    });
  }

  return <AdminActionPointsWorkspace workspace={demoRoutineWorkspace(state)} manual={manual} saveManual={saveManual} testManual={testManual} />;
}
