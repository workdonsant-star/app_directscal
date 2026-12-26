import { z } from "zod";

const metaId = z.string().regex(/^\d+$/);
const metaToken = z.string().trim().min(10).max(1800).regex(/^[!-~]+$/);
export const metaAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect") }),
  z.object({ action: z.literal("connect-local") }),
  z.object({ action: z.literal("connect-board") }),
  z.object({ action: z.literal("disconnect-board") }),
  z.object({ action: z.literal("disconnect-local") }),
  z.object({ action: z.literal("disconnect") }),
]);
export const metaCallback = z.object({
  state: z.string().min(32), code: z.string().min(1).optional(), error: z.string().optional(),
});
export const metaGrant = z.object({ access_token: metaToken });
export const metaAccountPage = z.object({
  data: z.array(z.object({
    account_id: metaId, name: z.string(), currency: z.string().nullish(),
    account_status: z.number().int().nullish(),
    business: z.object({ id: metaId, name: z.string().optional() }).nullish(),
  })),
  paging: z.object({
    next: z.string().optional(), cursors: z.object({ after: z.string().optional() }).optional(),
  }).optional(),
});
export type MetaAccount = z.infer<typeof metaAccountPage>["data"][number];

const amount = z.string().regex(/^\d+(\.\d+)?$/).transform(Number).pipe(z.number());
export const metaAdsPage = z.object({
  data: z.array(z.object({
    id: metaId, name: z.string(), effective_status: z.string(),
    insights: z.object({ data: z.array(z.object({
      spend: amount, account_currency: z.string().regex(/^[A-Z]{3}$/),
      action_values: z.array(z.object({ action_type: z.string(), value: amount })).optional(),
    })).max(1) }).optional(),
  })),
  paging: metaAccountPage.shape.paging,
});

export const metaBoardQuery = z.strictObject({ conta: metaId.optional() });
export const localMetaQuery = z.object({ conta: metaId.optional(), lista: z.enum(["destinos", "contas"]).optional() });
export const localMetaResult = z.object({
  accounts: z.array(z.object({ account_id: metaId, name: z.string() })),
  additional: z.boolean().optional(),
  selected: metaId.nullable(),
  rows: z.array(z.object({
    id: metaId, name: z.string(), status: z.string(),
    metrics: z.object({
      currency: z.string().regex(/^[A-Z]{3}$/), adSpend: z.number().optional(), adRevenue: z.number().optional(),
      adRoas: z.number().optional(), adRoi: z.number().optional(),
    }),
  })),
});
export type LocalMetaResult = z.infer<typeof localMetaResult>;

export const metaDestinations = z.object({
  sets: z.array(z.object({ id: metaId, name: z.string(), campaign: z.object({ name: z.string() }).optional() })),
});
export const metaTestAd = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("image"), conta: metaId, adset: metaId, name: z.string().trim().min(1).max(255),
    page: metaId, message: z.string().trim().min(1).max(2000),
    link: z.url({ protocol: /^https$/ }).max(2048) }),
  z.object({ mode: z.literal("creative"), conta: metaId, adset: metaId, name: z.string().trim().min(1).max(255), creative: metaId }),
]);
export const metaCreated = z.object({ id: metaId });
export const metaImage = z.object({ images: z.record(z.string(), z.object({ hash: z.string().min(1) })) });
export type MetaTestAd = z.infer<typeof metaTestAd>;
