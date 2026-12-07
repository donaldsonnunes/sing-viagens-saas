import type { AirlineKey, PricingRuleConfig } from "@/lib/db";

export const DEFAULT_MILES_SAFETY_BUFFER_BRL = 0.5;

const MIN_VALID_MILE_RATE_BRL = 8;
const MAX_VALID_MILE_RATE_BRL = 95;

export interface ParsedAirlineMileRate {
  airlineKey: AirlineKey;
  sourceLabel: string;
  rawAverageBrl: number;
  safetyBufferBrl: number;
  finalRateBrl: number;
}

export interface LcmBulletinParseResult {
  ok: boolean;
  bulletinDate: string | null;
  safetyBufferBrl: number;
  updates: Partial<Record<AirlineKey, ParsedAirlineMileRate>>;
  matchedList: ParsedAirlineMileRate[];
  extraPrograms: Array<{ label: string; rawAverageBrl: number; finalRateBrl: number }>;
  warnings: string[];
}

function parseBrCurrencyNumber(raw: string): number | null {
  const normalized = String(raw || "")
    .trim()
    .replace(/\./g, "")
    .replace(",", ".");
  const val = Number(normalized);
  return Number.isFinite(val) ? val : null;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Faz o parse do boletim diário do grupo LCM ALERTAS ("Balcão de Milhas, últimas 24 horas")
 * aplicando o acréscimo de segurança padrão (+R$ 0,50 por milheiro) em cada companhia.
 */
export function parseLcmBulletinText(
  rawText: string,
  safetyBufferBrl: number = DEFAULT_MILES_SAFETY_BUFFER_BRL
): LcmBulletinParseResult {
  const text = String(rawText || "");
  const safeBuffer = Number.isFinite(safetyBufferBrl)
    ? Math.max(0, Math.min(20, round2(safetyBufferBrl)))
    : DEFAULT_MILES_SAFETY_BUFFER_BRL;

  const dateMatch = text.match(/\((\d{2}\/\d{2}\/\d{4})\)/);
  const bulletinDate = dateMatch ? dateMatch[1] : null;

  const updates: Partial<Record<AirlineKey, ParsedAirlineMileRate>> = {};
  const matchedList: ParsedAirlineMileRate[] = [];
  const extraPrograms: Array<{
    label: string;
    rawAverageBrl: number;
    finalRateBrl: number;
  }> = [];
  const warnings: string[] = [];

  const airlineMatchers: Array<{
    airlineKey: AirlineKey;
    sourceLabel: string;
    regex: RegExp;
  }> = [
    {
      airlineKey: "LATAM",
      sourceLabel: "Latam",
      regex: /(?:^|\n)[^\n]*?\blatam\b\s*[:\-–]\s*R\$\s*(\d{1,3}(?:[.,]\d{1,2})?)/i,
    },
    {
      airlineKey: "GOL",
      sourceLabel: "Smiles (GOL)",
      regex: /(?:^|\n)[^\n]*?\b(?:smiles|gol)\b\s*[:\-–]\s*R\$\s*(\d{1,3}(?:[.,]\d{1,2})?)/i,
    },
    {
      airlineKey: "AZUL",
      sourceLabel: "Azul",
      regex: /(?:^|\n)[^\n]*?\bazul\b\s*[:\-–]\s*R\$\s*(\d{1,3}(?:[.,]\d{1,2})?)/i,
    },
    {
      airlineKey: "TAP",
      sourceLabel: "TAP",
      regex: /(?:^|\n)[^\n]*?\btap\b\s*[:\-–]\s*R\$\s*(\d{1,3}(?:[.,]\d{1,2})?)/i,
    },
    {
      airlineKey: "IBERIA",
      sourceLabel: "Ibéria",
      regex: /(?:^|\n)[^\n]*?\bib[eé]ria\b\s*[:\-–]\s*R\$\s*(\d{1,3}(?:[.,]\d{1,2})?)/i,
    },
  ];

  for (const matcher of airlineMatchers) {
    const m = text.match(matcher.regex);
    if (!m) continue;
    const rawAverageBrl = parseBrCurrencyNumber(m[1]);
    if (rawAverageBrl === null) continue;

    if (
      rawAverageBrl < MIN_VALID_MILE_RATE_BRL ||
      rawAverageBrl > MAX_VALID_MILE_RATE_BRL
    ) {
      warnings.push(
        `${matcher.sourceLabel}: valor R$ ${rawAverageBrl.toFixed(
          2
        )} ignorado por estar fora da faixa de segurança (R$ ${MIN_VALID_MILE_RATE_BRL} a R$ ${MAX_VALID_MILE_RATE_BRL}).`
      );
      continue;
    }

    const finalRateBrl = round2(rawAverageBrl + safeBuffer);
    const entry: ParsedAirlineMileRate = {
      airlineKey: matcher.airlineKey,
      sourceLabel: matcher.sourceLabel,
      rawAverageBrl: round2(rawAverageBrl),
      safetyBufferBrl: safeBuffer,
      finalRateBrl,
    };
    updates[matcher.airlineKey] = entry;
    matchedList.push(entry);
  }

  // Captura programas informativos adicionais (Outras) sem sobrescrever cias não relacionadas
  const extraMatchers: Array<{ label: string; regex: RegExp }> = [
    {
      label: "Outras",
      regex: /(?:^|\n)[^\n]*?\boutras\b\s*[:\-–]\s*R\$\s*(\d{1,3}(?:[.,]\d{1,2})?)/i,
    },
  ];

  for (const ex of extraMatchers) {
    const m = text.match(ex.regex);
    if (!m) continue;
    const rawVal = parseBrCurrencyNumber(m[1]);
    if (rawVal !== null && rawVal > 0) {
      extraPrograms.push({
        label: ex.label,
        rawAverageBrl: round2(rawVal),
        finalRateBrl: round2(rawVal + safeBuffer),
      });
    }
  }

  if (matchedList.length === 0) {
    warnings.push(
      "Nenhuma companhia reconhecida (Latam, Smiles/GOL, Azul, Tap ou Ibéria) no texto informado."
    );
  }

  return {
    ok: matchedList.length > 0,
    bulletinDate,
    safetyBufferBrl: safeBuffer,
    updates,
    matchedList,
    extraPrograms,
    warnings,
  };
}

export function applyLcmUpdatesToPricingConfig(
  currentConfig: PricingRuleConfig,
  parsed: LcmBulletinParseResult
): PricingRuleConfig {
  const nextMileCosts: Record<AirlineKey, number> = {
    ...currentConfig.mileCostPerThousand,
  };

  for (const item of parsed.matchedList) {
    nextMileCosts[item.airlineKey] = item.finalRateBrl;
  }

  return {
    ...currentConfig,
    mileCostPerThousand: nextMileCosts,
    updatedAt: new Date().toISOString(),
  };
}

export function formatTelegramSyncReply(
  parsed: LcmBulletinParseResult,
  previousCosts: Record<AirlineKey, number>
): string {
  const fmt = (v: number) =>
    v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const headerDate = parsed.bulletinDate ? ` (${parsed.bulletinDate})` : "";
  const lines: string[] = [
    `✅ Milheiros atualizados na Sing Viagens!${headerDate}`,
    `Acréscimo de segurança aplicado: +R$ ${fmt(parsed.safetyBufferBrl)}`,
    ``,
  ];

  for (const item of parsed.matchedList) {
    const oldVal = previousCosts[item.airlineKey];
    const diffPart =
      typeof oldVal === "number" ? ` (antes R$ ${fmt(oldVal)})` : "";
    lines.push(
      `• ${item.sourceLabel}: média R$ ${fmt(item.rawAverageBrl)} → *R$ ${fmt(
        item.finalRateBrl
      )}*${diffPart}`
    );
  }

  if (parsed.warnings.length > 0) {
    lines.push(``, `⚠️ Avisos:`, ...parsed.warnings.map((w) => `- ${w}`));
  }

  return lines.join("\n");
}
