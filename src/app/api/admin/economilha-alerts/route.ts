import { NextResponse } from "next/server";
import { requireAdminModule } from "@/lib/authSession";
import {
  createEconomilhaAlert,
  deleteEconomilhaAlert,
  getEconomilhaAlertDetail,
  listEconomilhaAlerts,
  toggleEconomilhaAlert,
} from "@/lib/economilhaAlertsService";

export async function GET(request: Request) {
  const { errorResponse } = requireAdminModule(request, "operacao");
  if (errorResponse) return errorResponse;

  const data = await listEconomilhaAlerts();
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const { errorResponse } = requireAdminModule(request, "operacao");
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const action = String(body.action || "").toUpperCase();

    if (action === "CREATE") {
      const res = await createEconomilhaAlert({
        name: body.name,
        origin: String(body.origin || ""),
        destination: String(body.destination || ""),
        departureDates: Array.isArray(body.departureDates)
          ? body.departureDates
          : String(body.departureDates || "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
        returnDates: Array.isArray(body.returnDates)
          ? body.returnDates
          : String(body.returnDates || "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
        maxPrice: Number(body.maxPrice || 0),
        priceType: body.priceType === "CASH" ? "CASH" : "MILES",
        cabin: body.cabin === "BUSINESS" ? "BUSINESS" : "ECONOMY",
        passengers: Number(body.passengers || 1),
        programs: Array.isArray(body.programs) ? body.programs : undefined,
        maxStops:
          body.maxStops === "" || body.maxStops === null || body.maxStops === undefined
            ? null
            : Number(body.maxStops),
      });

      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Não foi possível criar o alerta.", details: res.data },
          { status: 400 }
        );
      }

      const refreshed = await listEconomilhaAlerts();
      return NextResponse.json({
        success: true,
        created: res.data,
        ...refreshed,
      });
    }

    if (action === "TOGGLE") {
      const alertId = String(body.alertId || "");
      const active = Boolean(body.active);
      if (!alertId) {
        return NextResponse.json({ error: "alertId obrigatório." }, { status: 400 });
      }
      const res = await toggleEconomilhaAlert(alertId, active);
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Não foi possível atualizar o alerta." },
          { status: 400 }
        );
      }
      const refreshed = await listEconomilhaAlerts();
      return NextResponse.json({ success: true, ...refreshed });
    }

    if (action === "DELETE") {
      const alertId = String(body.alertId || "");
      if (!alertId) {
        return NextResponse.json({ error: "alertId obrigatório." }, { status: 400 });
      }
      const res = await deleteEconomilhaAlert(alertId);
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Não foi possível excluir o alerta." },
          { status: 400 }
        );
      }
      const refreshed = await listEconomilhaAlerts();
      return NextResponse.json({ success: true, ...refreshed });
    }

    if (action === "DETAIL") {
      const alertId = String(body.alertId || "");
      if (!alertId) {
        return NextResponse.json({ error: "alertId obrigatório." }, { status: 400 });
      }
      const res = await getEconomilhaAlertDetail(alertId);
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Não foi possível carregar detalhes do alerta." },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: true, alert: res.data });
    }

    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao processar alerta." },
      { status: 500 }
    );
  }
}
