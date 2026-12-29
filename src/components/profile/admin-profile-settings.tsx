"use client";

import { AppPageHeader } from "@/components/app-page-header";
import { personalProfileSavedSchema, profileWriteHeaders } from "@/lib/contracts/profile";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { ProfileImageField } from "@/components/profile/profile-image-field";
import { useProfileConfirmation } from "@/components/profile/profile-confirmation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type AdminProfile = { name: string; email: string; avatarUrl: string | null };
type Notice = { message: string; tone: "error" | "success" };

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

export function AdminProfileSettings({ profile, scope, saveProfile }: { scope?: string; profile: AdminProfile; saveProfile?: (profile: Pick<AdminProfile, "name" | "avatarUrl">) => Promise<void> | void }) {
  const router = useRouter();
  const confirmation = useProfileConfirmation();
  const [draftName, setName] = useState<string>();
  const [draftAvatar, setAvatarUrl] = useState<string | null>();
  const name = draftName ?? profile.name;
  const avatarUrl = draftAvatar === undefined ? profile.avatarUrl : draftAvatar;
  const [isReadingImage, setIsReadingImage] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Informe seu nome.");
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      if (saveProfile) {
        await saveProfile({ name: trimmedName, avatarUrl });
        setName(undefined);
        setAvatarUrl(undefined);
        setNotice({ message: "Alterações salvas.", tone: "success" });
        return;
      }
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: profileWriteHeaders(scope),
        body: JSON.stringify({ name: trimmedName, avatarUrl }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setNotice({ message: result?.message ?? "Não foi possível salvar o perfil.", tone: "error" });
        return;
      }
      const saved = personalProfileSavedSchema.safeParse(result);
      if (!saved.success) {
        setNotice({ message: "Não foi possível confirmar a gravação do perfil.", tone: "error" });
        return;
      }
      if (scope) confirmation?.confirm(scope, saved.data.profile);
      setName(saved.data.profile.name);
      setAvatarUrl(saved.data.profile.avatarUrl);
      setNotice({ message: "Alterações salvas.", tone: "success" });
      router.refresh();
    } catch {
      setNotice({ message: "Não foi possível salvar o perfil.", tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <AppPageHeader title="Perfil" description="Edite seu nome e sua foto de perfil." actions={<Button type="button" onClick={save} disabled={saving || isReadingImage}>{saving ? "Salvando" : "Salvar alterações"}</Button>} />
      <Card className="min-w-0 w-full">
        <CardContent className="grid min-w-0 gap-5">
          <ProfileImageField
            id="admin-profile-avatar"
            name={name}
            value={avatarUrl}
            fallback={initials(name)}
            disabled={saving}
            onProcessingChange={setIsReadingImage}
            onChange={(value) => { setAvatarUrl(value); setNotice(null); }}
          />
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2">
              <label htmlFor="admin-profile-name" className="text-sm font-medium">Nome</label>
              <Input id="admin-profile-name" maxLength={160} value={name} disabled={saving} aria-invalid={Boolean(nameError)} onChange={(event) => { setName(event.target.value); setNameError(null); setNotice(null); }} />
              {nameError && <p className="text-xs text-destructive">{nameError}</p>}
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <label htmlFor="admin-profile-email" className="text-sm font-medium">E-mail</label>
              <Input id="admin-profile-email" value={profile.email} disabled />
            </div>
          </div>
          {notice && <p role="status" className={notice.tone === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{notice.message}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
