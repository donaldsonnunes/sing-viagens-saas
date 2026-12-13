import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  listHotelQuotes,
  listTravelConsolidators,
  logLogisticsAudit,
  upsertHotelQuote,
  upsertTravelConsolidator,
} from "@/lib/logistics/logisticsDb";
import {
  computeHotelQuoteCost,
  getPasshubAdapterStatus,
  type ConsolidatorVertical,
  type HotelQuoteItem,
  type TravelConsolidatorItem,
} from "@/lib/logistics/consolidatorAdapter";
import type { PriceClassification } from "@/lib/logistics/types";

export async function GET(request: Request) {
  const { errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const planId = searchParams.get("planId") || undefined;

  const [consolidators, hotelQuotes] = await Promise.all([
    listTravelConsolidators(),
    listHotelQuotes(planId),
  ]);

  return NextResponse.json({
    ok: true,
    consolidators,
    hotelQuotes,
    passhubStatus: getPasshubAdapterStatus(),
  });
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
    const action = String(body?.action || "UPSERT_HOTEL_QUOTE").toUpperCase();

    if (action === "UPSERT_CONSOLIDATOR") {
      const name = String(body?.name || "").trim();
      if (!name) {
        return NextResponse.json(
          { error: "Nome da consolidadora é obrigatório." },
          { status: 400 }
        );
      }
      const nowIso = new Date().toISOString();
      const item: TravelConsolidatorItem = {
        id: String(body?.id || `cons-${Date.now()}`),
        name,
        adapterKey: body?.adapterKey ? String(body.adapterKey).trim().toLowerCase() : null,
        verticals:
          Array.isArray(body?.verticals) && body.verticals.length > 0
            ? (body.verticals as ConsolidatorVertical[])
            : ["AIR", "HOTEL", "CAR_RENTAL"],
        portalUrl: String(body?.portalUrl || "").trim(),
        contactName: String(body?.contactName || "").trim(),
        whatsapp: String(body?.whatsapp || "").trim(),
        email: String(body?.email || "").trim().toLowerCase(),
        defaultCommissionPercent: Math.max(
          0,
          Math.min(30, Number(body?.defaultCommissionPercent || 0))
        ),
        notes: String(body?.notes || "").trim(),
        active: body?.active !== false,
        createdByEmail: session.email,
        createdAt: body?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      const res = await upsertTravelConsolidator(item);
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 500 });

      await logLogisticsAudit({
        entityType: "travel_consolidators",
        entityId: item.id,
        actorEmail: session.email,
        actorName: session.name,
        action: "UPSERT_CONSOLIDATOR",
        newValue: item,
      });

      return NextResponse.json({ ok: true, consolidator: item });
    }

    // UPSERT_HOTEL_QUOTE (PassHub ou Hotel Direto)
    const logisticsPlanId = String(body?.logisticsPlanId || "").trim();
    const hotelName = String(body?.hotelName || "").trim();
    if (!logisticsPlanId || !hotelName) {
      return NextResponse.json(
        { error: "Plano logístico e nome do hotel são obrigatórios." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const id = String(body?.id || `hqt-${Date.now()}`);
    const existingList = body?.id ? await listHotelQuotes(logisticsPlanId) : [];
    const previous = existingList.find((h) => h.id === id) || null;

    const draft: HotelQuoteItem = {
      id,
      logisticsPlanId,
      consolidatorId: body?.consolidatorId || null,
      consolidatorName: String(body?.consolidatorName || "PassHub").trim(),
      hotelName,
      hotelAddress: String(body?.hotelAddress || "").trim(),
      distanceToVenueKm: Math.max(0, Number(body?.distanceToVenueKm || 0)),
      roomsCount: Math.max(1, Math.round(Number(body?.roomsCount || 1))),
      roomType: String(body?.roomType || "Standard Duplo").trim(),
      nightsCount: Math.max(1, Math.round(Number(body?.nightsCount || 1))),
      nightlyRateBrl: Math.max(0, Number(body?.nightlyRateBrl || 0)),
      taxesFeesBrl: Math.max(0, Number(body?.taxesFeesBrl || 0)),
      breakfastIncluded: body?.breakfastIncluded !== false,
      freeCancellation: Boolean(body?.freeCancellation),
      totalCalculatedBrl: 0,
      priceStatus: String(body?.priceStatus || "QUOTED").toUpperCase() as PriceClassification,
      availabilityDeclared: body?.availabilityDeclared !== false,
      validUntil: body?.validUntil ? String(body.validUntil) : null,
      sourceType: body?.sourceType === "API_ADAPTER" ? "API_ADAPTER" : "MANUAL",
      conditionsNotes: String(body?.conditionsNotes || "").trim(),
      revisionNumber: previous ? previous.revisionNumber + 1 : 1,
      recordedByEmail: session.email,
      createdAt: previous?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const calc = computeHotelQuoteCost({
      quote: draft,
      passengersCount: Math.max(1, Number(body?.passengersCount || 1)),
    });
    draft.totalCalculatedBrl = calc.totalBrl;
    draft.priceStatus = calc.effectiveStatus;

    const saved = await upsertHotelQuote(draft);
    if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: 500 });

    await logLogisticsAudit({
      entityType: "hotel_quotes",
      entityId: draft.id,
      actorEmail: session.email,
      actorName: session.name,
      action: previous ? "REVISE_HOTEL_QUOTE" : "CREATE_HOTEL_QUOTE",
      previousValue: previous,
      newValue: draft,
    });

    return NextResponse.json({ ok: true, hotelQuote: draft, calculation: calc });
  } catch (err) {
    console.error("[Logistics Consolidators] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao processar consolidadora/cotação de hotel." },
      { status: 500 }
    );
  }
}
