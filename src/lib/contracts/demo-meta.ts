import { z } from "zod";

const id = z.string().trim().min(1);
export const metaPublicationSchema = z.object({
  id,
  creative: id,
  title: id,
  offer: id,
  offerId: id.nullable().optional(),
  profile: id,
  business: id,
  account: id,
  model: z.enum(["Teste", "Remarketing"]),
  author: id,
  created: z.iso.datetime(),
  material: z
    .object({
      files: z.array(z.object({ id: z.uuid(), name: id, size: z.int().nonnegative() })),
      urls: z.array(z.object({ id: z.uuid(), url: z.url({ protocol: /^https?$/ }) })),
    })
    .optional(),
  uncertain: z.boolean().optional(),
  remoteActive: z.boolean().optional(),
  history: z
    .array(
      z.object({
        at: z.iso.datetime(),
        author: id,
        result: z.enum(["Ativado", "Pausado", "Resposta incerta", "Ativo na origem", "Pausado na origem"]),
      }),
    )
    .optional(),
  active: z.boolean(),
  started: z.boolean(),
});
export const demoMetaSchema = z.object({
  profiles: z.array(
    z.object({
      name: id.max(60),
      connected: z.boolean(),
      publish: z.boolean(),
      businesses: z.array(z.object({ name: id, accounts: id.array() })),
    }),
  ),
  failures: metaPublicationSchema.omit({ active: true, started: true, uncertain: true }).array().optional(),
  publications: metaPublicationSchema.array(),
});
export type DemoMeta = z.infer<typeof demoMetaSchema>;
export type MetaPublication = z.infer<typeof metaPublicationSchema>;
