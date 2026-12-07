import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  fetchFrequentPassengersFromSupabase,
  logExternalApiTestToSupabase,
  upsertFrequentPassengerToSupabase,
  type FrequentPassengerItem,
} from "@/lib/db";
import {
  formatCpfInput,
  isValidCpf,
  normalizeCpfDigits,
  validatePassportWithExpiry,
} from "@/lib/documentValidation";
import {
  isValidWhatsAppPhone,
  normalizeWhatsAppDigits,
  verifyPartnerApiRequest,
} from "@/lib/partnerApiAuth";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(
  request: Request,
  context: { params: Promise<{ email: string }> }
) {
  const { partner, errorResponse } = await verifyPartnerApiRequest(
    request,
    "passengers:write"
  );
  if (errorResponse || !partner) {
    return errorResponse!;
  }

  const { email: rawEmail } = await context.params;
  const accountEmail = decodeURIComponent(rawEmail || "").trim().toLowerCase();
  if (!EMAIL_REGEX.test(accountEmail)) {
    return NextResponse.json(
      {
        error: "INVALID_EMAIL",
        message: "Informe um e-mail de conta válido no parâmetro da rota.",
      },
      { status: 400 }
    );
  }

  const passengers = await fetchFrequentPassengersFromSupabase(accountEmail);
  return NextResponse.json({
    ok: true,
    accountEmail,
    count: passengers.length,
    passengers,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ email: string }> }
) {
  const startedAt = Date.now();
  const { partner, errorResponse } = await verifyPartnerApiRequest(
    request,
    "passengers:write"
  );
  if (errorResponse || !partner) {
    return errorResponse!;
  }

  try {
    const { email: rawEmail } = await context.params;
    const accountEmail = decodeURIComponent(rawEmail || "").trim().toLowerCase();
    if (!EMAIL_REGEX.test(accountEmail)) {
      return NextResponse.json(
        {
          error: "INVALID_EMAIL",
          message: "Informe um e-mail de conta válido no parâmetro da rota.",
        },
        { status: 400 }
      );
    }

    const body = await request.json();
    const externalSource =
      String(body?.externalSource || partner.keyName || "partner_api")
        .trim()
        .slice(0, 80);

    const items = Array.isArray(body?.passengers)
      ? body.passengers
      : body?.firstName
      ? [body]
      : [];

    if (items.length === 0) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "Envie um objeto de passageiro ou um array 'passengers' com pelo menos 1 passageiro.",
        },
        { status: 400 }
      );
    }

    if (items.length > 50) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: "Máximo de 50 passageiros por requisição.",
        },
        { status: 400 }
      );
    }

    const errors: Array<{ index: number; field: string; message: string }> = [];
    items.forEach((m: any, index: number) => {
      if (!String(m?.firstName || "").trim()) {
        errors.push({ index, field: "firstName", message: "firstName obrigatório." });
      }
      if (!String(m?.lastName || "").trim()) {
        errors.push({ index, field: "lastName", message: "lastName obrigatório." });
      }
      if (!DATE_REGEX.test(String(m?.birthDate || "").trim())) {
        errors.push({
          index,
          field: "birthDate",
          message: "birthDate obrigatório no formato YYYY-MM-DD.",
        });
      }
      if (!isValidCpf(String(m?.cpf || ""))) {
        errors.push({ index, field: "cpf", message: "CPF inválido ou ausente." });
      }
      if (!isValidWhatsAppPhone(String(m?.phone || ""))) {
        errors.push({
          index,
          field: "phone",
          message:
            "Celular/WhatsApp (phone) é obrigatório para envio dos dados da passagem aérea.",
        });
      }
      const pCheck = validatePassportWithExpiry(m?.passport, m?.passportExpiry);
      if (!pCheck.valid) {
        errors.push({
          index,
          field: "passportExpiry",
          message: pCheck.error || "Data de vencimento do passaporte inválida.",
        });
      }
    });

    if (errors.length > 0) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: "Existem campos obrigatórios ausentes ou inválidos.",
          details: errors,
        },
        { status: 400 }
      );
    }

    const existingPassengers = await fetchFrequentPassengersFromSupabase(accountEmail);
    const seenCpfInBatch = new Set<string>();
    const processed: Array<FrequentPassengerItem & { status: "CREATED" | "EXISTING" }> = [];
    let createdCount = 0;
    let existingCount = 0;
    const nowIso = new Date().toISOString();

    for (let i = 0; i < items.length; i++) {
      const m = items[i];
      const cpfFormatted = formatCpfInput(String(m.cpf || ""));
      const cpfDigits = normalizeCpfDigits(cpfFormatted);
      if (seenCpfInBatch.has(cpfDigits)) continue;
      seenCpfInBatch.add(cpfDigits);

      const existing = existingPassengers.find(
        (p) => normalizeCpfDigits(p.cpf) === cpfDigits
      );

      if (existing) {
        existingCount += 1;
        processed.push({ ...existing, status: "EXISTING" });
        continue;
      }

      const record: FrequentPassengerItem = {
        id: `pax-api-${Date.now()}-${i}-${crypto.randomBytes(2).toString("hex")}`,
        userEmail: accountEmail,
        firstName: String(m.firstName || "").trim(),
        lastName: String(m.lastName || "").trim(),
        birthDate: String(m.birthDate || "").trim(),
        cpf: cpfFormatted,
        email: String(m.email || "").trim().toLowerCase(),
        phone: normalizeWhatsAppDigits(String(m.phone || "")),
        passport: String(m.passport || "").trim().toUpperCase(),
        passportExpiry: m.passport ? String(m.passportExpiry || "").trim() : "",
        createdViaApi: true,
        externalSource,
        createdAt: nowIso,
      };

      const res = await upsertFrequentPassengerToSupabase(record);
      if (!res.ok) {
        return NextResponse.json(
          {
            error: "PERSISTENCE_ERROR",
            message: res.error || "Falha ao salvar passageiro frequente.",
          },
          { status: 500 }
        );
      }
      createdCount += 1;
      processed.push({ ...record, status: "CREATED" });
    }

    const httpStatus = createdCount > 0 ? 201 : 200;

    await logExternalApiTestToSupabase({
      providerName: "PARTNER_API_V1_PASSENGERS",
      endpoint: `/api/v1/users/${accountEmail}/passengers`,
      requestPayload: {
        partnerKeyPrefix: partner.keyPrefix,
        accountEmail,
        count: processed.length,
      },
      responsePayload: { createdCount, existingCount, createdViaApi: true },
      httpStatus,
      latencyMs: Date.now() - startedAt,
      notes: `Passageiros frequentes via API (${partner.keyName}): novos=${createdCount}, já existentes=${existingCount} (${accountEmail})`,
    });

    return NextResponse.json(
      {
        ok: true,
        createdViaApi: true,
        accountEmail,
        passengerUniqueKey: "adminEmail + cpf",
        createdCount,
        existingCount,
        passengers: processed,
      },
      { status: httpStatus }
    );
  } catch (err) {
    console.error("[API v1 /users/:email/passengers] Erro:", err);
    return NextResponse.json(
      {
        error: "INTERNAL_ERROR",
        message: "Erro ao salvar passageiros frequentes via API.",
      },
      { status: 500 }
    );
  }
}
