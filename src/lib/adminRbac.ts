export type AdminModule = "crm" | "gerenciamento" | "operacao";

export type AdminProfile =
  | "CUSTOMER"
  | "SUPER_ADMIN"
  | "GERENTE"
  | "OPERADOR"
  | "ATENDENTE_CRM"
  | "PERSONALIZADO";

export const ALL_ADMIN_MODULES: AdminModule[] = [
  "crm",
  "gerenciamento",
  "operacao",
];

export const ASSIGNABLE_ADMIN_PROFILES: AdminProfile[] = [
  "SUPER_ADMIN",
  "GERENTE",
  "OPERADOR",
  "ATENDENTE_CRM",
  "PERSONALIZADO",
];

export const SUPER_ADMIN_EMAILS = [
  "donaldson.nunes@gmail.com",
  "admin@singviagens.com.br",
];

export function isMasterAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return SUPER_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export const ADMIN_MODULE_META: Record<
  AdminModule,
  {
    code: AdminModule;
    label: string;
    shortLabel: string;
    description: string;
    entryHref: string;
  }
> = {
  crm: {
    code: "crm",
    label: "CRM de Demandas",
    shortLabel: "CRM",
    description:
      "Funil Kanban de solicitações, dados de passageiros, envio p/ Telegram (vendedores), emissão de localizador e cobrança PIX no WhatsApp.",
    entryHref: "/admin/crm",
  },
  gerenciamento: {
    code: "gerenciamento",
    label: "Gerenciamento",
    shortLabel: "Gerenciamento",
    description:
      "Dashboard financeiro/margem, precificação de milheiros, importador LCM/Bot Telegram, cupons, vitrine de shows, chaves API e equipe.",
    entryHref: "/admin",
  },
  operacao: {
    code: "operacao",
    label: "Operação",
    shortLabel: "Operação",
    description:
      "Monitoramento das APIs de voos, pré-aquecimento mensal, inteligência de rotas, alertas automáticos EconoMilha e cotações de grupos.",
    entryHref: "/admin",
  },
};

export const ADMIN_PROFILE_META: Record<
  AdminProfile,
  {
    code: AdminProfile;
    label: string;
    description: string;
    defaultModules: AdminModule[];
    badgeClass: string;
  }
> = {
  SUPER_ADMIN: {
    code: "SUPER_ADMIN",
    label: "Administrador Master",
    description:
      "Acesso total aos módulos CRM, Gerenciamento e Operação, incluindo gestão de equipe e chaves de API.",
    defaultModules: ["crm", "gerenciamento", "operacao"],
    badgeClass: "bg-[#172C3B] text-[#BD9472] border-[#BD9472]/50",
  },
  GERENTE: {
    code: "GERENTE",
    label: "Gerenciamento",
    description:
      "Acesso a Dashboard financeiro, precificação/milheiros, vitrine, cupons, CRM e operação.",
    defaultModules: ["gerenciamento", "crm", "operacao"],
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
  },
  OPERADOR: {
    code: "OPERADOR",
    label: "Operação",
    description:
      "Acesso a APIs de busca, pré-aquecimento, rotas, alertas automáticos e CRM de emissão (sem acesso financeiro/precificação).",
    defaultModules: ["operacao", "crm"],
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
  },
  ATENDENTE_CRM: {
    code: "ATENDENTE_CRM",
    label: "CRM / Emissão",
    description:
      "Acesso exclusivo ao CRM de Demandas de Viagens (/admin/crm) para emissão de passagens e atendimento.",
    defaultModules: ["crm"],
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  PERSONALIZADO: {
    code: "PERSONALIZADO",
    label: "Personalizado",
    description:
      "Permissões definidas sob medida selecionando individualmente os módulos desejados.",
    defaultModules: ["crm"],
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  CUSTOMER: {
    code: "CUSTOMER",
    label: "Cliente",
    description: "Conta padrão de viajante/cliente sem acesso aos módulos internos.",
    defaultModules: [],
    badgeClass: "bg-zinc-100 text-zinc-600 border-zinc-200",
  },
};

export function sanitizeAdminModules(input?: unknown): AdminModule[] {
  if (!Array.isArray(input)) return [];
  const valid = new Set<AdminModule>();
  for (const item of input) {
    const val = String(item || "").trim().toLowerCase();
    if (val === "crm" || val === "gerenciamento" || val === "operacao") {
      valid.add(val);
    }
  }
  return Array.from(valid);
}

export function resolveEffectiveAdminAccess(input?: {
  email?: string | null;
  role?: string | null;
  adminProfile?: string | null;
  adminModules?: unknown;
} | null): {
  isAdminStaff: boolean;
  isSuperAdmin: boolean;
  adminProfile: AdminProfile;
  adminModules: AdminModule[];
} {
  if (!input) {
    return {
      isAdminStaff: false,
      isSuperAdmin: false,
      adminProfile: "CUSTOMER",
      adminModules: [],
    };
  }

  if (isMasterAdminEmail(input.email)) {
    return {
      isAdminStaff: true,
      isSuperAdmin: true,
      adminProfile: "SUPER_ADMIN",
      adminModules: [...ALL_ADMIN_MODULES],
    };
  }

  const rawProfile = String(input.adminProfile || "").trim().toUpperCase();
  const explicitModules = sanitizeAdminModules(input.adminModules);

  if (rawProfile === "SUPER_ADMIN") {
    return {
      isAdminStaff: true,
      isSuperAdmin: true,
      adminProfile: "SUPER_ADMIN",
      adminModules: [...ALL_ADMIN_MODULES],
    };
  }

  if (
    rawProfile === "GERENTE" ||
    rawProfile === "OPERADOR" ||
    rawProfile === "ATENDENTE_CRM" ||
    rawProfile === "PERSONALIZADO"
  ) {
    const profile = rawProfile as AdminProfile;
    const modules =
      explicitModules.length > 0
        ? explicitModules
        : [...ADMIN_PROFILE_META[profile].defaultModules];
    return {
      isAdminStaff: modules.length > 0,
      isSuperAdmin: false,
      adminProfile: profile,
      adminModules: modules,
    };
  }

  // Retrocompatibilidade: contas legadas com role === "ADMIN" sem admin_profile explícito
  if (String(input.role || "").toUpperCase() === "ADMIN") {
    return {
      isAdminStaff: true,
      isSuperAdmin: true,
      adminProfile: "SUPER_ADMIN",
      adminModules:
        explicitModules.length > 0 ? explicitModules : [...ALL_ADMIN_MODULES],
    };
  }

  return {
    isAdminStaff: false,
    isSuperAdmin: false,
    adminProfile: "CUSTOMER",
    adminModules: [],
  };
}

export function hasAdminModule(
  userOrSession:
    | {
        email?: string | null;
        role?: string | null;
        adminProfile?: string | null;
        adminModules?: unknown;
      }
    | null
    | undefined,
  module: AdminModule
): boolean {
  const access = resolveEffectiveAdminAccess(userOrSession);
  if (!access.isAdminStaff) return false;
  if (access.isSuperAdmin) return true;
  return access.adminModules.includes(module);
}
