import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authSession";
import {
  crawlAndPopulateMonthlyCalendar,
  deleteMonthlyCalendarFromSupabase,
  getMonthlyCalendarFromSupabase,
  listIndexedMonthlyCalendarsFromSupabase,
} from "@/lib/monthlyCrawlerService";

/**
 * GET /api/apiviagens/monthly-sync?list=all (Admin)
 * ou GET /api/apiviagens/monthly-sync?origin=GRU&destination=REC&yearMonth=2026-11
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get("list") === "all") {
      const { errorResponse } = requireAdmin(request);
      if (errorResponse) return errorResponse;
      const indexedMonths = await listIndexedMonthlyCalendarsFromSupabase();
      return NextResponse.json({ indexedMonths });
    }

    const origin = searchParams.get("origin") || "GRU";
    const destination = searchParams.get("destination") || "REC";
    const yearMonth = searchParams.get("yearMonth") || "2026-11";
    const cabinClass = searchParams.get("cabinClass") || "ECONOMY";

    const days = await getMonthlyCalendarFromSupabase({
      origin,
      destination,
      yearMonth,
      cabinClass,
    });

    return NextResponse.json({
      origin: origin.toUpperCase(),
      destination: destination.toUpperCase(),
      yearMonth,
      daysCount: days.length,
      days,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao ler calendário mensal." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/apiviagens/monthly-sync
 * Pré-aquece os 30/31 dias do mês de uma rota no Supabase (`monthly_fare_calendar`).
 */
export async function POST(request: Request) {
  const { errorResponse } = requireAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const origin = body.origin || "GRU";
    const destination = body.destination || "REC";
    const yearMonth = body.yearMonth || "2026-11";
    const cabinClass = body.cabinClass || "ECONOMY";

    const result = await crawlAndPopulateMonthlyCalendar({
      origin,
      destination,
      yearMonth,
      cabinClass,
      useApiAnchors: Boolean(body.useApiAnchors),
      baseReferencePriceBRL: body.baseReferencePriceBRL
        ? Number(body.baseReferencePriceBRL)
        : undefined,
    });
    const indexedMonths = await listIndexedMonthlyCalendarsFromSupabase();

    return NextResponse.json({ ...result, indexedMonths });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao sincronizar calendário mensal." },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/apiviagens/monthly-sync
 * Remove um mês pré-aquecido específico do Supabase (`monthly_fare_calendar`) e da memória.
 */
export async function DELETE(request: Request) {
  const { errorResponse } = requireAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const origin = String(body.origin || "");
    const destination = String(body.destination || "");
    const yearMonth = String(body.yearMonth || "");
    const cabinClass = String(body.cabinClass || "ECONOMY");

    if (!origin || !destination || !yearMonth) {
      return NextResponse.json(
        { error: "Informe origin, destination e yearMonth para excluir." },
        { status: 400 }
      );
    }

    const del = await deleteMonthlyCalendarFromSupabase({
      origin,
      destination,
      yearMonth,
      cabinClass,
    });
    if (!del.ok) {
      return NextResponse.json(
        { error: del.error || "Falha ao excluir mês pré-aquecido." },
        { status: 500 }
      );
    }

    const indexedMonths = await listIndexedMonthlyCalendarsFromSupabase();
    return NextResponse.json({ success: true, indexedMonths });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao excluir calendário mensal." },
      { status: 500 }
    );
  }
}
