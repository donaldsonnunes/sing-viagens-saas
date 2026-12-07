import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_MODULE_META,
  hasAdminModule,
  resolveEffectiveAdminAccess,
  type AdminModule,
  type AdminProfile,
} from "@/lib/adminRbac";

export const SESSION_COOKIE_NAME = "sing_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 dias

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: "CUSTOMER" | "ADMIN";
  adminProfile?: AdminProfile;
  adminModules?: AdminModule[];
  iat: number;
  exp: number;
}

function getSessionSecret(): string {
  const envSecret = process.env.AUTH_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  // Fallback determinístico apenas para desenvolvimento local
  return crypto
    .createHash("sha256")
    .update(`sing-viagens-dev-session-secret-${process.env.APIVIAGENS_API_KEY || "local"}`)
    .digest("hex");
}

/**
 * Gera hash seguro de senha usando scrypt + salt aleatório (16 bytes).
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

/**
 * Verifica senha contra hash scrypt (ou senha legada em texto puro, sinalizando `needsRehash`).
 */
export function verifyPassword(
  password: string,
  storedHash: string
): { valid: boolean; needsRehash: boolean } {
  if (!storedHash || !password) {
    return { valid: false, needsRehash: false };
  }

  if (storedHash.startsWith("scrypt:")) {
    const parts = storedHash.split(":");
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const [, salt, originalHex] = parts;
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    const originalBuf = Buffer.from(originalHex, "hex");
    if (derivedBuf.length !== originalBuf.length) {
      return { valid: false, needsRehash: false };
    }
    return {
      valid: crypto.timingSafeEqual(derivedBuf, originalBuf),
      needsRehash: false,
    };
  }

  // Compatibilidade transparente com senhas legadas: valida com timingSafeEqual e marca para rehash
  const a = Buffer.from(password, "utf-8");
  const b = Buffer.from(storedHash, "utf-8");
  if (a.length !== b.length) {
    return { valid: false, needsRehash: false };
  }
  const match = crypto.timingSafeEqual(a, b);
  return { valid: match, needsRehash: match };
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64").toString("utf-8");
}

export function signSessionToken(
  user: Pick<SessionPayload, "userId" | "email" | "name" | "role"> & {
    adminProfile?: AdminProfile;
    adminModules?: AdminModule[];
  }
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const access = resolveEffectiveAdminAccess({
    email: user.email,
    role: user.role,
    adminProfile: user.adminProfile,
    adminModules: user.adminModules,
  });
  const payload: SessionPayload = {
    userId: user.userId,
    email: user.email.trim().toLowerCase(),
    name: user.name,
    role: access.isAdminStaff ? "ADMIN" : "CUSTOMER",
    adminProfile: access.adminProfile,
    adminModules: access.adminModules,
    iat: nowSec,
    exp: nowSec + SESSION_MAX_AGE_SECONDS,
  };
  const headerB64 = toBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const data = `${headerB64}.${payloadB64}`;
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(data)
    .digest();
  return `${data}.${toBase64Url(sig)}`;
}

export function verifySessionToken(token?: string | null): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const data = `${headerB64}.${payloadB64}`;
  const expectedSig = toBase64Url(
    crypto.createHmac("sha256", getSessionSecret()).update(data).digest()
  );

  const a = Buffer.from(sigB64, "utf-8");
  const b = Buffer.from(expectedSig, "utf-8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(payloadB64)) as SessionPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.email || !parsed.exp || parsed.exp < nowSec) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export function getSessionFromRequest(request: Request): SessionPayload | null {
  const cookies = parseCookieHeader(request.headers.get("cookie"));
  const token = cookies[SESSION_COOKIE_NAME];
  return verifySessionToken(token);
}

export function attachSessionCookie(
  response: NextResponse,
  user: Pick<SessionPayload, "userId" | "email" | "name" | "role"> & {
    adminProfile?: AdminProfile;
    adminModules?: AdminModule[];
  }
): NextResponse {
  const token = signSessionToken(user);
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}

export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export function requireAuth(request: Request): {
  session: SessionPayload | null;
  errorResponse: NextResponse | null;
} {
  const session = getSessionFromRequest(request);
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "Sessão expirada ou não autenticada. Faça login novamente." },
        { status: 401 }
      ),
    };
  }
  return { session, errorResponse: null };
}

export function requireAdmin(request: Request): {
  session: SessionPayload | null;
  errorResponse: NextResponse | null;
} {
  const { session, errorResponse } = requireAuth(request);
  if (errorResponse || !session) return { session: null, errorResponse };
  const access = resolveEffectiveAdminAccess(session);
  if (!access.isAdminStaff) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "Acesso restrito a administradores da Sing Viagens." },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}

export function requireAdminModule(
  request: Request,
  requiredModule: AdminModule
): {
  session: SessionPayload | null;
  errorResponse: NextResponse | null;
} {
  const { session, errorResponse } = requireAdmin(request);
  if (errorResponse || !session) return { session: null, errorResponse };
  if (!hasAdminModule(session, requiredModule)) {
    const label = ADMIN_MODULE_META[requiredModule]?.label || requiredModule;
    return {
      session: null,
      errorResponse: NextResponse.json(
        {
          error: `Seu perfil de acesso não possui permissão para o módulo '${label}'.`,
          missingModule: requiredModule,
        },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}

export function requireAnyAdminModule(
  request: Request,
  modules: AdminModule[]
): {
  session: SessionPayload | null;
  errorResponse: NextResponse | null;
} {
  const { session, errorResponse } = requireAdmin(request);
  if (errorResponse || !session) return { session: null, errorResponse };
  const allowed = modules.some((m) => hasAdminModule(session, m));
  if (!allowed) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        {
          error: "Seu perfil administrativo não possui acesso a este módulo.",
          requiredAnyOf: modules,
        },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}

/**
 * Valida estritamente a confirmação de e-mail por código de 6 dígitos:
 * - Contas já verificadas NÃO podem autenticar via VERIFY_EMAIL.
 * - O código armazenado deve ser não-vazio (6 dígitos) e igual em tempo constante.
 */
export function validateEmailVerificationCode(
  user: { emailVerified?: boolean; verificationCode?: string | null },
  inputCode: string
): { valid: boolean; reason?: string } {
  if (user.emailVerified !== false) {
    return {
      valid: false,
      reason: "Esta conta já está confirmada. Faça login usando seu e-mail e senha.",
    };
  }
  const stored = String(user.verificationCode || "").trim();
  const candidate = String(inputCode || "").trim();
  if (!stored || stored.length < 6 || !candidate) {
    return {
      valid: false,
      reason:
        "Código de confirmação inválido ou expirado. Solicite um novo código ou faça login com senha.",
    };
  }
  const a = Buffer.from(candidate, "utf-8");
  const b = Buffer.from(stored, "utf-8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      valid: false,
      reason:
        "Código de confirmação inválido. Verifique o código enviado ao seu e-mail e tente novamente.",
    };
  }
  return { valid: true };
}

/**
 * Monta URL oficial de OAuth 2.0 via Supabase Auth.
 * Para Google, sempre inclui `prompt=select_account` para exibir o seletor oficial
 * da(s) conta(s) realmente conectadas no navegador do usuário.
 */
export function buildSupabaseOAuthAuthorizeUrl(
  supabaseUrl: string,
  provider: "google" | "apple",
  redirectOrigin: string
): string {
  const cleanBase = supabaseUrl.replace(/\/+$/, "");
  const cleanOrigin = redirectOrigin.replace(/\/+$/, "");
  const params = new URLSearchParams({
    provider,
    redirect_to: `${cleanOrigin}/conta`,
  });
  if (provider === "google") {
    params.set("prompt", "select_account");
  }
  return `${cleanBase}/auth/v1/authorize?${params.toString()}`;
}
