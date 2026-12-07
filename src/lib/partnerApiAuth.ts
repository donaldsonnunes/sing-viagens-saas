import crypto from "crypto";
import { NextResponse } from "next/server";
import { buildSupabaseServerHeaders, SUPABASE_URL } from "@/lib/db";

export type PartnerApiScope =
  | "users:write"
  | "passengers:write"
  | "flights:search";

export const ALL_PARTNER_API_SCOPES: PartnerApiScope[] = [
  "users:write",
  "passengers:write",
  "flights:search",
];

export interface PartnerApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: PartnerApiScope[];
  rateLimitPerMin: number;
  active: boolean;
  createdBy: string;
  lastUsedAt?: string | null;
  usageCount: number;
  createdAt: string;
}

export interface AuthenticatedPartnerContext {
  keyId: string;
  keyName: string;
  keyPrefix: string;
  scopes: PartnerApiScope[];
  rateLimitPerMin: number;
}

const globalRateLimiter = globalThis as unknown as {
  __singPartnerRateWindows?: Map<string, { count: number; resetAtMs: number }>;
};

const rateWindows =
  globalRateLimiter.__singPartnerRateWindows ||
  (globalRateLimiter.__singPartnerRateWindows = new Map());

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey.trim()).digest("hex");
}

export function generatePartnerApiKey(): {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const randomHex = crypto.randomBytes(24).toString("hex");
  const rawKey = `sk_sing_${randomHex}`;
  const keyPrefix = rawKey.slice(0, 16);
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export function generateOnboardingToken(): {
  token: string;
  expiresAtIso: string;
} {
  const token = crypto.randomBytes(24).toString("base64url");
  const expiresAtIso = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
  return { token, expiresAtIso };
}

/**
 * Calcula a idade exata do passageiro na data do embarque (YYYY-MM-DD).
 */
export function calculateAgeOnDate(
  birthDateIso: string,
  travelDateIso: string
): number {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(birthDateIso) || !dateRegex.test(travelDateIso)) {
    return 30;
  }
  const [bY, bM, bD] = birthDateIso.split("-").map(Number);
  const [tY, tM, tD] = travelDateIso.split("-").map(Number);
  let age = tY - bY;
  if (tM < bM || (tM === bM && tD < bD)) {
    age -= 1;
  }
  return Math.max(0, age);
}

/**
 * Valida celular/WhatsApp obrigatório (formato brasileiro com DDD ou E.164: 10 a 13 dígitos).
 */
export function isValidWhatsAppPhone(phone?: string | null): boolean {
  if (!phone) return false;
  const digits = String(phone).replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

/**
 * Normaliza celular brasileiro/internacional para dígitos E.164 sem '+' (ex.: 5511999999999).
 */
export function normalizeWhatsAppDigits(phone: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function extractApiKeyFromRequest(request: Request): string | null {
  const directHeader = request.headers.get("x-sing-api-key")?.trim();
  if (directHeader) return directHeader;

  const altHeader = request.headers.get("x-api-key")?.trim();
  if (altHeader) return altHeader;

  const authHeader = request.headers.get("authorization")?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  return null;
}

function safeCompareHash(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, "utf8");
  const bBuf = Buffer.from(bHex, "utf8");
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function checkRateLimit(
  keyId: string,
  limitPerMin: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowMs = 60_000;
  const current = rateWindows.get(keyId);
  if (!current || current.resetAtMs <= now) {
    rateWindows.set(keyId, { count: 1, resetAtMs: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (current.count >= limitPerMin) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((current.resetAtMs - now) / 1000)
    );
    return { allowed: false, retryAfterSec };
  }
  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export async function verifyPartnerApiRequest(
  request: Request,
  requiredScope?: PartnerApiScope
): Promise<{
  partner: AuthenticatedPartnerContext | null;
  errorResponse: NextResponse | null;
}> {
  const rawKey = extractApiKeyFromRequest(request);
  if (!rawKey) {
    return {
      partner: null,
      errorResponse: NextResponse.json(
        {
          error: "UNAUTHORIZED",
          message:
            "Chave de API ausente. Envie o header 'x-sing-api-key' ou 'Authorization: Bearer sk_sing_...'.",
        },
        { status: 401 }
      ),
    };
  }

  const incomingHash = hashApiKey(rawKey);
  let matchedPartner: AuthenticatedPartnerContext | null = null;

  // 1. Verifica chave mestre opcional definida via variável de ambiente (`SING_PARTNER_API_KEY`)
  const envPartnerKey = process.env.SING_PARTNER_API_KEY?.trim();
  if (envPartnerKey && safeCompareHash(incomingHash, hashApiKey(envPartnerKey))) {
    matchedPartner = {
      keyId: "env-master-key",
      keyName: "Chave de Ambiente (SING_PARTNER_API_KEY)",
      keyPrefix: envPartnerKey.slice(0, 12),
      scopes: [...ALL_PARTNER_API_SCOPES],
      rateLimitPerMin: 120,
    };
  }

  // 2. Consulta chaves gerenciadas na tabela public.api_keys do Supabase (hash SHA-256)
  if (!matchedPartner) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/api_keys?key_hash=eq.${encodeURIComponent(
          incomingHash
        )}&active=eq.true&select=*&limit=1`,
        {
          headers: buildSupabaseServerHeaders(),
          cache: "no-store",
        }
      );
      if (res.ok) {
        const rows = await res.json();
        const row = Array.isArray(rows) ? rows[0] : null;
        if (row && row.active !== false) {
          matchedPartner = {
            keyId: row.id,
            keyName: row.name,
            keyPrefix: row.key_prefix,
            scopes: Array.isArray(row.scopes)
              ? (row.scopes as PartnerApiScope[])
              : [...ALL_PARTNER_API_SCOPES],
            rateLimitPerMin: Math.max(5, Number(row.rate_limit_per_min || 60)),
          };

          // Atualiza telemetria de uso em background
          void fetch(
            `${SUPABASE_URL}/rest/v1/api_keys?id=eq.${encodeURIComponent(row.id)}`,
            {
              method: "PATCH",
              headers: buildSupabaseServerHeaders({ Prefer: "return=minimal" }),
              body: JSON.stringify({
                last_used_at: new Date().toISOString(),
                usage_count: Number(row.usage_count || 0) + 1,
              }),
            }
          ).catch(() => {});
        }
      }
    } catch (err) {
      console.error("[PartnerApiAuth] Erro ao consultar api_keys:", err);
    }
  }

  if (!matchedPartner) {
    return {
      partner: null,
      errorResponse: NextResponse.json(
        {
          error: "INVALID_API_KEY",
          message: "Chave de API inválida ou revogada.",
        },
        { status: 401 }
      ),
    };
  }

  if (requiredScope && !matchedPartner.scopes.includes(requiredScope)) {
    return {
      partner: null,
      errorResponse: NextResponse.json(
        {
          error: "INSUFFICIENT_SCOPE",
          message: `Esta chave de API não possui permissão para o escopo '${requiredScope}'.`,
        },
        { status: 403 }
      ),
    };
  }

  const rl = checkRateLimit(matchedPartner.keyId, matchedPartner.rateLimitPerMin);
  if (!rl.allowed) {
    return {
      partner: null,
      errorResponse: NextResponse.json(
        {
          error: "RATE_LIMIT_EXCEEDED",
          message: `Limite de ${matchedPartner.rateLimitPerMin} requisições por minuto excedido. Tente novamente em ${rl.retryAfterSec}s.`,
          retryAfterSeconds: rl.retryAfterSec,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSec) },
        }
      ),
    };
  }

  return { partner: matchedPartner, errorResponse: null };
}

export async function listPartnerApiKeys(): Promise<PartnerApiKeyRecord[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/api_keys?select=id,name,key_prefix,scopes,rate_limit_per_min,active,created_by,last_used_at,usage_count,created_at&order=created_at.desc`,
      {
        headers: buildSupabaseServerHeaders(),
        cache: "no-store",
      }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      keyPrefix: r.key_prefix,
      scopes: Array.isArray(r.scopes) ? r.scopes : [...ALL_PARTNER_API_SCOPES],
      rateLimitPerMin: Number(r.rate_limit_per_min || 60),
      active: r.active !== false,
      createdBy: r.created_by || "",
      lastUsedAt: r.last_used_at || null,
      usageCount: Number(r.usage_count || 0),
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}

export async function createPartnerApiKey(params: {
  name: string;
  scopes?: PartnerApiScope[];
  rateLimitPerMin?: number;
  createdBy: string;
}): Promise<{
  ok: boolean;
  rawKey?: string;
  record?: PartnerApiKeyRecord;
  error?: string;
}> {
  const cleanName = String(params.name || "").trim();
  if (!cleanName) {
    return { ok: false, error: "Informe um nome identificador para a chave de API." };
  }
  const scopes =
    Array.isArray(params.scopes) && params.scopes.length > 0
      ? params.scopes.filter((s) => ALL_PARTNER_API_SCOPES.includes(s))
      : [...ALL_PARTNER_API_SCOPES];
  const rateLimitPerMin = Math.max(
    5,
    Math.min(600, Number(params.rateLimitPerMin || 60))
  );

  const { rawKey, keyPrefix, keyHash } = generatePartnerApiKey();
  const id = `key-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const createdAt = new Date().toISOString();

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/api_keys`, {
      method: "POST",
      headers: buildSupabaseServerHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        id,
        name: cleanName,
        key_prefix: keyPrefix,
        key_hash: keyHash,
        scopes,
        rate_limit_per_min: rateLimitPerMin,
        active: true,
        created_by: params.createdBy,
        usage_count: 0,
        created_at: createdAt,
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `Falha ao salvar chave de API no banco (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      rawKey,
      record: {
        id,
        name: cleanName,
        keyPrefix,
        scopes,
        rateLimitPerMin,
        active: true,
        createdBy: params.createdBy,
        lastUsedAt: null,
        usageCount: 0,
        createdAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao criar chave de API.",
    };
  }
}

export async function togglePartnerApiKey(
  id: string,
  active: boolean
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/api_keys?id=eq.${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: buildSupabaseServerHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify({ active }),
      }
    );
    if (!res.ok) {
      return { ok: false, error: `Falha ao atualizar chave (HTTP ${res.status}).` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao atualizar chave.",
    };
  }
}

export async function deletePartnerApiKey(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/api_keys?id=eq.${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: buildSupabaseServerHeaders({ Prefer: "return=minimal" }),
      }
    );
    if (!res.ok) {
      return { ok: false, error: `Falha ao excluir chave (HTTP ${res.status}).` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao excluir chave.",
    };
  }
}
