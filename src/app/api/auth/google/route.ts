import { NextResponse } from "next/server";
import { SUPABASE_URL } from "@/lib/db";
import { buildSupabaseOAuthAuthorizeUrl } from "@/lib/authSession";
import {
  buildDirectGoogleAuthorizeUrl,
  createGoogleOAuthPkceHandshake,
  GOOGLE_OAUTH_COOKIE_NAME,
  isDirectGoogleOAuthConfigured,
  resolveGoogleOAuthOrigin,
} from "@/lib/googleOAuthDirect";

/**
 * GET /api/auth/google?redirect=/pesquisa...
 * Inicia o Login OAuth 2.0 com Google diretamente pelo domínio singviagens.com.br
 * (exibindo "Prosseguir para singviagens.com.br" / "Sing Viagens" em vez de *.supabase.co).
 * Enquanto GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não forem adicionados no Vercel,
 * mantém fallback transparente para o provedor do Supabase sem interromper o login.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const redirectParam = searchParams.get("redirect");
  const origin = resolveGoogleOAuthOrigin(request);

  if (!isDirectGoogleOAuthConfigured()) {
    const fallbackUrl = buildSupabaseOAuthAuthorizeUrl(
      SUPABASE_URL,
      "google",
      origin
    );
    return NextResponse.redirect(fallbackUrl);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const callbackUrl = `${origin}/api/auth/google/callback`;
  const handshake = createGoogleOAuthPkceHandshake(redirectParam);
  const authorizeUrl = buildDirectGoogleAuthorizeUrl({
    clientId,
    callbackUrl,
    state: handshake.state,
    codeChallenge: handshake.codeChallenge,
  });

  const res = NextResponse.redirect(authorizeUrl);
  res.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, handshake.cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
