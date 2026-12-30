import { isQualityCommand } from "@/lib/contracts/project-quality";
import { capacitySignal } from "@/lib/contracts/project-capacity";
import { absenceNotice } from "@/lib/contracts/project-absence";
import { processQuestion } from "@/lib/contracts/project-process";
import { progressStatement } from "@/lib/contracts/project-slack-progress";
import { slackQuestionSchema, type SlackQuestion } from "@/lib/contracts/slack-delivery";

export type SlackEventPayload = {
  type?: string;
  challenge?: string;
  team_id?: string;
  event_id?: string;
  event?: {
    type?: string;
    subtype?: string;
    edited?: { user?: string; ts?: string };
    bot_id?: string;
    user?: string;
    text?: string;
    channel?: string;
    channel_type?: string;
    ts?: string;
    thread_ts?: string;
  };
};

// Menções em canais respondem na thread; mensagens diretas ao app respondem
// na própria conversa; respostas sem menção numa thread em que o bot já
// participou continuam a conversa.
export function getQuestionEvent(payload: SlackEventPayload): SlackQuestion | null {
  const event = payload.event;

  if (
    payload.type !== "event_callback" ||
    !payload.team_id ||
    !event ||
    event.subtype ||
    event.edited ||
    event.bot_id ||
    !event.user ||
    !event.channel ||
    !event.ts
  ) {
    return null;
  }

  if (typeof event.text === "string" && (event.type === "message" || event.type === "app_mention")) {
    const mention = event.type === "app_mention";
    const direct = event.channel_type === "im";
    const raw = mention ? event.text.replace(/^\s*<@[A-Z0-9]+>\s*/u, "") : event.text;
    if (isQualityCommand(raw)) {
      if (!direct || !event.channel.startsWith("D") || event.type !== "message" || raw.length > 2000) return null;
      return slackQuestionSchema.parse({ kind: "direct", teamId: payload.team_id, userId: event.user, channel: event.channel,
        ts: event.ts, threadTs: event.thread_ts, text: raw.trim() });
    }
    const notice = capacitySignal(raw) ?? absenceNotice(raw, event.ts);
    if (notice !== null) {
      if (!notice || (!mention && !direct && !["channel", "group"].includes(event.channel_type ?? ""))) return null;
      return slackQuestionSchema.parse({
        teamId: payload.team_id, userId: event.user, channel: event.channel, ts: event.ts, text: notice,
        kind: direct ? "direct" : mention ? "mention" : event.thread_ts ? "thread_reply" : "ambient",
        threadTs: event.thread_ts ?? (direct ? undefined : event.ts),
      });
    }
  }

  if (event.type === "message" && ["channel", "group"].includes(event.channel_type ?? "") &&
    !event.thread_ts && typeof event.text === "string" && (progressStatement(event.text) || processQuestion(event.text))) {
    return slackQuestionSchema.parse({
      kind: "ambient", ts: event.ts, teamId: payload.team_id, userId: event.user,
      channel: event.channel, threadTs: event.ts, text: event.text,
    });
  }

  if (event.type === "app_mention") {
    return slackQuestionSchema.parse({
      kind: "mention",
      ts: event.ts,
      teamId: payload.team_id,
      userId: event.user,
      channel: event.channel,
      threadTs: event.thread_ts ?? event.ts,
      text: event.text ?? "",
    });
  }

  if (event.type === "message" && event.channel_type === "im") {
    return slackQuestionSchema.parse({
      kind: "direct",
      ts: event.ts,
      teamId: payload.team_id,
      userId: event.user,
      channel: event.channel,
      threadTs: event.thread_ts,
      text: event.text ?? "",
    });
  }

  if (
    event.type === "message" &&
    (event.channel_type === "channel" || event.channel_type === "group") &&
    event.thread_ts &&
    event.thread_ts !== event.ts
  ) {
    return slackQuestionSchema.parse({
      kind: "thread_reply",
      ts: event.ts,
      teamId: payload.team_id,
      userId: event.user,
      channel: event.channel,
      threadTs: event.thread_ts,
      text: event.text ?? "",
    });
  }

  return null;
}

