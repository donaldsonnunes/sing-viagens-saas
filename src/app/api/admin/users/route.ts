import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  hashPassword,
  requireAdminModule,
} from "@/lib/authSession";
import {
  fetchDatabaseFromSupabase,
  insertUserToSupabase,
  writeDb,
  type UserAccount,
} from "@/lib/db";
import {
  ADMIN_MODULE_META,
  ADMIN_PROFILE_META,
  ALL_ADMIN_MODULES,
  ASSIGNABLE_ADMIN_PROFILES,
  isMasterAdminEmail,
  resolveEffectiveAdminAccess,
  sanitizeAdminModules,
  type AdminModule,
  type AdminProfile,
} from "@/lib/adminRbac";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(request: Request) {
  const { session, errorResponse } = requireAdminModule(
    request,
    "gerenciamento"
  );
  if (errorResponse || !session) return errorResponse!;

  const db = await fetchDatabaseFromSupabase();
  const mappedUsers = db.users.map((u) => {
    const access = resolveEffectiveAdminAccess(u);
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone || "",
      role: access.isAdminStaff ? "ADMIN" : "CUSTOMER",
      adminProfile: access.adminProfile,
      adminModules: access.adminModules,
      isAdminStaff: access.isAdminStaff,
      isSuperAdmin: access.isSuperAdmin,
      isMaster: isMasterAdminEmail(u.email),
      createdAt: u.createdAt,
    };
  });

  const adminUsers = mappedUsers.filter((u) => u.isAdminStaff);
  const customerUsers = mappedUsers.filter((u) => !u.isAdminStaff);

  return NextResponse.json({
    ok: true,
    currentAdmin: resolveEffectiveAdminAccess(session),
    adminUsers,
    customerUsers,
    profilesMeta: ADMIN_PROFILE_META,
    modulesMeta: ADMIN_MODULE_META,
  });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAdminModule(
    request,
    "gerenciamento"
  );
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "UPSERT_ADMIN_USER").toUpperCase();
    const actorAccess = resolveEffectiveAdminAccess(session);
    const db = await fetchDatabaseFromSupabase();

    if (action === "REVOKE_ADMIN_ACCESS") {
      const targetEmail = String(body?.email || "").trim().toLowerCase();
      if (!targetEmail) {
        return NextResponse.json(
          { error: "Informe o e-mail do usuário." },
          { status: 400 }
        );
      }
      if (isMasterAdminEmail(targetEmail)) {
        return NextResponse.json(
          {
            error:
              "O Administrador Master principal não pode ter o acesso revogado.",
          },
          { status: 403 }
        );
      }
      if (targetEmail === session.email.trim().toLowerCase()) {
        return NextResponse.json(
          { error: "Você não pode revogar o próprio acesso administrativo." },
          { status: 400 }
        );
      }

      const existing = db.users.find(
        (u) => u.email.trim().toLowerCase() === targetEmail
      );
      if (!existing) {
        return NextResponse.json(
          { error: "Usuário não encontrado." },
          { status: 404 }
        );
      }

      const existingAccess = resolveEffectiveAdminAccess(existing);
      if (existingAccess.isSuperAdmin && !actorAccess.isSuperAdmin) {
        return NextResponse.json(
          {
            error:
              "Apenas um Administrador Master pode revogar outro Administrador Master.",
          },
          { status: 403 }
        );
      }

      const updated: UserAccount = {
        ...existing,
        role: "CUSTOMER",
        adminProfile: "CUSTOMER",
        adminModules: [],
      };
      const idx = db.users.findIndex(
        (u) => u.email.trim().toLowerCase() === targetEmail
      );
      if (idx >= 0) db.users[idx] = updated;
      const saveRes = await insertUserToSupabase(updated);
      if (!saveRes.ok) {
        return NextResponse.json(
          { error: saveRes.error || "Falha ao salvar alteração no Supabase." },
          { status: 500 }
        );
      }
      writeDb(db);

      return NextResponse.json({
        ok: true,
        message: `Acesso administrativo revogado para ${targetEmail}.`,
      });
    }

    if (action === "UPSERT_ADMIN_USER") {
      const email = String(body?.email || "").trim().toLowerCase();
      const name = String(body?.name || "").trim();
      const phone = String(body?.phone || "").trim();
      const rawPassword = String(body?.password || "");
      const requestedProfile = String(
        body?.adminProfile || "ATENDENTE_CRM"
      ).toUpperCase() as AdminProfile;

      if (!EMAIL_REGEX.test(email)) {
        return NextResponse.json(
          { error: "Informe um e-mail válido para o usuário administrador." },
          { status: 400 }
        );
      }

      if (!ASSIGNABLE_ADMIN_PROFILES.includes(requestedProfile)) {
        return NextResponse.json(
          { error: `Perfil administrativo inválido: ${requestedProfile}` },
          { status: 400 }
        );
      }

      if (requestedProfile === "SUPER_ADMIN" && !actorAccess.isSuperAdmin) {
        return NextResponse.json(
          {
            error:
              "Apenas um Administrador Master pode criar ou promover outro Administrador Master.",
          },
          { status: 403 }
        );
      }

      if (isMasterAdminEmail(email) && requestedProfile !== "SUPER_ADMIN") {
        return NextResponse.json(
          {
            error:
              "O Administrador Master principal mantém sempre o perfil SUPER_ADMIN com todos os módulos.",
          },
          { status: 403 }
        );
      }

      let resolvedModules: AdminModule[];
      if (requestedProfile === "SUPER_ADMIN") {
        resolvedModules = [...ALL_ADMIN_MODULES];
      } else {
        const requestedModules = sanitizeAdminModules(body?.adminModules);
        resolvedModules =
          requestedModules.length > 0
            ? requestedModules
            : [...ADMIN_PROFILE_META[requestedProfile].defaultModules];
      }

      if (resolvedModules.length === 0) {
        return NextResponse.json(
          {
            error:
              "Selecione pelo menos 1 módulo (CRM, Gerenciamento ou Operação) para este usuário administrativo.",
          },
          { status: 400 }
        );
      }

      const existing = db.users.find(
        (u) => u.email.trim().toLowerCase() === email
      );

      if (!existing) {
        if (!name) {
          return NextResponse.json(
            { error: "Informe o nome completo do novo usuário administrador." },
            { status: 400 }
          );
        }
        if (rawPassword.length < 6) {
          return NextResponse.json(
            {
              error:
                "Defina uma senha inicial de pelo menos 6 caracteres para o novo usuário.",
            },
            { status: 400 }
          );
        }
      } else if (rawPassword && rawPassword.length < 6) {
        return NextResponse.json(
          { error: "A nova senha deve ter pelo menos 6 caracteres." },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const nameParts = (name || existing?.name || "Equipe Sing")
        .trim()
        .split(/\s+/);
      const updatedUser: UserAccount = {
        id:
          existing?.id ||
          `usr-staff-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
        name: name || existing?.name || "Equipe Sing",
        firstName: existing?.firstName || nameParts[0] || "",
        lastName: existing?.lastName || nameParts.slice(1).join(" ") || "",
        birthDate: existing?.birthDate || "",
        cpf: existing?.cpf || "",
        passport: existing?.passport || "",
        passportExpiry: existing?.passportExpiry || "",
        email,
        passwordHash: rawPassword
          ? hashPassword(rawPassword)
          : existing!.passwordHash,
        phone: phone || existing?.phone || "",
        role: "ADMIN",
        adminProfile: requestedProfile,
        adminModules: resolvedModules,
        authProvider: existing?.authProvider || "EMAIL",
        avatarUrl: existing?.avatarUrl,
        emailVerified: true,
        verificationCode: "",
        verifiedAt: existing?.verifiedAt || nowIso,
        createdViaApi: existing?.createdViaApi || false,
        externalSource: existing?.externalSource || "",
        createdAt: existing?.createdAt || nowIso,
      };

      const idx = db.users.findIndex(
        (u) => u.email.trim().toLowerCase() === email
      );
      if (idx >= 0) {
        db.users[idx] = updatedUser;
      } else {
        db.users.push(updatedUser);
      }

      const saveRes = await insertUserToSupabase(updatedUser);
      if (!saveRes.ok) {
        return NextResponse.json(
          { error: saveRes.error || "Falha ao salvar usuário no Supabase." },
          { status: 500 }
        );
      }
      writeDb(db);

      return NextResponse.json(
        {
          ok: true,
          isNew: !existing,
          user: {
            id: updatedUser.id,
            name: updatedUser.name,
            email: updatedUser.email,
            phone: updatedUser.phone,
            role: updatedUser.role,
            adminProfile: updatedUser.adminProfile,
            adminModules: updatedUser.adminModules,
          },
          message: existing
            ? `Permissões de ${updatedUser.name} atualizadas com sucesso!`
            : `Usuário administrativo ${updatedUser.name} criado com sucesso!`,
        },
        { status: existing ? 200 : 201 }
      );
    }

    return NextResponse.json(
      { error: "Ação inválida. Use UPSERT_ADMIN_USER ou REVOKE_ADMIN_ACCESS." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[Admin Users RBAC] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao gerenciar usuários administradores." },
      { status: 500 }
    );
  }
}
