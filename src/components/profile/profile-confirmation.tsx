"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { z } from "zod";
import type { personalProfileSavedSchema } from "@/lib/contracts/profile";

type SavedProfile = z.infer<typeof personalProfileSavedSchema>["profile"];
type Confirmation = {
  profile: SavedProfile | null;
  confirm: (scope: string, profile: SavedProfile) => void;
};

const ProfileConfirmation = createContext<Confirmation | null>(null);

export function ProfileConfirmationProvider({ scope, name, avatarUrl, children }: {
  scope: string;
  name: string;
  avatarUrl: string | null;
  children: ReactNode;
}) {
  const [pending, setPending] = useState<{
    previousName: string;
    previousAvatar: string | null;
    profile: SavedProfile;
  } | null>(null);

  // A próxima identidade diferente recebida pelo layout volta a ser a fonte do menu.
  if (pending && (pending.previousName !== name || pending.previousAvatar !== avatarUrl)) {
    setPending(null);
  }

  function confirm(source: string, profile: SavedProfile) {
    if (source !== scope) return;
    setPending({ previousName: name, previousAvatar: avatarUrl, profile });
  }

  return (
    <ProfileConfirmation.Provider value={{ profile: pending?.profile ?? null, confirm }}>
      {children}
    </ProfileConfirmation.Provider>
  );
}

export function useProfileConfirmation() {
  return useContext(ProfileConfirmation);
}
