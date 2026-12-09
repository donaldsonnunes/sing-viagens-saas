import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  listGroundQuotes,
  logLogisticsAudit,
  upsertGroundQuote,
} from "@/lib/logistics/logisticsDb";
import { computeGroundQuoteCost } from "@/lib/logistics/costEngine";
import type {
  GroundModality,
  GroundPricingModel,
  GroundQuoteItem,
  PriceClassification,
} from "@/lib/logistics/types";

export async function GET(request: Request) {
  const { errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const planId = searchParams.get("planId") || undefined;
  const quotes = await listGroundQuotes(planId);
  return NextResponse.json({ ok: true, quotes });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const providerName = String(body?.providerName || "").trim();
    const originLabel = String(body?.originLabel || "").trim();
    const destinationLabel = String(body?.destinationLabel || "").trim();
    if (!providerName || !originLabel || !destinationLabel) {
      return NextResponse.json(
        { error: "Fornecedor, origem e destino do trecho terrestre são obrigatórios." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const id = String(body?.id || `gqt-${Date.now()}`);
    const existingList = body?.id ? await listGroundQuotes(body?.logisticsPlanId || undefined) : [];
    const previous = existingList.find((x) => x.id === id) || null;

    const draft: GroundQuoteItem = {
      id,
      logisticsPlanId: body?.logisticsPlanId || null,
      providerId: body?.providerId || null,
      providerName,
      vehicleTypeId: body?.vehicleTypeId || null,
      vehicleName: String(body?.vehicleName || "").trim(),
      modality: String(body?.modality || "VAN_TRANSFER").toUpperCase() as GroundModality,
      originLabel,
      destinationLabel,
      originIata: String(body?.originIata || "").trim().toUpperCase().slice(0, 3),
      destinationIata: String(body?.destinationIata || "").trim().toUpperCase().slice(0, 3),
      distanceKm: Math.max(0, Number(body?.distanceKm || 0)),
      durationMinutes: Math.max(0, Number(body?.durationMinutes || 0)),
      pricingModel: String(body?.pricingModel || "FIXED_PACKAGE").toUpperCase() as GroundPricingModel,
      vehiclesQuantity: Math.max(1, Number(body?.vehiclesQuantity || 1)),
      daysCount: Math.max(1, Number(body?.daysCount || 1)),
      unitPriceBrl: Math.max(0, Number(body?.unitPriceBrl || 0)),
      basePriceBrl: Math.max(0, Number(body?.basePriceBrl || 0)),
      fuelCostBrl: Math.max(0, Number(body?.fuelCostBrl || 0)),
      tollCostBrl: Math.max(0, Number(body?.tollCostBrl || 0)),
      parkingCostBrl: Math.max(0, Number(body?.parkingCostBrl || 0)),
      taxesFeesBrl: Math.max(0, Number(body?.taxesFeesBrl || 0)),
      depositAmountBrl: Math.max(0, Number(body?.depositAmountBrl || 0)),
      currency: "BRL",
      includesFuel: Boolean(body?.includesFuel),
      includesTolls: Boolean(body?.includesTolls),
      includesParking: Boolean(body?.includesParking),
      includesDriver: body?.includesDriver !== false,
      includesRoundTrip: Boolean(body?.includesRoundTrip),
      totalCalculatedBrl: 0,
      priceStatus: String(body?.priceStatus || "QUOTED").toUpperCase() as PriceClassification,
      availabilityDeclared: body?.availabilityDeclared !== false,
      validUntil: body?.validUntil ? String(body.validUntil) : null,
      sourceType: (body?.sourceType || "MANUAL") as GroundQuoteItem["sourceType"],
      sourceChannel: String(body?.sourceChannel || "WHATSAPP").trim(),
      conditionsNotes: String(body?.conditionsNotes || "").trim(),
      revisionNumber: previous ? previous.revisionNumber + 1 : 1,
      recordedByEmail: session.email,
      createdAt: previous?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const previewCost = computeGroundQuoteCost({
      quote: draft,
      passengersCount: Math.max(1, Number(body?.previewPassengersCount || 1)),
      vehiclesNeeded: draft.vehiclesQuantity,
      tripType: draft.includesRoundTrip ? "ROUND_TRIP" : "ONE_WAY",
      distanceKmOneWay: draft.distanceKm,
      daysCount: draft.daysCount,
    });
    draft.totalCalculatedBrl = previewCost.totalBrl;

    const saveRes = await upsertGroundQuote(draft);
    if (!saveRes.ok) {
      return NextResponse.json({ error: saveRes.error }, { status: 500 });
    }

    await logLogisticsAudit({
      entityType: "ground_quotes",
      entityId: draft.id,
      actorEmail: session.email,
      actorName: session.name,
      action: previous ? "REVISE_GROUND_QUOTE" : "CREATE_GROUND_QUOTE",
      previousValue: previous,
      newValue: draft,
    });

    return NextResponse.json({ ok: true, quote: draft });
  } catch (err) {
    console.error("[Logistics Quotes] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao salvar cotação terrestre." },
      { status: 500 }
    );
  }
}
