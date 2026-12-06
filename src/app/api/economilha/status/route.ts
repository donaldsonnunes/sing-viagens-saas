import { NextResponse } from "next/server";
import { getEconomilhaStatusSummary } from "@/lib/economilhaService";

/**
 * GET /api/economilha/status
 * Retorna status de conexão (Live/Sandbox) e métricas do adaptador EconoMilha para o /admin.
 */
export async function GET() {
  try {
    return NextResponse.json(getEconomilhaStatusSummary());
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao consultar status da EconoMilha." },
      { status: 500 }
    );
  }
}
