import { NextResponse } from "next/server";
import { getEconomilhaStatusSummary } from "@/lib/economilhaService";

/**
 * GET /api/economilha/status
 * Consulta gratuita de quota real (`GET /quota` na EconoMilha) + métricas do adaptador para o /admin.
 */
export async function GET() {
  try {
    const summary = await getEconomilhaStatusSummary();
    return NextResponse.json(summary);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao consultar status da EconoMilha." },
      { status: 500 }
    );
  }
}
