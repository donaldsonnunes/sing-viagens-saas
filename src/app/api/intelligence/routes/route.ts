import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authSession";
import {
  listLearnedRoutes,
  resetRouteIntelligence,
} from "@/lib/routeIntelligence";

/**
 * GET /api/intelligence/routes (Admin)
 * Lista todos os trechos aprendidos (quais Cias aéreas operam/retornam por rota).
 */
export async function GET(request: Request) {
  const { errorResponse } = requireAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const routes = await listLearnedRoutes();
    return NextResponse.json({ routes });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao listar inteligência de rotas." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/intelligence/routes (Admin)
 * action: "RESET_ROUTE" -> limpa aprendizado do trecho para forçar re-sondagem de todas as Cias.
 */
export async function POST(request: Request) {
  const { errorResponse } = requireAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    if (body.action === "RESET_ROUTE" && body.origin && body.destination) {
      await resetRouteIntelligence(String(body.origin), String(body.destination));
      const routes = await listLearnedRoutes();
      return NextResponse.json({ success: true, routes });
    }
    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao atualizar inteligência de rotas." },
      { status: 500 }
    );
  }
}
