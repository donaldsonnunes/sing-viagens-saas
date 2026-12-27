import crypto from "crypto";

export const GOOGLE_OAUTH_COOKIE_NAME = "sing_google_oauth";
const GOOGLE_OAUTH_TTL_SECONDS = 600; // 10 minutos

export interface GoogleVerifiedProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  givenName: string;
  familyName: string;
  picture: string;
}

function getOAuthSigningSecret(): string {
  const envSecret = process.env.AUTH_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  return crypto
    .createHash("sha256")
    .update(
      `sing-viagens-google-oauth-secret-${
        process.env.GOOGLE_CLIENT_SECRET || process.env.APIVIAGENS_API_KEY || "local"
      }`
    )
    .digest("hex");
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

export function sanitizeInternalRedirectPath(raw?: string | null): string {
  const val = String(raw || "").trim();
  if (!val || !val.startsWith("/") || val.startsWith("//")) {
    return "/conta";
  }
  return val;
}

export function isDirectGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

/**
 * Resolve a origem canônica para o callback OAuth do Google.
 * Normaliza singviagens.com.br para https://www.singviagens.com.br para evitar redirect_uri_mismatch
 * caso o visitante abra sem www.
 */
export function resolveGoogleOAuthOrigin(request: Request): string {
  const explicitOrigin = process.env.GOOGLE_OAUTH_REDIRECT_ORIGIN?.trim();
  if (explicitOrigin) {
    return explicitOrigin.replace(/\/+$/, "");
  }

  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const hostHeader =
    forwardedHost || request.headers.get("host")?.trim() || "";
  const lowerHost = hostHeader.toLowerCase();

  if (
    lowerHost === "singviagens.com.br" ||
    lowerHost === "www.singviagens.com.br"
  ) {
    return "https://www.singviagens.com.br";
  }

  if (hostHeader) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      (lowerHost.startsWith("localhost") || lowerHost.startsWith("127.0.0.1")
        ? "http"
        : "https");
    return `${proto}://${hostHeader}`.replace(/\/+$/, "");
  }

  try {
    return new URL(request.url).origin.replace(/\/+$/, "");
  } catch {
    return "https://www.singviagens.com.br";
  }
}

export function createGoogleOAuthPkceHandshake(redirectPath?: string | null): {
  state: string;
  cookieValue: string;
  codeChallenge: string;
  nonce: string;
  codeVerifier: string;
  safeRedirect: string;
} {
  const safeRedirect = sanitizeInternalRedirectPath(redirectPath);
  const nonce = crypto.randomBytes(16).toString("hex");
  const codeVerifier = toBase64Url(crypto.randomBytes(32));
  const codeChallenge = toBase64Url(
    crypto.createHash("sha256").update(codeVerifier).digest()
  );
  const nowSec = Math.floor(Date.now() / 1000);

  const payloadB64 = toBase64Url(
    JSON.stringify({
      nonce,
      redirect: safeRedirect,
      iat: nowSec,
      exp: nowSec + GOOGLE_OAUTH_TTL_SECONDS,
    })
  );
  const sig = toBase64Url(
    crypto
      .createHmac("sha256", getOAuthSigningSecret())
      .update(payloadB64)
      .digest()
  );

  return {
    state: `${payloadB64}.${sig}`,
    cookieValue: `${nonce}:${codeVerifier}`,
    codeChallenge,
    nonce,
    codeVerifier,
    safeRedirect,
  };
}

export function verifyGoogleOAuthHandshake(
  stateToken: string,
  cookieValue: string
): {
  valid: boolean;
  codeVerifier?: string;
  redirectPath: string;
  error?: string;
} {
  if (!stateToken || !cookieValue) {
    return {
      valid: false,
      redirectPath: "/conta",
      error: "Sessão de login Google expirada. Tente novamente.",
    };
  }

  const stateParts = stateToken.split(".");
  const cookieParts = cookieValue.split(":");
  if (stateParts.length !== 2 || cookieParts.length !== 2) {
    return {
      valid: false,
      redirectPath: "/conta",
      error: "Parâmetros de validação OAuth inválidos.",
    };
  }

  const [payloadB64, receivedSig] = stateParts;
  const [cookieNonce, codeVerifier] = cookieParts;

  const expectedSig = toBase64Url(
    crypto
      .createHmac("sha256", getOAuthSigningSecret())
      .update(payloadB64)
      .digest()
  );

  const a = Buffer.from(receivedSig, "utf-8");
  const b = Buffer.from(expectedSig, "utf-8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      valid: false,
      redirectPath: "/conta",
      error: "Assinatura de segurança OAuth inválida.",
    };
  }

  try {
    const parsed = JSON.parse(fromBase64Url(payloadB64));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed?.exp || parsed.exp < nowSec) {
      return {
        valid: false,
        redirectPath: "/conta",
        error: "Tempo limite do login Google esgotado. Clique novamente para entrar.",
      };
    }

    const nonceA = Buffer.from(String(parsed.nonce || ""), "utf-8");
    const nonceB = Buffer.from(String(cookieNonce || ""), "utf-8");
    if (
      nonceA.length === 0 ||
      nonceA.length !== nonceB.length ||
      !crypto.timingSafeEqual(nonceA, nonceB)
    ) {
      return {
        valid: false,
        redirectPath: "/conta",
        error: "Validação anti-CSRF do login Google não confere.",
      };
    }

    return {
      valid: true,
      codeVerifier,
      redirectPath: sanitizeInternalRedirectPath(parsed.redirect),
    };
  } catch {
    return {
      valid: false,
      redirectPath: "/conta",
      error: "Falha ao decodificar estado de login Google.",
    };
  }
}

export function buildDirectGoogleAuthorizeUrl(params: {
  clientId: string;
  callbackUrl: string;
  state: string;
  codeChallenge: string;
}): string {
  const qs = new URLSearchParams({
    client_id: params.clientId.trim(),
    redirect_uri: params.callbackUrl.trim(),
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
    access_type: "online",
    code_challenge: params.codeChallenge,
    code_challenge_method: "S256",
    state: params.state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${qs.toString()}`;
}

export async function exchangeGoogleCodeForVerifiedProfile(params: {
  code: string;
  codeVerifier: string;
  callbackUrl: string;
}): Promise<GoogleVerifiedProfile> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados.");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: params.callbackUrl,
      code_verifier: params.codeVerifier,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData?.access_token) {
    throw new Error(
      tokenData?.error_description ||
        tokenData?.error ||
        "Não foi possível validar o código de autorização junto ao Google."
    );
  }

  const userRes = await fetch(
    "https://openidconnect.googleapis.com/v1/userinfo",
    {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
      cache: "no-store",
    }
  );
  const profile = await userRes.json().catch(() => ({}));
  if (!userRes.ok || !profile?.email) {
    throw new Error("Não foi possível obter o e-mail verificado da conta Google.");
  }

  return {
    sub: String(profile.sub || ""),
    email: String(profile.email || "").trim().toLowerCase(),
    emailVerified: Boolean(profile.email_verified),
    name: String(profile.name || "").trim(),
    givenName: String(profile.given_name || "").trim(),
    familyName: String(profile.family_name || "").trim(),
    picture: String(profile.picture || "").trim(),
  };
}
