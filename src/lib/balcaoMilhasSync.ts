import {
  buildSupabaseServerHeaders,
  fetchDatabaseFromSupabase,
  logExternalApiTestToSupabase,
  savePricingToSupabase,
  SUPABASE_URL,
  writeDb,
  type AirlineKey,
  type PricingRuleConfig,
} from "@/lib/db";
import { DEFAULT_MILES_SAFETY_BUFFER_BRL } from "@/lib/lcmMilesParser";

export const BALCAO_COTACAO_URL = "https://app.balcaodemilhas.com.br/cotacao";

const MIN_VALID_BALCAO_RATE_BRL = 8;
const MAX_VALID_BALCAO_RATE_BRL = 140;

export const BALCAO_STALE_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 horas
const BALCAO_ATTEMPT_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutos entre tentativas em background

export type MileTableTargetKey =
  | AirlineKey
  | "AZUL_PELO_MUNDO"
  | "COPA";

export interface BalcaoRawProgramQuote {
  slug: string;
  name: string;
  rawPriceBrl: number;
  variation30d?: string;
}

export interface BalcaoMappedMileUpdate {
  targetKey: MileTableTargetKey;
  sourceSlug: string;
  sourceLabel: string;
  rawPriceBrl: number;
  safetyBufferBrl: number;
  finalRateBrl: number;
  variation30d?: string;
}

export interface BalcaoParseOptions {
  safetyBufferBrl?: number;
  syncAzulPeloMundo?: boolean;
  syncCopa?: boolean;
}

export interface BalcaoCotacaoParseResult {
  ok: boolean;
  sourceUrl: string;
  referenceDate: string | null;
  safetyBufferBrl: number;
  rawQuotes: BalcaoRawProgramQuote[];
  matchedUpdates: BalcaoMappedMileUpdate[];
  warnings: string[];
}

export interface BalcaoRateDiffItem {
  targetKey: MileTableTargetKey;
  sourceLabel: string;
  sourceSlug: string;
  previousRateBrl: number;
  rawBalcaoBrl: number;
  safetyBufferBrl: number;
  newRateBrl: number;
  deltaBrl: number;
  changed: boolean;
  variation30d?: string;
}

export interface BalcaoSyncExecutionResult {
  ok: boolean;
  applied: boolean;
  changedCount: number;
  referenceDate: string | null;
  safetyBufferBrl: number;
  syncedAt: string;
  triggerSource: string;
  diffs: BalcaoRateDiffItem[];
  rawQuotes: BalcaoRawProgramQuote[];
  warnings: string[];
  pricingConfig?: PricingRuleConfig;
  error?: string;
}

interface BalcaoInMemorySyncState {
  lastAttemptAtMs: number;
  inFlight: boolean;
  lastResult: Omit<BalcaoSyncExecutionResult, "pricingConfig"> | null;
}

const globalForBalcao = globalThis as unknown as {
  __singBalcaoMilhasSyncState?: BalcaoInMemorySyncState;
};

function getSyncState(): BalcaoInMemorySyncState {
  if (!globalForBalcao.__singBalcaoMilhasSyncState) {
    globalForBalcao.__singBalcaoMilhasSyncState = {
      lastAttemptAtMs: 0,
      inFlight: false,
      lastResult: null,
    };
  }
  return globalForBalcao.__singBalcaoMilhasSyncState;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function parseBrNumber(raw: string): number | null {
  const cleaned = String(raw || "")
    .replace(/\u00a0|&nbsp;/gi, " ")
    .trim()
    .replace(/\./g, "")
    .replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) ? round2(n) : null;
}

function decodeHtmlEntities(text: string): string {
  return String(text || "")
    .replace(/\\+u0026/gi, "&")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;|\u00a0/gi, " ")
    .replace(/<!--\s*-->/g, "")
    .trim();
}

const SLUG_DEFAULT_LABELS: Record<string, string> = {
  "latam-pass": "LATAM Pass",
  smiles: "Smiles (GOL)",
  azul: "Azul Fidelidade",
  "tap-miles-and-go": "TAP Miles&Go",
  "iberia-avios": "Iberia Plus (Avios)",
  aadvantage: "AAdvantage (AA)",
  qatar: "Qatar Privilege Club (Avios)",
  "copa-connectmiles": "Copa ConnectMiles",
  "flying-blue": "Flying Blue (AF/KLM)",
};

/**
 * Extrai as cotações de milheiros da página pública oficial do Balcão de Milhas
 * (`https://app.balcaodemilhas.com.br/cotacao`) combinando:
 * 1) Payload estruturado RSC (`"opcoes":[{"slug":"...","nome":"...","preco":...}]`),
 * 2) Fallback nos cards HTML SSR (`href="/cotacao/<slug>"` + `R$ XX,XX` + variação 30d).
 */
export function parseBalcaoCotacaoHtml(
  html: string,
  options?: BalcaoParseOptions
): BalcaoCotacaoParseResult {
  const source = String(html || "");
  const defaultBuffer = Number(
    process.env.MILES_SAFETY_BUFFER_BRL ?? DEFAULT_MILES_SAFETY_BUFFER_BRL
  );
  const rawBuffer =
    typeof options?.safetyBufferBrl === "number" &&
    Number.isFinite(options.safetyBufferBrl)
      ? options.safetyBufferBrl
      : Number.isFinite(defaultBuffer)
      ? defaultBuffer
      : DEFAULT_MILES_SAFETY_BUFFER_BRL;
  const safetyBufferBrl = Math.max(0, Math.min(20, round2(rawBuffer)));
  const syncAzulPeloMundo = options?.syncAzulPeloMundo !== false;
  const syncCopa = options?.syncCopa !== false;

  const warnings: string[] = [];
  const quotesBySlug = new Map<string, BalcaoRawProgramQuote>();

  // Data de referência: "Último dia com negociações: DD/MM/YYYY"
  const dateMatch = source.match(
    /[ÚU]ltimo dia com negocia[çc][õo]es:\s*(\d{2}\/\d{2}\/\d{4})/i
  );
  const referenceDate = dateMatch ? dateMatch[1] : null;

  // Estratégia 1: JSON estruturado do payload Next.js RSC (suporta aspas normais ou escapadas \")
  const rscItemRegex =
    /\\?"slug\\?"\s*:\s*\\?"([a-z0-9-]+)\\?"\s*,\s*\\?"nome\\?"\s*:\s*\\?"((?:[^"\\]|\\+u[0-9a-fA-F]{4}|\\[^"])*?)\\?"\s*,\s*\\?"preco\\?"\s*:\s*(\d+(?:\.\d+)?)/g;
  let rscMatch: RegExpExecArray | null;
  while ((rscMatch = rscItemRegex.exec(source)) !== null) {
    const slug = rscMatch[1].trim().toLowerCase();
    const name = decodeHtmlEntities(rscMatch[2]);
    const price = round2(Number(rscMatch[3]));
    if (slug && Number.isFinite(price) && price > 0) {
      quotesBySlug.set(slug, {
        slug,
        name: SLUG_DEFAULT_LABELS[slug] || name,
        rawPriceBrl: price,
      });
    }
  }

  // Estratégia 2: Cards SSR <a ... href="/cotacao/<slug>">...R$ XX,XX...</a> (captura também variação 30d e serve como fallback completo)
  const anchorRegex =
    /<a\b[^>]*href=["']\/cotacao\/([a-z0-9-]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let anchorMatch: RegExpExecArray | null;
  while ((anchorMatch = anchorRegex.exec(source)) !== null) {
    const slug = anchorMatch[1].trim().toLowerCase();
    if (!slug || slug === "selo") continue;
    const inner = anchorMatch[2];
    const priceMatch = inner.match(
      /R\$\s*(?:&nbsp;|\u00a0)?\s*(\d{1,3}(?:[.,]\d{1,2})?)/i
    );
    if (!priceMatch) continue;
    const parsedPrice = parseBrNumber(priceMatch[1]);
    if (parsedPrice === null || parsedPrice <= 0) continue;

    const varMatch = inner.match(/([▲▼]\s*\d+(?:[.,]\d+)?%|est[áa]vel)/i);
    const variation30d = varMatch ? decodeHtmlEntities(varMatch[1]) : undefined;

    const titleMatch = inner.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const cleanTitle = titleMatch
      ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ""))
          .replace(/^Milheiro\s+/i, "")
          .trim()
      : "";

    const existing = quotesBySlug.get(slug);
    if (existing) {
      if (variation30d && !existing.variation30d) {
        existing.variation30d = variation30d;
      }
    } else {
      quotesBySlug.set(slug, {
        slug,
        name: SLUG_DEFAULT_LABELS[slug] || cleanTitle || slug,
        rawPriceBrl: parsedPrice,
        ...(variation30d ? { variation30d } : {}),
      });
    }
  }

  const rawQuotes = Array.from(quotesBySlug.values());
  const validBySlug = new Map<string, BalcaoRawProgramQuote>();

  for (const q of rawQuotes) {
    if (
      q.rawPriceBrl < MIN_VALID_BALCAO_RATE_BRL ||
      q.rawPriceBrl > MAX_VALID_BALCAO_RATE_BRL
    ) {
      warnings.push(
        `${q.name}: R$ ${q.rawPriceBrl.toFixed(
          2
        )} ignorado (fora da faixa R$ ${MIN_VALID_BALCAO_RATE_BRL}–R$ ${MAX_VALID_BALCAO_RATE_BRL}).`
      );
      continue;
    }
    validBySlug.set(q.slug, q);
  }

  const matchedUpdates: BalcaoMappedMileUpdate[] = [];
  const pushUpdate = (
    targetKey: MileTableTargetKey,
    quote: BalcaoRawProgramQuote,
    overrideLabel?: string
  ) => {
    matchedUpdates.push({
      targetKey,
      sourceSlug: quote.slug,
      sourceLabel: overrideLabel || quote.name,
      rawPriceBrl: quote.rawPriceBrl,
      safetyBufferBrl,
      finalRateBrl: round2(quote.rawPriceBrl + safetyBufferBrl),
      ...(quote.variation30d ? { variation30d: quote.variation30d } : {}),
    });
  };

  const latam = validBySlug.get("latam-pass");
  if (latam) pushUpdate("LATAM", latam, "LATAM Pass");

  const smiles = validBySlug.get("smiles");
  if (smiles) pushUpdate("GOL", smiles, "Smiles (GOL)");

  const azul = validBySlug.get("azul");
  if (azul) {
    pushUpdate("AZUL", azul, "Azul Fidelidade");
    if (syncAzulPeloMundo) {
      pushUpdate("AZUL_PELO_MUNDO", azul, "Azul Pelo Mundo");
    }
  }

  const tap = validBySlug.get("tap-miles-and-go");
  if (tap) pushUpdate("TAP", tap, "TAP Miles&Go");

  // Ecossistema Avios 1:1 gratuito (Iberia <-> British <-> Qatar <-> Finnair):
  // Utiliza o menor custo de aquisição Avios disponível entre Iberia e Qatar.
  const iberia = validBySlug.get("iberia-avios");
  const qatar = validBySlug.get("qatar");
  if (iberia && qatar) {
    const bestAvios =
      iberia.rawPriceBrl <= qatar.rawPriceBrl ? iberia : qatar;
    pushUpdate(
      "IBERIA",
      bestAvios,
      bestAvios.slug === "iberia-avios"
        ? "Iberia / Avios (1:1)"
        : "Qatar / Avios (1:1)"
    );
  } else if (iberia) {
    pushUpdate("IBERIA", iberia, "Iberia / Avios (1:1)");
  } else if (qatar) {
    pushUpdate("IBERIA", qatar, "Qatar / Avios (1:1)");
  }

  const aa = validBySlug.get("aadvantage");
  if (aa) pushUpdate("AMERICAN", aa, "AAdvantage (AA)");

  const flyingBlue = validBySlug.get("flying-blue");
  if (flyingBlue) pushUpdate("AIRFRANCE", flyingBlue, "Flying Blue (AF/KLM)");

  const copa = validBySlug.get("copa-connectmiles");
  if (copa && syncCopa) {
    pushUpdate("COPA", copa, "Copa ConnectMiles");
  }

  if (matchedUpdates.length === 0) {
    warnings.push(
      "Nenhuma cotação válida encontrada na página do Balcão de Milhas."
    );
  }

  return {
    ok: matchedUpdates.length > 0,
    sourceUrl: BALCAO_COTACAO_URL,
    referenceDate,
    safetyBufferBrl,
    rawQuotes,
    matchedUpdates,
    warnings,
  };
}

export function applyBalcaoUpdatesToPricingConfig(
  currentConfig: PricingRuleConfig,
  parsed: BalcaoCotacaoParseResult,
  nowIso: string = new Date().toISOString()
): {
  updatedConfig: PricingRuleConfig;
  diffs: BalcaoRateDiffItem[];
  changedCount: number;
} {
  const nextCosts: PricingRuleConfig["mileCostPerThousand"] = {
    ...currentConfig.mileCostPerThousand,
  };

  const diffs: BalcaoRateDiffItem[] = [];
  let changedCount = 0;

  for (const item of parsed.matchedUpdates) {
    const prev = Number(
      (currentConfig.mileCostPerThousand as Record<string, number | undefined>)[
        item.targetKey
      ] ?? 0
    );
    const delta = round2(item.finalRateBrl - prev);
    const changed = Math.abs(delta) >= 0.01;
    if (changed) {
      changedCount += 1;
    }
    (nextCosts as Record<string, number>)[item.targetKey] = item.finalRateBrl;
    diffs.push({
      targetKey: item.targetKey,
      sourceLabel: item.sourceLabel,
      sourceSlug: item.sourceSlug,
      previousRateBrl: round2(prev),
      rawBalcaoBrl: item.rawPriceBrl,
      safetyBufferBrl: item.safetyBufferBrl,
      newRateBrl: item.finalRateBrl,
      deltaBrl: delta,
      changed,
      ...(item.variation30d ? { variation30d: item.variation30d } : {}),
    });
  }

  return {
    updatedConfig: {
      ...currentConfig,
      mileCostPerThousand: nextCosts,
      updatedAt: nowIso,
    },
    diffs,
    changedCount,
  };
}

export async function syncMileRatesFromBalcao(options?: {
  apply?: boolean;
  safetyBufferBrl?: number;
  syncAzulPeloMundo?: boolean;
  syncCopa?: boolean;
  triggerSource?: string;
  actorEmail?: string;
}): Promise<BalcaoSyncExecutionResult> {
  const startedAt = Date.now();
  const apply = options?.apply !== false;
  const triggerSource = options?.triggerSource || "MANUAL";
  const syncedAt = new Date().toISOString();
  const state = getSyncState();

  state.lastAttemptAtMs = startedAt;
  state.inFlight = true;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    let html = "";
    let statusCode = 0;

    try {
      const res = await fetch(BALCAO_COTACAO_URL, {
        method: "GET",
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
          "User-Agent":
            "Mozilla/5.0 (compatible; SingViagensMilesSync/1.0; +https://www.singviagens.com.br)",
        },
        cache: "no-store",
        signal: controller.signal,
      });
      statusCode = res.status;
      if (!res.ok) {
        return {
          ok: false,
          applied: false,
          changedCount: 0,
          referenceDate: null,
          safetyBufferBrl:
            options?.safetyBufferBrl ?? DEFAULT_MILES_SAFETY_BUFFER_BRL,
          syncedAt,
          triggerSource,
          diffs: [],
          rawQuotes: [],
          warnings: [],
          error: `Balcão de Milhas retornou HTTP ${res.status}.`,
        };
      }
      html = await res.text();
    } finally {
      clearTimeout(timeout);
    }

    const parsed = parseBalcaoCotacaoHtml(html, {
      safetyBufferBrl: options?.safetyBufferBrl,
      syncAzulPeloMundo: options?.syncAzulPeloMundo,
      syncCopa: options?.syncCopa,
    });

    const db = await fetchDatabaseFromSupabase();
    const { updatedConfig, diffs, changedCount } =
      applyBalcaoUpdatesToPricingConfig(db.pricingConfig, parsed, syncedAt);

    if (!parsed.ok) {
      return {
        ok: false,
        applied: false,
        changedCount: 0,
        referenceDate: parsed.referenceDate,
        safetyBufferBrl: parsed.safetyBufferBrl,
        syncedAt,
        triggerSource,
        diffs: [],
        rawQuotes: parsed.rawQuotes,
        warnings: parsed.warnings,
        error:
          parsed.warnings[0] ||
          "Não foi possível extrair os milheiros do Balcão de Milhas.",
      };
    }

    if (apply) {
      db.pricingConfig = updatedConfig;
      await savePricingToSupabase(updatedConfig);
      writeDb(db);

      await logExternalApiTestToSupabase({
        providerName: "BALCAO_MILHAS_AUTO_SYNC",
        endpoint: BALCAO_COTACAO_URL,
        requestPayload: {
          triggerSource,
          actorEmail: options?.actorEmail || "system-auto-sync",
          safetyBufferBrl: parsed.safetyBufferBrl,
          syncAzulPeloMundo: options?.syncAzulPeloMundo !== false,
          referenceDate: parsed.referenceDate,
        },
        responsePayload: {
          changedCount,
          referenceDate: parsed.referenceDate,
          diffs,
          rawQuotes: parsed.rawQuotes,
        },
        httpStatus: statusCode || 200,
        latencyMs: Date.now() - startedAt,
        notes: `trigger=${triggerSource}; changed=${changedCount}`,
      });
    }

    const result: BalcaoSyncExecutionResult = {
      ok: true,
      applied: apply,
      changedCount,
      referenceDate: parsed.referenceDate,
      safetyBufferBrl: parsed.safetyBufferBrl,
      syncedAt,
      triggerSource,
      diffs,
      rawQuotes: parsed.rawQuotes,
      warnings: parsed.warnings,
      pricingConfig: apply ? updatedConfig : db.pricingConfig,
    };

    if (apply) {
      const { pricingConfig: _omit, ...summaryOnly } = result;
      state.lastResult = summaryOnly;
    }

    return result;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Falha de rede ao consultar Balcão de Milhas.";
    return {
      ok: false,
      applied: false,
      changedCount: 0,
      referenceDate: null,
      safetyBufferBrl:
        options?.safetyBufferBrl ?? DEFAULT_MILES_SAFETY_BUFFER_BRL,
      syncedAt,
      triggerSource,
      diffs: [],
      rawQuotes: [],
      warnings: [],
      error: msg,
    };
  } finally {
    state.inFlight = false;
  }
}

/**
 * Dispara atualização assíncrona não-bloqueante em background caso `pricingConfig.updatedAt`
 * tenha mais de 6 horas, mantendo os milheiros sempre atualizados ao longo do dia sem impactar a latência das buscas.
 */
export function triggerBackgroundBalcaoSyncIfStale(
  pricingConfig: Pick<PricingRuleConfig, "updatedAt"> | null | undefined,
  triggerSource = "AUTO_STALE_6H"
): void {
  if (
    process.env.NODE_ENV === "test" ||
    process.env.BALCAO_AUTO_SYNC_DISABLED === "true"
  ) {
    return;
  }

  const state = getSyncState();
  const now = Date.now();
  if (state.inFlight) return;
  if (now - state.lastAttemptAtMs < BALCAO_ATTEMPT_COOLDOWN_MS) return;

  const updatedMs = pricingConfig?.updatedAt
    ? Date.parse(pricingConfig.updatedAt)
    : 0;
  if (Number.isFinite(updatedMs) && updatedMs > 0) {
    if (now - updatedMs < BALCAO_STALE_INTERVAL_MS) {
      return;
    }
  }

  state.lastAttemptAtMs = now;
  void syncMileRatesFromBalcao({
    apply: true,
    triggerSource,
  }).catch(() => {});
}

export async function getLastBalcaoSyncLog(): Promise<{
  syncedAt: string;
  triggerSource: string;
  referenceDate: string | null;
  changedCount: number;
  safetyBufferBrl: number;
} | null> {
  const state = getSyncState();
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/external_api_logs?provider_name=eq.BALCAO_MILHAS_AUTO_SYNC&select=created_at,request_payload,response_payload&order=created_at.desc&limit=1`,
      {
        headers: buildSupabaseServerHeaders(),
        cache: "no-store",
      }
    );
    if (res.ok) {
      const rows = await res.json();
      const row = Array.isArray(rows) ? rows[0] : null;
      if (row) {
        return {
          syncedAt: row.created_at,
          triggerSource: String(row.request_payload?.triggerSource || "AUTO"),
          referenceDate: row.response_payload?.referenceDate || row.request_payload?.referenceDate || null,
          changedCount: Number(row.response_payload?.changedCount ?? 0),
          safetyBufferBrl: Number(
            row.request_payload?.safetyBufferBrl ?? DEFAULT_MILES_SAFETY_BUFFER_BRL
          ),
        };
      }
    }
  } catch {
    // fallback em memória abaixo
  }

  if (state.lastResult) {
    return {
      syncedAt: state.lastResult.syncedAt,
      triggerSource: state.lastResult.triggerSource,
      referenceDate: state.lastResult.referenceDate,
      changedCount: state.lastResult.changedCount,
      safetyBufferBrl: state.lastResult.safetyBufferBrl,
    };
  }
  return null;
}
