import { z } from "zod";

const text = z.string().trim().min(1);

const meeting = z.object({
  title: text,
  date: z.iso.date(),
  minutes: z.number().int().positive(),
  participants: z.array(text).min(1),
  transcript: z.object({
    decision: text,
    excerpt: text,
  }).nullable(),
});

export const recordedMeetingSchema = z.union([
  meeting.extend({ id: z.undefined().optional() }),
  meeting.extend({
    id: z.uuid(),
    participants: z.array(text),
    transcript: z.object({ excerpt: text, decision: z.undefined().optional() }),
  }),
]);

export type RecordedMeeting = z.infer<typeof recordedMeetingSchema>;

export const audioLimit = 24_000_000;
export const recordingType = z.enum(["audio/webm", "audio/mp4"]);
export const transcriptionSchema = z.object({ text });
