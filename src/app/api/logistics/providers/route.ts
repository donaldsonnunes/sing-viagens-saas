import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  listGroundProviders,
  listGroundVehicleTypes,
  logLogisticsAudit,
  upsertGroundProvider,
  upsertGroundVehicleType,
} from "@/lib/logistics/logisticsDb";
import type {
  GroundModality,
  GroundProviderItem,
  GroundVehicleTypeItem,
} from "@/lib/logistics/types";

export async function GET(request: Request) {
  const { errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse) return errorResponse;

  const [providers, vehicles] = await Promise.all([
    listGroundProviders(),
    listGroundVehicleTypes(),
  ]);
  return NextResponse.json({ ok: true, providers, vehicles });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "UPSERT_PROVIDER").toUpperCase();

    if (action === "UPSERT_VEHICLE") {
      const name = String(body?.name || "").trim();
      const modality = String(body?.modality || "VAN_TRANSFER").toUpperCase() as GroundModality;
      if (!name) {
        return NextResponse.json({ error: "Nome do veículo é obrigatório." }, { status: 400 });
      }
      const veh: GroundVehicleTypeItem = {
        id: String(body?.id || `veh-${Date.now()}`),
        providerId: body?.providerId || null,
        modality,
        name,
        passengerCapacity: Math.max(1, Number(body?.passengerCapacity || 15)),
        checkedBagsCapacity: Math.max(0, Number(body?.checkedBagsCapacity || 15)),
        cargoVolumeM3: Math.max(0, Number(body?.cargoVolumeM3 || 3)),
        cargoWeightKg: Math.max(0, Number(body?.cargoWeightKg || 900)),
        avgFuelKmPerLiter: Math.max(1, Number(body?.avgFuelKmPerLiter || 8)),
        notes: String(body?.notes || "").trim(),
        active: body?.active !== false,
      };
      const res = await upsertGroundVehicleType(veh);
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 500 });
      await logLogisticsAudit({
        entityType: "ground_vehicle_types",
        entityId: veh.id,
        actorEmail: session.email,
        actorName: session.name,
        action: "UPSERT_VEHICLE",
        newValue: veh,
      });
      return NextResponse.json({ ok: true, vehicle: veh });
    }

    const name = String(body?.name || "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Nome do fornecedor terrestre é obrigatório." },
        { status: 400 }
      );
    }
    const nowIso = new Date().toISOString();
    const provider: GroundProviderItem = {
      id: String(body?.id || `gprov-${Date.now()}`),
      name,
      modalities:
        Array.isArray(body?.modalities) && body.modalities.length > 0
          ? body.modalities
          : ["VAN_TRANSFER"],
      regionsServed: Array.isArray(body?.regionsServed)
        ? body.regionsServed.map((r: unknown) => String(r).trim()).filter(Boolean)
        : String(body?.regionsServed || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
      contactName: String(body?.contactName || "").trim(),
      whatsapp: String(body?.whatsapp || "").trim(),
      email: String(body?.email || "").trim().toLowerCase(),
      defaultConditions: String(body?.defaultConditions || "").trim(),
      apiAdapterKey: body?.apiAdapterKey ? String(body.apiAdapterKey).trim() : null,
      active: body?.active !== false,
      createdByEmail: session.email,
      createdAt: body?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const res = await upsertGroundProvider(provider);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 500 });

    await logLogisticsAudit({
      entityType: "ground_providers",
      entityId: provider.id,
      actorEmail: session.email,
      actorName: session.name,
      action: "UPSERT_PROVIDER",
      newValue: provider,
    });

    return NextResponse.json({ ok: true, provider });
  } catch (err) {
    console.error("[Logistics Providers] Erro:", err);
    return NextResponse.json({ error: "Erro ao salvar fornecedor terrestre." }, { status: 500 });
  }
}
