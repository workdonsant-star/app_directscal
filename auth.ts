import { SupabaseAdapter } from "@auth/supabase-adapter";
import { cookies } from "next/headers";
import NextAuth, { CredentialsSignin } from "next-auth";
import type { Session } from "next-auth";
import type { JWT } from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

import {
  canAccessCustomerApp,
  isCorporateEmailAllowed,
  resolveAuthUserFromGoogleProfile,
} from "@/lib/auth/access-control";
import { resolvePendingAcquisitionGoogleUser } from "@/lib/auth/acquisition-session";
import { isAuthJsSessionCookieName } from "@/lib/auth/authjs-cookies";
import {
  getLeadershipInvitationOauthErrorPath,
  leadershipInvitationOauthCookieName,
  resolvePendingLeadershipGoogleUser,
} from "@/lib/auth/leadership-invitation-session";
import {
  attachSupabaseAccessTokenToSession,
  authenticateCustomerPasswordUser,
  buildSupabaseAuthUser,
  authenticateSuperadminPasswordUser,
  checkUserHasActiveAccess,
  ensureSupabaseAuthUserProvisioned,
  getSupabaseAdapterConfig,
  resolveSupabaseAuthUser,
} from "@/lib/auth/supabase-auth";
import {
  acquisitionOauthIntentCookieName,
  authenticateAcquisitionPasswordUser,
  getAcquisitionOauthIntent,
  resolveAcquisitionAuthUser,
} from "@/lib/data/acquisition-data-source";
import { getLeadershipInvitationPreview } from "@/lib/data/organization-structure-data-source";
import type { AuthRole, AuthUser } from "@/lib/contracts";
import { getUserSessionVersion } from "@/lib/auth/password-recovery";
import { getUserAccessSnapshot } from "@/lib/auth/access-snapshot";

const supabaseAdapterConfig = getSupabaseAdapterConfig();

const authSecret =
  process.env.AUTH_SECRET ??
  process.env.NEXTAUTH_SECRET ??
  (process.env.NODE_ENV === "production"
    ? undefined
    : "directscal-local-development-auth-secret");

async function getActiveAcquisitionOauthIntent() {
  try {
    const cookieStore = await cookies();

    return getAcquisitionOauthIntent(
      cookieStore.get(acquisitionOauthIntentCookieName)?.value,
    );
  } catch {
    return null;
  }
}

async function getActiveLeadershipInvitationOauthIntent() {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(leadershipInvitationOauthCookieName)?.value;

    if (!rawToken) return null;

    const invitation = await getLeadershipInvitationPreview(rawToken);

    return invitation ? { invitation, rawToken } : null;
  } catch {
    return null;
  }
}

async function hasAuthJsSessionCookie() {
  try {
    const cookieStore = await cookies();

    return cookieStore
      .getAll()
      .some(
        (cookie) =>
          Boolean(cookie.value) && isAuthJsSessionCookieName(cookie.name),
      );
  } catch {
    return false;
  }
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function getCampaignOauthErrorPath(publicPath: string, error: string) {
  const params = new URLSearchParams({ erro: error });

  return `${publicPath}?${params.toString()}`;
}

function writeTokenUser({
  acquisition,
  leadershipInvitation,
  token,
  user,
}: {
  acquisition?: boolean;
  leadershipInvitation?: boolean;
  token: JWT;
  user: AuthUser;
}) {
  token.acquisition = acquisition ? true : undefined;
  token.leadershipInvitation = leadershipInvitation ? true : undefined;
  token.userId = user.id;
  token.name = user.name;
  token.email = user.email;
  token.company = user.company;
  token.role = user.role;
}

function isAuthRole(value: unknown): value is AuthRole {
  return value === "superadmin" || value === "admin" || value === "cliente";
}

function getTokenAuthUser(token: JWT): AuthUser | null {
  if (
    typeof token.userId !== "string" ||
    typeof token.name !== "string" ||
    typeof token.email !== "string" ||
    typeof token.company !== "string" ||
    !isAuthRole(token.role)
  ) {
    return null;
  }

  return {
    id: token.userId,
    name: token.name,
    email: token.email,
    company: token.company,
    role: token.role,
  };
}

function writeSessionUser({
  session,
  user,
  image,
  securityVersion = "initial",
}: {
  securityVersion?: string;
  image?: string;
  session: Session;
  user: AuthUser;
}) {
  session.user.id = user.id;
  session.user.name = user.name;
  session.user.email = user.email;
  session.user.company = user.company;
  session.user.role = user.role;
  session.user.image = image;

  if (
    canAccessCustomerApp(user) &&
    session.leadershipInvitation !== true
  ) {
    attachSupabaseAccessTokenToSession({
      email: user.email,
      expires: session.expires,
      session,
      userId: user.id,
      securityVersion,
    });
  } else {
    session.supabaseAccessToken = undefined;
  }

  return session;
}

export const { auth, handlers, signIn, signOut } = NextAuth({
  ...(supabaseAdapterConfig
    ? {
        adapter: SupabaseAdapter(supabaseAdapterConfig),
      }
    : {}),
  secret: authSecret,
  logger: {
    error(error) {
      if (error instanceof CredentialsSignin) {
        console.warn("Credenciais recusadas.");
        return;
      }
      console.error("Falha na autenticação.");
    },
    warn() {
      console.warn("Aviso na autenticação.");
    },
    // O Auth.js pode passar o formulário completo ao depurar o callback.
    debug: () => undefined,
  },
  pages: {
    error: "/entrar",
    signIn: "/entrar",
  },
  providers: [
    Google({
      allowDangerousEmailAccountLinking: true,
    }),
    Credentials({
      credentials: {
        email: { label: "E-mail", type: "email" },
        flow: { label: "Fluxo", type: "text" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(credentials) {
        const email =
          typeof credentials?.email === "string" ? credentials.email : "";
        const password =
          typeof credentials?.password === "string"
            ? credentials.password
            : "";
        const flow =
          typeof credentials?.flow === "string"
            ? credentials.flow
            : "acquisition";

        if (!email || !password) return null;

        if (flow === "app") {
          const superadminUser = await authenticateSuperadminPasswordUser({
            email,
            password,
          });

          return (
            superadminUser ??
            authenticateCustomerPasswordUser({ email, password })
          );
        }

        if (flow !== "acquisition") return null;

        return authenticateAcquisitionPasswordUser({ email, password });
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  events: {
    async createUser({ user }) {
      // O Auth.js também emite este evento ao ligar o Google a uma conta existente.
      if (!user.id || !user.email || !isCorporateEmailAllowed(user.email)) return;
      const acquisitionIntent = await getActiveAcquisitionOauthIntent();
      const leadershipInvitationIntent =
        await getActiveLeadershipInvitationOauthIntent();

      if (acquisitionIntent || leadershipInvitationIntent) return;

      await ensureSupabaseAuthUserProvisioned(user);
    },
  },
  callbacks: {
    async signIn({ account, profile, user }) {
      if (account?.provider === "credentials") return true;
      if (account?.provider !== "google") return false;

      const googleProfile = profile as { email?: unknown; email_verified?: unknown };
      if (googleProfile?.email_verified !== true) return false;
      if (typeof googleProfile.email !== "string") return false;

      const email = normalizeEmail(googleProfile.email);

      const leadershipInvitationIntent =
        await getActiveLeadershipInvitationOauthIntent();
      if (leadershipInvitationIntent) {
        const { invitation, rawToken } = leadershipInvitationIntent;

        if (await hasAuthJsSessionCookie()) {
          return getLeadershipInvitationOauthErrorPath(
            rawToken,
            "sessao-google",
          );
        }

        const linkedEmail =
          typeof user?.email === "string" ? normalizeEmail(user.email) : null;
        const invitedEmail = normalizeEmail(invitation.leaderEmail);

        if (
          email !== invitedEmail ||
          (linkedEmail && linkedEmail !== invitedEmail)
        ) {
          return getLeadershipInvitationOauthErrorPath(
            rawToken,
            "conta-google",
          );
        }

        return true;
      }

      const acquisitionIntent = await getActiveAcquisitionOauthIntent();
      if (acquisitionIntent) {
        if (await hasAuthJsSessionCookie()) {
          return getCampaignOauthErrorPath(
            acquisitionIntent.campaign.publicPath,
            "sessao-google",
          );
        }

        const linkedEmail =
          typeof user?.email === "string" ? normalizeEmail(user.email) : null;

        if (linkedEmail && linkedEmail !== email) {
          return getCampaignOauthErrorPath(
            acquisitionIntent.campaign.publicPath,
            "conta-google",
          );
        }

        return true;
      }

      if (supabaseAdapterConfig) {
        const hasActiveAccess = await checkUserHasActiveAccess(email).catch(
          () => false,
        );
        if (hasActiveAccess) return true;
      }

      return isCorporateEmailAllowed(email);
    },
    async jwt({ account, profile, token, user }) {
      if (account?.provider === "credentials" && user) {
        const databaseUser = await resolveSupabaseAuthUser(user.id, user.email);

        if (databaseUser?.role === "superadmin" && user.role !== "superadmin") {
          return null;
        }

        if (databaseUser) {
          writeTokenUser({ token, user: databaseUser });
        } else if (user.role !== "superadmin") {
          const acquisitionUser = await resolveAcquisitionAuthUser(
            user.id,
            user.email,
          );

          if (acquisitionUser) {
            writeTokenUser({ acquisition: true, token, user: acquisitionUser });
          }
        }
      } else if (account?.provider === "google" && profile) {
        const googleProfile = profile as {
          email?: unknown;
          name?: unknown;
          picture?: unknown;
        };
        const email =
          typeof googleProfile.email === "string"
            ? normalizeEmail(googleProfile.email)
            : null;
        const userId = typeof user?.id === "string" ? user.id : null;
        const leadershipInvitationIntent =
          await getActiveLeadershipInvitationOauthIntent();
        const acquisitionIntent = await getActiveAcquisitionOauthIntent();

        if (leadershipInvitationIntent) {
          const leadershipUser = resolvePendingLeadershipGoogleUser({
            email,
            invitation: leadershipInvitationIntent.invitation,
            name: googleProfile.name,
            userEmail: user?.email,
            userId,
          });

          if (!leadershipUser) return null;

          writeTokenUser({
            leadershipInvitation: true,
            token,
            user: leadershipUser,
          });
        } else if (acquisitionIntent) {
          const acquisitionUser = resolvePendingAcquisitionGoogleUser({
            email,
            name: googleProfile.name,
            userEmail: user?.email,
            userId,
          });

          if (!acquisitionUser) return null;

          writeTokenUser({
            acquisition: true,
            token,
            user: acquisitionUser,
          });
        } else {
          const databaseUser = await resolveSupabaseAuthUser(userId, email);
          const googleUser =
            databaseUser ?? resolveAuthUserFromGoogleProfile(profile);

          if (googleUser) {
            writeTokenUser({ token, user: googleUser });
          }
        }
      } else if (token.leadershipInvitation === true || token.acquisition === true) {
        const databaseUser = await resolveSupabaseAuthUser(
          typeof token.userId === "string" ? token.userId : null,
          typeof token.email === "string" ? token.email : null,
        );

        if (databaseUser) {
          writeTokenUser({ token, user: databaseUser });
        }
      }

      // Revalidação a cada request: versão, conta e vínculos chegam juntos no
      // snapshot memoizado, que o restante da página reutiliza.
      const snapshot = supabaseAdapterConfig && !account && typeof token.userId === "string"
        ? await getUserAccessSnapshot(token.userId)
        : null;
      if (snapshot && typeof token.userId === "string") {
        if ((token.securityVersion ?? "initial") !== snapshot.sessionVersion) return null;
        if (token.acquisition !== true && token.leadershipInvitation !== true) {
          const email = snapshot.user?.email ?? (typeof token.email === "string" ? token.email : null);
          const current = email
            ? buildSupabaseAuthUser({
                email,
                image: snapshot.user?.image ?? null,
                memberships: snapshot.memberships,
                name: snapshot.user?.name ?? null,
                organization: snapshot.organization,
                userId: token.userId,
              })
            : null;
          if (!current) return null;
          writeTokenUser({ token, user: current });
        }
      } else if (supabaseAdapterConfig && typeof token.userId === "string") {
        const currentUserPromise = !account && token.acquisition !== true && token.leadershipInvitation !== true
          ? resolveSupabaseAuthUser(token.userId, typeof token.email === "string" ? token.email : null)
          : Promise.resolve(null);
        const [version, current] = await Promise.all([
          getUserSessionVersion(token.userId),
          currentUserPromise,
        ]);
        if (account) token.securityVersion = version;
        else if ((token.securityVersion ?? "initial") !== version) return null;
        if (!account && token.acquisition !== true && token.leadershipInvitation !== true) {
          if (!current) return null;
          writeTokenUser({ token, user: current });
        }
      }
      return token;
    },
    async session({ session, token, user }) {
      session.acquisition = token.acquisition === true;
      session.leadershipInvitation = token.leadershipInvitation === true;

      const tokenUser = getTokenAuthUser(token);

      if (tokenUser) {
        return writeSessionUser({
          securityVersion: typeof token.securityVersion === "string" ? token.securityVersion : "initial",
          image:
            typeof user?.image === "string"
              ? user.image
              : typeof token.picture === "string"
                ? token.picture
                : undefined,
          session,
          user: tokenUser,
        });
      }

      const tokenUserId =
        typeof token?.userId === "string" ? token.userId : undefined;
      const tokenEmail =
        typeof token?.email === "string" ? token.email : undefined;
      const sessionUser =
        token.acquisition === true
          ? await resolveAcquisitionAuthUser(tokenUserId, tokenEmail)
          : await resolveSupabaseAuthUser(
              user?.id ?? tokenUserId,
              user?.email ?? tokenEmail,
            );
      const databaseUser = sessionUser;

      if (databaseUser) {
        return writeSessionUser({
          securityVersion: typeof token.securityVersion === "string" ? token.securityVersion : "initial",
          image:
            typeof user?.image === "string"
              ? user.image
              : typeof token.picture === "string"
                ? token.picture
                : undefined,
          session,
          user: databaseUser,
        });
      }

      if (
        typeof token?.userId === "string" &&
        typeof token.name === "string" &&
        typeof token.email === "string" &&
        typeof token.company === "string" &&
        (token.role === "superadmin" ||
          token.role === "admin" ||
          token.role === "cliente")
      ) {
        writeSessionUser({
          securityVersion: typeof token.securityVersion === "string" ? token.securityVersion : "initial",
          image: typeof token.picture === "string" ? token.picture : undefined,
          session,
          user: {
            id: token.userId,
            name: token.name,
            email: token.email,
            company: token.company,
            role: token.role,
          },
        });
      }

      return session;
    },
  },
});
