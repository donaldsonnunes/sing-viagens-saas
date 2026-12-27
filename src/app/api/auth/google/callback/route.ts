import { NextResponse } from "next/server";
import {
  fetchDatabaseFromSupabase,
  insertUserToSupabase,
  isSuperAdminEmail,
  writeDb,
} from "@/lib/db";
import { attachSessionCookie } from "@/lib/authSession";
import { resolveEffectiveAdminAccess } from "@/lib/adminRbac";
import {
  exchangeGoogleCodeForVerifiedProfile,
  GOOGLE_OAUTH_COOKIE_NAME,
  resolveGoogleOAuthOrigin,
  verifyGoogleOAuthHandshake,
} from "@/lib/googleOAuthDirect";

function readCookieFromHeader(cookieHeader: string | null, name: string): string {
  if (!cookieHeader) return "";
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return "";
}

function redirectToContaWithError(origin: string, message: string): NextResponse {
  const url = new URL(`${origin}/conta`);
  url.searchParams.set("error_description", message);
  const res = NextResponse.redirect(url.toString());
  res.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

/**
 * GET /api/auth/google/callback
 * Recebe o código OAuth 2.0 + PKCE diretamente no domínio singviagens.com.br,
 * valida o e-mail verificado junto ao Google, sincroniza o usuário no banco e
 * emite o cookie HttpOnly `sing_session`.
 */
export async function GET(request: Request) {
  const origin = resolveGoogleOAuthOrigin(request);
  const { searchParams } = new URL(request.url);

  const oauthError =
    searchParams.get("error_description") || searchParams.get("error");
  if (oauthError) {
    return redirectToContaWithError(
      origin,
      oauthError === "access_denied"
        ? "Login com Google cancelado pelo usuário."
        : oauthError
    );
  }

  const code = String(searchParams.get("code") || "").trim();
  const state = String(searchParams.get("state") || "").trim();
  if (!code || !state) {
    return redirectToContaWithError(
      origin,
      "Resposta incompleta do Google OAuth. Tente entrar novamente."
    );
  }

  const storedCookie = readCookieFromHeader(
    request.headers.get("cookie"),
    GOOGLE_OAUTH_COOKIE_NAME
  );
  const verifiedState = verifyGoogleOAuthHandshake(state, storedCookie);
  if (!verifiedState.valid || !verifiedState.codeVerifier) {
    return redirectToContaWithError(
      origin,
      verifiedState.error || "Sessão OAuth inválida ou expirada."
    );
  }

  try {
    const callbackUrl = `${origin}/api/auth/google/callback`;
    const profile = await exchangeGoogleCodeForVerifiedProfile({
      code,
      codeVerifier: verifiedState.codeVerifier,
      callbackUrl,
    });

    if (!profile.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) {
      return redirectToContaWithError(
        origin,
        "Conta Google sem e-mail válido."
      );
    }
    if (!profile.emailVerified) {
      return redirectToContaWithError(
        origin,
        "O e-mail desta conta Google ainda não foi verificado."
      );
    }

    const db = await fetchDatabaseFromSupabase();
    const existingInDb = db.users.find(
      (u) => u.email.toLowerCase() === profile.email
    );
    const baseRole: "ADMIN" | "CUSTOMER" = isSuperAdminEmail(profile.email)
      ? "ADMIN"
      : existingInDb?.role === "ADMIN"
      ? "ADMIN"
      : "CUSTOMER";

    const displayName =
      profile.name ||
      [profile.givenName, profile.familyName].filter(Boolean).join(" ") ||
      (isSuperAdminEmail(profile.email)
        ? "Donaldson Nunes"
        : profile.email.split("@")[0]);

    const nowIso = new Date().toISOString();
    const syncedUser = existingInDb
      ? {
          ...existingInDb,
          name: existingInDb.name || displayName,
          firstName: existingInDb.firstName || profile.givenName || "",
          lastName: existingInDb.lastName || profile.familyName || "",
          role: baseRole,
          emailVerified: true,
          verifiedAt: existingInDb.verifiedAt || nowIso,
          avatarUrl: profile.picture || existingInDb.avatarUrl,
        }
      : {
          id: profile.sub ? `usr-g-${profile.sub}` : `usr-${Date.now()}`,
          name: displayName,
          firstName: profile.givenName || "",
          lastName: profile.familyName || "",
          birthDate: "",
          cpf: "",
          passport: "",
          passportExpiry: "",
          email: profile.email,
          passwordHash: "oauth_managed",
          phone: "",
          role: baseRole,
          authProvider: "GOOGLE" as const,
          emailVerified: true,
          verifiedAt: nowIso,
          avatarUrl: profile.picture || undefined,
          createdAt: nowIso,
        };

    if (!existingInDb) {
      db.users.push(syncedUser);
    }
    await insertUserToSupabase(syncedUser);
    writeDb(db);

    const access = resolveEffectiveAdminAccess(syncedUser);
    const effectiveRole: "ADMIN" | "CUSTOMER" = access.isAdminStaff
      ? "ADMIN"
      : "CUSTOMER";

    const targetContaUrl = new URL(`${origin}/conta`);
    targetContaUrl.searchParams.set("oauth_ready", "1");
    if (verifiedState.redirectPath && verifiedState.redirectPath !== "/conta") {
      targetContaUrl.searchParams.set("redirect", verifiedState.redirectPath);
    }

    const res = NextResponse.redirect(targetContaUrl.toString());
    res.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return attachSessionCookie(res, {
      userId: syncedUser.id,
      email: syncedUser.email,
      name: syncedUser.name,
      role: effectiveRole,
      adminProfile: access.adminProfile,
      adminModules: access.adminModules,
    });
  } catch (err: any) {
    console.error("[Google OAuth Direct Callback] Erro:", err);
    return redirectToContaWithError(
      origin,
      err?.message || "Não foi possível concluir o login com Google."
    );
  }
}
