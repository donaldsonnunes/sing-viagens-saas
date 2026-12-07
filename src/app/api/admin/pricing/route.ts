import { NextResponse } from "next/server";
import {
  fetchDatabaseFromSupabase,
  savePricingToSupabase,
  updateOrderStatusInSupabase,
  writeDb,
} from "@/lib/db";
import { getSessionFromRequest, requireAdmin } from "@/lib/authSession";

export async function GET(request: Request) {
  const db = await fetchDatabaseFromSupabase();
  const session = getSessionFromRequest(request);
  const isAdmin = session?.role === "ADMIN";

  if (!isAdmin) {
    return NextResponse.json({
      pricingConfig: db.pricingConfig,
      authorizedAdmin: false,
    });
  }

  return NextResponse.json({
    authorizedAdmin: true,
    pricingConfig: db.pricingConfig,
    searchHistory: db.searchHistory,
    orders: db.orders,
    stats: {
      totalSearches: db.searchHistory.length,
      totalOrders: db.orders.length,
      totalUsers: db.users.length,
    },
  });
}

export async function PUT(request: Request) {
  const { errorResponse } = requireAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const db = await fetchDatabaseFromSupabase();

    db.pricingConfig = {
      profitShareOnSavingsPercent: Number(
        body.profitShareOnSavingsPercent ?? db.pricingConfig.profitShareOnSavingsPercent
      ),
      mileCostPerThousand: {
        LATAM: Number(
          body.mileCostPerThousand?.LATAM ?? db.pricingConfig.mileCostPerThousand.LATAM
        ),
        GOL: Number(
          body.mileCostPerThousand?.GOL ?? db.pricingConfig.mileCostPerThousand.GOL
        ),
        AZUL: Number(
          body.mileCostPerThousand?.AZUL ?? db.pricingConfig.mileCostPerThousand.AZUL
        ),
        TAP: Number(
          body.mileCostPerThousand?.TAP ?? db.pricingConfig.mileCostPerThousand.TAP
        ),
        IBERIA: Number(
          body.mileCostPerThousand?.IBERIA ??
            db.pricingConfig.mileCostPerThousand.IBERIA ??
            51.0
        ),
        AMERICAN: Number(
          body.mileCostPerThousand?.AMERICAN ??
            db.pricingConfig.mileCostPerThousand.AMERICAN
        ),
        AIRFRANCE: Number(
          body.mileCostPerThousand?.AIRFRANCE ??
            db.pricingConfig.mileCostPerThousand.AIRFRANCE
        ),
      },
      fallbackMarkupPercent: Number(
        body.fallbackMarkupPercent ?? db.pricingConfig.fallbackMarkupPercent
      ),
      fixedEmissionFeePerPassenger: Number(
        body.fixedEmissionFeePerPassenger ?? db.pricingConfig.fixedEmissionFeePerPassenger
      ),
      childDiscountPercent: Number(
        body.childDiscountPercent ?? db.pricingConfig.childDiscountPercent
      ),
      infantDiscountPercent: Number(
        body.infantDiscountPercent ?? db.pricingConfig.infantDiscountPercent
      ),
      updatedAt: new Date().toISOString(),
    };

    await savePricingToSupabase(db.pricingConfig);
    writeDb(db);

    return NextResponse.json({
      success: true,
      pricingConfig: db.pricingConfig,
    });
  } catch (err) {
    console.error("Failed to update pricing config:", err);
    return NextResponse.json(
      { error: "Falha ao atualizar regras de precificação." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const { errorResponse } = requireAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const { orderId, status } = body;
    if (!orderId || (status !== "CONFIRMADO" && status !== "CANCELADO")) {
      return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
    }
    await updateOrderStatusInSupabase(orderId, status);
    const db = await fetchDatabaseFromSupabase();
    return NextResponse.json({
      success: true,
      orders: db.orders,
    });
  } catch (err) {
    console.error("Failed to update order status:", err);
    return NextResponse.json(
      { error: "Falha ao atualizar status do pedido." },
      { status: 500 }
    );
  }
}
