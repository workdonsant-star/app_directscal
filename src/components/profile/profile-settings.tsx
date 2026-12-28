"use client";

import { personalProfileSavedSchema, profileWriteHeaders } from "@/lib/contracts/profile";
import { useProfileConfirmation } from "@/components/profile/profile-confirmation";

import { useAppRuntime } from "@/components/app-runtime";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";

import { AppTopbarActionsPortal } from "@/components/app-topbar-actions-portal";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProfileImageField } from "@/components/profile/profile-image-field";
import { SlackIdentitySection } from "@/components/profile/slack-identity-section";
import type { SlackIdentityStatus } from "@/lib/contracts/slack-identity";
import {
  profilePositionOptions,
} from "@/lib/contracts";
import { clearProfileOverrides } from "@/lib/profile-storage";
import type { ProfileSettingsData } from "@/lib/types";

type ProfileSettingsProps = {
  scope?: string;
  companyScope?: string;
  profile: ProfileSettingsData;
  slackIdentity?: SlackIdentityStatus | null;
  passwordEnabled?: boolean;
};

type Notice = {
  message: string;
  tone: "error" | "success";
};

type PasswordErrors = Partial<
  Record<"currentPassword" | "newPassword" | "confirmPassword", string>
>;

type ProfileDraft = {
  avatarUrl?: string | null;
  name?: string;
  saved?: boolean;
};

const positionItems = profilePositionOptions.map((value) => ({ value, label: value }));

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "DS";
}

export function ProfileSettings({ profile, scope, companyScope, slackIdentity, passwordEnabled = false }: ProfileSettingsProps) {
  const router = useRouter();
  const runtime = useAppRuntime();
  const confirmation = useProfileConfirmation();
  const [draft, setDraft] = useState<ProfileDraft>({});
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [position, setPosition] = useState(
    profile.companyDetails.position ?? "",
  );
  const [isReadingImage, setIsReadingImage] = useState(false);

  if (draft.saved && draft.name === profile.name && draft.avatarUrl === (profile.avatarUrl ?? null)) {
    setDraft({});
  }
  const name = draft.name ?? profile.name;
  const avatarPreviewUrl =
    draft.avatarUrl !== undefined
      ? draft.avatarUrl
      : profile.avatarUrl;

  function validatePassword() {
    const nextErrors: PasswordErrors = {};
    const shouldValidatePassword = passwordEnabled && Boolean(
      currentPassword || newPassword || confirmPassword,
    );

    if (!shouldValidatePassword) return nextErrors;

    if (!currentPassword) {
      nextErrors.currentPassword = "Informe a senha atual.";
    }

    if (!newPassword) {
      nextErrors.newPassword = "Informe a nova senha.";
    } else if (newPassword.length < 12 || newPassword.length > 128) {
      nextErrors.newPassword = "Use de 12 a 128 caracteres.";
    } else if (newPassword === currentPassword) {
      nextErrors.newPassword = "Escolha uma senha diferente da atual.";
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Confirme a nova senha.";
    } else if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = "As senhas não conferem.";
    }

    return nextErrors;
  }

  async function handleSaveAll() {
    const trimmedName = name.trim();
    const nextPasswordErrors = validatePassword();
    let hasErrors = false;

    if (!trimmedName) {
      setNameError("Informe seu nome.");
      hasErrors = true;
    } else {
      setNameError(null);
    }

    setPasswordErrors(nextPasswordErrors);

    if (Object.keys(nextPasswordErrors).length > 0) {
      hasErrors = true;
    }

    if (hasErrors) {
      setNotice(null);
      return;
    }

    const hasPositionChange =
      (position || null) !== profile.companyDetails.position;

    setIsSaving(true);

    if (hasPositionChange) {
      const commercialData = {
        companySize: profile.companyDetails.companySize,
        industry: profile.companyDetails.industry,
        instagram: profile.companyDetails.instagram,
        lastQuarterRevenue: profile.companyDetails.lastQuarterRevenue,
        position: position || null,
        socialName: profile.companyDetails.socialName,
        website: profile.companyDetails.website,
      };
      const response = await runtime.request("/api/profile", {
        body: JSON.stringify(commercialData),
        headers: profileWriteHeaders(companyScope),
        method: "PATCH",
      }).catch(() => null);
      const responseBody = response
        ? ((await response.json().catch(() => null)) as {
            message?: string;
          } | null)
        : null;

      if (!response?.ok) {
        setIsSaving(false);
        setNotice({
          message:
            responseBody?.message ??
            "Não foi possível salvar as informações comerciais.",
          tone: "error",
        });
        return;
      }
    }

    const response = await runtime.request("/api/profile", {
      method: "PUT",
      headers: profileWriteHeaders(scope),
      body: JSON.stringify({ name: trimmedName, avatarUrl: avatarPreviewUrl ?? null }),
    }).catch(() => null);
    const result = await response?.json().catch(() => null);
    if (!response?.ok) {
      setIsSaving(false);
      setNotice({ message: result?.message ?? "Não foi possível salvar o perfil.", tone: "error" });
      return;
    }
    if (scope) {
      const saved = personalProfileSavedSchema.safeParse(result);
      if (!saved.success) {
        setIsSaving(false);
        setNotice({ message: "Não foi possível confirmar a gravação do perfil.", tone: "error" });
        return;
      }
      const { name, avatarUrl } = saved.data.profile;
      confirmation?.confirm(scope, saved.data.profile);
      setDraft({ name, avatarUrl, saved: true });
    } else {
      setDraft({ name: trimmedName, avatarUrl: avatarPreviewUrl ?? null, saved: true });
    }
    clearProfileOverrides(profile.id);

    if (passwordEnabled && (currentPassword || newPassword || confirmPassword)) {
      const changed = await runtime.request("/api/profile/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword, password: newPassword, confirmation: confirmPassword }) }).catch(() => null);
      const body = await changed?.json().catch(() => null);
      if (!changed?.ok) {
        setIsSaving(false);
        router.refresh();
        setNotice({ message: `Perfil salvo. ${body?.message ?? "Não foi possível alterar a senha. Seus campos de senha foram mantidos."}`, tone: "error" });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setIsSaving(false); setNotice({ message: "Senha alterada. Entre novamente.", tone: "success" });
      await signOut({ callbackUrl: "/entrar?senha=alterada" }).catch(() => router.push("/entrar"));
      return;
    }

    setIsSaving(false);
    setNotice({ message: "Alterações salvas.", tone: "success" });
    router.refresh();
  }

  return (
    <>
      <AppTopbarActionsPortal>
        <Button type="button" disabled={isSaving || isReadingImage} onClick={handleSaveAll}>
          {isSaving ? "Salvando" : "Salvar alterações"}
        </Button>
      </AppTopbarActionsPortal>

      <Card className="min-w-0">
      <CardContent className="grid min-w-0 gap-8">
        <section className="grid min-w-0 gap-5">
          <ProfileImageField
            id="profile-avatar"
            name={name}
            value={avatarPreviewUrl ?? null}
            fallback={getInitials(name || profile.name)}
            disabled={isSaving}
            onProcessingChange={setIsReadingImage}
            onChange={(avatarUrl) => { setDraft((current) => ({ ...current, avatarUrl, saved: false })); setNotice(null); }}
          />

          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2">
              <label htmlFor="profile-name" className="text-sm font-medium">
                Nome
              </label>
              <Input
                id="profile-name"
                disabled={isSaving}
                value={name}
                aria-invalid={Boolean(nameError)}
                onChange={(event) => {
                  setDraft((current) => ({
                    ...current,
                    name: event.target.value,
                    saved: false,
                  }));
                  setNameError(null);
                  setNotice(null);
                }}
              />
              {nameError && (
                <p className="text-destructive text-xs">{nameError}</p>
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-2">
              <label htmlFor="profile-email" className="text-sm font-medium">
                E-mail
              </label>
              <Input id="profile-email" value={profile.email} disabled />
            </div>

            <div className="flex min-w-0 flex-col gap-2">
              <label
                htmlFor="profile-company-position"
                className="text-sm font-medium"
              >
                Posição na empresa
              </label>
              <Select
                value={position}
                disabled={isSaving}
                items={positionItems}
                onValueChange={(value) => {
                  if (typeof value === "string") {
                    setPosition(value);
                    setNotice(null);
                  }
                }}
              >
                <SelectTrigger id="profile-company-position">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {profilePositionOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>

        {slackIdentity && <SlackIdentitySection initial={slackIdentity} />}

        <section className="grid min-w-0 gap-5 border-t pt-6">
          <div className="min-w-0">
            <h2 className="text-ui-title">Segurança</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {passwordEnabled ? "Informe a senha atual para alterar o acesso desta conta. Após salvar, entre novamente." : "Seu acesso usa Google. Gerencie a senha nas configurações da sua conta Google."}
            </p>
          </div>

          {passwordEnabled ? <div className="grid min-w-0 gap-4 md:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-2">
              <label
                htmlFor="current-password"
                className="text-sm font-medium"
              >
                Senha atual
              </label>
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                disabled={isSaving}
                maxLength={1024}
                value={currentPassword}
                aria-invalid={Boolean(passwordErrors.currentPassword)}
                onChange={(event) => {
                  setCurrentPassword(event.target.value);
                  setPasswordErrors((current) => ({
                    ...current,
                    currentPassword: undefined,
                  }));
                }}
              />
              {passwordErrors.currentPassword && (
                <p className="text-destructive text-xs">
                  {passwordErrors.currentPassword}
                </p>
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-2">
              <label htmlFor="new-password" className="text-sm font-medium">
                Nova senha
              </label>
              <Input
                id="new-password"
                type="password"
                disabled={isSaving}
                autoComplete="new-password"
                maxLength={128}
                value={newPassword}
                aria-invalid={Boolean(passwordErrors.newPassword)}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  setPasswordErrors((current) => ({
                    ...current,
                    newPassword: undefined,
                  }));
                }}
              />
              {passwordErrors.newPassword && (
                <p className="text-destructive text-xs">
                  {passwordErrors.newPassword}
                </p>
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-2">
              <label
                htmlFor="confirm-password"
                className="text-sm font-medium"
              >
                Confirmar nova senha
              </label>
              <Input
                id="confirm-password"
                type="password"
                disabled={isSaving}
                autoComplete="new-password"
                maxLength={128}
                value={confirmPassword}
                aria-invalid={Boolean(passwordErrors.confirmPassword)}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  setPasswordErrors((current) => ({
                    ...current,
                    confirmPassword: undefined,
                  }));
                }}
              />
              {passwordErrors.confirmPassword && (
                <p className="text-destructive text-xs">
                  {passwordErrors.confirmPassword}
                </p>
              )}
            </div>
          </div> : null}
        </section>

        {notice ? (
          <div className="border-t pt-6">
            <p
              aria-live="polite"
              className={
                notice.tone === "error"
                  ? "text-sm text-destructive"
                  : "text-sm text-foreground"
              }
            >
              {notice.message}
            </p>
          </div>
        ) : null}
      </CardContent>
      </Card>
    </>
  );
}
