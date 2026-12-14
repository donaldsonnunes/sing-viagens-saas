import crypto from "crypto";

/**
 * Integração com o Gateway de Pagamentos RecebeAqui (API v2 — https://api.recebeaqui.com/v2).
 *
 * Variáveis de ambiente (Vercel / .env.local):
 * - RECEBEAQUI_API_TOKEN: Token de API (o ambiente Sandbox vs Produção é definido automaticamente pelo token)
 * - RECEBEAQUI_BASE_URL: opcional (padrão: https://api.recebeaqui.com/v2)
 * - RECEBEAQUI_WEBHOOK_TOKEN: opcional (segredo para validar notificações POST no webhook)
 */

export function resolveRecebeAquiBaseUrl(overrideUrl?: string | null): string {
  return String(
    overrideUrl || process.env.RECEBEAQUI_BASE_URL || "https://api.recebeaqui.com/v2"
  )
    .trim()
    .replace(/\/+$/, "");
}

export function isRecebeAquiConfigured(tokenOverride?: string | null): boolean {
  return Boolean(String(tokenOverride ?? process.env.RECEBEAQUI_API_TOKEN ?? "").trim());
}

export function verifyRecebeAquiWebhookToken(
  receivedToken: string | null | undefined,
  expectedToken: string | null | undefined
): boolean {
  const exp = String(expectedToken || "").trim();
  if (!exp) return true; // Modo compatibilidade se o segredo ainda não foi definido
  const rec = String(receivedToken || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  if (!rec) return false;
  const a = Buffer.from(rec, "utf-8");
  const b = Buffer.from(exp, "utf-8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface CreateRecebeAquiCheckoutInput {
  orderId: string;
  amountBrl: number;
  description: string;
  billingType?: "PIX" | "CREDIT_CARD" | "BOLETO" | "UNDEFINED";
  installments?: number;
  customerName?: string;
  customerEmail?: string;
  customerCpf?: string;
  customerPhone?: string;
  callbackUrl?: string;
  webhookUrl?: string;
}

export interface RecebeAquiCheckoutResult {
  ok: boolean;
  provider: "RECEBEAQUI";
  paymentId: string;
  checkoutUrl: string;
  pixQrCode: string;
  pixQrCodeBase64: string;
  status: string;
  error?: string;
  raw?: unknown;
}

export async function createRecebeAquiCheckout(
  input: CreateRecebeAquiCheckoutInput
): Promise<RecebeAquiCheckoutResult> {
  const token = process.env.RECEBEAQUI_API_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      provider: "RECEBEAQUI",
      paymentId: "",
      checkoutUrl: "",
      pixQrCode: "",
      pixQrCodeBase64: "",
      status: "UNCONFIGURED",
      error: "RECEBEAQUI_API_TOKEN não configurado.",
    };
  }

  const baseUrl = resolveRecebeAquiBaseUrl();
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
  ).replace(/\/+$/, "");

  const roundedAmount = Math.round(Number(input.amountBrl || 0) * 100) / 100;
  // Contrato oficial RecebeAqui API v2:
  // Opções válidas: CREDITO, PIX, BOLETO, CREDITO_PIX, CREDITO_BOLETO, PIX_BOLETO, CREDITO_PIX_BOLETO
  const billingType =
    input.billingType === "PIX"
      ? "PIX"
      : input.billingType === "BOLETO"
      ? "BOLETO"
      : input.billingType === "UNDEFINED"
      ? "CREDITO_PIX"
      : "CREDITO";

  const maxInstallmentCount = Math.min(
    21,
    Math.max(1, Math.round(Number(input.installments || 12)))
  );

  const cleanDescription = String(
    input.description || `Sing Viagens - Pedido ${input.orderId}`
  )
    .replace(/[→•]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

  const cleanTaxId = String(input.customerCpf || "").replace(/\D/g, "");
  const callbackUrl = input.callbackUrl || `${siteUrl}/conta`;

  const payload: Record<string, any> = {
    value: roundedAmount,
    maxInstallmentCount,
    billingType,
    description: cleanDescription,
    externalReference: input.orderId,
    antifraud: true,
    successCallback: callbackUrl,
    errorCallback: callbackUrl,
  };

  if (input.customerName) {
    payload.customerName = String(input.customerName).trim().slice(0, 120);
  }
  if (input.customerEmail && input.customerEmail.includes("@")) {
    payload.customerEmail = String(input.customerEmail).trim().toLowerCase();
  }
  if (cleanTaxId.length === 11 || cleanTaxId.length === 14) {
    payload.taxId = cleanTaxId;
  }

  try {
    const res = await fetch(`${baseUrl}/api/checkout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    const text = await res.text().catch(() => "");
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { rawText: text };
    }

    if (!res.ok) {
      let fieldErrors = "";
      if (json?.errors && typeof json.errors === "object") {
        fieldErrors = Object.entries(json.errors)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
          .join(" | ");
      }
      const baseMsg =
        json?.message ||
        json?.title ||
        json?.error ||
        `RecebeAqui HTTP ${res.status}`;
      return {
        ok: false,
        provider: "RECEBEAQUI",
        paymentId: "",
        checkoutUrl: "",
        pixQrCode: "",
        pixQrCodeBase64: "",
        status: `HTTP_${res.status}`,
        error: fieldErrors ? `${baseMsg} — ${fieldErrors}` : baseMsg,
        raw: json,
      };
    }

    const data = json?.data || json?.Data || json || {};
    const paymentId = String(
      data.id || data.Id || data.checkoutId || data.checkout_id || `raq-${Date.now()}`
    );
    const checkoutUrl = String(
      data.url ||
        data.Url ||
        data.checkoutUrl ||
        data.checkout_url ||
        data.paymentLink ||
        data.link ||
        ""
    );
    const pixObj = data.pix || data.Pix || {};
    const pixQrCode = String(
      pixObj.qr_code ||
        pixObj.qrCode ||
        pixObj.copyPaste ||
        data.pixQrCode ||
        data.qrCode ||
        ""
    );
    const pixQrCodeBase64 = String(
      pixObj.qr_code_base64 ||
        pixObj.qrCodeBase64 ||
        data.pixQrCodeBase64 ||
        data.qrCodeBase64 ||
        ""
    );
    const status = String(data.status || data.Status || "PENDING").toUpperCase();

    return {
      ok: true,
      provider: "RECEBEAQUI",
      paymentId,
      checkoutUrl,
      pixQrCode,
      pixQrCodeBase64,
      status,
      raw: json,
    };
  } catch (err) {
    return {
      ok: false,
      provider: "RECEBEAQUI",
      paymentId: "",
      checkoutUrl: "",
      pixQrCode: "",
      pixQrCodeBase64: "",
      status: "NETWORK_ERROR",
      error: err instanceof Error ? err.message : "Erro de conexão com RecebeAqui",
    };
  }
}

export async function fetchRecebeAquiCheckoutStatus(
  checkoutId: string
): Promise<{ ok: boolean; status?: string; raw?: unknown }> {
  const token = process.env.RECEBEAQUI_API_TOKEN?.trim();
  if (!token || !checkoutId) return { ok: false };
  const baseUrl = resolveRecebeAquiBaseUrl();
  try {
    const res = await fetch(
      `${baseUrl}/api/checkout?id=${encodeURIComponent(checkoutId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        cache: "no-store",
      }
    );
    if (!res.ok) return { ok: false };
    const json = await res.json();
    const data = json?.data || json?.Data || json || {};
    return {
      ok: true,
      status: String(data.status || data.Status || "PENDING").toUpperCase(),
      raw: json,
    };
  } catch {
    return { ok: false };
  }
}

export interface ParsedRecebeAquiWebhook {
  event: string;
  paymentId: string;
  checkoutId: string;
  orderId: string;
  status: string;
  billingType: string;
  amountBrl: number;
  installments: number;
  isPaid: boolean;
}

const PAID_STATUS_SET = new Set([
  "APPROVED",
  "PAID",
  "CONFIRMED",
  "RECEIVED",
  "COMPLETED",
  "SETTLED",
  "PAYMENT.APPROVED",
  "PAYMENT.CONFIRMED",
]);

export function extractRecebeAquiWebhookEvent(payload: any): ParsedRecebeAquiWebhook {
  const root = payload && typeof payload === "object" ? payload : {};
  const data = root.data || root.Data || root.payment || root.Payment || root;

  const event = String(root.event || root.Event || root.type || "").trim();
  const status = String(
    data.status || data.Status || root.status || root.Status || ""
  )
    .trim()
    .toUpperCase();

  const paymentId = String(
    data.id || data.Id || data.paymentId || data.payment_id || ""
  ).trim();
  const checkoutId = String(
    data.checkout_id || data.checkoutId || data.CheckoutId || ""
  ).trim();
  const orderId = String(
    data.reference_id ||
      data.referenceId ||
      data.ReferenceId ||
      data.externalReference ||
      data.ExternalReference ||
      data.external_reference ||
      root.reference_id ||
      root.ExternalReference ||
      ""
  ).trim();

  const billingType = String(
    data.billing_type || data.billingType || data.BillingType || "PIX"
  )
    .trim()
    .toUpperCase();

  const amountBrl = Number(
    data.value ?? data.Value ?? data.amount ?? data.Amount ?? 0
  );
  const rawInstallments = Number(
    data.installments ??
      data.Installments ??
      data.installmentCount ??
      data.InstallmentCount ??
      data.installment_count ??
      1
  );
  const installments =
    Number.isFinite(rawInstallments) && rawInstallments >= 1
      ? Math.round(rawInstallments)
      : 1;

  const isPaid =
    PAID_STATUS_SET.has(status) ||
    PAID_STATUS_SET.has(event.toUpperCase());

  return {
    event,
    paymentId,
    checkoutId,
    orderId,
    status,
    billingType,
    amountBrl: Number.isFinite(amountBrl) ? amountBrl : 0,
    installments,
    isPaid,
  };
}
