import { z } from "zod";

export const meetAction = z.enum(["connect", "automatic", "sync", "disconnect"]);
export const meetGrant = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1), scope: z.string(),
});
export const meetAccount = z.object({ email: z.email(), email_verified: z.literal(true) });
export const meetEvent = z.object({
  summary: z.string().optional(),
  organizer: z.object({ self: z.boolean().optional() }).optional(),
  status: z.string().optional(), visibility: z.string().optional(),
  start: z.object({ dateTime: z.iso.datetime({ offset: true }).optional() }),
  end: z.object({ dateTime: z.iso.datetime({ offset: true }).optional() }),
  conferenceData: z.object({
    conferenceId: z.string().optional(),
    conferenceSolution: z.object({ key: z.object({ type: z.string() }) }).optional(),
  }).optional(),
});
export const meetSpace = z.object({
  name: z.string().regex(/^spaces\/[\w-]+$/),
  config: z.object({
    artifactConfig: z.object({
      transcriptionConfig: z.object({ autoTranscriptionGeneration: z.string().optional() }).optional(),
    }).optional(),
  }).optional(),
});
export const conference = z.object({
  name: z.string().regex(/^conferenceRecords\/[\w-]+$/),
  startTime: z.iso.datetime(), endTime: z.iso.datetime().optional(),
});
export const transcript = z.object({
  name: z.string().regex(/^conferenceRecords\/[\w-]+\/transcripts\/[\w-]+$/),
  state: z.string(), startTime: z.iso.datetime(),
});
export const spokenLine = z.object({ participant: z.string(), text: z.string(), startTime: z.iso.datetime() });
const speaker = z.object({ displayName: z.string().optional() });
export const meetParticipant = z.object({
  name: z.string(), signedinUser: speaker.optional(), anonymousUser: speaker.optional(), phoneUser: speaker.optional(),
});
export const meetNotes = z.object({
  summary: z.string().trim().min(1).max(3000),
  decisions: z.array(z.string().max(800)).max(50),
  tasks: z.array(z.object({ task: z.string().max(800), owner: z.string().max(200).nullable(), deadline: z.string().max(200).nullable() })).max(50),
});

export const importedTranscript = z.object({
  participants: z.array(z.string().trim().min(1)).default([]),
  notes: meetNotes.nullable().default(null), source: z.string(), title: z.string().min(1), started_at: z.iso.datetime({ offset: true }),
  minutes: z.number().int().positive(), content: z.string().trim().min(1),
});
export type ImportedTranscript = z.infer<typeof importedTranscript>;

