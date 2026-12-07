import crypto from "crypto";

/**
 * Integração oficial com a API v3 do Asaas (PIX Dinâmico com QR Code Base64 + Webhook automático).
 *
 * Variáveis de ambiente:
 * - ASAAS_API_KEY: chave da conta Asaas (produção `$aact_prod_...` ou sandbox `$aact_hmlg_...`)
 * - ASAAS_ENV: opcional ("sandbox" ou "production"; se omitido, detecta automaticamente pelo prefixo da chave)
 * - ASAAS_WEBHOOK_TOKEN: segredo configurado no Webhook do Asaas (validado no header `asaas-access-token`)
 */

export function resolveAsaasBaseUrl(
  apiKey?: string | null,
  explicitEnv?: string | null
): string {
  const env = String(explicitEnv || process.env.ASAAS_ENV || "")
    .trim()
    .toLowerCase();
  if (env === "sandbox" || env === "hmlg" || env === "homolog") {
    return "https://api-sandbox.asaas.com/v3";
  }
  if (env === "production" || env === "prod") {
    return "https://api.asaas.com/v3";
  }
  const key = String(apiKey ?? process.env.ASAAS_API_KEY ?? "").trim();
  if (key.includes("_hmlg_") || key.toLowerCase().includes("sandbox")) {
    return "https://api-sandbox.asaas.com/v3";
  }
  return "https://api.asaas.com/v3";
}

export function isAsaasConfigured(): boolean {
  return Boolean(process.env.ASAAS_API_KEY?.trim());
}

export function verifyAsaasWebhookToken(
  receivedToken: string | null | undefined,
  expectedToken: string | null | undefined
): boolean {
  const exp = String(expectedToken || "").trim();
  if (!exp) return true; // Modo compatibilidade se o segredo ainda não foi definido
  const rec = String(receivedToken || "").trim();
  if (!rec) return false;
  const a = Buffer.from(rec, "utf-8");
  const b = Buffer.from(exp, "utf-8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function getTodayIsoBrasilia(): string {
  // Fuso UTC-3 (Brasília) para garantir que dueDate nunca fique no dia anterior/seguinte indevidamente
  const nowBr = new Date(Date.now() - 3 * 60 * 60 * 1000);
  return nowBr.toISOString().slice(0, 10);
}

async function findOrCreateAsaasCustomer(
  baseUrl: string,
  apiKey: string,
  input: {
    name: string;
    email?: string;
    cpfCnpj?: string;
    mobilePhone?: string;
  }
): Promise<string> {
  const cleanCpf = String(input.cpfCnpj || "").replace(/\D/g, "");
  const cleanPhone = String(input.mobilePhone || "").replace(/\D/g, "");
  const cleanEmail = String(input.email || "").trim().toLowerCase();

  const headers = {
    accept: "application/json",
    "content-type": "application/json",
    access_token: apiKey,
  };

  // 1. Tenta localizar cliente existente por CPF/CNPJ ou e-mail para evitar duplicatas
  const searchQuery =
    cleanCpf.length === 11 || cleanCpf.length === 14
      ? `cpfCnpj=${encodeURIComponent(cleanCpf)}`
      : cleanEmail
      ? `email=${encodeURIComponent(cleanEmail)}`
      : "";

  if (searchQuery) {
    try {
      const findRes = await fetch(`${baseUrl}/customers?${searchQuery}&limit=1`, {
        headers,
        cache: "no-store",
      });
      if (findRes.ok) {
        const findData = await findRes.json();
        if (Array.isArray(findData?.data) && findData.data[0]?.id) {
          return String(findData.data[0].id);
        }
      }
    } catch {
      // Prossegue para criação
    }
  }

  // 2. Cria novo cliente no Asaas (notificationDisabled=true para não duplicar avisos da Sing)
  const createPayload: Record<string, unknown> = {
    name: String(input.name || "Cliente Sing Viagens").trim().slice(0, 80),
    notificationDisabled: true,
  };
  if (cleanCpf.length === 11 || cleanCpf.length === 14) {
    createPayload.cpfCnpj = cleanCpf;
  }
  if (cleanEmail) {
    createPayload.email = cleanEmail;
  }
  if (cleanPhone.length >= 10) {
    // Asaas espera DDD + número (sem 55)
    createPayload.mobilePhone =
      cleanPhone.startsWith("55") && cleanPhone.length >= 12
        ? cleanPhone.slice(2)
        : cleanPhone;
  }

  const createRes = await fetch(`${baseUrl}/customers`, {
    method: "POST",
    headers,
    body: JSON.stringify(createPayload),
  });
  const createData = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !createData?.id) {
    const firstErr =
      createData?.errors?.[0]?.description ||
      createData?.message ||
      `HTTP ${createRes.status}`;
    throw new Error(`Asaas (cadastro cliente): ${firstErr}`);
  }
  return String(createData.id);
}

export interface AsaasPixChargeResult {
  provider: "ASAAS";
  mode: "PRODUCTION" | "SANDBOX";
  paymentId: string;
  invoiceUrl?: string;
  pixCopyPaste: string;
  pixQrCodeBase64: string | null;
  expiresAt: string;
}

export async function createAsaasPixCharge(input: {
  orderId: string;
  amountBrl: number;
  description: string;
  customerName: string;
  customerEmail?: string;
  customerCpf?: string;
  customerPhone?: string;
}): Promise<AsaasPixChargeResult> {
  const apiKey = process.env.ASAAS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Variável ASAAS_API_KEY não configurada no servidor.");
  }

  const baseUrl = resolveAsaasBaseUrl(apiKey);
  const mode = baseUrl.includes("sandbox") ? "SANDBOX" : "PRODUCTION";
  const headers = {
    accept: "application/json",
    "content-type": "application/json",
    access_token: apiKey,
  };

  const customerId = await findOrCreateAsaasCustomer(baseUrl, apiKey, {
    name: input.customerName,
    email: input.customerEmail,
    cpfCnpj: input.customerCpf,
    mobilePhone: input.customerPhone,
  });

  // 1. Cria cobrança PIX
  const payRes = await fetch(`${baseUrl}/payments`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      customer: customerId,
      billingType: "PIX",
      value: Number(input.amountBrl.toFixed(2)),
      dueDate: getTodayIsoBrasilia(),
      description: String(input.description || `Sing Viagens • ${input.orderId}`).slice(
        0,
        200
      ),
      externalReference: input.orderId,
    }),
  });

  const payData = await payRes.json().catch(() => ({}));
  if (!payRes.ok || !payData?.id) {
    const firstErr =
      payData?.errors?.[0]?.description ||
      payData?.message ||
      `HTTP ${payRes.status}`;
    throw new Error(`Asaas (criar cobrança PIX): ${firstErr}`);
  }

  const paymentId = String(payData.id);

  // 2. Obtém QR Code Base64 + PIX Copia e Cola dinâmico
  const qrRes = await fetch(
    `${baseUrl}/payments/${encodeURIComponent(paymentId)}/pixQrCode`,
    {
      headers,
      cache: "no-store",
    }
  );
  const qrData = await qrRes.json().catch(() => ({}));
  if (!qrRes.ok || !qrData?.payload) {
    const firstErr =
      qrData?.errors?.[0]?.description ||
      qrData?.message ||
      `HTTP ${qrRes.status}`;
    throw new Error(`Asaas (obter QR Code PIX): ${firstErr}`);
  }

  const expiresAt = qrData.expirationDate
    ? new Date(String(qrData.expirationDate).replace(" ", "T")).toISOString()
    : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  return {
    provider: "ASAAS",
    mode,
    paymentId,
    invoiceUrl: payData.invoiceUrl ? String(payData.invoiceUrl) : undefined,
    pixCopyPaste: String(qrData.payload),
    pixQrCodeBase64: qrData.encodedImage ? String(qrData.encodedImage) : null,
    expiresAt: Number.isNaN(new Date(expiresAt).getTime())
      ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      : expiresAt,
  };
}
