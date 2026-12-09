/**
 * Motor de Custos Logísticos sem Dupla Contagem & Classificação de Status — v5.0.0
 *
 * Regras obrigatórias (Seção 7):
 * - Custo total = aéreo + terrestre + bagagens/instrumentos + combustível + pedágios + estacionamento + taxas + margem.
 * - Somar ida e volta quando aplicável, sem duplicar se a cotação já incluir ida e volta.
 * - Nunca somar combustível/pedágio/estacionamento se a tarifa já os incluir (`includesFuel`/`includesTolls`/`includesParking`).
 * - Ausência de preço ou cotação vencida NUNCA pode ser tratada como custo zero!
 */

import type {
  GroundQuoteItem,
  PriceClassification,
  ScenarioCostItem,
} from "@/lib/logistics/types";

const STATUS_SEVERITY: Record<PriceClassification, number> = {
  CONFIRMED: 0,
  QUOTED: 1,
  ESTIMATED: 2,
  PENDING: 3,
};

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * Classificação conservadora: o cenário herda o status menos firme entre seus componentes.
 * Ex.: Aéreo CONFIRMED + Terrestre QUOTED => QUOTED; qualquer componente PENDING => PENDING.
 */
export function resolveCombinedClassification(
  statuses: PriceClassification[]
): PriceClassification {
  if (!statuses || statuses.length === 0) return "PENDING";
  let worst: PriceClassification = "CONFIRMED";
  for (const st of statuses) {
    if (STATUS_SEVERITY[st] > STATUS_SEVERITY[worst]) {
      worst = st;
    }
  }
  return worst;
}

export function isQuoteExpired(
  validUntil?: string | null,
  nowMs = Date.now()
): boolean {
  if (!validUntil) return false;
  const ts = new Date(validUntil).getTime();
  if (Number.isNaN(ts)) return false;
  return ts < nowMs;
}

export interface GroundQuoteCostComputation {
  valid: boolean;
  expired: boolean;
  missingPrice: boolean;
  effectiveStatus: PriceClassification;
  baseGroundBrl: number;
  fuelBrl: number;
  tollsBrl: number;
  parkingBrl: number;
  taxesBrl: number;
  totalBrl: number;
  costItems: ScenarioCostItem[];
  warnings: string[];
}

/**
 * Calcula o custo real de uma cotação terrestre para o grupo/veículos/ida-e-volta
 * prevenindo estritamente dupla contagem e sinalizando expiração ou ausência de preço.
 */
export function computeGroundQuoteCost(params: {
  quote: GroundQuoteItem;
  passengersCount: number;
  vehiclesNeeded: number;
  tripType: "ONE_WAY" | "ROUND_TRIP";
  distanceKmOneWay: number;
  daysCount: number;
  nowMs?: number;
}): GroundQuoteCostComputation {
  const { quote, passengersCount, vehiclesNeeded, tripType } = params;
  const nowMs = params.nowMs ?? Date.now();
  const expired = isQuoteExpired(quote.validUntil, nowMs);
  const warnings: string[] = [];

  if (expired) {
    warnings.push(
      `Cotação terrestre "${quote.providerName || quote.id}" vencida em ${quote.validUntil}. Necessário recotar.`
    );
  }

  if (!quote.availabilityDeclared) {
    warnings.push(
      `Fornecedor "${quote.providerName}" não confirmou disponibilidade para esta data.`
    );
  }

  const tripMultiplier =
    tripType === "ROUND_TRIP" && !quote.includesRoundTrip ? 2 : 1;
  const effectiveDistanceKm = Math.max(
    1,
    Number(quote.distanceKm || params.distanceKmOneWay || 0)
  );
  const effectiveDays = Math.max(1, Number(quote.daysCount || params.daysCount || 1));
  const qtyVeh = Math.max(1, vehiclesNeeded);
  const pax = Math.max(1, passengersCount);

  const unitOrBase =
    Number(quote.unitPriceBrl || 0) > 0
      ? Number(quote.unitPriceBrl)
      : Number(quote.basePriceBrl || 0);

  let baseGroundBrl = 0;
  let pricingRuleLabel = "";

  switch (quote.pricingModel) {
    case "PER_PASSENGER":
      baseGroundBrl = unitOrBase * pax * tripMultiplier;
      pricingRuleLabel = `${pax} pax × R$ ${unitOrBase.toFixed(2)}${
        tripMultiplier === 2 ? " × 2 (ida e volta)" : " (ida/volta incluso)"
      }`;
      break;
    case "PER_KM":
      baseGroundBrl = unitOrBase * effectiveDistanceKm * qtyVeh * tripMultiplier;
      pricingRuleLabel = `${effectiveDistanceKm} km × R$ ${unitOrBase.toFixed(2)}/km × ${qtyVeh} veíc.${
        tripMultiplier === 2 ? " × 2 trechos" : ""
      }`;
      break;
    case "PER_DAY":
      baseGroundBrl = unitOrBase * effectiveDays * qtyVeh;
      pricingRuleLabel = `${effectiveDays} diária(s) × R$ ${unitOrBase.toFixed(2)} × ${qtyVeh} veíc.`;
      break;
    case "PER_VEHICLE":
      baseGroundBrl = unitOrBase * qtyVeh * tripMultiplier;
      pricingRuleLabel = `${qtyVeh} veíc. × R$ ${unitOrBase.toFixed(2)}${
        tripMultiplier === 2 ? " × 2 trechos" : ""
      }`;
      break;
    case "PER_LEG":
      baseGroundBrl = unitOrBase * qtyVeh * tripMultiplier;
      pricingRuleLabel = `${qtyVeh} veíc. × R$ ${unitOrBase.toFixed(2)}/trecho × ${tripMultiplier}`;
      break;
    case "FIXED_PACKAGE":
    default: {
      // Se o orçamento fechado foi cotado para 1 veículo e precisamos de 2+, escala proporcionalmente
      const quotedVeh = Math.max(1, Number(quote.vehiclesQuantity || 1));
      const scale = Math.max(1, qtyVeh / quotedVeh);
      const rawBase =
        Number(quote.basePriceBrl || 0) > 0
          ? Number(quote.basePriceBrl)
          : unitOrBase;
      baseGroundBrl = rawBase * scale * tripMultiplier;
      pricingRuleLabel = `Pacote fechado (${qtyVeh} veíc.${
        tripMultiplier === 2 ? ", ida e volta" : ""
      })`;
      break;
    }
  }

  baseGroundBrl = round2(baseGroundBrl);

  // Proteção rigorosa anti-dupla-contagem: se já incluso na tarifa, valor adicional = 0
  const fuelBrl = quote.includesFuel
    ? 0
    : round2(Math.max(0, Number(quote.fuelCostBrl || 0)) * qtyVeh * tripMultiplier);
  const tollsBrl = quote.includesTolls
    ? 0
    : round2(Math.max(0, Number(quote.tollCostBrl || 0)) * qtyVeh * tripMultiplier);
  const parkingBrl = quote.includesParking
    ? 0
    : round2(Math.max(0, Number(quote.parkingCostBrl || 0)) * qtyVeh);
  const taxesBrl = round2(Math.max(0, Number(quote.taxesFeesBrl || 0)) * qtyVeh);

  const totalBrl = round2(baseGroundBrl + fuelBrl + tollsBrl + parkingBrl + taxesBrl);
  const missingPrice = baseGroundBrl <= 0 || quote.priceStatus === "PENDING";

  const effectiveStatus: PriceClassification =
    expired || missingPrice || !quote.availabilityDeclared
      ? "PENDING"
      : quote.priceStatus;

  const sourceLabel = `${quote.providerName || "Fornecedor Terrestre"} (${quote.sourceType})`;
  const costItems: ScenarioCostItem[] = [];

  if (!missingPrice) {
    costItems.push({
      category: "GROUND_TRANSPORT",
      label: `${quote.vehicleName || quote.modality} — ${quote.originLabel} → ${quote.destinationLabel}`,
      amountBrl: baseGroundBrl,
      currency: "BRL",
      source: sourceLabel,
      status: effectiveStatus,
      inclusionRule: pricingRuleLabel,
      quotedAt: quote.createdAt,
      validUntil: quote.validUntil,
    });
  }

  if (fuelBrl > 0) {
    costItems.push({
      category: "FUEL",
      label: "Combustível (não incluso na tarifa)",
      amountBrl: fuelBrl,
      currency: "BRL",
      source: sourceLabel,
      status: effectiveStatus,
      inclusionRule: "Somado pois includes_fuel = false",
      quotedAt: quote.createdAt,
      validUntil: quote.validUntil,
    });
  }
  if (tollsBrl > 0) {
    costItems.push({
      category: "TOLLS",
      label: "Pedágios rodoviários (não inclusos na tarifa)",
      amountBrl: tollsBrl,
      currency: "BRL",
      source: sourceLabel,
      status: effectiveStatus,
      inclusionRule: "Somado pois includes_tolls = false",
      quotedAt: quote.createdAt,
      validUntil: quote.validUntil,
    });
  }
  if (parkingBrl > 0) {
    costItems.push({
      category: "PARKING",
      label: "Estacionamento / Pernoite de veículo",
      amountBrl: parkingBrl,
      currency: "BRL",
      source: sourceLabel,
      status: effectiveStatus,
      inclusionRule: "Somado pois includes_parking = false",
      quotedAt: quote.createdAt,
      validUntil: quote.validUntil,
    });
  }
  if (taxesBrl > 0) {
    costItems.push({
      category: "TAXES_FEES",
      label: "Taxas operacionais / locação",
      amountBrl: taxesBrl,
      currency: "BRL",
      source: sourceLabel,
      status: effectiveStatus,
      inclusionRule: "Taxas declaradas pelo fornecedor",
      quotedAt: quote.createdAt,
      validUntil: quote.validUntil,
    });
  }

  return {
    valid: !expired && !missingPrice && quote.availabilityDeclared,
    expired,
    missingPrice,
    effectiveStatus,
    baseGroundBrl,
    fuelBrl,
    tollsBrl,
    parkingBrl,
    taxesBrl,
    totalBrl,
    costItems,
    warnings,
  };
}
