import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  fetchDatabaseFromSupabase,
  fetchFrequentPassengersFromSupabase,
  insertUserToSupabase,
  isSuperAdminEmail,
  logExternalApiTestToSupabase,
  upsertFrequentPassengerToSupabase,
  writeDb,
  type FrequentPassengerItem,
  type UserAccount,
} from "@/lib/db";
import {
  formatCpfInput,
  isValidCpf,
  normalizeCpfDigits,
  validatePassportWithExpiry,
} from "@/lib/documentValidation";
import { hashPassword } from "@/lib/authSession";
import {
  generateOnboardingToken,
  isValidWhatsAppPhone,
  normalizeWhatsAppDigits,
  verifyPartnerApiRequest,
} from "@/lib/partnerApiAuth";
import { sendApiOnboardingNotifications } from "@/lib/alertNotifier";

interface BatchMemberInput {
  firstName?: string;
  lastName?: string;
  birthDate?: string;
  cpf?: string;
  phone?: string;
  email?: string;
  passport?: string;
  passportExpiry?: string;
  isGroupAdmin?: boolean;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function resolvePublicBaseUrl(request: Request): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  try {
    const url = new URL(request.url);
    return `${url.protocol}//${url.host}`;
  } catch {
    return "https://www.singviagens.com.br";
  }
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const { partner, errorResponse } = await verifyPartnerApiRequest(
    request,
    "users:write"
  );
  if (errorResponse || !partner) {
    return errorResponse!;
  }

  try {
    const body = await request.json();
    const externalSource =
      String(body?.externalSource || partner.keyName || "partner_api")
        .trim()
        .slice(0, 80);
    const sendOnboardingEmail = body?.sendOnboardingEmail !== false;
    const rawMembers: BatchMemberInput[] = Array.isArray(body?.members)
      ? body.members
      : [];

    if (rawMembers.length === 0) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "O campo 'members' deve conter pelo menos 1 integrante com um administrador designado (isGroupAdmin: true).",
        },
        { status: 400 }
      );
    }

    if (rawMembers.length > 50) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message: "O lote aceita no máximo 50 integrantes por requisição.",
        },
        { status: 400 }
      );
    }

    const adminCandidates = rawMembers.filter((m) => Boolean(m?.isGroupAdmin));
    if (adminCandidates.length !== 1) {
      return NextResponse.json(
        {
          error: "INVALID_GROUP_ADMIN",
          message:
            adminCandidates.length === 0
              ? "É obrigatório marcar exatamente 1 integrante com 'isGroupAdmin: true' para ser o administrador titular do grupo."
              : "Apenas 1 integrante pode ser marcado com 'isGroupAdmin: true' por lote.",
        },
        { status: 400 }
      );
    }

    const validationErrors: Array<{ index: number; field: string; message: string }> = [];

    rawMembers.forEach((member, index) => {
      const firstName = String(member?.firstName || "").trim();
      const lastName = String(member?.lastName || "").trim();
      const birthDate = String(member?.birthDate || "").trim();
      const cpf = String(member?.cpf || "").trim();
      const phone = String(member?.phone || "").trim();
      const email = String(member?.email || "").trim().toLowerCase();
      const passport = String(member?.passport || "").trim();
      const passportExpiry = String(member?.passportExpiry || "").trim();

      if (!firstName) {
        validationErrors.push({
          index,
          field: "firstName",
          message: "Nome (firstName) é obrigatório.",
        });
      }
      if (!lastName) {
        validationErrors.push({
          index,
          field: "lastName",
          message: "Sobrenome (lastName) é obrigatório.",
        });
      }
      if (!DATE_REGEX.test(birthDate)) {
        validationErrors.push({
          index,
          field: "birthDate",
          message: "Data de nascimento (birthDate) obrigatória no formato YYYY-MM-DD.",
        });
      }
      if (!isValidCpf(cpf)) {
        validationErrors.push({
          index,
          field: "cpf",
          message: "CPF inválido ou ausente.",
        });
      }
      if (!isValidWhatsAppPhone(phone)) {
        validationErrors.push({
          index,
          field: "phone",
          message:
            "Celular/WhatsApp (phone) é obrigatório para TODOS os integrantes (10 a 15 dígitos com DDD) para envio dos dados da passagem aérea.",
        });
      }
      if (member?.isGroupAdmin && !EMAIL_REGEX.test(email)) {
        validationErrors.push({
          index,
          field: "email",
          message:
            "O integrante administrador (isGroupAdmin: true) precisa ter um e-mail válido para receber o link de ativação da conta.",
        });
      } else if (email && !EMAIL_REGEX.test(email)) {
        validationErrors.push({
          index,
          field: "email",
          message: "Formato de e-mail inválido.",
        });
      }
      const passportCheck = validatePassportWithExpiry(passport, passportExpiry);
      if (!passportCheck.valid) {
        validationErrors.push({
          index,
          field: "passportExpiry",
          message: passportCheck.error || "Validade do passaporte inválida.",
        });
      }
    });

    if (validationErrors.length > 0) {
      return NextResponse.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "Alguns integrantes possuem dados obrigatórios ausentes ou inválidos.",
          details: validationErrors,
        },
        { status: 400 }
      );
    }

    const adminInput = adminCandidates[0];
    const adminEmail = String(adminInput.email || "").trim().toLowerCase();
    const adminFirstName = String(adminInput.firstName || "").trim();
    const adminLastName = String(adminInput.lastName || "").trim();
    const adminFullName = `${adminFirstName} ${adminLastName}`.trim();
    const adminPhoneNormalized = normalizeWhatsAppDigits(String(adminInput.phone || ""));
    const adminCpfFormatted = formatCpfInput(String(adminInput.cpf || ""));

    const db = await fetchDatabaseFromSupabase();
    const adminCpfDigits = normalizeCpfDigits(adminCpfFormatted);
    // Chave única da conta do administrador: email (normalizado) + proteção de unicidade de CPF
    const existingUser = db.users.find(
      (u) => u.email.trim().toLowerCase() === adminEmail
    );

    if (!existingUser && adminCpfDigits) {
      const existingByCpf = db.users.find(
        (u) => u.cpf && normalizeCpfDigits(u.cpf) === adminCpfDigits
      );
      if (existingByCpf) {
        return NextResponse.json(
          {
            error: "ADMIN_CPF_ALREADY_REGISTERED",
            message:
              "O CPF informado para o administrador já está vinculado a outra conta de usuário na Sing Viagens. Utilize o e-mail já cadastrado para este CPF.",
            existingAdminEmail: existingByCpf.email,
          },
          { status: 409 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    let adminUserRecord: UserAccount;
    let adminStatus: "CREATED" | "EXISTING";
    let onboardingInfo: {
      sent: boolean;
      skippedReason?: string;
      onboardingUrl?: string;
      expiresAt?: string;
      methodsAllowed?: string[];
      emailSent?: boolean;
      whatsappSent?: boolean;
      whatsappDeepLink?: string;
    };

    if (existingUser) {
      // Regra: administrador já existente NÃO é recriado nem sobrescrito
      adminUserRecord = existingUser;
      adminStatus = "EXISTING";
      onboardingInfo = {
        sent: false,
        skippedReason:
          "ADMIN_ALREADY_EXISTS — Conta do administrador preservada sem recriação.",
      };
    } else {
      const { token: onboardingToken, expiresAtIso: onboardingExpiresAt } =
        generateOnboardingToken();

      // IMPORTANTE: O usuário administrador do grupo recebe role "CUSTOMER" (titular do grupo),
      // nunca acesso privilegiado "ADMIN" ao painel financeiro interno da Sing Viagens.
      const resolvedRole: "CUSTOMER" | "ADMIN" = isSuperAdminEmail(adminEmail)
        ? "ADMIN"
        : "CUSTOMER";

      adminUserRecord = {
        id: `usr-api-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
        name: adminFullName,
        firstName: adminFirstName,
        lastName: adminLastName,
        birthDate: String(adminInput.birthDate || "").trim(),
        cpf: adminCpfFormatted,
        passport: String(adminInput.passport || "").trim().toUpperCase(),
        passportExpiry: adminInput.passport
          ? String(adminInput.passportExpiry || "").trim()
          : "",
        email: adminEmail,
        passwordHash: hashPassword(crypto.randomBytes(24).toString("hex")),
        phone: adminPhoneNormalized,
        role: resolvedRole,
        authProvider: "EMAIL",
        avatarUrl: undefined,
        emailVerified: false,
        verificationCode: "",
        verifiedAt: undefined,
        createdViaApi: true,
        externalSource,
        apiOnboardingToken: onboardingToken,
        apiOnboardingExpiresAt: onboardingExpiresAt,
        createdAt: nowIso,
      };

      db.users.push(adminUserRecord);
      await insertUserToSupabase(adminUserRecord);
      writeDb(db);
      adminStatus = "CREATED";

      const baseUrl = resolvePublicBaseUrl(request);
      const onboardingUrl = `${baseUrl}/conta?onboarding_token=${encodeURIComponent(
        onboardingToken
      )}`;

      const notifications = sendOnboardingEmail
        ? await sendApiOnboardingNotifications({
            adminName: adminFullName,
            adminEmail,
            adminPhone: adminPhoneNormalized,
            membersCount: rawMembers.length,
            onboardingUrl,
            externalSource,
          })
        : {
            emailed: false,
            whatsappSent: false,
            whatsappDeepLink: `https://wa.me/${adminPhoneNormalized}?text=${encodeURIComponent(
              `Olá, ${adminFullName}! Ative sua conta Sing Viagens: ${onboardingUrl}`
            )}`,
          };

      onboardingInfo = {
        sent: sendOnboardingEmail,
        onboardingUrl,
        expiresAt: onboardingExpiresAt,
        methodsAllowed: ["PASSWORD", "GOOGLE", "APPLE"],
        emailSent: notifications.emailed,
        whatsappSent: notifications.whatsappSent,
        whatsappDeepLink: notifications.whatsappDeepLink,
      };
    }

    // Chave única de cada passageiro na carteira do administrador: (userEmail, cpf)
    // Verifica todos os integrantes enviados e cria SOMENTE os CPFs que ainda não existem
    const existingPassengers = await fetchFrequentPassengersFromSupabase(adminEmail);
    const seenCpfInBatch = new Set<string>();
    const processedPassengers: Array<{
      id: string;
      fullName: string;
      cpf: string;
      phone: string;
      isGroupAdmin: boolean;
      status: "CREATED" | "EXISTING";
      createdViaApi: boolean;
    }> = [];

    let createdPassengersCount = 0;
    let existingPassengersCount = 0;

    for (let i = 0; i < rawMembers.length; i++) {
      const m = rawMembers[i];
      const cpfFormatted = formatCpfInput(String(m.cpf || ""));
      const cpfDigits = normalizeCpfDigits(cpfFormatted);

      if (seenCpfInBatch.has(cpfDigits)) {
        continue;
      }
      seenCpfInBatch.add(cpfDigits);

      const existingPax = existingPassengers.find(
        (p) => normalizeCpfDigits(p.cpf) === cpfDigits
      );

      if (existingPax) {
        // Passageiro já existe na carteira do administrador — não recria
        existingPassengersCount += 1;
        processedPassengers.push({
          id: existingPax.id,
          fullName: `${existingPax.firstName} ${existingPax.lastName}`.trim(),
          cpf: existingPax.cpf,
          phone: existingPax.phone || "",
          isGroupAdmin: Boolean(m.isGroupAdmin),
          status: "EXISTING",
          createdViaApi: Boolean(existingPax.createdViaApi),
        });
        continue;
      }

      const paxRecord: FrequentPassengerItem = {
        id: `pax-api-${Date.now()}-${i}-${crypto.randomBytes(2).toString("hex")}`,
        userEmail: adminEmail,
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

      const upsertRes = await upsertFrequentPassengerToSupabase(paxRecord);
      if (!upsertRes.ok) {
        return NextResponse.json(
          {
            error: "PERSISTENCE_ERROR",
            message:
              upsertRes.error ||
              "Falha ao persistir passageiro frequente no banco de dados.",
          },
          { status: 500 }
        );
      }

      createdPassengersCount += 1;
      processedPassengers.push({
        id: paxRecord.id,
        fullName: `${paxRecord.firstName} ${paxRecord.lastName}`.trim(),
        cpf: paxRecord.cpf,
        phone: paxRecord.phone || "",
        isGroupAdmin: Boolean(m.isGroupAdmin),
        status: "CREATED",
        createdViaApi: true,
      });
    }

    const httpStatus =
      adminStatus === "CREATED" || createdPassengersCount > 0 ? 201 : 200;

    await logExternalApiTestToSupabase({
      providerName: "PARTNER_API_V1_USERS_BATCH",
      endpoint: "/api/v1/users/batch",
      requestPayload: {
        partnerKeyPrefix: partner.keyPrefix,
        externalSource,
        membersCount: rawMembers.length,
        adminEmail,
      },
      responsePayload: {
        userId: adminUserRecord.id,
        adminStatus,
        createdPassengersCount,
        existingPassengersCount,
        onboardingSent: onboardingInfo.sent,
      },
      httpStatus,
      latencyMs: Date.now() - startedAt,
      notes: `Lote via API (${partner.keyName}): admin=${adminStatus}, passageiros novos=${createdPassengersCount}, já existentes=${existingPassengersCount} (${adminEmail})`,
    });

    return NextResponse.json(
      {
        ok: true,
        keysUsed: {
          adminUniqueKey: "email",
          passengerUniqueKey: "adminEmail + cpf",
        },
        externalSource,
        adminStatus,
        isExistingAccount: adminStatus === "EXISTING",
        adminUser: {
          id: adminUserRecord.id,
          name: adminUserRecord.name,
          email: adminUserRecord.email,
          cpf: adminUserRecord.cpf,
          phone: adminUserRecord.phone,
          role: adminUserRecord.role,
          createdViaApi: Boolean(adminUserRecord.createdViaApi),
        },
        onboarding: onboardingInfo,
        passengersSummary: {
          totalProcessed: processedPassengers.length,
          createdCount: createdPassengersCount,
          existingCount: existingPassengersCount,
        },
        passengers: processedPassengers,
      },
      { status: httpStatus }
    );
  } catch (err) {
    console.error("[API v1 /users/batch] Erro:", err);
    return NextResponse.json(
      {
        error: "INTERNAL_ERROR",
        message: "Erro ao processar o cadastro em lote via API.",
      },
      { status: 500 }
    );
  }
}
