import { NextResponse } from "next/server";
import {
  calculateCouponDiscount,
  deleteFrequentPassengerFromSupabase,
  fetchCouponsFromSupabase,
  fetchDatabaseFromSupabase,
  fetchFrequentPassengersFromSupabase,
  FrequentPassengerItem,
  generateTrackingToken,
  incrementCouponUsageInSupabase,
  insertOrderToSupabase,
  insertUserToSupabase,
  isSuperAdminEmail,
  PassengerDetailItem,
  SUPABASE_KEY,
  SUPABASE_URL,
  updateOrderStatusInSupabase,
  upsertFrequentPassengerToSupabase,
  writeDb,
} from "@/lib/db";
import {
  isValidCpf,
  validatePassportWithExpiry,
} from "@/lib/documentValidation";
import { bookAirfareOnApiViagens } from "@/lib/apiViagensService";
import { createPaymentIntent } from "@/lib/paymentGateway";
import { sendCrmDemandCreatedEmail } from "@/lib/crmEmailNotifier";
import { sendClientRequestReceivedEmail } from "@/lib/clientEmailNotifier";
import {
  getAssistedQuoteById,
  updateAssistedQuoteInSupabase,
} from "@/lib/assistedQuotesDb";
import {
  buildCustomerOrderHotelSummary,
  computeAssistedQuotePayableAmount,
  normalizeAssistedQuoteHotelInclusion,
} from "@/lib/assistedQuotes";
import {
  attachSessionCookie,
  clearSessionCookie,
  getSessionFromRequest,
  hashPassword,
  requireAuth,
  validateEmailVerificationCode,
  verifyPassword,
} from "@/lib/authSession";
import { findVerifiedOfferForCheckout } from "@/lib/flightGateway";
import {
  notifyTeamNewTravelDemand,
  sendOrderConfirmationNotifications,
} from "@/lib/alertNotifier";
import { resolveEffectiveAdminAccess } from "@/lib/adminRbac";
import { isDirectGoogleOAuthConfigured } from "@/lib/googleOAuthDirect";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  // Consulta pública leve para saber quais provedores OAuth estão realmente ativos
  if (searchParams.get("mode") === "oauth_providers") {
    const directGoogle = isDirectGoogleOAuthConfigured();
    try {
      const settingsRes = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
        headers: { apikey: SUPABASE_KEY },
        next: { revalidate: 60 },
      });
      if (!settingsRes.ok) {
        return NextResponse.json({
          google: directGoogle,
          googleDirectDomain: directGoogle,
          apple: false,
        });
      }
      const settings = await settingsRes.json();
      return NextResponse.json({
        google: directGoogle || Boolean(settings?.external?.google),
        googleDirectDomain: directGoogle,
        apple: Boolean(settings?.external?.apple),
      });
    } catch {
      return NextResponse.json({
        google: directGoogle,
        googleDirectDomain: directGoogle,
        apple: false,
      });
    }
  }

  // Hidratação rápida de sessão após retorno do callback OAuth direto (/api/auth/google/callback)
  if (searchParams.get("mode") === "current_session") {
    const currentSession = getSessionFromRequest(request);
    if (!currentSession) {
      return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
    }
    const db = await fetchDatabaseFromSupabase();
    const matched = db.users.find(
      (u) => u.email.toLowerCase() === currentSession.email.toLowerCase()
    );
    const baseUser = matched || {
      id: currentSession.userId,
      name: currentSession.name,
      firstName: "",
      lastName: "",
      birthDate: "",
      cpf: "",
      passport: "",
      passportExpiry: "",
      email: currentSession.email,
      phone: "",
      role: currentSession.role,
      authProvider: "GOOGLE" as const,
      avatarUrl: undefined,
    };
    const access = resolveEffectiveAdminAccess(baseUser);
    return NextResponse.json({
      authenticated: true,
      user: {
        id: baseUser.id,
        name: baseUser.name,
        firstName: baseUser.firstName || "",
        lastName: baseUser.lastName || "",
        birthDate: baseUser.birthDate || "",
        cpf: baseUser.cpf || "",
        passport: baseUser.passport || "",
        passportExpiry: baseUser.passportExpiry || "",
        email: baseUser.email,
        phone: baseUser.phone || "",
        role: access.isAdminStaff ? "ADMIN" : "CUSTOMER",
        adminProfile: access.adminProfile,
        adminModules: access.adminModules,
        emailVerified: true,
        authProvider: baseUser.authProvider || "GOOGLE",
        avatarUrl: baseUser.avatarUrl,
      },
    });
  }

  const session = getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      {
        user: null,
        searchHistory: [],
        orders: [],
        frequentPassengers: [],
        error: "Sessão não autenticada.",
      },
      { status: 401 }
    );
  }

  const requestedEmail = (searchParams.get("email") || "").trim().toLowerCase();
  const email =
    session.role === "ADMIN" && requestedEmail
      ? requestedEmail
      : session.email.toLowerCase();

  const [db, frequentPassengers] = await Promise.all([
    fetchDatabaseFromSupabase(),
    fetchFrequentPassengersFromSupabase(email),
  ]);

  const user = db.users.find((u) => u.email.toLowerCase() === email);

  if (!user) {
    return NextResponse.json(
      {
        user: null,
        searchHistory: [],
        orders: [],
        frequentPassengers: [],
      },
      { status: 404 }
    );
  }

  const isAdmin = user.role === "ADMIN" || isSuperAdminEmail(user.email);

  const searchHistory = db.searchHistory.filter(
    (s) =>
      s.userEmail.toLowerCase() === user.email.toLowerCase() || s.userId === user.id
  );
  const orders = db.orders.filter(
    (o) =>
      o.userEmail.toLowerCase() === user.email.toLowerCase() || o.userId === user.id
  );

  const getAccess = resolveEffectiveAdminAccess(user);
  return NextResponse.json({
    user: {
      id: user.id,
      name: user.name,
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      birthDate: user.birthDate || "",
      cpf: user.cpf || "",
      passport: user.passport || "",
      passportExpiry: user.passportExpiry || "",
      email: user.email,
      phone: user.phone,
      role: getAccess.isAdminStaff ? "ADMIN" : "CUSTOMER",
      adminProfile: getAccess.adminProfile,
      adminModules: getAccess.adminModules,
      authProvider: user.authProvider || "EMAIL",
      avatarUrl: user.avatarUrl,
    },
    searchHistory,
    orders,
    frequentPassengers,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const db = await fetchDatabaseFromSupabase();

    // 0. Encerramento de Sessão (Limpa Cookie HttpOnly)
    if (body.action === "LOGOUT") {
      return clearSessionCookie(NextResponse.json({ success: true }));
    }

    // 1. Login por E-mail e Senha (com verificação scrypt + migração transparente de senhas legadas)
    if (body.action === "LOGIN") {
      const normalizedEmail = (body.email || "").trim().toLowerCase();
      const candidatePassword = String(body.password || "");
      const user = db.users.find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      const pwCheck = user
        ? verifyPassword(candidatePassword, user.passwordHash)
        : { valid: false, needsRehash: false };

      if (!user || !pwCheck.valid) {
        return NextResponse.json(
          {
            error:
              "E-mail ou senha inválidos. Verifique seus dados ou entre com Google / ID Apple.",
          },
          { status: 401 }
        );
      }

      if (pwCheck.needsRehash) {
        user.passwordHash = hashPassword(candidatePassword);
        await insertUserToSupabase(user);
        writeDb(db);
      }

      if (user.emailVerified === false && !isSuperAdminEmail(user.email)) {
        return NextResponse.json(
          {
            requiresEmailConfirmation: true,
            email: user.email,
            ...(process.env.NODE_ENV !== "production"
              ? { verificationCodeHint: user.verificationCode || "" }
              : {}),
            error:
              "Seu e-mail ainda não foi confirmado. Verifique o link enviado para o seu e-mail ou digite abaixo o código de confirmação de 6 dígitos.",
          },
          { status: 403 }
        );
      }

      const loginAccess = resolveEffectiveAdminAccess(user);
      const role: "ADMIN" | "CUSTOMER" = loginAccess.isAdminStaff
        ? "ADMIN"
        : "CUSTOMER";
      const res = NextResponse.json({
        user: {
          id: user.id,
          name: user.name,
          firstName: user.firstName || "",
          lastName: user.lastName || "",
          birthDate: user.birthDate || "",
          cpf: user.cpf || "",
          passport: user.passport || "",
          passportExpiry: user.passportExpiry || "",
          email: user.email,
          phone: user.phone,
          role,
          adminProfile: loginAccess.adminProfile,
          adminModules: loginAccess.adminModules,
          emailVerified: true,
          authProvider: user.authProvider || "EMAIL",
          avatarUrl: user.avatarUrl,
        },
      });
      return attachSessionCookie(res, {
        userId: user.id,
        email: user.email,
        name: user.name,
        role,
        adminProfile: loginAccess.adminProfile,
        adminModules: loginAccess.adminModules,
      });
    }

    // 2. Cadastro de Nova Conta por E-mail e Senha (qualquer provedor — ativação imediata + Passageiro Frequente)
    if (body.action === "REGISTER") {
      const normalizedEmail = (body.email || "").trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
      }

      const rawPassword = String(body.password || "");
      if (rawPassword.length < 6) {
        return NextResponse.json(
          { error: "A senha deve ter pelo menos 6 caracteres." },
          { status: 400 }
        );
      }

      const fullParts = String(body.name || "")
        .trim()
        .split(/\s+/);
      const firstName = String(body.firstName || fullParts[0] || "").trim();
      const lastName = String(
        body.lastName || fullParts.slice(1).join(" ") || ""
      ).trim();
      const birthDate = String(body.birthDate || "").trim();
      const cpf = String(body.cpf || "").trim();
      const phone = String(body.phone || "").trim();
      const passport = String(body.passport || "")
        .trim()
        .toUpperCase();
      const passportExpiry = String(body.passportExpiry || "").trim();

      if (!firstName || !lastName || !birthDate || !cpf) {
        return NextResponse.json(
          {
            error:
              "Preencha Nome, Sobrenome, Data de Nascimento e CPF para criar sua conta e cadastrar seu perfil de passageiro.",
          },
          { status: 400 }
        );
      }

      if (!isValidCpf(cpf)) {
        return NextResponse.json(
          {
            error:
              "CPF inválido. Informe um CPF válido (para testes internos, dígitos repetidos como 111.111.111-11 são aceitos).",
          },
          { status: 400 }
        );
      }

      const passportCheck = validatePassportWithExpiry(passport, passportExpiry);
      if (!passportCheck.valid) {
        return NextResponse.json(
          { error: passportCheck.error },
          { status: 400 }
        );
      }

      const fullName = `${firstName} ${lastName}`.trim();
      const existing = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
      const role = isSuperAdminEmail(normalizedEmail) ? "ADMIN" : "CUSTOMER";

      if (existing) {
        return NextResponse.json(
          { error: "Este e-mail já está cadastrado. Use a aba Entrar (Login)." },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const newUser = {
        id: `usr-${Date.now()}`,
        name: fullName || "Viajante Sing",
        firstName,
        lastName,
        birthDate,
        cpf,
        passport,
        passportExpiry: passport ? passportExpiry : "",
        email: normalizedEmail,
        passwordHash: hashPassword(rawPassword),
        phone: phone || "",
        role: role as "CUSTOMER" | "ADMIN",
        authProvider: "EMAIL" as const,
        emailVerified: true,
        verificationCode: "",
        verifiedAt: nowIso,
        createdAt: nowIso,
      };
      db.users.push(newUser);
      await insertUserToSupabase(newUser);

      // Replica automaticamente os dados do titular no cadastro de Passageiros Frequentes
      await upsertFrequentPassengerToSupabase({
        id: `PAX-TITULAR-${newUser.id}`,
        userEmail: normalizedEmail,
        firstName,
        lastName,
        birthDate,
        cpf,
        email: normalizedEmail,
        phone,
        passport,
        passportExpiry: passport ? passportExpiry : "",
        createdAt: newUser.createdAt,
      });

      writeDb(db);

      const res = NextResponse.json({
        user: {
          id: newUser.id,
          name: newUser.name,
          firstName: newUser.firstName,
          lastName: newUser.lastName,
          birthDate: newUser.birthDate,
          cpf: newUser.cpf,
          passport: newUser.passport,
          passportExpiry: newUser.passportExpiry,
          email: newUser.email,
          phone: newUser.phone,
          role: newUser.role,
          emailVerified: true,
          authProvider: "EMAIL",
        },
        message: "Conta criada com sucesso! Bem-vindo à Sing Viagens.",
      });
      return attachSessionCookie(res, {
        userId: newUser.id,
        email: newUser.email,
        name: newUser.name,
        role: newUser.role,
      });
    }

    // 2B. Validação / Confirmação de E-mail (por Código de 6 dígitos ou Link de Confirmação)
    if (body.action === "VERIFY_EMAIL") {
      const normalizedEmail = (body.email || "").trim().toLowerCase();
      const inputCode = String(body.code || "").trim();

      const targetUser = db.users.find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      if (!targetUser) {
        return NextResponse.json(
          { error: "Conta não encontrada para este e-mail." },
          { status: 404 }
        );
      }

      const codeValidation = validateEmailVerificationCode(targetUser, inputCode);
      if (!codeValidation.valid) {
        return NextResponse.json(
          {
            error:
              codeValidation.reason ||
              "Código de confirmação inválido. Verifique o código enviado ao seu e-mail e tente novamente.",
          },
          { status: 400 }
        );
      }

      targetUser.emailVerified = true;
      targetUser.verificationCode = "";
      targetUser.verifiedAt = new Date().toISOString();
      await insertUserToSupabase(targetUser);
      writeDb(db);

      const verifyAccess = resolveEffectiveAdminAccess(targetUser);
      const role: "ADMIN" | "CUSTOMER" = verifyAccess.isAdminStaff
        ? "ADMIN"
        : "CUSTOMER";

      const res = NextResponse.json({
        verified: true,
        user: {
          id: targetUser.id,
          name: targetUser.name,
          firstName: targetUser.firstName || "",
          lastName: targetUser.lastName || "",
          birthDate: targetUser.birthDate || "",
          cpf: targetUser.cpf || "",
          passport: targetUser.passport || "",
          passportExpiry: targetUser.passportExpiry || "",
          email: targetUser.email,
          phone: targetUser.phone,
          role,
          adminProfile: verifyAccess.adminProfile,
          adminModules: verifyAccess.adminModules,
          emailVerified: true,
          authProvider: targetUser.authProvider || "EMAIL",
        },
      });
      return attachSessionCookie(res, {
        userId: targetUser.id,
        email: targetUser.email,
        name: targetUser.name,
        role,
        adminProfile: verifyAccess.adminProfile,
        adminModules: verifyAccess.adminModules,
      });
    }

    // 2C. Reenvio do E-mail de Confirmação
    if (body.action === "RESEND_VERIFICATION_EMAIL") {
      const normalizedEmail = (body.email || "").trim().toLowerCase();
      const targetUser = db.users.find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      if (!targetUser) {
        return NextResponse.json(
          { error: "E-mail não localizado." },
          { status: 404 }
        );
      }

      const newCode =
        targetUser.verificationCode ||
        String(Math.floor(100000 + Math.random() * 900000));
      targetUser.verificationCode = newCode;
      await insertUserToSupabase(targetUser);

      const originUrl =
        request.headers.get("origin") || "https://www.singviagens.com.br";
      const redirectConfirmUrl = `${originUrl}/conta?confirm_email=${encodeURIComponent(
        normalizedEmail
      )}&code=${newCode}`;

      try {
        await fetch(`${SUPABASE_URL}/auth/v1/resend`, {
          method: "POST",
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            type: "signup",
            email: normalizedEmail,
            options: {
              emailRedirectTo: redirectConfirmUrl,
            },
          }),
        });
      } catch {
        // ignore
      }

      return NextResponse.json({
        success: true,
        ...(process.env.NODE_ENV !== "production"
          ? { verificationCodeHint: newCode }
          : {}),
        message: `Reenviamos a solicitação de confirmação para ${normalizedEmail}.`,
      });
    }

    // 3. Bloqueio de segurança: SOCIAL_AUTH sem token OAuth verificado não é permitido
    if (body.action === "SOCIAL_AUTH") {
      return NextResponse.json(
        {
          error:
            "Autenticação social sem token OAuth verificado foi desativada por segurança. Utilize o login oficial Google/Apple (OAuth) ou e-mail e senha.",
        },
        { status: 403 }
      );
    }

    // 4. Sincronização de Token OAuth Nativo do Supabase (#access_token)
    if (body.action === "SUPABASE_TOKEN_SYNC" && body.accessToken) {
      const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${body.accessToken}`,
        },
      });
      if (!userRes.ok) {
        return NextResponse.json(
          { error: "Sessão OAuth expirada ou inválida." },
          { status: 401 }
        );
      }
      const supaUser = await userRes.json();
      const email = String(supaUser.email || "").trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json(
          { error: "Conta OAuth sem e-mail válido verificado." },
          { status: 401 }
        );
      }
      if (!supaUser.email_confirmed_at && !supaUser.confirmed_at) {
        return NextResponse.json(
          { error: "O e-mail desta conta OAuth ainda não foi verificado pelo provedor." },
          { status: 403 }
        );
      }
      const providerRaw = (supaUser.app_metadata?.provider || "google").toUpperCase();
      const provider: "GOOGLE" | "APPLE" | "EMAIL" =
        providerRaw === "APPLE"
          ? "APPLE"
          : providerRaw === "GOOGLE"
          ? "GOOGLE"
          : "EMAIL";
      const role: "ADMIN" | "CUSTOMER" = isSuperAdminEmail(email)
        ? "ADMIN"
        : "CUSTOMER";
      const name =
        supaUser.user_metadata?.full_name ||
        supaUser.user_metadata?.name ||
        (isSuperAdminEmail(email) ? "Donaldson Nunes" : email.split("@")[0]);

      const existingInDb = db.users.find(
        (u) => u.email.toLowerCase() === email
      );

      const syncedUser = existingInDb
        ? {
            ...existingInDb,
            name: existingInDb.name || name,
            role,
            emailVerified: true,
            verifiedAt: new Date().toISOString(),
            avatarUrl:
              supaUser.user_metadata?.avatar_url || existingInDb.avatarUrl,
          }
        : {
            id: supaUser.id || `usr-${Date.now()}`,
            name,
            firstName: "",
            lastName: "",
            birthDate: "",
            cpf: "",
            passport: "",
            passportExpiry: "",
            email,
            passwordHash: "oauth_managed",
            phone: supaUser.phone || "",
            role,
            authProvider: provider,
            emailVerified: true,
            verifiedAt: new Date().toISOString(),
            avatarUrl: supaUser.user_metadata?.avatar_url,
            createdAt: supaUser.created_at || new Date().toISOString(),
          };

      await insertUserToSupabase(syncedUser);

      const supaAccess = resolveEffectiveAdminAccess(syncedUser);
      const supaRes = NextResponse.json({
        user: {
          id: syncedUser.id,
          name: syncedUser.name,
          firstName: syncedUser.firstName || "",
          lastName: syncedUser.lastName || "",
          birthDate: syncedUser.birthDate || "",
          cpf: syncedUser.cpf || "",
          passport: syncedUser.passport || "",
          passportExpiry: syncedUser.passportExpiry || "",
          email: syncedUser.email,
          phone: syncedUser.phone,
          role: supaAccess.isAdminStaff ? "ADMIN" : "CUSTOMER",
          adminProfile: supaAccess.adminProfile,
          adminModules: supaAccess.adminModules,
          emailVerified: true,
          authProvider: syncedUser.authProvider,
          avatarUrl: syncedUser.avatarUrl,
        },
      });
      return attachSessionCookie(supaRes, {
        userId: syncedUser.id,
        email: syncedUser.email,
        name: syncedUser.name,
        role: supaAccess.isAdminStaff ? "ADMIN" : "CUSTOMER",
        adminProfile: supaAccess.adminProfile,
        adminModules: supaAccess.adminModules,
      });
    }

    // 5. Criação de Demanda de Viagem no Checkout (status inicial: SOLICITACAO_PENDENTE, sem PIX/PNR fictício)
    if (body.action === "CREATE_ORDER") {
      const session = getSessionFromRequest(request);
      const userEmail = String(
        session?.email || body.userEmail || "cliente@singviagens.com.br"
      ).toLowerCase();
      const passengersDetails: PassengerDetailItem[] = Array.isArray(
        body.passengersDetails
      )
        ? body.passengersDetails
        : [];

      if (body.payerCpf && !isValidCpf(String(body.payerCpf))) {
        return NextResponse.json(
          {
            error:
              "CPF do pagador inválido. Informe um CPF válido (para testes internos, dígitos repetidos são aceitos).",
          },
          { status: 400 }
        );
      }

      for (const pax of passengersDetails) {
        const cpfCheckVal = (pax.cpf || pax.documentCpfOrPassport || "").trim();
        if (cpfCheckVal && !isValidCpf(cpfCheckVal)) {
          return NextResponse.json(
            {
              error: `CPF inválido para ${pax.fullName || pax.typeLabel}. Informe um CPF válido (para testes internos, dígitos repetidos são aceitos).`,
            },
            { status: 400 }
          );
        }
        const paxPassportCheck = validatePassportWithExpiry(
          pax.passport,
          pax.passportExpiry
        );
        if (!paxPassportCheck.valid) {
          return NextResponse.json(
            {
              error: `${pax.fullName || pax.typeLabel}: ${paxPassportCheck.error}`,
            },
            { status: 400 }
          );
        }
      }

      // Salva automaticamente passageiros novos marcados para cadastro na hora nos Passageiros Frequentes
      if (passengersDetails.length > 0) {
        const existingPaxList = await fetchFrequentPassengersFromSupabase(userEmail);
        for (const pax of passengersDetails) {
          if (pax.saveAsFrequentPassenger !== false) {
            const fullParts = String(pax.fullName || "")
              .trim()
              .split(/\s+/);
            const firstName = (pax.firstName || fullParts[0] || "").trim();
            const lastName = (
              pax.lastName ||
              fullParts.slice(1).join(" ") ||
              ""
            ).trim();
            const cpfClean = (
              pax.cpf ||
              pax.documentCpfOrPassport ||
              ""
            ).trim();

            if (firstName && lastName && pax.birthDate && cpfClean) {
              const matchedByIdOrCpf = existingPaxList.find(
                (ep) =>
                  (pax.frequentPassengerId && ep.id === pax.frequentPassengerId) ||
                  ep.cpf.replace(/\D/g, "") === cpfClean.replace(/\D/g, "")
              );

              const paxRecord: FrequentPassengerItem = {
                id:
                  matchedByIdOrCpf?.id ||
                  pax.frequentPassengerId ||
                  `PAX-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
                userEmail,
                firstName,
                lastName,
                birthDate: pax.birthDate,
                cpf: cpfClean,
                email: pax.email || matchedByIdOrCpf?.email || "",
                phone: pax.phone || matchedByIdOrCpf?.phone || "",
                passport: pax.passport || matchedByIdOrCpf?.passport || "",
                passportExpiry: pax.passport
                  ? pax.passportExpiry || matchedByIdOrCpf?.passportExpiry || ""
                  : "",
                createdAt:
                  matchedByIdOrCpf?.createdAt || new Date().toISOString(),
              };

              await upsertFrequentPassengerToSupabase(paxRecord);
            }
          }
        }
      }

      // Fluxo Profissional de Demanda de Viagem (Emissão Assistida por Milhas):
      // NÃO gera localizador fictício nem PIX falso na solicitação inicial.
      // O registro entra no CRM com status inicial "SOLICITACAO_PENDENTE" para a equipe
      // emitir as milhas, preencher o localizador oficial e disparar a cobrança PIX no WhatsApp.
      const pnr = "AGUARDANDO";

      // Validação server-side do valor das ofertas em cache (Ida + Volta separadas; impede adulteração no navegador)
      const verifiedOffer = findVerifiedOfferForCheckout(
        String(body.offerId || body.flightOfferId || "")
      );
      const verifiedReturnOffer = body.returnOfferId
        ? findVerifiedOfferForCheckout(String(body.returnOfferId))
        : null;
      const hasDistinctVerifiedReturn = Boolean(
        verifiedOffer &&
          verifiedReturnOffer &&
          verifiedReturnOffer.id !== verifiedOffer.id
      );

      const assistedQuoteId = String(body.assistedQuoteId || "").trim();
      const linkedAssistedQuote = assistedQuoteId
        ? await getAssistedQuoteById(assistedQuoteId)
        : null;

      // Se a cotação assistida já foi convertida em demanda, evita duplicação!
      if (
        linkedAssistedQuote?.status === "CONVERTIDA_DEMANDA" &&
        linkedAssistedQuote.convertedOrderId
      ) {
        const existingConverted = db.orders.find(
          (o) => o.id === linkedAssistedQuote.convertedOrderId
        );
        if (existingConverted) {
          const updatedFrequentPassengers =
            await fetchFrequentPassengersFromSupabase(userEmail);
          return NextResponse.json({
            success: true,
            order: existingConverted,
            demandCreated: false,
            alreadyConverted: true,
            frequentPassengers: updatedFrequentPassengers,
          });
        }
      }

      const normalizedHotelInclusion =
        normalizeAssistedQuoteHotelInclusion(body.hotelInclusion) ||
        (linkedAssistedQuote?.hotelInclusion?.included
          ? linkedAssistedQuote.hotelInclusion
          : null);
      const isOnlyHotelRequest = Boolean(
        normalizedHotelInclusion?.included && normalizedHotelInclusion.onlyHotel
      );

      const clientSingTotal = Number(body.singTotalPrice) || 0;
      const baseFlightSingPrice = isOnlyHotelRequest
        ? 0
        : verifiedOffer
        ? verifiedOffer.pricingBreakdown.singFinalSalePriceTotal +
          (hasDistinctVerifiedReturn && verifiedReturnOffer
            ? verifiedReturnOffer.pricingBreakdown.singFinalSalePriceTotal
            : 0)
        : linkedAssistedQuote
        ? computeAssistedQuotePayableAmount(
            Number(linkedAssistedQuote.singTotalPrice || 0),
            Number(linkedAssistedQuote.creditDeductionBrl || 0)
          )
        : Math.max(100, clientSingTotal || 1290);

      const baseFlightReferencePrice = isOnlyHotelRequest
        ? 0
        : verifiedOffer
        ? verifiedOffer.pricingBreakdown.airlineDirectCashPriceTotal +
          (hasDistinctVerifiedReturn && verifiedReturnOffer
            ? verifiedReturnOffer.pricingBreakdown.airlineDirectCashPriceTotal
            : 0)
        : linkedAssistedQuote
        ? Number(
            linkedAssistedQuote.airlineDirectReferencePrice || baseFlightSingPrice
          )
        : Number(body.airlineDirectReferencePrice) || 1590;

      const baseFlightSavings = isOnlyHotelRequest
        ? 0
        : verifiedOffer
        ? verifiedOffer.bestSavingsVsOperatingAirline +
          (hasDistinctVerifiedReturn && verifiedReturnOffer
            ? verifiedReturnOffer.bestSavingsVsOperatingAirline
            : 0)
        : Number(body.savingsAmount) || 0;

      const baseFlightProfit = isOnlyHotelRequest
        ? 0
        : verifiedOffer
        ? verifiedOffer.pricingBreakdown.singProfitAmount +
          (hasDistinctVerifiedReturn && verifiedReturnOffer
            ? verifiedReturnOffer.pricingBreakdown.singProfitAmount
            : 0)
        : Number(body.singProfitAmount ?? baseFlightSavings);

      const hotelSummary = buildCustomerOrderHotelSummary({
        hotelInclusion: normalizedHotelInclusion,
        fromLinkedAssistedQuote: Boolean(linkedAssistedQuote && !verifiedOffer),
        flightSingPrice: baseFlightSingPrice,
        flightReferencePrice: baseFlightReferencePrice,
        flightSavings: baseFlightSavings,
        flightProfit: baseFlightProfit,
        baseAirlineLabel: body.airline || "LATAM Airlines",
        baseFlightCode: body.flightCode || "LA3418",
        fallbackCheckInDate: body.departureDate,
        fallbackCheckOutDate: body.returnDate,
      });

      const singTotalPrice = hotelSummary.singTotalPrice;
      const savingsAmount = hotelSummary.savingsAmount;
      const singProfitAmount = hotelSummary.singProfitAmount;
      const verifiedAirlineDirectTotal = hotelSummary.referenceTotalPrice;

      const milesCostTotal = hotelSummary.isOnlyHotel
        ? 0
        : verifiedOffer
        ? verifiedOffer.pricingBreakdown.totalMilesCostWithTaxes +
          (hasDistinctVerifiedReturn && verifiedReturnOffer
            ? verifiedReturnOffer.pricingBreakdown.totalMilesCostWithTaxes
            : 0)
        : linkedAssistedQuote && Number(linkedAssistedQuote.milesCostTotal || 0) > 0
        ? Number(linkedAssistedQuote.milesCostTotal)
        : Number(body.milesCostTotal ?? Math.max(0, baseFlightSingPrice - baseFlightProfit));
      const totalMilesRequired = hotelSummary.isOnlyHotel
        ? 0
        : verifiedOffer
        ? Math.round(
            Number(verifiedOffer.pricingBreakdown.totalMilesRequired || 0) +
              (hasDistinctVerifiedReturn && verifiedReturnOffer
                ? Number(verifiedReturnOffer.pricingBreakdown.totalMilesRequired || 0)
                : 0)
          )
        : linkedAssistedQuote && Number(linkedAssistedQuote.totalMilesRequired || 0) > 0
        ? Math.round(Number(linkedAssistedQuote.totalMilesRequired))
        : Math.max(0, Math.round(Number(body.totalMilesRequired || 0)));

      // Recalcula extras de bagagem se informados
      const waysCount = body.returnDate ? 2 : 1;
      const extraBagsQty = hotelSummary.isOnlyHotel
        ? 0
        : Math.max(0, Number(body.extraCheckedBagsCount || 0));
      const specialBagsQty = hotelSummary.isOnlyHotel
        ? 0
        : Math.max(0, Number(body.specialBagsCount || 0));
      const extraBagUnit =
        verifiedOffer?.baggagePolicy?.extraCheckedBagPricePerWay ?? 129;
      const specialBagUnit =
        verifiedOffer?.baggagePolicy?.specialBaggagePricePerWay ?? 210;
      const verifiedBaggageExtra =
        extraBagsQty * extraBagUnit * waysCount +
        specialBagsQty * specialBagUnit * waysCount;

      const grossChargeBeforeCoupon = verifiedOffer || hotelSummary.hasHotel
        ? singTotalPrice + verifiedBaggageExtra
        : Math.max(singTotalPrice, Number(body.checkoutTotalWithBaggage ?? singTotalPrice));

      // Validação server-side de Cupom de Desconto
      let couponDiscountAmount = 0;
      let appliedCouponCode = "";
      if (body.couponCode && grossChargeBeforeCoupon > 0) {
        const cleanCode = String(body.couponCode).trim().toUpperCase();
        const allCoupons = await fetchCouponsFromSupabase();
        const matchedCoupon = allCoupons.find(
          (c) => c.code.toUpperCase() === cleanCode
        );
        if (matchedCoupon) {
          const check = calculateCouponDiscount(
            matchedCoupon,
            grossChargeBeforeCoupon
          );
          if (check.valid) {
            couponDiscountAmount = check.discountAmount;
            appliedCouponCode = matchedCoupon.code;
            await incrementCouponUsageInSupabase(matchedCoupon);
          }
        }
      }

      const orderId = `DEM-${Date.now()}`;
      const paymentMethod = (body.paymentMethod || "PIX") as
        | "PIX"
        | "CREDIT_CARD"
        | "CORPORATE_INVOICE";
      const totalChargeAmount =
        hotelSummary.isOnlyHotel && grossChargeBeforeCoupon === 0
          ? 0
          : Math.max(50, grossChargeBeforeCoupon - couponDiscountAmount);

      const nowIso = new Date().toISOString();
      const crmNotesParts = [
        linkedAssistedQuote
          ? `Cotação Assistida ${linkedAssistedQuote.id} finalizada pelo cliente via Checkout Direto`
          : "",
        hotelSummary.hotelCrmNote,
      ].filter(Boolean);

      const newOrder = {
        id: orderId,
        pnr,
        userId: session?.userId || body.userId || "usr-demo-1",
        userEmail,
        customerName: body.customerName || "Cliente VIP Sing",
        customerPhone: body.customerPhone || "(11) 98888-7777",
        payerCpf: body.payerCpf || "",
        flightCode: hotelSummary.flightCodeLabel,
        airline: hotelSummary.airlineLabel,
        origin: body.origin || "GRU",
        destination: body.destination || "GIG",
        originCity:
          String(body.originCity || "").trim() ||
          (verifiedOffer?.originAirport
            ? `${verifiedOffer.originAirport.city} (${verifiedOffer.originAirport.iata})`
            : body.origin || "GRU"),
        destinationCity:
          String(body.destinationCity || "").trim() ||
          (verifiedOffer?.destinationAirport
            ? `${verifiedOffer.destinationAirport.city} (${verifiedOffer.destinationAirport.iata})`
            : body.destination || "GIG"),
        departureDate: body.departureDate || "2026-12-10",
        returnDate: body.returnDate || undefined,
        outboundDepartureTime:
          String(body.outboundDepartureTime || "").trim() ||
          verifiedOffer?.departureTime ||
          "",
        outboundArrivalTime:
          String(body.outboundArrivalTime || "").trim() ||
          verifiedOffer?.arrivalTime ||
          "",
        returnDepartureTime:
          String(body.returnDepartureTime || "").trim() ||
          verifiedReturnOffer?.departureTime ||
          "",
        returnArrivalTime:
          String(body.returnArrivalTime || "").trim() ||
          verifiedReturnOffer?.arrivalTime ||
          "",
        returnAirline:
          String(body.returnAirline || "").trim() ||
          verifiedReturnOffer?.operatingAirlineName ||
          "",
        returnFlightCode:
          String(body.returnFlightCode || "").trim() ||
          verifiedReturnOffer?.flightNumber ||
          "",
        baggageSummary:
          String(body.baggageSummary || "").trim() ||
          linkedAssistedQuote?.baggageSummary ||
          verifiedOffer?.baggageIncluded ||
          "1 item pessoal + 1 mala de mão (até 10kg) — sem mala despachada inclusa",
        outboundStopsLabel:
          String(body.outboundStopsLabel || "").trim() ||
          verifiedOffer?.stopsDescription ||
          "",
        returnStopsLabel:
          String(body.returnStopsLabel || "").trim() ||
          verifiedReturnOffer?.stopsDescription ||
          "",
        passengersSummary: body.passengersSummary || "1 Adulto",
        passengersCount: Math.max(
          1,
          passengersDetails.length || Number(body.passengersCount || 1)
        ),
        passengersDetails,
        totalMilesRequired,
        singTotalPrice: totalChargeAmount,
        finalAmountBrl: totalChargeAmount,
        airlineDirectReferencePrice:
          verifiedAirlineDirectTotal ||
          Number(body.airlineDirectReferencePrice) ||
          1590,
        savingsAmount: savingsAmount + couponDiscountAmount,
        milesCostTotal,
        singProfitAmount: Math.max(0, singProfitAmount - couponDiscountAmount),
        paymentMethod,
        status: "EM_EMISSAO" as const,
        demandStatus: "SOLICITACAO_PENDENTE" as const,
        milesSellerId: null,
        milesSellerName: "",
        milesSellerEmail: "",
        milesSellerPixKey: "",
        milesPurchaseAmountBrl: milesCostTotal,
        milesSellerPaid: false,
        milesSellerPaidAt: null,
        assignedOperatorEmail: "",
        lastUpdatedByEmail: userEmail,
        crmAuditLog: [
          {
            at: nowIso,
            actorEmail: userEmail,
            actorName: body.customerName || session?.name || "Cliente",
            action: "DEMANDA_CRIADA",
            summary: hotelSummary.isOnlyHotel
              ? `Solicitação de Hospedagem criada (${hotelSummary.airlineLabel} • ${
                  body.destination || "Destino"
                }, ${Math.max(1, passengersDetails.length || 1)} hóspede(s))`
              : `Solicitação criada (${body.origin || "GRU"} → ${
                  body.destination || "GIG"
                }${hotelSummary.hasHotel ? " + Hotel" : ""}, ${Math.max(
                  1,
                  passengersDetails.length || 1
                )} pax, ${totalMilesRequired.toLocaleString("pt-BR")} milhas)`,
          },
        ],
        emissionDatetime: null,
        pixKey: "",
        pixBeneficiary: "",
        pixCopyPaste: "",
        trackingToken: generateTrackingToken(),
        crmNotes: crmNotesParts.join("\n"),
        whatsappPaymentSentAt: null,
        updatedAt: nowIso,
        createdAt: nowIso,
      };
      db.orders.unshift(newOrder);
      await insertOrderToSupabase(newOrder);
      if (linkedAssistedQuote) {
        await updateAssistedQuoteInSupabase(linkedAssistedQuote.id, {
          status: "CONVERTIDA_DEMANDA",
          convertedOrderId: newOrder.id,
          convertedAt: nowIso,
        });
      }
      writeDb(db);

      // Alerta instantâneo não bloqueante para a equipe (Telegram Bot, WhatsApp Webhook e E-mail contato@singviagens.com.br)
      notifyTeamNewTravelDemand({
        id: newOrder.id,
        customerName: newOrder.customerName,
        customerPhone: newOrder.customerPhone,
        originCity: newOrder.originCity,
        destinationCity: newOrder.destinationCity,
        airline: newOrder.airline,
        flightCode: newOrder.flightCode,
        departureDate: newOrder.departureDate,
        returnDate: newOrder.returnDate,
        outboundDepartureTime: newOrder.outboundDepartureTime,
        outboundArrivalTime: newOrder.outboundArrivalTime,
        baggageSummary: newOrder.baggageSummary,
        passengersCount: newOrder.passengersCount,
        totalMilesRequired: newOrder.totalMilesRequired,
        singTotalPrice: newOrder.singTotalPrice,
      }).catch(() => {});
      sendCrmDemandCreatedEmail(newOrder, "Checkout do Site").catch(() => {});
      sendClientRequestReceivedEmail({
        orderId: newOrder.id,
        customerName: newOrder.customerName,
        customerEmail: newOrder.userEmail,
        origin: newOrder.origin,
        originCity: newOrder.originCity,
        destination: newOrder.destination,
        destinationCity: newOrder.destinationCity,
        departureDate: newOrder.departureDate,
        returnDate: newOrder.returnDate,
        airline: newOrder.airline,
        flightCode: newOrder.flightCode,
        returnAirline: newOrder.returnAirline,
        returnFlightCode: newOrder.returnFlightCode,
        baggageSummary: newOrder.baggageSummary,
        amountBrl: newOrder.singTotalPrice,
        passengersSummary: newOrder.passengersSummary,
        trackingToken: newOrder.trackingToken,
      }).catch(() => {});

      const updatedFrequentPassengers =
        await fetchFrequentPassengersFromSupabase(userEmail);
      return NextResponse.json({
        success: true,
        order: newOrder,
        demandCreated: true,
        paymentIntent: null,
        appliedCouponCode: appliedCouponCode || undefined,
        couponDiscountAmount,
        priceVerifiedServerSide: Boolean(verifiedOffer),
        frequentPassengers: updatedFrequentPassengers,
      });
    }

    // 6. Cadastro ou Edição de Passageiro Frequente (Autenticado)
    if (body.action === "SAVE_FREQUENT_PASSENGER") {
      const { session, errorResponse } = requireAuth(request);
      if (errorResponse || !session) return errorResponse!;
      const requestedEmail = String(body.userEmail || session.email)
        .trim()
        .toLowerCase();
      const userEmail =
        session.role === "ADMIN" ? requestedEmail : session.email.toLowerCase();
      const firstName = String(body.firstName || "").trim();
      const lastName = String(body.lastName || "").trim();
      const birthDate = String(body.birthDate || "").trim();
      const cpf = String(body.cpf || "").trim();
      const passport = String(body.passport || "").trim().toUpperCase();
      const passportExpiry = String(body.passportExpiry || "").trim();

      if (!firstName || !lastName || !birthDate || !cpf) {
        return NextResponse.json(
          {
            error:
              "Preencha os campos obrigatórios do passageiro: Nome, Sobrenome, Data de Nascimento e CPF.",
          },
          { status: 400 }
        );
      }

      if (!isValidCpf(cpf)) {
        return NextResponse.json(
          {
            error:
              "CPF inválido. Informe um CPF válido (para testes internos, dígitos repetidos como 111.111.111-11 são aceitos).",
          },
          { status: 400 }
        );
      }

      const paxPassportCheck = validatePassportWithExpiry(
        passport,
        passportExpiry
      );
      if (!paxPassportCheck.valid) {
        return NextResponse.json(
          { error: paxPassportCheck.error },
          { status: 400 }
        );
      }

      const pax: FrequentPassengerItem = {
        id:
          body.id ||
          `PAX-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
        userEmail,
        firstName,
        lastName,
        birthDate,
        cpf,
        email: String(body.email || "").trim(),
        phone: String(body.phone || "").trim(),
        passport,
        passportExpiry: passport ? passportExpiry : "",
        createdAt: body.createdAt || new Date().toISOString(),
      };

      const saveRes = await upsertFrequentPassengerToSupabase(pax);
      if (!saveRes.ok) {
        return NextResponse.json(
          { error: saveRes.error || "Não foi possível salvar o passageiro." },
          { status: 500 }
        );
      }
      const frequentPassengers =
        await fetchFrequentPassengersFromSupabase(userEmail);

      return NextResponse.json({
        success: true,
        passenger: pax,
        frequentPassengers,
      });
    }

    // 7. Remoção de Passageiro Frequente (Autenticado)
    if (body.action === "DELETE_FREQUENT_PASSENGER" && body.passengerId) {
      const { session, errorResponse } = requireAuth(request);
      if (errorResponse || !session) return errorResponse!;
      const userEmail =
        session.role === "ADMIN" && body.userEmail
          ? String(body.userEmail).trim().toLowerCase()
          : session.email.toLowerCase();
      const delRes = await deleteFrequentPassengerFromSupabase(
        String(body.passengerId),
        session.role === "ADMIN" ? undefined : session.email
      );
      if (!delRes.ok) {
        return NextResponse.json(
          { error: delRes.error || "Não foi possível excluir o passageiro." },
          { status: 500 }
        );
      }
      const frequentPassengers =
        await fetchFrequentPassengersFromSupabase(userEmail);
      return NextResponse.json({
        success: true,
        frequentPassengers,
      });
    }

    // 8. Cancelamento / Reativação de Pedido pelo Usuário (dono do pedido) ou Admin
    if (body.action === "UPDATE_ORDER_STATUS" && body.orderId) {
      const { session, errorResponse } = requireAuth(request);
      if (errorResponse || !session) return errorResponse!;
      const targetOrder = db.orders.find((o) => o.id === body.orderId);
      if (
        targetOrder &&
        session.role !== "ADMIN" &&
        targetOrder.userEmail.toLowerCase() !== session.email.toLowerCase()
      ) {
        return NextResponse.json(
          { error: "Você não tem permissão para alterar este pedido." },
          { status: 403 }
        );
      }
      const targetStatus: "CONFIRMADO" | "CANCELADO" =
        body.status === "CANCELADO" ? "CANCELADO" : "CONFIRMADO";
      await updateOrderStatusInSupabase(body.orderId, targetStatus);
      const refreshed = await fetchDatabaseFromSupabase();
      const visibleOrders =
        session.role === "ADMIN"
          ? refreshed.orders
          : refreshed.orders.filter(
              (o) => o.userEmail.toLowerCase() === session.email.toLowerCase()
            );
      return NextResponse.json({
        success: true,
        orders: visibleOrders,
      });
    }

    // 9. Validação de Token de Onboarding (Usuário Administrador criado via API externa)
    if (body.action === "VALIDATE_ONBOARDING_TOKEN" && body.token) {
      const token = String(body.token).trim();
      const matchedUser = db.users.find(
        (u) => u.apiOnboardingToken && u.apiOnboardingToken === token
      );
      if (!matchedUser) {
        return NextResponse.json(
          { error: "Link de ativação inválido ou já utilizado." },
          { status: 404 }
        );
      }
      if (
        matchedUser.apiOnboardingExpiresAt &&
        new Date(matchedUser.apiOnboardingExpiresAt).getTime() < Date.now()
      ) {
        return NextResponse.json(
          { error: "Este link de ativação expirou. Solicite um novo link." },
          { status: 410 }
        );
      }
      return NextResponse.json({
        valid: true,
        user: {
          name: matchedUser.name,
          firstName: matchedUser.firstName || "",
          lastName: matchedUser.lastName || "",
          email: matchedUser.email,
          phone: matchedUser.phone || "",
          createdViaApi: Boolean(matchedUser.createdViaApi),
          externalSource: matchedUser.externalSource || "",
        },
      });
    }

    // 10. Conclusão do Onboarding via API (Definir Senha OU Vincular Google / ID Apple)
    if (body.action === "COMPLETE_API_ONBOARDING" && body.token) {
      const token = String(body.token).trim();
      const method = String(body.method || "PASSWORD").toUpperCase() as
        | "PASSWORD"
        | "GOOGLE"
        | "APPLE";
      const matchedUser = db.users.find(
        (u) => u.apiOnboardingToken && u.apiOnboardingToken === token
      );
      if (!matchedUser) {
        return NextResponse.json(
          { error: "Link de ativação inválido ou já utilizado." },
          { status: 404 }
        );
      }
      if (
        matchedUser.apiOnboardingExpiresAt &&
        new Date(matchedUser.apiOnboardingExpiresAt).getTime() < Date.now()
      ) {
        return NextResponse.json(
          { error: "Este link de ativação expirou. Solicite um novo link." },
          { status: 410 }
        );
      }

      if (method === "PASSWORD") {
        const newPassword = String(body.password || "");
        if (newPassword.length < 6) {
          return NextResponse.json(
            { error: "A nova senha deve ter pelo menos 6 caracteres." },
            { status: 400 }
          );
        }
        matchedUser.passwordHash = hashPassword(newPassword);
        matchedUser.authProvider = "EMAIL";
      } else if (method === "GOOGLE" || method === "APPLE") {
        matchedUser.authProvider = method;
      } else {
        return NextResponse.json(
          { error: "Método de vinculação inválido." },
          { status: 400 }
        );
      }

      matchedUser.emailVerified = true;
      matchedUser.verifiedAt = new Date().toISOString();
      matchedUser.apiOnboardingToken = null;
      matchedUser.apiOnboardingExpiresAt = null;

      await insertUserToSupabase(matchedUser);
      writeDb(db);

      const onbAccess = resolveEffectiveAdminAccess(matchedUser);
      const res = NextResponse.json({
        success: true,
        user: {
          id: matchedUser.id,
          name: matchedUser.name,
          firstName: matchedUser.firstName || "",
          lastName: matchedUser.lastName || "",
          birthDate: matchedUser.birthDate || "",
          cpf: matchedUser.cpf || "",
          passport: matchedUser.passport || "",
          passportExpiry: matchedUser.passportExpiry || "",
          email: matchedUser.email,
          phone: matchedUser.phone || "",
          role: onbAccess.isAdminStaff ? "ADMIN" : "CUSTOMER",
          adminProfile: onbAccess.adminProfile,
          adminModules: onbAccess.adminModules,
          emailVerified: true,
          authProvider: matchedUser.authProvider || "EMAIL",
          createdViaApi: Boolean(matchedUser.createdViaApi),
        },
      });
      return attachSessionCookie(res, {
        userId: matchedUser.id,
        email: matchedUser.email,
        name: matchedUser.name,
        role: onbAccess.isAdminStaff ? "ADMIN" : "CUSTOMER",
        adminProfile: onbAccess.adminProfile,
        adminModules: onbAccess.adminModules,
      });
    }

    return NextResponse.json({ error: "Ação não reconhecida." }, { status: 400 });
  } catch (err) {
    console.error("Error in /api/account:", err);
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
