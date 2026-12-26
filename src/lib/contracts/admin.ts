import { z } from "zod";

import { idSchema, isoDateTimeSchema } from "./omdx";

export const adminModuleStatusValues = ["ativo", "inativo"] as const;
export const acquisitionCampaignStatusValues = ["ativo", "pausado"] as const;
export const acquisitionLeadStatusValues = [
  "lead",
  "pending_company",
  "account_created",
] as const;
export const acquisitionAccountProviderValues = ["google", "password"] as const;
export const acquisitionFormFieldTypeValues = [
  "text",
  "email",
  "phone",
  "number",
  "select",
  "textarea",
] as const;

export const adminModuleStatusSchema = z.enum(adminModuleStatusValues);
export const acquisitionCampaignStatusSchema = z.enum(
  acquisitionCampaignStatusValues,
);
export const acquisitionLeadStatusSchema = z.enum(acquisitionLeadStatusValues);
export const acquisitionAccountProviderSchema = z.enum(
  acquisitionAccountProviderValues,
);
export const acquisitionFormFieldTypeSchema = z.enum(
  acquisitionFormFieldTypeValues,
);

export const acquisitionFormFieldSchema = z.object({
  id: idSchema,
  label: z.string().min(1),
  type: acquisitionFormFieldTypeSchema,
  required: z.boolean(),
  placeholder: z.string().nullable(),
  options: z.array(z.string().min(1)).nullable(),
  order: z.number().int().nonnegative(),
});

export const adminModuleSchema = z.object({
  id: idSchema,
  slug: z.string().min(1),
  name: z.string().min(1),
  shortName: z.string().min(1),
  description: z.string().min(1),
  status: adminModuleStatusSchema,
  productPath: z.string().min(1),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  campaignsCount: z.number().int().nonnegative(),
  activeCampaigns: z.number().int().nonnegative(),
  leadCount: z.number().int().nonnegative(),
  companyCount: z.number().int().nonnegative(),
});

export const clientModuleAccessSchema = z.object({
  moduleId: idSchema,
  enabled: z.boolean(),
  updatedAt: isoDateTimeSchema.nullable().default(null),
});

export const acquisitionCampaignSchema = z.object({
  id: idSchema,
  moduleId: idSchema,
  name: z.string().min(1),
  source: z.string().min(1),
  status: acquisitionCampaignStatusSchema,
  slug: z.string().min(1),
  publicPath: z.string().min(1),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  visits: z.number().int().nonnegative(),
  fields: z.array(acquisitionFormFieldSchema).min(1),
});

export const campaignWriteSchema = acquisitionCampaignSchema.extend({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().trim().min(1),
  source: z.string().trim().min(1),
}).refine(campaign =>
  campaign.publicPath === `/a/${campaign.slug}` &&
  new Set(campaign.fields.map(field => field.id)).size === campaign.fields.length
);

export const leadSchema = z.object({
  id: idSchema,
  moduleId: idSchema,
  campaignId: idSchema,
  campaignName: z.string().min(1),
  source: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().nullable(),
  role: z.string().nullable(),
  companyName: z.string().min(1),
  companySize: z.string().nullable(),
  objective: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  fieldValues: z.record(z.string(), z.string()),
  status: acquisitionLeadStatusSchema.default("lead"),
  accountProvider: acquisitionAccountProviderSchema.nullable().default(null),
  userId: z.string().nullable().default(null),
  organizationId: z.string().nullable().default(null),
});

export const leadCompanySchema = z.object({
  id: idSchema,
  organizationId: idSchema.nullable().default(null),
  name: z.string().min(1),
  users: z.array(z.object({ name: z.string().nullable(), email: z.string().email() })).default([]),
  companySize: z.string().nullable(),
  employeeCount: z.number().int().positive().nullable().default(null),
  leadCount: z.number().int().nonnegative(),
  moduleNames: z.array(z.string().min(1)),
  sources: z.array(z.string().min(1)),
  moduleAccess: z.array(clientModuleAccessSchema).default([]),
  firstLeadAt: isoDateTimeSchema.nullable(),
  lastLeadAt: isoDateTimeSchema.nullable(),
});

export const adminModuleAccessInputSchema = z.object({
  organizationId: idSchema,
  moduleId: idSchema,
  enabled: z.boolean(),
});

export const acquisitionSubmissionInputSchema = z.object({
  slug: z.string().min(1),
  values: z.record(z.string(), z.string()),
});

export type AdminModuleStatus = z.infer<typeof adminModuleStatusSchema>;
export type AcquisitionCampaignStatus = z.infer<
  typeof acquisitionCampaignStatusSchema
>;
export type AcquisitionLeadStatus = z.infer<typeof acquisitionLeadStatusSchema>;
export type AcquisitionAccountProvider = z.infer<
  typeof acquisitionAccountProviderSchema
>;
export type AcquisitionFormFieldType = z.infer<
  typeof acquisitionFormFieldTypeSchema
>;
export type AcquisitionFormField = z.infer<typeof acquisitionFormFieldSchema>;
export type AdminModule = z.infer<typeof adminModuleSchema>;
export type ClientModuleAccess = z.infer<typeof clientModuleAccessSchema>;
export type AcquisitionCampaign = z.infer<typeof acquisitionCampaignSchema>;
export type Lead = z.infer<typeof leadSchema>;
export type LeadCompany = z.infer<typeof leadCompanySchema>;
export type AdminModuleAccessInput = z.infer<
  typeof adminModuleAccessInputSchema
>;
export type AcquisitionSubmissionInput = z.infer<
  typeof acquisitionSubmissionInputSchema
>;
