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

