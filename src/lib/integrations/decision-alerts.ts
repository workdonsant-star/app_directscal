import "server-only";
import { createHash } from "node:crypto";
import { alertAcceptance, alertAttempt, alertConfig, alertStatus, type AlertConfig } from "@/lib/contracts/decision-alerts";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

type Binding = AlertConfig["bindings"][number];
type Result = { state: "accepted"; receipt: string } | { state: "failed" | "uncertain" | "retry" | "cancelled" };

function configuration() {
  if (process.env.WHATSAPP_ALERTS_ENABLED !== "true") return null;
  const token = process.env.WHATSAPP_ALERT_TOKEN;
  if (!token?.trim() || !process.env.WHATSAPP_ALERTS_CONFIG) throw new Error("Configuração incompleta.");
  const config = alertConfig.parse(JSON.parse(process.env.WHATSAPP_ALERTS_CONFIG));
  return { ...config, token };
}

async function dispatch(recipient: Binding, command: Record<string, Json>) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private").rpc("project_decision_alert", {
    p_org: recipient.org, p_actor: recipient.owner, p_input: { binding: recipient.id, ...command },
  });
  if (error) throw new Error("Alerta indisponível.");
  return data;
}

async function send(binding: Binding, reference: string): Promise<Result> {
  // Uma revogação ou troca de número durante a reserva invalida a tentativa.
  const current = configuration();
  const active = current?.bindings.find(person => person.id === binding.id);
  if (!current || !active || JSON.stringify(active) !== JSON.stringify(binding) || Date.parse(active.until) <= Date.now())
    return { state: "cancelled" };
  const to = active.phone.slice(1);
  try {
    const response = await fetch("https://graph.facebook.com/v25.0/" + current.senderId + "/messages", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + current.token },
      body: JSON.stringify({
        messaging_product: "whatsapp", to, type: "template",
        template: { name: current.template, language: { code: "pt_BR" },
          components: [{ type: "body", parameters: [{ type: "text", text: reference }] }] },
      }),
    });
    if (response.status === 429) return { state: "retry" };
    if (!response.ok) return { state: response.status >= 500 || response.status === 408 ? "uncertain" : "failed" };
    const proof = alertAcceptance.parse(await response.json());
    if (proof.contacts[0].input !== to || proof.contacts[0].wa_id !== to) return { state: "uncertain" };
    return { state: "accepted", receipt: createHash("sha256").update(proof.messages[0].id).digest("hex") };
  } catch {
    return { state: "uncertain" };
  }
}

export async function processDecisionAlert() {
  const config = configuration();
  if (!config) return "disabled";
  for (const recipient of config.bindings) {
    const authorized = Math.max(Date.parse(recipient.consentAt), Date.parse(recipient.verifiedAt));
    if (authorized > Date.now() || Date.parse(recipient.until) <= Date.now()) continue;
    const result = await dispatch(recipient, { action: "claim", membership: recipient.membership,
      authorizedAt: new Date(authorized).toISOString(), until: recipient.until });
    const pending = alertAttempt.nullable().parse(result);
    if (!pending) continue;
    const outcome = await send(recipient, pending.reference);
    return alertStatus.parse(await dispatch(recipient, { action: "finish", attempt: pending.attempt, ...outcome }));
  }
  return "idle";
}
