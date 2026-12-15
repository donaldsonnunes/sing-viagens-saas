import { NextResponse } from "next/server";
import {
  fetchDatabaseFromSupabase,
  savePricingToSupabase,
  updateOrderStatusInSupabase,
  writeDb,
} from "@/lib/db";
import {
  getSessionFromRequest,
  requireAdminModule,
} from "@/lib/authSession";
import { hasAdminModule, resolveEffectiveAdminAccess } from "@/lib/adminRbac";

export async function GET(request: Request) {
  const db = await fetchDatabaseFromSupabase();
  const session = getSessionFromRequest(request);
  const access = resolveEffectiveAdminAccess(session);
  const canManage = hasAdminModule(session, "gerenciamento");
  const canOperate = hasAdminModule(session, "operacao");

  if (!access.isAdminStaff || (!canManage && !canOperate)) {
    return NextResponse.json({
      pricingConfig: db.pricingConfig,
      authorizedAdmin: false,
      adminProfile: access.adminProfile,
      adminModules: access.adminModules,
    });
  }

  return NextResponse.json({
    authorizedAdmin: true,
    adminProfile: access.adminProfile,
    adminModules: access.adminModules,
    pricingConfig: db.pricingConfig,
    searchHistory: db.searchHistory,
    orders: canManage ? db.orders : [],
    stats: {
      totalSearches: db.searchHistory.length,
      totalOrders: canManage ? db.orders.length : 0,
      totalUsers: canManage ? db.users.length : 0,
    },
  });
}

export async function PUT(request: Request) {
  const { errorResponse } = requireAdminModule(request, "gerenciamento");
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
        AZUL_PELO_MUNDO: Number(
          body.mileCostPerThousand?.AZUL_PELO_MUNDO ??
            db.pricingConfig.mileCostPerThousand.AZUL_PELO_MUNDO ??
            22.0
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
        OUTRAS: Number(
          body.mileCostPerThousand?.OUTRAS ??
            db.pricingConfig.mileCostPerThousand.OUTRAS ??
            80.0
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
      ...(Array.isArray(body.fixedAwardRules)
        ? { fixedAwardRules: body.fixedAwardRules }
        : db.pricingConfig.fixedAwardRules
        ? { fixedAwardRules: db.pricingConfig.fixedAwardRules }
        : {}),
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
  const { errorResponse } = requireAdminModule(request, "gerenciamento");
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
