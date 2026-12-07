import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  deleteMilesSupplier,
  listMilesSuppliers,
  toggleMilesSupplierActive,
  upsertMilesSupplier,
} from "@/lib/milesSuppliers";

export async function GET(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
  ]);
  if (errorResponse || !session) return errorResponse!;

  const url = new URL(request.url);
  const onlyActive = url.searchParams.get("onlyActive") === "true";
  const suppliers = await listMilesSuppliers(onlyActive);
  return NextResponse.json({ ok: true, suppliers });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "UPSERT").toUpperCase();

    if (action === "UPSERT" || action === "CREATE" || action === "UPDATE") {
      const res = await upsertMilesSupplier({
        id: body?.id,
        name: String(body?.name || ""),
        email: body?.email,
        telegramUsername: body?.telegramUsername,
        whatsappPhone: body?.whatsappPhone,
        pixKey: body?.pixKey,
        pixKeyType: body?.pixKeyType,
        airlines: body?.airlines,
        notes: body?.notes,
        active: body?.active !== false,
        createdBy: session.email,
      });
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Não foi possível salvar o vendedor." },
          { status: 400 }
        );
      }
      const suppliers = await listMilesSuppliers();
      return NextResponse.json(
        { ok: true, supplier: res.supplier, suppliers },
        { status: body?.id ? 200 : 201 }
      );
    }

    if (action === "TOGGLE_ACTIVE") {
      const id = String(body?.id || "").trim();
      if (!id) {
        return NextResponse.json({ error: "ID obrigatório." }, { status: 400 });
      }
      const res = await toggleMilesSupplierActive(id, Boolean(body?.active));
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Erro ao atualizar vendedor." },
          { status: 500 }
        );
      }
      const suppliers = await listMilesSuppliers();
      return NextResponse.json({ ok: true, suppliers });
    }

    if (action === "DELETE") {
      const id = String(body?.id || "").trim();
      if (!id) {
        return NextResponse.json({ error: "ID obrigatório." }, { status: 400 });
      }
      const res = await deleteMilesSupplier(id);
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || "Erro ao excluir vendedor." },
          { status: 500 }
        );
      }
      const suppliers = await listMilesSuppliers();
      return NextResponse.json({ ok: true, suppliers });
    }

    return NextResponse.json(
      { error: "Ação inválida. Use UPSERT, TOGGLE_ACTIVE ou DELETE." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[Admin Suppliers API] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao processar fornecedores de milhas." },
      { status: 500 }
    );
  }
}
