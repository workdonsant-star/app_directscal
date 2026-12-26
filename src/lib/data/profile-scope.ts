import "server-only";

import { createHash } from "node:crypto";
import type { AuthUser } from "@/lib/contracts";

// Detecta troca de conta ou vínculo. A sessão continua sendo a única fonte de autorização.
export function profileScope(user: Pick<AuthUser, "id" | "role">, organizationId?: string) {
  return createHash("sha256")
    .update(JSON.stringify(["profile", user.id, user.role, organizationId ?? null]))
    .digest("hex");
}
