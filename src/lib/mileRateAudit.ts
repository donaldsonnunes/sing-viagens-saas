import type { PricingRuleConfig, PurchaseOrderItem } from "@/lib/db";
import { classifyAwardRouteZone } from "@/lib/fixedAwardTable";
import { resolveMileCostPerThousandForProgram } from "@/lib/economilhaService";
import {
  computeAssistedQuotePayableAmount,
  normalizeBaggageDisclosureText,
  type AssistedQuoteItem,
} from "@/lib/assistedQuotes";
import { formatWhatsAppE164, normalizeDemandStatus } from "@/lib/travelDemandCrm";

export type MileRateAuditEntityType = "CRM_DEMAND" | "ASSISTED_QUOTE";

export type MileRateAuditSeverity = "OK" | "OUTDATED_PROPOSAL" | "CRITICAL_BELOW_COST";

export interface MileRateAuditEvaluation {
  entityType: MileRateAuditEntityType;
  id: string;
  currentStatus: string;
  returnToStatusOnUpdate: string;
  customerName: string;
  customerPhone: string;
  origin: string;
  destination: string;
  originCity: string;
  destinationCity: string;
  departureDate: string;
  returnDate: string | null;
  airline: string;
  flightCode: string;
  programLabel: string;
  totalMilesRequired: number;
  appliedCurrentMileRate: number;
  previousImpliedMileRate: number;
  recordedMilesCostBrl: number;
  recalculatedMilesCostBrl: number;
  milesCostIncreaseBrl: number;
  estimatedTaxesAndFeesBrl: number;
  airlineDirectReferenceBrl: number;
  creditDeductionBrl: number;
  currentProposedGrossBrl: number;
  currentPayableBrl: number;
  recalculatedSingGrossBrl: number;
  recalculatedPayableBrl: number;
  proposalShortfallBrl: number;
  recalculatedSavingsBrl: number;
  recalculatedProfitBrl: number;
  hasEmittedPnr: boolean;
  isOutdated: boolean;
  severity: MileRateAuditSeverity;
  reasonSummary: string;
}

export interface MileRateAuditSummaryResponse {
  evaluatedAt: string;
  pricingUpdatedAt: string;
  mileCostTable: PricingRuleConfig["mileCostPerThousand"];
  totalOpenEvaluated: number;
  totalOutdatedCount: number;
  criticalBelowCostCount: number;
  outdatedDemandsCount: number;
  outdatedQuotesCount: number;
  demandsEvaluations: MileRateAuditEvaluation[];
  quotesEvaluations: MileRateAuditEvaluation[];
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function parsePaidSeatsFromSummary(
  passengersSummary?: string,
  passengersCount?: number,
  adults?: number,
  childrenAges?: number[]
): number {
  if (typeof adults === "number" && adults >= 1) {
    const seatedChildren = Array.isArray(childrenAges)
      ? childrenAges.filter((a) => Number(a) >= 2).length
      : 0;
    return Math.max(1, adults + seatedChildren);
  }
  if (typeof passengersCount === "number" && passengersCount >= 1) {
    return Math.max(1, passengersCount);
  }
  const mAdults = String(passengersSummary || "").match(/(\d+)\s*Adulto/i);
  const mChild = String(passengersSummary || "").match(/(\d+)\s*Crian/i);
  const a = mAdults ? Number(mAdults[1]) : 1;
  const c = mChild ? Number(mChild[1]) : 0;
  return Math.max(1, a + c);
}

function normalizeProgramKeyForRate(
  rawProgramOrAirline: string,
  isInternational: boolean
): { programToken: string; displayLabel: string } {
  const clean = String(rawProgramOrAirline || "").trim();
  const lower = clean.toLowerCase();

  if (
    lower.includes("azul_interline") ||
    lower.includes("azul pelo mundo") ||
    lower.includes("azulpelomundo") ||
    lower.includes("interline") ||
    (isInternational && lower.includes("azul"))
  ) {
    return { programToken: "AZUL_INTERLINE", displayLabel: "Azul Pelo Mundo" };
  }
  if (lower.includes("azul") || lower.includes("tudoazul")) {
    return { programToken: "AZUL", displayLabel: "Azul Fidelidade" };
  }
  if (lower.includes("latam")) {
    return { programToken: "LATAM", displayLabel: "LATAM Pass" };
  }
  if (lower.includes("smiles") || lower.includes("gol")) {
    return { programToken: "SMILES", displayLabel: "Smiles (GOL)" };
  }
  if (lower.includes("tap")) {
    return { programToken: "TAP", displayLabel: "TAP Miles&Go" };
  }
  if (
    lower.includes("iberia") ||
    lower.includes("british") ||
    lower.includes("qatar") ||
    lower.includes("finnair") ||
    lower.includes("avios")
  ) {
    return { programToken: "IBERIA", displayLabel: "Iberia / Avios" };
  }
  if (lower.includes("aadvantage") || lower.includes("american")) {
    return { programToken: "AADVANTAGE", displayLabel: "AAdvantage (AA)" };
  }
  if (
    lower.includes("air france") ||
    lower.includes("airfrance") ||
    lower.includes("klm") ||
    lower.includes("flying")
  ) {
    return { programToken: "AIRFRANCE", displayLabel: "Flying Blue (AF/KLM)" };
  }
  if (lower.includes("copa") || lower.includes("connectmiles")) {
    return { programToken: "COPA", displayLabel: "Copa ConnectMiles" };
  }
  return {
    programToken: clean || "OUTRAS",
    displayLabel: clean ? `${clean} (Outras Int.)` : "Outras Cias",
  };
}

function extractSnapshotTaxAndProgramMeta(params: {
  snapshot?: Record<string, any> | null;
  totalMilesRequired: number;
  airline?: string;
  returnAirline?: string;
  hasReturnLeg: boolean;
  isInternational: boolean;
  paidSeatsCount: number;
  recordedMilesCostBrl: number;
  pricingConfig: PricingRuleConfig;
}): {
  programLabel: string;
  effectiveCurrentMileRate: number;
  currentMilesOnlyBrl: number;
  taxesAndExtraFeesBrl: number;
} {
  const {
    snapshot,
    totalMilesRequired,
    airline,
    returnAirline,
    hasReturnLeg,
    isInternational,
    paidSeatsCount,
    recordedMilesCostBrl,
    pricingConfig,
  } = params;

  // 1) Caso exista snapshot real dos voos selecionados na cotação, usa o programa e as taxas EXATAS de cada trecho
  if (snapshot && typeof snapshot === "object") {
    const outList: any[] = Array.isArray(snapshot.outboundOffers)
      ? snapshot.outboundOffers
      : [];
    const retList: any[] = Array.isArray(snapshot.returnOffers)
      ? snapshot.returnOffers
      : [];
    const selOut =
      (snapshot.selectedOutboundOfferId
        ? outList.find((o) => o?.id === snapshot.selectedOutboundOfferId)
        : null) || null;
    const selRet =
      hasReturnLeg && snapshot.selectedReturnOfferId
        ? retList.find((r) => r?.id === snapshot.selectedReturnOfferId) || null
        : null;

    if (selOut?.pricingBreakdown) {
      const outMiles = Math.max(
        0,
        Number(selOut.pricingBreakdown.totalMilesRequired || 0)
      );
      const retMiles = selRet?.pricingBreakdown
        ? Math.max(0, Number(selRet.pricingBreakdown.totalMilesRequired || 0))
        : 0;
      const snapMilesSum = outMiles + retMiles;

      if (snapMilesSum > 0) {
        const outProg = normalizeProgramKeyForRate(
          selOut.loyaltyProgram || selOut.operatingAirlineName || airline || "",
          isInternational
        );
        const outRate = resolveMileCostPerThousandForProgram(
          outProg.programToken,
          pricingConfig
        );

        let retRate = outRate;
        let retLabel = outProg.displayLabel;
        if (selRet && retMiles > 0) {
          const retProg = normalizeProgramKeyForRate(
            selRet.loyaltyProgram ||
              selRet.operatingAirlineName ||
              returnAirline ||
              airline ||
              "",
            isInternational
          );
          retRate = resolveMileCostPerThousandForProgram(
            retProg.programToken,
            pricingConfig
          );
          retLabel = retProg.displayLabel;
        }

        const weightedRate =
          (outMiles * outRate + retMiles * retRate) / snapMilesSum;

        // Taxas + parcela em dinheiro de tarifas híbridas (ex.: Smiles & Money) gravadas no snapshot
        const extractLegNonMilesFee = (leg: any): number => {
          if (!leg?.pricingBreakdown) return 0;
          const pb = leg.pricingBreakdown;
          const taxes = Math.max(0, Number(pb.boardingTaxesTotal || 0));
          const oldRate = Math.max(0, Number(pb.mileCostPerThousandApplied || 0));
          const legMiles = Math.max(0, Number(pb.totalMilesRequired || 0));
          const monetary = Math.max(0, Number(pb.milesMonetaryCost || 0));
          const pureOldMilesBrl = (legMiles / 1000) * oldRate;
          const hybridMoneyFee =
            oldRate > 0 && monetary > pureOldMilesBrl + 2
              ? monetary - pureOldMilesBrl
              : 0;
          return taxes + hybridMoneyFee;
        };

        const exactTaxesAndFees =
          extractLegNonMilesFee(selOut) +
          (selRet ? extractLegNonMilesFee(selRet) : 0);

        const currentMilesOnlyBrl =
          (totalMilesRequired / 1000) * weightedRate;

        return {
          programLabel:
            selRet && retMiles > 0 && retLabel !== outProg.displayLabel
              ? `${outProg.displayLabel} + ${retLabel}`
              : outProg.displayLabel,
          effectiveCurrentMileRate: round2(weightedRate),
          currentMilesOnlyBrl: round2(currentMilesOnlyBrl),
          taxesAndExtraFeesBrl: round2(exactTaxesAndFees),
        };
      }
    }
  }

  // 2) Fallback determinístico quando não há snapshot de oferta (ex.: demanda manual ou legada)
  const outProg = normalizeProgramKeyForRate(airline || "", isInternational);
  const outRate = resolveMileCostPerThousandForProgram(
    outProg.programToken,
    pricingConfig
  );

  let effectiveRate = outRate;
  let programLabel = outProg.displayLabel;

  if (hasReturnLeg && returnAirline && returnAirline.trim()) {
    const retProg = normalizeProgramKeyForRate(returnAirline, isInternational);
    const retRate = resolveMileCostPerThousandForProgram(
      retProg.programToken,
      pricingConfig
    );
    effectiveRate = (outRate + retRate) / 2;
    if (retProg.displayLabel !== outProg.displayLabel) {
      programLabel = `${outProg.displayLabel} + ${retProg.displayLabel}`;
    }
  }

  const legsCount = hasReturnLeg ? 2 : 1;
  const baselineTaxes =
    (isInternational ? 195 : 54) * legsCount * Math.max(1, paidSeatsCount);
  const cappedTaxes =
    recordedMilesCostBrl > 0
      ? Math.min(baselineTaxes, round2(recordedMilesCostBrl * 0.35))
      : baselineTaxes;

  const currentMilesOnlyBrl = (totalMilesRequired / 1000) * effectiveRate;

  return {
    programLabel,
    effectiveCurrentMileRate: round2(effectiveRate),
    currentMilesOnlyBrl: round2(currentMilesOnlyBrl),
    taxesAndExtraFeesBrl: round2(cappedTaxes),
  };
}

function computeOfficialSingGrossSalePrice(params: {
  milesCostWithTaxesBrl: number;
  airlineDirectReferenceBrl: number;
  paidSeatsCount: number;
  pricingConfig: PricingRuleConfig;
}): {
  singGrossBrl: number;
  singProfitBrl: number;
  savingsBrl: number;
} {
  const {
    milesCostWithTaxesBrl,
    airlineDirectReferenceBrl,
    paidSeatsCount,
    pricingConfig,
  } = params;

  const fixedFeeTotal =
    Math.max(0, Number(pricingConfig.fixedEmissionFeePerPassenger || 0)) *
    Math.max(1, paidSeatsCount);
  const profitSharePct = Math.max(
    0,
    Number(pricingConfig.profitShareOnSavingsPercent ?? 50)
  );
  const fallbackMarkupPct = Math.max(
    0,
    Number(pricingConfig.fallbackMarkupPercent ?? 10)
  );

  const grossSpread = Math.max(
    0,
    airlineDirectReferenceBrl - milesCostWithTaxesBrl
  );

  const singProfitBrl =
    grossSpread > 0
      ? Math.round(grossSpread * (profitSharePct / 100) + fixedFeeTotal)
      : Math.round(
          milesCostWithTaxesBrl * (fallbackMarkupPct / 100) + fixedFeeTotal
        );

  const singGrossBrl = round2(milesCostWithTaxesBrl + singProfitBrl);
  const savingsBrl = Math.max(
    0,
    round2(airlineDirectReferenceBrl - singGrossBrl)
  );

  return {
    singGrossBrl,
    singProfitBrl: round2(singGrossBrl - milesCostWithTaxesBrl),
    savingsBrl,
  };
}

export function evaluateAssistedQuoteMileRateDrift(
  quote: AssistedQuoteItem,
  pricingConfig: PricingRuleConfig
): MileRateAuditEvaluation | null {
  const openStatuses = new Set([
    "RASCUNHO",
    "COTADA",
    "ENVIADA_CLIENTE",
    "APROVADA",
  ]);
  if (!openStatuses.has(quote.status) || quote.convertedOrderId) {
    return null;
  }

  const hotel = quote.hotelInclusion?.included ? quote.hotelInclusion : null;
  if (hotel?.onlyHotel) {
    return null;
  }
  const hotelSaleBrl = hotel ? round2(Number(hotel.singHotelSaleBrl || 0)) : 0;
  const hotelRefBrl = hotel
    ? round2(Number(hotel.marketReferenceTotalBrl || hotelSaleBrl || 0))
    : 0;

  const totalMiles = Math.max(0, Math.round(Number(quote.totalMilesRequired || 0)));
  const currentProposedGross = round2(Number(quote.singTotalPrice || 0));
  const currentFlightOnlyGross = Math.max(
    0,
    round2(currentProposedGross - hotelSaleBrl)
  );
  if (totalMiles <= 0 || currentFlightOnlyGross <= 0) {
    return null;
  }

  const isInternational =
    classifyAwardRouteZone(quote.origin, quote.destination) !== "BR_DOMESTIC";
  const hasReturnLeg =
    quote.tripType === "ROUND_TRIP" && Boolean(quote.returnDate);
  const paidSeatsCount = parsePaidSeatsFromSummary(
    quote.passengersSummary,
    undefined,
    quote.adults,
    quote.childrenAges
  );
  const recordedCost = round2(Number(quote.milesCostTotal || 0));

  const meta = extractSnapshotTaxAndProgramMeta({
    snapshot: quote.selectedOptionsSnapshot || null,
    totalMilesRequired: totalMiles,
    airline: quote.airline,
    returnAirline: quote.returnAirline,
    hasReturnLeg,
    isInternational,
    paidSeatsCount,
    recordedMilesCostBrl: recordedCost,
    pricingConfig,
  });

  const recalculatedMilesCostBrl = round2(
    meta.currentMilesOnlyBrl + meta.taxesAndExtraFeesBrl
  );
  const previousImpliedMilesOnly =
    recordedCost > 0
      ? Math.max(0, recordedCost - meta.taxesAndExtraFeesBrl)
      : 0;
  const previousImpliedMileRate =
    previousImpliedMilesOnly > 0
      ? round2((previousImpliedMilesOnly / totalMiles) * 1000)
      : 0;

  const milesCostIncreaseBrl =
    recordedCost > 0
      ? round2(recalculatedMilesCostBrl - recordedCost)
      : round2(recalculatedMilesCostBrl);

  const totalMarketRef = round2(Number(quote.airlineDirectReferencePrice || 0));
  const airlineRef = Math.max(0, round2(totalMarketRef - hotelRefBrl));
  const repriced = computeOfficialSingGrossSalePrice({
    milesCostWithTaxesBrl: recalculatedMilesCostBrl,
    airlineDirectReferenceBrl: airlineRef,
    paidSeatsCount,
    pricingConfig,
  });

  // Se a cia referência for menor/ausente ou o atendente usou precificação manual, garante ao menos repassar o aumento do custo de milhas
  const minAdjustedFlightGross =
    recordedCost > 0 && milesCostIncreaseBrl > 0
      ? round2(currentFlightOnlyGross + milesCostIncreaseBrl)
      : repriced.singGrossBrl;
  const recalculatedFlightGrossBrl =
    airlineRef > recalculatedMilesCostBrl
      ? repriced.singGrossBrl
      : Math.max(repriced.singGrossBrl, minAdjustedFlightGross);
  const recalculatedSingGrossBrl = round2(
    recalculatedFlightGrossBrl + hotelSaleBrl
  );

  const creditDeductionBrl = round2(
    Math.max(0, Number(quote.creditDeductionBrl || 0))
  );
  const currentPayableBrl = computeAssistedQuotePayableAmount(
    currentProposedGross,
    creditDeductionBrl
  );
  const recalculatedPayableBrl = computeAssistedQuotePayableAmount(
    recalculatedSingGrossBrl,
    creditDeductionBrl
  );

  const costIncreased =
    recordedCost <= 0 || milesCostIncreaseBrl >= 1.0;
  const proposalShortfallBrl = round2(
    Math.max(0, recalculatedSingGrossBrl - currentProposedGross)
  );
  const isBelowNewCost = currentFlightOnlyGross < recalculatedMilesCostBrl - 0.5;
  const isOutdated =
    costIncreased && (proposalShortfallBrl >= 1.0 || isBelowNewCost);

  const severity: MileRateAuditSeverity = !isOutdated
    ? "OK"
    : isBelowNewCost
    ? "CRITICAL_BELOW_COST"
    : "OUTDATED_PROPOSAL";

  const reasonSummary = !isOutdated
    ? `Compatível com milheiro atual (${meta.programLabel}: R$ ${meta.effectiveCurrentMileRate.toFixed(2)}/mil)`
    : isBelowNewCost
    ? `URGENTE: Custo atual das milhas (R$ ${recalculatedMilesCostBrl.toFixed(2)}) já supera o valor aéreo proposto ao cliente (R$ ${currentFlightOnlyGross.toFixed(2)})!`
    : `Milheiro ${meta.programLabel} subiu para R$ ${meta.effectiveCurrentMileRate.toFixed(2)}/mil (+R$ ${milesCostIncreaseBrl.toFixed(2)} no custo) — proposta atual está R$ ${proposalShortfallBrl.toFixed(2)} abaixo do valor recalculado.`;

  return {
    entityType: "ASSISTED_QUOTE",
    id: quote.id,
    currentStatus: quote.status,
    returnToStatusOnUpdate: "COTADA",
    customerName: quote.customerName,
    customerPhone: quote.customerPhone || "",
    origin: quote.origin,
    destination: quote.destination,
    originCity: quote.originCity || quote.origin,
    destinationCity: quote.destinationCity || quote.destination,
    departureDate: quote.departureDate,
    returnDate: quote.returnDate || null,
    airline: quote.airline || meta.programLabel,
    flightCode: quote.flightCode || "",
    programLabel: meta.programLabel,
    totalMilesRequired: totalMiles,
    appliedCurrentMileRate: meta.effectiveCurrentMileRate,
    previousImpliedMileRate,
    recordedMilesCostBrl: recordedCost,
    recalculatedMilesCostBrl,
    milesCostIncreaseBrl,
    estimatedTaxesAndFeesBrl: meta.taxesAndExtraFeesBrl,
    airlineDirectReferenceBrl: airlineRef,
    creditDeductionBrl,
    currentProposedGrossBrl: currentProposedGross,
    currentPayableBrl,
    recalculatedSingGrossBrl,
    recalculatedPayableBrl,
    proposalShortfallBrl,
    recalculatedSavingsBrl: Math.max(
      0,
      round2(airlineRef - recalculatedSingGrossBrl)
    ),
    recalculatedProfitBrl: round2(
      recalculatedSingGrossBrl - recalculatedMilesCostBrl
    ),
    hasEmittedPnr: false,
    isOutdated,
    severity,
    reasonSummary,
  };
}

export function evaluateCrmDemandMileRateDrift(
  order: PurchaseOrderItem,
  pricingConfig: PricingRuleConfig,
  linkedQuote?: AssistedQuoteItem | null
): MileRateAuditEvaluation | null {
  const demandStatus = normalizeDemandStatus(order.demandStatus, order.status);
  // Demandas já pagas, finalizadas, canceladas ou com fornecedor de milhas já pago não sofrem reprecificação
  if (
    demandStatus === "PAGAMENTO_REALIZADO" ||
    demandStatus === "PEDIDO_FINALIZADO" ||
    demandStatus === "CANCELADO" ||
    order.pixPaidAt ||
    order.cardPaidAt ||
    order.milesSellerPaid
  ) {
    return null;
  }

  const totalMiles = Math.max(
    0,
    Math.round(
      Number(order.totalMilesRequired || linkedQuote?.totalMilesRequired || 0)
    )
  );
  const currentPayableBrl = round2(
    Number(order.finalAmountBrl ?? order.singTotalPrice ?? 0)
  );
  if (totalMiles <= 0 || currentPayableBrl <= 0) {
    return null;
  }

  const creditDeductionBrl = round2(
    Math.max(0, Number(linkedQuote?.creditDeductionBrl || 0))
  );
  const currentProposedGross = round2(currentPayableBrl + creditDeductionBrl);

  const isInternational =
    classifyAwardRouteZone(order.origin, order.destination) !== "BR_DOMESTIC";
  const hasReturnLeg = Boolean(order.returnDate);
  const paidSeatsCount = parsePaidSeatsFromSummary(
    order.passengersSummary,
    order.passengersCount,
    linkedQuote?.adults,
    linkedQuote?.childrenAges
  );
  const recordedCost = round2(
    Number(
      order.milesPurchaseAmountBrl ??
        order.milesCostTotal ??
        linkedQuote?.milesCostTotal ??
        0
    )
  );

  const meta = extractSnapshotTaxAndProgramMeta({
    snapshot: linkedQuote?.selectedOptionsSnapshot || null,
    totalMilesRequired: totalMiles,
    airline: order.airline,
    returnAirline: order.returnAirline,
    hasReturnLeg,
    isInternational,
    paidSeatsCount,
    recordedMilesCostBrl: recordedCost,
    pricingConfig,
  });

  const recalculatedMilesCostBrl = round2(
    meta.currentMilesOnlyBrl + meta.taxesAndExtraFeesBrl
  );
  const previousImpliedMilesOnly =
    recordedCost > 0
      ? Math.max(0, recordedCost - meta.taxesAndExtraFeesBrl)
      : 0;
  const previousImpliedMileRate =
    previousImpliedMilesOnly > 0
      ? round2((previousImpliedMilesOnly / totalMiles) * 1000)
      : 0;

  const milesCostIncreaseBrl =
    recordedCost > 0
      ? round2(recalculatedMilesCostBrl - recordedCost)
      : round2(recalculatedMilesCostBrl);

  const airlineRef = round2(
    Number(
      order.airlineDirectReferencePrice ||
        linkedQuote?.airlineDirectReferencePrice ||
        0
    )
  );
  const repriced = computeOfficialSingGrossSalePrice({
    milesCostWithTaxesBrl: recalculatedMilesCostBrl,
    airlineDirectReferenceBrl: airlineRef,
    paidSeatsCount,
    pricingConfig,
  });

  const minAdjustedGross =
    recordedCost > 0 && milesCostIncreaseBrl > 0
      ? round2(currentProposedGross + milesCostIncreaseBrl)
      : repriced.singGrossBrl;
  const recalculatedSingGrossBrl =
    airlineRef > recalculatedMilesCostBrl
      ? repriced.singGrossBrl
      : Math.max(repriced.singGrossBrl, minAdjustedGross);

  const recalculatedPayableBrl = computeAssistedQuotePayableAmount(
    recalculatedSingGrossBrl,
    creditDeductionBrl
  );

  const costIncreased =
    recordedCost <= 0 || milesCostIncreaseBrl >= 1.0;
  const proposalShortfallBrl = round2(
    Math.max(0, recalculatedPayableBrl - currentPayableBrl)
  );
  const isBelowNewCost = currentProposedGross < recalculatedMilesCostBrl - 0.5;
  const isOutdated =
    costIncreased && (proposalShortfallBrl >= 1.0 || isBelowNewCost);

  const severity: MileRateAuditSeverity = !isOutdated
    ? "OK"
    : isBelowNewCost
    ? "CRITICAL_BELOW_COST"
    : "OUTDATED_PROPOSAL";

  const hasEmittedPnr = Boolean(
    order.pnr && order.pnr.trim().toUpperCase() !== "AGUARDANDO"
  );

  const reasonSummary = !isOutdated
    ? `Compatível com milheiro atual (${meta.programLabel}: R$ ${meta.effectiveCurrentMileRate.toFixed(2)}/mil)`
    : isBelowNewCost
    ? `URGENTE: Custo atual das milhas (R$ ${recalculatedMilesCostBrl.toFixed(2)}) já supera o valor proposto (R$ ${currentProposedGross.toFixed(2)})!`
    : `Milheiro ${meta.programLabel} subiu para R$ ${meta.effectiveCurrentMileRate.toFixed(2)}/mil (+R$ ${milesCostIncreaseBrl.toFixed(2)} no custo) — valor da demanda está R$ ${proposalShortfallBrl.toFixed(2)} abaixo do recalculado.`;

  return {
    entityType: "CRM_DEMAND",
    id: order.id,
    currentStatus: demandStatus,
    returnToStatusOnUpdate: "SOLICITACAO_PENDENTE",
    customerName: order.customerName,
    customerPhone: order.customerPhone || "",
    origin: order.origin,
    destination: order.destination,
    originCity: order.originCity || order.origin,
    destinationCity: order.destinationCity || order.destination,
    departureDate: order.departureDate,
    returnDate: order.returnDate || null,
    airline: order.airline || meta.programLabel,
    flightCode: order.flightCode || "",
    programLabel: meta.programLabel,
    totalMilesRequired: totalMiles,
    appliedCurrentMileRate: meta.effectiveCurrentMileRate,
    previousImpliedMileRate,
    recordedMilesCostBrl: recordedCost,
    recalculatedMilesCostBrl,
    milesCostIncreaseBrl,
    estimatedTaxesAndFeesBrl: meta.taxesAndExtraFeesBrl,
    airlineDirectReferenceBrl: airlineRef,
    creditDeductionBrl,
    currentProposedGrossBrl: currentProposedGross,
    currentPayableBrl,
    recalculatedSingGrossBrl,
    recalculatedPayableBrl,
    proposalShortfallBrl,
    recalculatedSavingsBrl: Math.max(
      0,
      round2(airlineRef - recalculatedSingGrossBrl)
    ),
    recalculatedProfitBrl: round2(
      recalculatedSingGrossBrl - recalculatedMilesCostBrl
    ),
    hasEmittedPnr,
    isOutdated,
    severity,
    reasonSummary,
  };
}

export function evaluateAllOpenRecordsForMileRateDrift(params: {
  orders: PurchaseOrderItem[];
  quotes: AssistedQuoteItem[];
  pricingConfig: PricingRuleConfig;
}): MileRateAuditSummaryResponse {
  const quoteByConvertedOrderId = new Map<string, AssistedQuoteItem>();
  for (const q of params.quotes) {
    if (q.convertedOrderId) {
      quoteByConvertedOrderId.set(q.convertedOrderId, q);
    }
  }

  const demandsEvaluations: MileRateAuditEvaluation[] = [];
  for (const o of params.orders) {
    const ev = evaluateCrmDemandMileRateDrift(
      o,
      params.pricingConfig,
      quoteByConvertedOrderId.get(o.id) || null
    );
    if (ev) demandsEvaluations.push(ev);
  }

  const quotesEvaluations: MileRateAuditEvaluation[] = [];
  for (const q of params.quotes) {
    const ev = evaluateAssistedQuoteMileRateDrift(q, params.pricingConfig);
    if (ev) quotesEvaluations.push(ev);
  }

  const sortOutdatedFirst = (
    a: MileRateAuditEvaluation,
    b: MileRateAuditEvaluation
  ) => {
    const sevWeight = (s: MileRateAuditSeverity) =>
      s === "CRITICAL_BELOW_COST" ? 2 : s === "OUTDATED_PROPOSAL" ? 1 : 0;
    if (sevWeight(b.severity) !== sevWeight(a.severity)) {
      return sevWeight(b.severity) - sevWeight(a.severity);
    }
    return b.proposalShortfallBrl - a.proposalShortfallBrl;
  };

  demandsEvaluations.sort(sortOutdatedFirst);
  quotesEvaluations.sort(sortOutdatedFirst);

  const outdatedDemands = demandsEvaluations.filter((e) => e.isOutdated);
  const outdatedQuotes = quotesEvaluations.filter((e) => e.isOutdated);
  const criticalCount =
    outdatedDemands.filter((e) => e.severity === "CRITICAL_BELOW_COST").length +
    outdatedQuotes.filter((e) => e.severity === "CRITICAL_BELOW_COST").length;

  return {
    evaluatedAt: new Date().toISOString(),
    pricingUpdatedAt: params.pricingConfig.updatedAt || new Date().toISOString(),
    mileCostTable: params.pricingConfig.mileCostPerThousand,
    totalOpenEvaluated: demandsEvaluations.length + quotesEvaluations.length,
    totalOutdatedCount: outdatedDemands.length + outdatedQuotes.length,
    criticalBelowCostCount: criticalCount,
    outdatedDemandsCount: outdatedDemands.length,
    outdatedQuotesCount: outdatedQuotes.length,
    demandsEvaluations,
    quotesEvaluations,
  };
}

function formatDatePtBr(iso?: string | null): string {
  const s = String(iso || "").trim().slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s || "—";
}

function formatBrl(v: number): string {
  return Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/**
 * Monta mensagem cordial de reenvio da proposta atualizada para o cliente no WhatsApp,
 * sem expor milheiro ou custo interno da Sing Viagens.
 */
export function buildUpdatedProposalResendWhatsApp(input: {
  id: string;
  customerName: string;
  customerPhone?: string;
  origin: string;
  destination: string;
  originCity?: string;
  destinationCity?: string;
  departureDate: string;
  returnDate?: string | null;
  airline?: string;
  flightCode?: string;
  returnAirline?: string;
  returnFlightCode?: string;
  passengersSummary?: string;
  baggageSummary?: string;
  cabinClass?: string;
  previousPayableBrl: number;
  updatedGrossBrl: number;
  creditDeductionBrl?: number;
  creditDeductionReason?: string;
  updatedPayableBrl: number;
  airlineDirectReferenceBrl?: number;
  directActionUrl?: string;
}): {
  targetPhone: string;
  formattedMessage: string;
  whatsappDeepLink: string;
} {
  const targetPhone = formatWhatsAppE164(input.customerPhone);
  const firstName =
    String(input.customerName || "Cliente").trim().split(/\s+/)[0] || "Cliente";
  const routeFrom = input.originCity || input.origin;
  const routeTo = input.destinationCity || input.destination;
  const deduction = Math.max(0, Number(input.creditDeductionBrl || 0));
  const refBrl = Math.max(0, Number(input.airlineDirectReferenceBrl || 0));
  const savings =
    refBrl > input.updatedGrossBrl
      ? round2(refBrl - input.updatedGrossBrl)
      : 0;

  const lines: string[] = [
    `✈️ *ATUALIZAÇÃO DE TARIFA — SING VIAGENS*`,
    `Olá, *${firstName}*! Tudo bem?`,
    `Como as tarifas aéreas oscilam dinamicamente até o momento da emissão, houve uma atualização na cotação do seu voo. Segue o valor atualizado vigente agora:`,
    ``,
    `📌 *RESUMO DA VIAGEM (${input.id})*`,
    `• *Trecho:* ${routeFrom} → ${routeTo}`,
    `• *Ida:* ${formatDatePtBr(input.departureDate)}${
      input.airline || input.flightCode
        ? ` (${input.airline || ""}${input.flightCode ? ` • ${input.flightCode}` : ""})`
        : ""
    }`,
    ...(input.returnDate
      ? [
          `• *Volta:* ${formatDatePtBr(input.returnDate)}${
            input.returnAirline || input.returnFlightCode
              ? ` (${input.returnAirline || input.airline || ""}${
                  input.returnFlightCode ? ` • ${input.returnFlightCode}` : ""
                })`
              : ""
          }`,
        ]
      : []),
    ...(input.passengersSummary
      ? [`• *Passageiros:* ${input.passengersSummary}`]
      : []),
    `• *Franquia de Bagagem:* ${normalizeBaggageDisclosureText(
      input.baggageSummary,
      input.cabinClass
    )}`,
    ``,
    `💰 *CONDIÇÃO ATUALIZADA SING VIAGENS*`,
    ...(deduction > 0
      ? [
          `• *Valor Atualizado da Passagem (c/ taxas):* ${formatBrl(input.updatedGrossBrl)}`,
          `• *Crédito / Reembolso abatido:* -${formatBrl(deduction)}${
            input.creditDeductionReason ? ` (${input.creditDeductionReason})` : ""
          }`,
          `• *Diferença Atualizada a Pagar:* *${formatBrl(input.updatedPayableBrl)}*`,
        ]
      : [
          `• *Valor Total Atualizado (taxas inclusas):* *${formatBrl(
            input.updatedPayableBrl
          )}*`,
        ]),
    ...(savings > 0
      ? [
          `• *Valor médio na Cia Aérea:* ~${formatBrl(refBrl)} (*Economia de ${formatBrl(
            savings
          )}*)`,
        ]
      : []),
    ...(input.directActionUrl
      ? [``, `🔗 *Link Atualizado da Proposta:*`, input.directActionUrl]
      : []),
    ``,
    `Deseja que sigamos com a emissão nesta condição atualizada? Basta nos confirmar por aqui para travarmos os assentos imediatamente!`,
  ];

  const formattedMessage = lines.join("\n");
  const whatsappDeepLink = targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(formattedMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(formattedMessage)}`;

  return {
    targetPhone,
    formattedMessage,
    whatsappDeepLink,
  };
}
