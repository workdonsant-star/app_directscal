import { z } from "zod";

import { idSchema, isoDateTimeSchema } from "./omdx";

export const dbUserProfileSchema = z.object({
  id: idSchema,
  organization_id: idSchema,
  name: z.string().min(1),
  email: z.string().email(),
  avatar_url: z.string().url().nullable(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});

export const userProfileSchema = z.object({
  id: idSchema,
  organizationId: idSchema,
  name: z.string().min(1),
  email: z.string().email(),
  avatarUrl: z.union([z.string().url(), z.string().regex(/^\/(?!\/)/)]).nullable(),
  company: z.string().min(1),
  employeeCount: z.number().int().min(1),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const companyLogoSchema = z.string().max(1_000_000).regex(
  /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/,
  "Selecione um logo válido.",
).nullable();

export const companyProfileDetailsSchema = z.object({
  socialName: z.string().nullable(),
  logoUrl: companyLogoSchema.optional(),
  officialName: z.string().min(1),
  cnpj: z.string().nullable(),
  registrationStatus: z.string().nullable(),
  activityStartedAt: z.string().nullable(),
  cnaeCode: z.string().nullable(),
  cnaeDescription: z.string().nullable(),
  legalNature: z.string().nullable(),
  registrySize: z.string().nullable(),
  registeredAddress: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  position: z.string().nullable(),
  industry: z.string().nullable(),
  instagram: z.string().nullable(),
  website: z.string().nullable(),
  companySize: z.string().nullable(),
  lastQuarterRevenue: z.string().nullable(),
  challenges: z.string().nullable(),
});

export const profileSettingsDataSchema = userProfileSchema.extend({
  companyDetails: companyProfileDetailsSchema,
  profilePersisted: z.boolean().optional(),
});

export const profilePositionOptions = [
  "Gerente",
  "Diretor",
  "Fundador",
  "CO-Fundador",
  "Sócio",
  "Líder",
] as const;

export const profileCompanySizeOptions = [
  "1-10 pessoas",
  "11-50 pessoas",
  "51-200 pessoas",
  "201-500 pessoas",
  "Mais de 500 pessoas",
] as const;

export const profileRevenueOptions = [
  "Até R$ 250 mil",
  "R$ 250 mil a R$ 500 mil",
  "R$ 500 mil a R$ 1 milhão",
  "R$ 1 milhão a R$ 2 milhões",
  "R$ 2 milhões a R$ 5 milhões",
  "R$ 5 milhões a R$ 10 milhões",
  "R$ 10 milhões a R$ 25 milhões",
  "Acima de R$ 25 milhões",
] as const;

export const updateProfileCommercialInputSchema = z.object({
  socialName: z.string().trim().max(160).nullable(),
  logoUrl: companyLogoSchema.optional(),
  position: z.enum(profilePositionOptions).nullable(),
  industry: z.string().trim().max(160).nullable(),
  instagram: z.string().trim().max(160).nullable(),
  website: z.string().trim().max(2048).nullable(),
  companySize: z.enum(profileCompanySizeOptions).nullable(),
  lastQuarterRevenue: z.enum(profileRevenueOptions).nullable(),
});

export const updateProfileInputSchema = z.object({
  userId: idSchema,
  name: z.string().min(1),
  avatarUrl: z.string().url().nullable().optional(),
});

export const changePasswordInputSchema = z.object({
  userId: idSchema,
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

export const updateOrganizationInputSchema = z.object({
  organizationId: idSchema,
  employeeCount: z.number().int().min(1),
});

export type DbUserProfile = z.infer<typeof dbUserProfileSchema>;
export type UserProfile = z.infer<typeof userProfileSchema>;
export type CompanyProfileDetails = z.infer<typeof companyProfileDetailsSchema>;
export type ProfileSettingsData = z.infer<typeof profileSettingsDataSchema>;
export type UpdateProfileCommercialInput = z.infer<
  typeof updateProfileCommercialInputSchema
>;
export type UpdateProfileInput = z.infer<typeof updateProfileInputSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationInputSchema>;

// Fotos recortadas são armazenadas no banco; não aceitar blob URLs locais.
export const persistedAvatarSchema = z.string().max(1_000_000).refine(
  (value) => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
    || /^https:\/\//.test(value) || /^\/(?!\/)/.test(value),
  "Selecione uma foto válida.",
).nullable();
export const personalProfileInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  avatarUrl: persistedAvatarSchema,
}).strict();

export const personalProfileSavedSchema = z.object({
  profile: personalProfileInputSchema.extend({ profilePersisted: z.literal(true) }),
});

export const profileScopeHeader = "X-Profile-Scope";
export const profileScopeSchema = z.string().regex(/^[a-f0-9]{64}$/);

export function profileWriteHeaders(scope?: string) {
  return { "Content-Type": "application/json", ...(scope ? { [profileScopeHeader]: scope } : {}) };
}
