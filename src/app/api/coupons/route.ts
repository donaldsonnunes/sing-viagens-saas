import { NextResponse } from "next/server";
import {
  calculateCouponDiscount,
  CouponItem,
  fetchCouponsFromSupabase,
  toggleCouponActiveInSupabase,
  upsertCouponToSupabase,
} from "@/lib/db";
import { getSessionFromRequest, requireAdmin } from "@/lib/authSession";

/**
 * GET /api/coupons?code=SINGSHOW50&amount=1200 -> Valida cupom no Checkout
 * GET /api/coupons (Admin autenticado) -> Lista todos os cupons
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = (searchParams.get("code") || "").trim().toUpperCase();
    const amount = Number(searchParams.get("amount") || 0);

    const coupons = await fetchCouponsFromSupabase();

    if (code) {
      const found = coupons.find((c) => c.code.toUpperCase() === code);
      if (!found) {
        return NextResponse.json(
          { valid: false, error: "Cupom não encontrado." },
          { status: 404 }
        );
      }
      const calc = calculateCouponDiscount(found, amount);
      if (!calc.valid) {
        return NextResponse.json(
          { valid: false, error: calc.error },
          { status: 400 }
        );
      }
      return NextResponse.json({
        valid: true,
        coupon: {
          id: found.id,
          code: found.code,
          description: found.description,
          discountType: found.discountType,
          discountValue: found.discountValue,
        },
        discountAmount: calc.discountAmount,
        finalAmount: Math.max(0, amount - calc.discountAmount),
      });
    }

    const session = getSessionFromRequest(request);
    if (session?.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Acesso restrito a administradores." },
        { status: 403 }
      );
    }

    return NextResponse.json({ coupons });
  } catch (err) {
    console.error("Error in GET /api/coupons:", err);
    return NextResponse.json(
      { error: "Erro ao consultar cupons." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/coupons (Apenas Admin)
 * - action: "CREATE_COUPON" | "TOGGLE_COUPON"
 */
export async function POST(request: Request) {
  const { errorResponse } = requireAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();

    if (body.action === "TOGGLE_COUPON" && body.couponId) {
      await toggleCouponActiveInSupabase(String(body.couponId), Boolean(body.active));
      const coupons = await fetchCouponsFromSupabase();
      return NextResponse.json({ success: true, coupons });
    }

    const code = String(body.code || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");
    if (!code || code.length < 3) {
      return NextResponse.json(
        { error: "Informe um código de cupom válido (mínimo 3 caracteres)." },
        { status: 400 }
      );
    }

    const discountType = body.discountType === "PERCENT" ? "PERCENT" : "FIXED";
    const discountValue = Number(body.discountValue || 0);
    if (discountValue <= 0 || (discountType === "PERCENT" && discountValue > 30)) {
      return NextResponse.json(
        { error: "Valor de desconto inválido (máximo 30% para cupons percentuais)." },
        { status: 400 }
      );
    }

    const newCoupon: CouponItem = {
      id: `cpn-${Date.now()}`,
      code,
      description: String(body.description || `Cupom promocional ${code}`),
      discountType,
      discountValue,
      minOrderBrl: Math.max(0, Number(body.minOrderBrl || 0)),
      maxUses: Math.max(1, Number(body.maxUses || 100)),
      currentUses: 0,
      expiresAt: body.expiresAt ? String(body.expiresAt) : undefined,
      active: true,
      createdAt: new Date().toISOString(),
    };

    await upsertCouponToSupabase(newCoupon);
    const coupons = await fetchCouponsFromSupabase();
    return NextResponse.json({ success: true, coupon: newCoupon, coupons });
  } catch (err) {
    console.error("Error in POST /api/coupons:", err);
    return NextResponse.json(
      { error: "Erro ao salvar cupom." },
      { status: 500 }
    );
  }
}
