import crypto from "crypto";
import fs from "fs";
import path from "path";
import {
  resolveEffectiveAdminAccess,
  type AdminModule,
  type AdminProfile,
} from "@/lib/adminRbac";
import type { FixedAwardRule } from "@/lib/fixedAwardTable";

export type AirlineKey =
  | "LATAM"
  | "GOL"
  | "AZUL"
  | "TAP"
  | "IBERIA"
  | "AMERICAN"
  | "AIRFRANCE";

export interface PricingRuleConfig {
  /**
   * Percentual de lucro sobre o Spread (diferença entre o Preço na Cia Aérea e o Custo em Milhas Sing).
   */
  profitShareOnSavingsPercent: number;
  /**
   * Valor de compra do milheiro (1.000 milhas) em R$ para cada companhia aérea.
   * `AZUL_PELO_MUNDO` define o milheiro separado para voos internacionais Azul Interline.
   * `COPA` define o milheiro opcional do Copa ConnectMiles quando sincronizado.
   * `OUTRAS` define a média padrão (R$ 80,00) para cias internacionais sem tabela própria.
   */
  mileCostPerThousand: Record<AirlineKey, number> & {
    AZUL_PELO_MUNDO?: number;
    COPA?: number;
    OUTRAS?: number;
  };
  fallbackMarkupPercent: number;
  fixedEmissionFeePerPassenger: number;
  childDiscountPercent: number;
  infantDiscountPercent: number;
  fixedAwardRules?: FixedAwardRule[];
  updatedAt: string;
}

export interface SearchHistoryItem {
  id: string;
  userId: string;
  userEmail: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  tripType: "ROUND_TRIP" | "ONE_WAY";
  adults: number;
  childrenAges: number[];
  cabinClass: string;
  lowestSingPrice: number;
  lowestAirlineDirectPrice: number;
  createdViaApi?: boolean;
  externalSource?: string;
  createdAt: string;
}

export interface PassengerDetailItem {
  typeLabel: string; // Ex: "Adulto 1", "Criança 1 (8 anos)"
  fullName: string;
  firstName?: string;
  lastName?: string;
  gender?: "M" | "F";
  documentCpfOrPassport: string;
  cpf?: string;
  passport?: string;
  passportExpiry?: string;
  email?: string;
  phone?: string;
  birthDate: string;
  frequentPassengerId?: string;
  saveAsFrequentPassenger?: boolean;
}

export interface FrequentPassengerItem {
  id: string;
  userEmail: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  cpf: string;
  email?: string;
  phone?: string;
  passport?: string;
  passportExpiry?: string;
  createdViaApi?: boolean;
  externalSource?: string;
  createdAt: string;
}

import type { PostSaleEventItem } from "@/lib/postSaleAdjustments";

export interface CrmAuditLogEntry {
  at: string;
  actorEmail: string;
  actorName: string;
  action: string;
  summary: string;
}

export interface PurchaseOrderItem {
  id: string;
  pnr: string;
  userId: string;
  userEmail: string;
  customerName: string;
  customerPhone: string;
  payerCpf?: string;
  flightCode: string;
  airline: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  outboundDepartureTime?: string;
  outboundArrivalTime?: string;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
  returnAirline?: string;
  returnFlightCode?: string;
  passengersSummary: string;
  passengersDetails?: PassengerDetailItem[];
  singTotalPrice: number;
  airlineDirectReferencePrice: number;
  savingsAmount: number;
  milesCostTotal?: number;
  singProfitAmount?: number;
  paymentMethod: "PIX" | "CREDIT_CARD" | "CORPORATE_INVOICE";
  status: "CONFIRMADO" | "EM_EMISSAO" | "CANCELADO";
  demandStatus?:
    | "SOLICITACAO_PENDENTE"
    | "SOLICITACAO_EM_ANDAMENTO"
    | "PENDENTE_PAGAMENTO"
    | "PAGAMENTO_REALIZADO"
    | "PEDIDO_FINALIZADO"
    | "CANCELADO";
  totalMilesRequired?: number;
  passengersCount?: number;
  originCity?: string;
  destinationCity?: string;
  milesSellerId?: string | null;
  milesSellerName?: string;
  milesSellerEmail?: string;
  milesSellerPixKey?: string;
  milesPurchaseAmountBrl?: number | null;
  milesSellerPaid?: boolean;
  milesSellerPaidAt?: string | null;
  assignedOperatorEmail?: string;
  lastUpdatedByEmail?: string;
  crmAuditLog?: CrmAuditLogEntry[];
  emissionDatetime?: string | null;
  finalAmountBrl?: number | null;
  pixKey?: string;
  pixBeneficiary?: string;
  pixCopyPaste?: string;
  trackingToken?: string;
  pixPaymentId?: string | null;
  pixQrCodeBase64?: string | null;
  pixExpiresAt?: string | null;
  pixPaidAt?: string | null;
  pixProvider?: string;
  cardCheckoutUrl?: string;
  cardPaymentId?: string | null;
  cardInstallments?: number;
  cardFeePercent?: number;
  cardTotalWithFeeBrl?: number | null;
  cardProvider?: string;
  cardPaidAt?: string | null;
  baggageSummary?: string;
  outboundStopsLabel?: string;
  returnStopsLabel?: string;
  checkinReminderSentAt?: string | null;
  returnCheckinReminderSentAt?: string | null;
  postSaleEvents?: PostSaleEventItem[];
  clientExtraFeeBrl?: number;
  clientRefundBrl?: number;
  supplierAdjustmentBrl?: number;
  paymentConfirmedWaSentAt?: string | null;
  ticketIssuedWaSentAt?: string | null;
  postTripNpsSentAt?: string | null;
  crmNotes?: string;
  whatsappPaymentSentAt?: string | null;
  updatedAt?: string;
  createdAt: string;
}

export function generateTrackingToken(): string {
  return `trk_${crypto.randomBytes(12).toString("hex")}`;
}

export interface FeaturedShowItem {
  id: string;
  title: string;
  artistOrTour: string;
  venueName: string;
  city: string;
  destinationIata: string;
  eventDateLabel: string;
  suggestedDepartureDate: string;
  suggestedReturnDate: string;
  categoryBadge: string;
  imageUrl?: string;
  active: boolean;
  createdAt?: string;
}

export interface PriceAlertLeadItem {
  id: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail: string;
  showOrEventName: string;
  originIata: string;
  destinationIata: string;
  targetMonthOrDate: string;
  targetDepartureDate?: string;
  targetReturnDate?: string;
  lastCheckedAt?: string;
  lowestSeenPrice?: number | null;
  baselinePrice?: number | null;
  alertTriggered?: boolean;
  triggeredAt?: string;
  lastCheckSource?: string;
  status: "NOVO" | "ATENDIDO" | "CONVERTIDO";
  createdAt: string;
}

export interface UserAccount {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  birthDate?: string;
  cpf?: string;
  passport?: string;
  passportExpiry?: string;
  email: string;
  passwordHash: string;
  phone: string;
  role: "CUSTOMER" | "ADMIN";
  adminProfile?: AdminProfile;
  adminModules?: AdminModule[];
  authProvider?: "EMAIL" | "GOOGLE" | "APPLE";
  avatarUrl?: string;
  emailVerified?: boolean;
  verificationCode?: string;
  verifiedAt?: string;
  createdViaApi?: boolean;
  externalSource?: string;
  apiOnboardingToken?: string | null;
  apiOnboardingExpiresAt?: string | null;
  createdAt: string;
}

export const SUPER_ADMIN_EMAILS = [
  "donaldson.nunes@gmail.com",
  "admin@singviagens.com.br",
];

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return SUPER_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export interface DatabaseSchema {
  pricingConfig: PricingRuleConfig;
  users: UserAccount[];
  searchHistory: SearchHistoryItem[];
  orders: PurchaseOrderItem[];
}

// Conexão Oficial Supabase (Região sa-east-1 São Paulo)
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://lbbjgxvbjbsoaglsccun.supabase.co";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxiYmpneHZiamJzb2FnbHNjY3VuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3MDE1MDQsImV4cCI6MjExMDI3NzUwNH0.44rc-OXXvzjw6HCCkIOl3rdXEPQn55e2IfLHQ-RHq-E";

// Em produção com RLS fechado, usa automaticamente SUPABASE_SERVICE_ROLE_KEY somente no servidor
export const SUPABASE_SERVER_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || SUPABASE_KEY;

export function buildSupabaseServerHeaders(
  extra?: Record<string, string>
): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || SUPABASE_KEY;
  const isNewSecretKey = key.startsWith("sb_secret_");
  return {
    apikey: key,
    ...(isNewSecretKey ? {} : { Authorization: `Bearer ${key}` }),
    "Content-Type": "application/json",
    ...extra,
  };
}

function supabaseHeaders(extra?: Record<string, string>): Record<string, string> {
  return buildSupabaseServerHeaders(extra);
}

const DB_FILE_PATH = path.join(process.cwd(), "src", "data", "db.json");

export const DEFAULT_DB: DatabaseSchema = {
  pricingConfig: {
    profitShareOnSavingsPercent: 50,
    mileCostPerThousand: {
      LATAM: 24.5,
      GOL: 17.5,
      AZUL: 21.0,
      AZUL_PELO_MUNDO: 22.0,
      TAP: 42.0,
      IBERIA: 51.0,
      AMERICAN: 68.0,
      AIRFRANCE: 54.0,
      OUTRAS: 80.0,
    },
    fallbackMarkupPercent: 10,
    fixedEmissionFeePerPassenger: 0,
    childDiscountPercent: 25,
    infantDiscountPercent: 85,
    updatedAt: new Date().toISOString(),
  },
  users: [
    {
      id: "usr-donaldson-admin",
      name: "Donaldson Nunes",
      email: "donaldson.nunes@gmail.com",
      passwordHash: process.env.ADMIN_DEFAULT_PASSWORD || "",
      phone: "(48) 99180-7905",
      role: "ADMIN",
      authProvider: "GOOGLE",
      createdAt: "2026-11-14T09:00:00.000Z",
    },
    {
      id: "usr-admin-1",
      name: "Diretoria Sing Viagens (Admin)",
      email: "admin@singviagens.com.br",
      passwordHash: process.env.ADMIN_DEFAULT_PASSWORD || "",
      phone: "(48) 99180-7905",
      role: "ADMIN",
      authProvider: "EMAIL",
      createdAt: "2026-11-14T10:00:00.000Z",
    },
    {
      id: "usr-demo-1",
      name: "Cliente VIP Sing",
      email: "cliente@singviagens.com.br",
      passwordHash: process.env.DEMO_USER_PASSWORD || "",
      phone: "(11) 98888-7777",
      role: "CUSTOMER",
      authProvider: "EMAIL",
      createdAt: "2026-11-14T11:00:00.000Z",
    },
  ],
  searchHistory: [
    {
      id: "sch-demo-1",
      userId: "usr-demo-1",
      userEmail: "cliente@singviagens.com.br",
      origin: "GRU",
      destination: "GIG",
      departureDate: "2026-12-10",
      returnDate: "2026-12-14",
      tripType: "ROUND_TRIP",
      adults: 2,
      childrenAges: [8],
      cabinClass: "ECONOMY",
      lowestSingPrice: 1250.0,
      lowestAirlineDirectPrice: 1500.0,
      createdAt: "2026-11-14T15:20:00.000Z",
    },
    {
      id: "sch-demo-2",
      userId: "usr-demo-1",
      userEmail: "cliente@singviagens.com.br",
      origin: "GRU",
      destination: "LIS",
      departureDate: "2027-05-15",
      returnDate: "2027-05-26",
      tripType: "ROUND_TRIP",
      adults: 2,
      childrenAges: [],
      cabinClass: "ECONOMY",
      lowestSingPrice: 8250.0,
      lowestAirlineDirectPrice: 9800.0,
      createdAt: "2026-11-14T16:45:00.000Z",
    },
  ],
  orders: [
    {
      id: "ord-demo-1",
      pnr: "SNG84K",
      userId: "usr-demo-1",
      userEmail: "cliente@singviagens.com.br",
      customerName: "Cliente VIP Sing",
      customerPhone: "(11) 98888-7777",
      flightCode: "LA3418",
      airline: "LATAM Airlines",
      origin: "GRU",
      destination: "GIG",
      departureDate: "2026-12-10",
      returnDate: "2026-12-14",
      passengersSummary: "2 Adultos, 1 Criança (8 anos)",
      singTotalPrice: 1250.0,
      airlineDirectReferencePrice: 1500.0,
      savingsAmount: 250.0,
      paymentMethod: "PIX",
      status: "CONFIRMADO",
      createdAt: "2026-11-14T15:35:00.000Z",
    },
  ],
};

export function readDb(): DatabaseSchema {
  try {
    if (!fs.existsSync(DB_FILE_PATH)) {
      return DEFAULT_DB;
    }
    const raw = fs.readFileSync(DB_FILE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    const mergedPricing: PricingRuleConfig = {
      ...DEFAULT_DB.pricingConfig,
      ...(parsed.pricingConfig || {}),
      mileCostPerThousand: {
        ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
        ...(parsed.pricingConfig?.mileCostPerThousand || {}),
      },
    };
    return {
      pricingConfig: mergedPricing,
      users: parsed.users || DEFAULT_DB.users,
      searchHistory: parsed.searchHistory || DEFAULT_DB.searchHistory,
      orders: parsed.orders || DEFAULT_DB.orders,
    };
  } catch {
    return DEFAULT_DB;
  }
}

export function writeDb(data: DatabaseSchema): void {
  try {
    fs.mkdirSync(path.dirname(DB_FILE_PATH), { recursive: true });
    fs.writeFileSync(DB_FILE_PATH, JSON.stringify(data, null, 2), "utf-8");
  } catch {
    // Em ambiente Serverless (Vercel), a persistência principal ocorre no Supabase
  }
}

/**
 * Leitura ultrarrápida apenas da regra de precificação (1 linha, cache 30s em memória),
 * evitando baixar pedidos e usuários inteiros do Supabase a cada busca de voos.
 */
let _pricingCache: { value: PricingRuleConfig; expiresAt: number } | null = null;

export async function fetchPricingConfigFromSupabase(): Promise<PricingRuleConfig> {
  if (_pricingCache && _pricingCache.expiresAt > Date.now()) {
    return _pricingCache.value;
  }
  const fallback = readDb().pricingConfig;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/pricing_rules?id=eq.default&select=*`,
      {
        headers: supabaseHeaders(),
        cache: "no-store",
      }
    );
    const rows = res.ok ? await res.json() : [];
    const pRow = Array.isArray(rows) ? rows[0] : null;
    const config: PricingRuleConfig = pRow
      ? {
          profitShareOnSavingsPercent: Number(
            pRow.profit_share_on_savings_percent ?? 50
          ),
          mileCostPerThousand: {
            ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
            ...(pRow.mile_cost_per_thousand || {}),
          },
          fallbackMarkupPercent: Number(pRow.fallback_markup_percent ?? 10),
          fixedEmissionFeePerPassenger: Number(
            pRow.fixed_emission_fee_per_passenger ?? 0
          ),
          childDiscountPercent: Number(pRow.child_discount_percent ?? 25),
          infantDiscountPercent: Number(pRow.infant_discount_percent ?? 85),
          fixedAwardRules: Array.isArray(pRow.fixed_award_rules)
            ? pRow.fixed_award_rules
            : undefined,
          updatedAt: pRow.updated_at || new Date().toISOString(),
        }
      : fallback;
    _pricingCache = { value: config, expiresAt: Date.now() + 30_000 };
    return config;
  } catch {
    return fallback;
  }
}

/**
 * Funções Assíncronas Integradas ao Supabase PostgreSQL (sa-east-1)
 */
export async function fetchDatabaseFromSupabase(): Promise<DatabaseSchema> {
  const fallback = readDb();
  try {
    const [pricingRes, usersRes, searchRes, ordersRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/pricing_rules?id=eq.default&select=*`, {
        headers: supabaseHeaders(),
        cache: "no-store",
      }),
      fetch(`${SUPABASE_URL}/rest/v1/users?select=*&order=created_at.asc`, {
        headers: supabaseHeaders(),
        cache: "no-store",
      }),
      fetch(
        `${SUPABASE_URL}/rest/v1/search_history?select=*&order=created_at.desc&limit=30`,
        {
          headers: supabaseHeaders(),
          cache: "no-store",
        }
      ),
      fetch(`${SUPABASE_URL}/rest/v1/orders?select=*&order=created_at.desc&limit=50`, {
        headers: supabaseHeaders(),
        cache: "no-store",
      }),
    ]);

    const pricingRows = pricingRes.ok ? await pricingRes.json() : [];
    const userRows = usersRes.ok ? await usersRes.json() : [];
    const searchRows = searchRes.ok ? await searchRes.json() : [];
    const orderRows = ordersRes.ok ? await ordersRes.json() : [];

    const pRow = pricingRows[0];
    const pricingConfig: PricingRuleConfig = pRow
      ? {
          profitShareOnSavingsPercent: Number(pRow.profit_share_on_savings_percent ?? 50),
          mileCostPerThousand: {
            ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
            ...(pRow.mile_cost_per_thousand || {}),
          },
          fallbackMarkupPercent: Number(pRow.fallback_markup_percent ?? 10),
          fixedEmissionFeePerPassenger: Number(pRow.fixed_emission_fee_per_passenger ?? 0),
          childDiscountPercent: Number(pRow.child_discount_percent ?? 25),
          infantDiscountPercent: Number(pRow.infant_discount_percent ?? 85),
          fixedAwardRules: Array.isArray(pRow.fixed_award_rules)
            ? pRow.fixed_award_rules
            : undefined,
          updatedAt: pRow.updated_at || new Date().toISOString(),
        }
      : fallback.pricingConfig;

    const users: UserAccount[] =
      Array.isArray(userRows) && userRows.length > 0
        ? userRows.map((u: any) => {
            const access = resolveEffectiveAdminAccess({
              email: u.email,
              role: u.role,
              adminProfile: u.admin_profile,
              adminModules: u.admin_modules,
            });
            return {
              id: u.id,
              name: u.name,
              firstName: u.first_name || "",
              lastName: u.last_name || "",
              birthDate: u.birth_date || "",
              cpf: u.cpf || "",
              passport: u.passport || "",
              passportExpiry: u.passport_expiry || "",
              email: u.email,
              passwordHash: u.password_hash,
              phone: u.phone || "",
              role: access.isAdminStaff ? "ADMIN" : "CUSTOMER",
              adminProfile: access.adminProfile,
              adminModules: access.adminModules,
              authProvider: u.auth_provider || "EMAIL",
              avatarUrl: u.avatar_url || undefined,
              emailVerified:
                typeof u.email_verified === "boolean"
                  ? u.email_verified
                  : isSuperAdminEmail(u.email) || u.auth_provider !== "EMAIL",
              verificationCode: u.verification_code || "",
              verifiedAt: u.verified_at || undefined,
              createdViaApi: Boolean(u.created_via_api),
              externalSource: u.external_source || "",
              apiOnboardingToken: u.api_onboarding_token || null,
              apiOnboardingExpiresAt: u.api_onboarding_expires_at || null,
              createdAt: u.created_at,
            };
          })
        : fallback.users;

    const searchHistory: SearchHistoryItem[] =
      searchRes.ok && Array.isArray(searchRows)
        ? searchRows.map((s: any) => ({
            id: s.id,
            userId: s.user_id,
            userEmail: s.user_email,
            origin: s.origin,
            destination: s.destination,
            departureDate: s.departure_date,
            returnDate: s.return_date || undefined,
            tripType: s.trip_type === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP",
            adults: Number(s.adults || 1),
            childrenAges: Array.isArray(s.children_ages) ? s.children_ages : [],
            cabinClass: s.cabin_class || "ECONOMY",
            lowestSingPrice: Number(s.lowest_sing_price || 0),
            lowestAirlineDirectPrice: Number(s.lowest_airline_direct_price || 0),
            createdViaApi: Boolean(s.created_via_api),
            externalSource: s.external_source || "",
            createdAt: s.created_at,
          }))
        : fallback.searchHistory;

    const orders: PurchaseOrderItem[] =
      ordersRes.ok && Array.isArray(orderRows)
        ? orderRows.map((o: any) => {
            const singTotal = Number(o.sing_total_price || 0);
            const savings = Number(o.savings_amount || 0);
            const profit = Number(o.sing_profit_amount ?? savings);
            const milesCost = Number(
              o.miles_cost_total ?? Math.max(0, singTotal - profit)
            );
            return {
              id: o.id,
              pnr: o.pnr,
              userId: o.user_id,
              userEmail: o.user_email,
              customerName: o.customer_name,
              customerPhone: o.customer_phone,
              payerCpf: o.payer_cpf || "",
              flightCode: o.flight_code,
              airline: o.airline,
              origin: o.origin,
              destination: o.destination,
              departureDate: o.departure_date,
              returnDate: o.return_date || undefined,
              outboundDepartureTime: o.outbound_departure_time || "",
              outboundArrivalTime: o.outbound_arrival_time || "",
              returnDepartureTime: o.return_departure_time || "",
              returnArrivalTime: o.return_arrival_time || "",
              returnAirline: o.return_airline || "",
              returnFlightCode: o.return_flight_code || "",
              passengersSummary: o.passengers_summary,
              passengersDetails: Array.isArray(o.passengers_details)
                ? o.passengers_details
                : [],
              singTotalPrice: singTotal,
              airlineDirectReferencePrice: Number(
                o.airline_direct_reference_price || 0
              ),
              savingsAmount: savings,
              milesCostTotal: milesCost,
              singProfitAmount: profit,
              paymentMethod: o.payment_method || "PIX",
              status: o.status || "EM_EMISSAO",
              demandStatus: o.demand_status || undefined,
              totalMilesRequired: Number(o.total_miles_required || 0),
              passengersCount: Number(
                o.passengers_count ||
                  (Array.isArray(o.passengers_details) && o.passengers_details.length > 0
                    ? o.passengers_details.length
                    : 1)
              ),
              originCity: o.origin_city || o.origin || "",
              destinationCity: o.destination_city || o.destination || "",
              milesSellerId: o.miles_seller_id || null,
              milesSellerName: o.miles_seller_name || "",
              milesSellerEmail: o.miles_seller_email || "",
              milesSellerPixKey: o.miles_seller_pix_key || "",
              milesPurchaseAmountBrl:
                o.miles_purchase_amount_brl !== null &&
                o.miles_purchase_amount_brl !== undefined
                  ? Number(o.miles_purchase_amount_brl)
                  : milesCost,
              milesSellerPaid: Boolean(o.miles_seller_paid),
              milesSellerPaidAt: o.miles_seller_paid_at || null,
              assignedOperatorEmail: o.assigned_operator_email || "",
              lastUpdatedByEmail: o.last_updated_by_email || "",
              crmAuditLog: Array.isArray(o.crm_audit_log) ? o.crm_audit_log : [],
              emissionDatetime: o.emission_datetime || null,
              finalAmountBrl:
                o.final_amount_brl !== null && o.final_amount_brl !== undefined
                  ? Number(o.final_amount_brl)
                  : singTotal,
              pixKey: o.pix_key || "",
              pixBeneficiary: o.pix_beneficiary || "",
              pixCopyPaste: o.pix_copy_paste || "",
              trackingToken: o.tracking_token || "",
              pixPaymentId: o.pix_payment_id || null,
              pixQrCodeBase64: o.pix_qr_code_base64 || null,
              pixExpiresAt: o.pix_expires_at || null,
              pixPaidAt: o.pix_paid_at || null,
              pixProvider: o.pix_provider || "",
              cardCheckoutUrl: o.card_checkout_url || "",
              cardPaymentId: o.card_payment_id || null,
              cardInstallments: Number(o.card_installments || 1),
              cardFeePercent: Number(o.card_fee_percent || 0),
              cardTotalWithFeeBrl:
                o.card_total_with_fee_brl !== null &&
                o.card_total_with_fee_brl !== undefined
                  ? Number(o.card_total_with_fee_brl)
                  : null,
              cardProvider: o.card_provider || "",
              cardPaidAt: o.card_paid_at || null,
              baggageSummary: o.baggage_summary || "Mala de mão 10kg + item pessoal",
              outboundStopsLabel: o.outbound_stops_label || "",
              returnStopsLabel: o.return_stops_label || "",
              checkinReminderSentAt: o.checkin_reminder_sent_at || null,
              returnCheckinReminderSentAt: o.return_checkin_reminder_sent_at || null,
              postSaleEvents: Array.isArray(o.post_sale_events)
                ? o.post_sale_events
                : [],
              clientExtraFeeBrl: Number(o.client_extra_fee_brl || 0),
              clientRefundBrl: Number(o.client_refund_brl || 0),
              supplierAdjustmentBrl: Number(o.supplier_adjustment_brl || 0),
              paymentConfirmedWaSentAt: o.payment_confirmed_wa_sent_at || null,
              ticketIssuedWaSentAt: o.ticket_issued_wa_sent_at || null,
              postTripNpsSentAt: o.post_trip_nps_sent_at || null,
              crmNotes: o.crm_notes || "",
              whatsappPaymentSentAt: o.whatsapp_payment_sent_at || null,
              updatedAt: o.updated_at || o.created_at,
              createdAt: o.created_at,
            };
          })
        : fallback.orders;

    return { pricingConfig, users, searchHistory, orders };
  } catch (err) {
    console.error("Supabase fetch fallback to local:", err);
    return fallback;
  }
}

export async function savePricingToSupabase(config: PricingRuleConfig): Promise<void> {
  _pricingCache = { value: config, expiresAt: Date.now() + 30_000 };
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/pricing_rules?id=eq.default`, {
      method: "PATCH",
      headers: supabaseHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        profit_share_on_savings_percent: config.profitShareOnSavingsPercent,
        mile_cost_per_thousand: config.mileCostPerThousand,
        fallback_markup_percent: config.fallbackMarkupPercent,
        fixed_emission_fee_per_passenger: config.fixedEmissionFeePerPassenger,
        child_discount_percent: config.childDiscountPercent,
        infant_discount_percent: config.infantDiscountPercent,
        ...(config.fixedAwardRules !== undefined
          ? { fixed_award_rules: config.fixedAwardRules }
          : {}),
        updated_at: config.updatedAt,
      }),
    });
  } catch (err) {
    console.error("Failed to save pricing to Supabase:", err);
  }
}

export async function insertSearchHistoryToSupabase(
  item: SearchHistoryItem
): Promise<void> {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/search_history`, {
      method: "POST",
      headers: supabaseHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        id: item.id,
        user_id: item.userId,
        user_email: item.userEmail,
        origin: item.origin,
        destination: item.destination,
        departure_date: item.departureDate,
        return_date: item.returnDate || null,
        trip_type: item.tripType,
        adults: item.adults,
        children_ages: item.childrenAges,
        cabin_class: item.cabinClass,
        lowest_sing_price: item.lowestSingPrice,
        lowest_airline_direct_price: item.lowestAirlineDirectPrice,
        created_via_api: Boolean(item.createdViaApi),
        external_source: item.externalSource || "",
        created_at: item.createdAt,
      }),
    });
  } catch (err) {
    console.error("Failed to insert search history to Supabase:", err);
  }
}

export async function insertUserToSupabase(user: UserAccount): Promise<{ ok: boolean; error?: string }> {
  try {
    const effectiveAccess = resolveEffectiveAdminAccess({
      email: user.email,
      role: user.role,
      adminProfile: user.adminProfile,
      adminModules: user.adminModules,
    });
    const res = await fetch(`${SUPABASE_URL}/rest/v1/users?on_conflict=email`, {
      method: "POST",
      headers: supabaseHeaders({
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify({
        id: user.id,
        name: user.name,
        first_name: user.firstName || "",
        last_name: user.lastName || "",
        birth_date: user.birthDate || "",
        cpf: user.cpf || "",
        passport: user.passport || "",
        passport_expiry: user.passportExpiry || "",
        email: user.email,
        password_hash: user.passwordHash,
        phone: user.phone,
        role: effectiveAccess.isAdminStaff ? "ADMIN" : "CUSTOMER",
        admin_profile: effectiveAccess.adminProfile,
        admin_modules: effectiveAccess.adminModules,
        auth_provider: user.authProvider || "EMAIL",
        avatar_url: user.avatarUrl || null,
        email_verified:
          typeof user.emailVerified === "boolean"
            ? user.emailVerified
            : isSuperAdminEmail(user.email) || user.authProvider !== "EMAIL",
        verification_code: user.verificationCode || "",
        verified_at: user.verifiedAt || null,
        created_via_api: Boolean(user.createdViaApi),
        external_source: user.externalSource || "",
        api_onboarding_token: user.apiOnboardingToken ?? null,
        api_onboarding_expires_at: user.apiOnboardingExpiresAt ?? null,
        created_at: user.createdAt,
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      console.error(`[Supabase] insertUserToSupabase HTTP ${res.status}: ${errTxt}`);
      return { ok: false, error: `HTTP ${res.status}: ${errTxt}` };
    }
    return { ok: true };
  } catch (err) {
    console.error("Failed to insert user to Supabase:", err);
    return { ok: false, error: err instanceof Error ? err.message : "Erro ao salvar usuário" };
  }
}

export async function insertOrderToSupabase(order: PurchaseOrderItem): Promise<void> {
  try {
    const profit = order.singProfitAmount ?? order.savingsAmount;
    const milesCost =
      order.milesCostTotal ?? Math.max(0, order.singTotalPrice - profit);
    await fetch(`${SUPABASE_URL}/rest/v1/orders`, {
      method: "POST",
      headers: supabaseHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        id: order.id,
        pnr: order.pnr,
        user_id: order.userId,
        user_email: order.userEmail,
        customer_name: order.customerName,
        customer_phone: order.customerPhone,
        payer_cpf: order.payerCpf || "",
        flight_code: order.flightCode,
        airline: order.airline,
        origin: order.origin,
        destination: order.destination,
        departure_date: order.departureDate,
        return_date: order.returnDate || null,
        outbound_departure_time: order.outboundDepartureTime || "",
        outbound_arrival_time: order.outboundArrivalTime || "",
        return_departure_time: order.returnDepartureTime || "",
        return_arrival_time: order.returnArrivalTime || "",
        return_airline: order.returnAirline || "",
        return_flight_code: order.returnFlightCode || "",
        passengers_summary: order.passengersSummary,
        passengers_details: order.passengersDetails || [],
        sing_total_price: order.singTotalPrice,
        airline_direct_reference_price: order.airlineDirectReferencePrice,
        savings_amount: order.savingsAmount,
        miles_cost_total: milesCost,
        sing_profit_amount: profit,
        payment_method: order.paymentMethod,
        status: order.status,
        demand_status: order.demandStatus || "SOLICITACAO_PENDENTE",
        total_miles_required: Math.round(Number(order.totalMilesRequired || 0)),
        passengers_count: Math.max(
          1,
          Number(
            order.passengersCount ||
              (Array.isArray(order.passengersDetails)
                ? order.passengersDetails.length
                : 1)
          )
        ),
        origin_city: order.originCity || order.origin,
        destination_city: order.destinationCity || order.destination,
        miles_seller_id: order.milesSellerId || null,
        miles_seller_name: order.milesSellerName || "",
        miles_seller_email: order.milesSellerEmail || "",
        miles_seller_pix_key: order.milesSellerPixKey || "",
        miles_purchase_amount_brl:
          order.milesPurchaseAmountBrl !== undefined &&
          order.milesPurchaseAmountBrl !== null
            ? Number(order.milesPurchaseAmountBrl)
            : milesCost,
        miles_seller_paid: Boolean(order.milesSellerPaid),
        miles_seller_paid_at: order.milesSellerPaidAt || null,
        assigned_operator_email: order.assignedOperatorEmail || "",
        last_updated_by_email: order.lastUpdatedByEmail || "",
        crm_audit_log: Array.isArray(order.crmAuditLog) ? order.crmAuditLog : [],
        emission_datetime: order.emissionDatetime || null,
        final_amount_brl:
          order.finalAmountBrl !== undefined && order.finalAmountBrl !== null
            ? Number(order.finalAmountBrl)
            : order.singTotalPrice,
        pix_key: order.pixKey || "",
        pix_beneficiary: order.pixBeneficiary || "",
        pix_copy_paste: order.pixCopyPaste || "",
        tracking_token: order.trackingToken || generateTrackingToken(),
        pix_payment_id: order.pixPaymentId || null,
        pix_qr_code_base64: order.pixQrCodeBase64 || null,
        pix_expires_at: order.pixExpiresAt || null,
        pix_paid_at: order.pixPaidAt || null,
        pix_provider: order.pixProvider || "",
        card_checkout_url: order.cardCheckoutUrl || "",
        card_payment_id: order.cardPaymentId || null,
        card_installments: Number(order.cardInstallments || 1),
        card_fee_percent: Number(order.cardFeePercent || 0),
        card_total_with_fee_brl:
          order.cardTotalWithFeeBrl !== undefined &&
          order.cardTotalWithFeeBrl !== null
            ? Number(order.cardTotalWithFeeBrl)
            : null,
        card_provider: order.cardProvider || "",
        card_paid_at: order.cardPaidAt || null,
        baggage_summary: order.baggageSummary || "Mala de mão 10kg + item pessoal",
        outbound_stops_label: order.outboundStopsLabel || "",
        return_stops_label: order.returnStopsLabel || "",
        checkin_reminder_sent_at: order.checkinReminderSentAt || null,
        return_checkin_reminder_sent_at: order.returnCheckinReminderSentAt || null,
        crm_notes: order.crmNotes || "",
        whatsapp_payment_sent_at: order.whatsappPaymentSentAt || null,
        updated_at: order.updatedAt || order.createdAt,
        created_at: order.createdAt,
      }),
    });
  } catch (err) {
    console.error("Failed to insert order to Supabase:", err);
  }
}

export async function updateOrderCrmInSupabase(
  orderId: string,
  patch: {
    demandStatus?: string;
    status?: "CONFIRMADO" | "EM_EMISSAO" | "CANCELADO";
    pnr?: string;
    flightCode?: string;
    departureDate?: string;
    returnDate?: string | null;
    outboundDepartureTime?: string;
    outboundArrivalTime?: string;
    returnDepartureTime?: string;
    returnArrivalTime?: string;
    returnAirline?: string;
    returnFlightCode?: string;
    totalMilesRequired?: number;
    milesSellerId?: string | null;
    milesSellerName?: string;
    milesSellerEmail?: string;
    milesSellerPixKey?: string;
    milesPurchaseAmountBrl?: number | null;
    milesSellerPaid?: boolean;
    milesSellerPaidAt?: string | null;
    assignedOperatorEmail?: string;
    lastUpdatedByEmail?: string;
    crmAuditLog?: CrmAuditLogEntry[];
    milesCostTotal?: number;
    singProfitAmount?: number;
    emissionDatetime?: string | null;
    finalAmountBrl?: number | null;
    singTotalPrice?: number;
    savingsAmount?: number;
    pixKey?: string;
    pixBeneficiary?: string;
    pixCopyPaste?: string;
    trackingToken?: string;
    pixPaymentId?: string | null;
    pixQrCodeBase64?: string | null;
    pixExpiresAt?: string | null;
    pixPaidAt?: string | null;
    pixProvider?: string;
    cardCheckoutUrl?: string;
    cardPaymentId?: string | null;
    cardInstallments?: number;
    cardFeePercent?: number;
    cardTotalWithFeeBrl?: number | null;
    cardProvider?: string;
    cardPaidAt?: string | null;
    paymentMethod?: "PIX" | "CREDIT_CARD" | "CORPORATE_INVOICE";
    baggageSummary?: string;
    outboundStopsLabel?: string;
    returnStopsLabel?: string;
    checkinReminderSentAt?: string | null;
    returnCheckinReminderSentAt?: string | null;
    postSaleEvents?: PostSaleEventItem[];
    clientExtraFeeBrl?: number;
    clientRefundBrl?: number;
    supplierAdjustmentBrl?: number;
    paymentConfirmedWaSentAt?: string | null;
    ticketIssuedWaSentAt?: string | null;
    postTripNpsSentAt?: string | null;
    crmNotes?: string;
    whatsappPaymentSentAt?: string | null;
  }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.demandStatus !== undefined) payload.demand_status = patch.demandStatus;
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.pnr !== undefined) payload.pnr = patch.pnr;
    if (patch.flightCode !== undefined) payload.flight_code = patch.flightCode;
    if (patch.departureDate !== undefined) payload.departure_date = patch.departureDate;
    if (patch.returnDate !== undefined) payload.return_date = patch.returnDate;
    if (patch.outboundDepartureTime !== undefined)
      payload.outbound_departure_time = patch.outboundDepartureTime;
    if (patch.outboundArrivalTime !== undefined)
      payload.outbound_arrival_time = patch.outboundArrivalTime;
    if (patch.returnDepartureTime !== undefined)
      payload.return_departure_time = patch.returnDepartureTime;
    if (patch.returnArrivalTime !== undefined)
      payload.return_arrival_time = patch.returnArrivalTime;
    if (patch.returnAirline !== undefined)
      payload.return_airline = patch.returnAirline;
    if (patch.returnFlightCode !== undefined)
      payload.return_flight_code = patch.returnFlightCode;
    if (patch.totalMilesRequired !== undefined)
      payload.total_miles_required = Math.max(0, Math.round(patch.totalMilesRequired));
    if (patch.milesSellerId !== undefined)
      payload.miles_seller_id = patch.milesSellerId;
    if (patch.milesSellerName !== undefined)
      payload.miles_seller_name = patch.milesSellerName;
    if (patch.milesSellerEmail !== undefined)
      payload.miles_seller_email = patch.milesSellerEmail;
    if (patch.milesSellerPixKey !== undefined)
      payload.miles_seller_pix_key = patch.milesSellerPixKey;
    if (patch.milesPurchaseAmountBrl !== undefined)
      payload.miles_purchase_amount_brl = patch.milesPurchaseAmountBrl;
    if (patch.milesSellerPaid !== undefined)
      payload.miles_seller_paid = patch.milesSellerPaid;
    if (patch.milesSellerPaidAt !== undefined)
      payload.miles_seller_paid_at = patch.milesSellerPaidAt;
    if (patch.assignedOperatorEmail !== undefined)
      payload.assigned_operator_email = patch.assignedOperatorEmail;
    if (patch.lastUpdatedByEmail !== undefined)
      payload.last_updated_by_email = patch.lastUpdatedByEmail;
    if (patch.crmAuditLog !== undefined)
      payload.crm_audit_log = patch.crmAuditLog;
    if (patch.milesCostTotal !== undefined)
      payload.miles_cost_total = patch.milesCostTotal;
    if (patch.singProfitAmount !== undefined)
      payload.sing_profit_amount = patch.singProfitAmount;
    if (patch.emissionDatetime !== undefined)
      payload.emission_datetime = patch.emissionDatetime;
    if (patch.finalAmountBrl !== undefined)
      payload.final_amount_brl = patch.finalAmountBrl;
    if (patch.singTotalPrice !== undefined)
      payload.sing_total_price = patch.singTotalPrice;
    if (patch.savingsAmount !== undefined)
      payload.savings_amount = patch.savingsAmount;
    if (patch.pixKey !== undefined) payload.pix_key = patch.pixKey;
    if (patch.pixBeneficiary !== undefined)
      payload.pix_beneficiary = patch.pixBeneficiary;
    if (patch.pixCopyPaste !== undefined)
      payload.pix_copy_paste = patch.pixCopyPaste;
    if (patch.trackingToken !== undefined)
      payload.tracking_token = patch.trackingToken;
    if (patch.pixPaymentId !== undefined)
      payload.pix_payment_id = patch.pixPaymentId;
    if (patch.pixQrCodeBase64 !== undefined)
      payload.pix_qr_code_base64 = patch.pixQrCodeBase64;
    if (patch.pixExpiresAt !== undefined)
      payload.pix_expires_at = patch.pixExpiresAt;
    if (patch.pixPaidAt !== undefined)
      payload.pix_paid_at = patch.pixPaidAt;
    if (patch.pixProvider !== undefined)
      payload.pix_provider = patch.pixProvider;
    if (patch.cardCheckoutUrl !== undefined)
      payload.card_checkout_url = patch.cardCheckoutUrl;
    if (patch.cardPaymentId !== undefined)
      payload.card_payment_id = patch.cardPaymentId;
    if (patch.cardInstallments !== undefined)
      payload.card_installments = Math.max(1, Math.min(12, Math.round(patch.cardInstallments)));
    if (patch.cardFeePercent !== undefined)
      payload.card_fee_percent = patch.cardFeePercent;
    if (patch.cardTotalWithFeeBrl !== undefined)
      payload.card_total_with_fee_brl = patch.cardTotalWithFeeBrl;
    if (patch.cardProvider !== undefined)
      payload.card_provider = patch.cardProvider;
    if (patch.cardPaidAt !== undefined)
      payload.card_paid_at = patch.cardPaidAt;
    if (patch.paymentMethod !== undefined)
      payload.payment_method = patch.paymentMethod;
    if (patch.baggageSummary !== undefined)
      payload.baggage_summary = patch.baggageSummary;
    if (patch.outboundStopsLabel !== undefined)
      payload.outbound_stops_label = patch.outboundStopsLabel;
    if (patch.returnStopsLabel !== undefined)
      payload.return_stops_label = patch.returnStopsLabel;
    if (patch.checkinReminderSentAt !== undefined)
      payload.checkin_reminder_sent_at = patch.checkinReminderSentAt;
    if (patch.returnCheckinReminderSentAt !== undefined)
      payload.return_checkin_reminder_sent_at = patch.returnCheckinReminderSentAt;
    if (patch.postSaleEvents !== undefined)
      payload.post_sale_events = patch.postSaleEvents;
    if (patch.clientExtraFeeBrl !== undefined)
      payload.client_extra_fee_brl = patch.clientExtraFeeBrl;
    if (patch.clientRefundBrl !== undefined)
      payload.client_refund_brl = patch.clientRefundBrl;
    if (patch.supplierAdjustmentBrl !== undefined)
      payload.supplier_adjustment_brl = patch.supplierAdjustmentBrl;
    if (patch.paymentConfirmedWaSentAt !== undefined)
      payload.payment_confirmed_wa_sent_at = patch.paymentConfirmedWaSentAt;
    if (patch.ticketIssuedWaSentAt !== undefined)
      payload.ticket_issued_wa_sent_at = patch.ticketIssuedWaSentAt;
    if (patch.postTripNpsSentAt !== undefined)
      payload.post_trip_nps_sent_at = patch.postTripNpsSentAt;
    if (patch.crmNotes !== undefined) payload.crm_notes = patch.crmNotes;
    if (patch.whatsappPaymentSentAt !== undefined)
      payload.whatsapp_payment_sent_at = patch.whatsappPaymentSentAt;

    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`,
      {
        method: "PATCH",
        headers: supabaseHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify(payload),
      }
    );
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      return { ok: false, error: `HTTP ${res.status}: ${errTxt}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao atualizar demanda no CRM.",
    };
  }
}

export async function fetchOrderByTrackingTokenFromSupabase(
  trackingToken: string
): Promise<PurchaseOrderItem | null> {
  const clean = String(trackingToken || "").trim();
  if (!clean) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/orders?tracking_token=eq.${encodeURIComponent(
        clean
      )}&select=*&limit=1`,
      {
        headers: supabaseHeaders(),
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const o = rows[0];
    const singTotal = Number(o.sing_total_price);
    const profit =
      o.sing_profit_amount !== null && o.sing_profit_amount !== undefined
        ? Number(o.sing_profit_amount)
        : Number(o.savings_amount);
    const milesCost =
      o.miles_cost_total !== null && o.miles_cost_total !== undefined
        ? Number(o.miles_cost_total)
        : Math.max(0, Math.round((singTotal - profit) * 100) / 100);
    return {
      id: o.id,
      pnr: o.pnr || "AGUARDANDO",
      userId: o.user_id,
      userEmail: o.user_email,
      customerName: o.customer_name,
      customerPhone: o.customer_phone,
      payerCpf: o.payer_cpf || "",
      flightCode: o.flight_code,
      airline: o.airline,
      origin: o.origin,
      destination: o.destination,
      departureDate: o.departure_date,
      returnDate: o.return_date || undefined,
      outboundDepartureTime: o.outbound_departure_time || "",
      outboundArrivalTime: o.outbound_arrival_time || "",
      returnDepartureTime: o.return_departure_time || "",
      returnArrivalTime: o.return_arrival_time || "",
      returnAirline: o.return_airline || "",
      returnFlightCode: o.return_flight_code || "",
      passengersSummary: o.passengers_summary,
      passengersDetails: Array.isArray(o.passengers_details)
        ? o.passengers_details
        : [],
      singTotalPrice: singTotal,
      airlineDirectReferencePrice: Number(o.airline_direct_reference_price),
      savingsAmount: Number(o.savings_amount),
      milesCostTotal: milesCost,
      singProfitAmount: profit,
      paymentMethod: o.payment_method,
      status: o.status,
      demandStatus: o.demand_status || undefined,
      totalMilesRequired: Number(o.total_miles_required || 0),
      passengersCount: Number(
        o.passengers_count ||
          (Array.isArray(o.passengers_details) ? o.passengers_details.length : 1)
      ),
      originCity: o.origin_city || o.origin || "",
      destinationCity: o.destination_city || o.destination || "",
      emissionDatetime: o.emission_datetime || null,
      finalAmountBrl:
        o.final_amount_brl !== null && o.final_amount_brl !== undefined
          ? Number(o.final_amount_brl)
          : singTotal,
      pixKey: o.pix_key || "",
      pixBeneficiary: o.pix_beneficiary || "",
      pixCopyPaste: o.pix_copy_paste || "",
      trackingToken: o.tracking_token || clean,
      pixPaymentId: o.pix_payment_id || null,
      pixQrCodeBase64: o.pix_qr_code_base64 || null,
      pixExpiresAt: o.pix_expires_at || null,
      pixPaidAt: o.pix_paid_at || null,
      pixProvider: o.pix_provider || "",
      cardCheckoutUrl: o.card_checkout_url || "",
      cardPaymentId: o.card_payment_id || null,
      cardInstallments: Number(o.card_installments || 1),
      cardFeePercent: Number(o.card_fee_percent || 0),
      cardTotalWithFeeBrl:
        o.card_total_with_fee_brl !== null &&
        o.card_total_with_fee_brl !== undefined
          ? Number(o.card_total_with_fee_brl)
          : null,
      cardProvider: o.card_provider || "",
      cardPaidAt: o.card_paid_at || null,
      baggageSummary: o.baggage_summary || "Mala de mão 10kg + item pessoal",
      outboundStopsLabel: o.outbound_stops_label || "",
      returnStopsLabel: o.return_stops_label || "",
      updatedAt: o.updated_at || o.created_at,
      createdAt: o.created_at,
    };
  } catch (err) {
    console.error("[Tracking] Erro ao buscar pedido por token:", err);
    return null;
  }
}

export async function updateOrderStatusInSupabase(
  orderId: string,
  status: "CONFIRMADO" | "CANCELADO"
): Promise<void> {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: "PATCH",
      headers: supabaseHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        status,
        cancelled_at: status === "CANCELADO" ? new Date().toISOString() : null,
      }),
    });
  } catch (err) {
    console.error("Failed to update order status in Supabase:", err);
  }
}

export async function logExternalApiTestToSupabase(params: {
  providerName: string;
  endpoint: string;
  requestPayload: unknown;
  responsePayload: unknown;
  httpStatus?: number;
  latencyMs?: number;
  notes?: string;
}): Promise<void> {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/external_api_logs`, {
      method: "POST",
      headers: supabaseHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        provider_name: params.providerName,
        endpoint: params.endpoint,
        request_payload: params.requestPayload ?? {},
        response_payload: params.responsePayload ?? {},
        http_status: params.httpStatus ?? 200,
        latency_ms: params.latencyMs ?? 0,
        notes: params.notes ?? null,
      }),
    });
  } catch (err) {
    console.error("Failed to log external API call to Supabase:", err);
  }
}

export const DEFAULT_FREQUENT_PASSENGERS: FrequentPassengerItem[] = [
  {
    id: "PAX-DON-1",
    userEmail: "donaldson.nunes@gmail.com",
    firstName: "Donaldson",
    lastName: "Nunes",
    birthDate: "1985-04-12",
    cpf: "284.910.378-02",
    email: "donaldson.nunes@gmail.com",
    phone: "(48) 99180-7905",
    passport: "FP892341",
    passportExpiry: "2032-06-15",
    createdAt: "2026-11-15T05:00:00.000Z",
  },
  {
    id: "PAX-CLI-1",
    userEmail: "cliente@singviagens.com.br",
    firstName: "Mariana",
    lastName: "Costa",
    birthDate: "1992-08-19",
    cpf: "391.482.108-45",
    email: "cliente@singviagens.com.br",
    phone: "(11) 98877-6655",
    passport: "",
    passportExpiry: "",
    createdAt: "2026-11-15T05:00:00.000Z",
  },
];

export async function fetchFrequentPassengersFromSupabase(
  userEmail?: string
): Promise<FrequentPassengerItem[]> {
  try {
    const queryUrl = userEmail
      ? `${SUPABASE_URL}/rest/v1/frequent_passengers?user_email=eq.${encodeURIComponent(
          userEmail.trim().toLowerCase()
        )}&select=*&order=created_at.desc`
      : `${SUPABASE_URL}/rest/v1/frequent_passengers?select=*&order=created_at.desc`;
    const res = await fetch(queryUrl, {
      headers: supabaseHeaders(),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(
        `[Supabase] fetchFrequentPassengersFromSupabase HTTP ${res.status} (verifique SUPABASE_SERVICE_ROLE_KEY no servidor)`
      );
      return [];
    }
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    const mapped: FrequentPassengerItem[] = rows.map((r: any) => ({
      id: r.id,
      userEmail: r.user_email,
      firstName: r.first_name,
      lastName: r.last_name,
      birthDate: r.birth_date,
      cpf: r.cpf,
      email: r.email || "",
      phone: r.phone || "",
      passport: r.passport || "",
      passportExpiry: r.passport_expiry || "",
      createdViaApi: Boolean(r.created_via_api),
      externalSource: r.external_source || "",
      createdAt: r.created_at,
    }));
    if (userEmail) {
      return mapped.filter(
        (p) => p.userEmail.trim().toLowerCase() === userEmail.trim().toLowerCase()
      );
    }
    return mapped;
  } catch (err) {
    console.error("Failed to fetch frequent passengers from Supabase:", err);
    return [];
  }
}

export async function upsertFrequentPassengerToSupabase(
  pax: FrequentPassengerItem
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/frequent_passengers?on_conflict=id`,
      {
        method: "POST",
        headers: supabaseHeaders({
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body: JSON.stringify({
          id: pax.id,
          user_email: pax.userEmail.trim().toLowerCase(),
          first_name: pax.firstName.trim(),
          last_name: pax.lastName.trim(),
          birth_date: pax.birthDate.trim(),
          cpf: pax.cpf.trim(),
          email: (pax.email || "").trim(),
          phone: (pax.phone || "").trim(),
          passport: (pax.passport || "").trim(),
          passport_expiry: (pax.passportExpiry || "").trim(),
          created_via_api: Boolean(pax.createdViaApi),
          external_source: (pax.externalSource || "").trim(),
          created_at: pax.createdAt || new Date().toISOString(),
        }),
      }
    );
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      console.error(
        `[Supabase] upsertFrequentPassengerToSupabase HTTP ${res.status}: ${errTxt}`
      );
      return {
        ok: false,
        error: `Falha ao salvar no banco (HTTP ${res.status}). Verifique a chave SUPABASE_SERVICE_ROLE_KEY no servidor.`,
      };
    }
    return { ok: true };
  } catch (err) {
    console.error("Failed to upsert frequent passenger to Supabase:", err);
    return {
      ok: false,
      error: "Erro de conexão ao salvar passageiro no banco de dados.",
    };
  }
}

export async function deleteFrequentPassengerFromSupabase(
  id: string,
  restrictToEmail?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const emailFilter = restrictToEmail
      ? `&user_email=eq.${encodeURIComponent(restrictToEmail.trim().toLowerCase())}`
      : "";
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/frequent_passengers?id=eq.${encodeURIComponent(id)}${emailFilter}`,
      {
        method: "DELETE",
        headers: supabaseHeaders({ Prefer: "return=minimal" }),
      }
    );
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      console.error(
        `[Supabase] deleteFrequentPassengerFromSupabase HTTP ${res.status}: ${errTxt}`
      );
      return {
        ok: false,
        error: `Não foi possível excluir o passageiro (HTTP ${res.status}). Verifique a chave SUPABASE_SERVICE_ROLE_KEY no servidor.`,
      };
    }
    return { ok: true };
  } catch (err) {
    console.error("Failed to delete frequent passenger from Supabase:", err);
    return {
      ok: false,
      error: "Erro de conexão ao excluir passageiro no banco de dados.",
    };
  }
}

// ============================================================================
// CUPONS DE DESCONTO & COTAÇÕES DE GRUPOS (v3.0)
// ============================================================================

export interface CouponItem {
  id: string;
  code: string;
  description: string;
  discountType: "PERCENT" | "FIXED";
  discountValue: number;
  minOrderBrl: number;
  maxUses: number;
  currentUses: number;
  expiresAt?: string;
  active: boolean;
  createdAt: string;
}

export interface GroupQuoteItem {
  id: string;
  leaderName: string;
  leaderEmail: string;
  leaderWhatsapp: string;
  eventOrDestination: string;
  originIata: string;
  destinationIata: string;
  departureDate: string;
  returnDate?: string;
  passengersCount: number;
  needsHotel: boolean;
  splitPaymentLink: boolean;
  notes: string;
  status: "NOVO" | "ATENDIDO" | "CONVERTIDO";
  createdAt: string;
  // v5.1.0 — Campos de logística (Grupos, Bandas & Corporativo)
  requestType?: "GRUPO" | "BANDA" | "CORPORATIVO" | "EXCURSAO";
  companyName?: string;
  originCity?: string;
  eventCity?: string;
  eventAddress?: string;
  eventArrivalDeadline?: string | null;
  checkedBagsCount?: number;
  specialBagsCount?: number;
  instrumentsNotes?: string;
  needsGroundTransport?: boolean;
  logisticsPlanId?: string | null;
}

const DEFAULT_COUPONS: CouponItem[] = [
  {
    id: "cpn-sing-show",
    code: "SINGSHOW50",
    description: "Desconto de R$ 50 para emissão de shows e festivais",
    discountType: "FIXED",
    discountValue: 50,
    minOrderBrl: 500,
    maxUses: 500,
    currentUses: 0,
    active: true,
    createdAt: "2026-12-01T12:00:00.000Z",
  },
  {
    id: "cpn-vip-5",
    code: "VIP5",
    description: "5% OFF para clientes cadastrados na Sing Viagens",
    discountType: "PERCENT",
    discountValue: 5,
    minOrderBrl: 800,
    maxUses: 200,
    currentUses: 0,
    active: true,
    createdAt: "2026-12-01T12:00:00.000Z",
  },
];

const globalV3Store = globalThis as unknown as {
  __singLocalCoupons?: CouponItem[];
  __singLocalGroupQuotes?: GroupQuoteItem[];
};

const localCoupons =
  globalV3Store.__singLocalCoupons ||
  (globalV3Store.__singLocalCoupons = [...DEFAULT_COUPONS]);

const localGroupQuotes =
  globalV3Store.__singLocalGroupQuotes ||
  (globalV3Store.__singLocalGroupQuotes = []);

export async function fetchCouponsFromSupabase(): Promise<CouponItem[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/coupons?select=*&order=created_at.desc`,
      {
        headers: supabaseHeaders(),
        cache: "no-store",
      }
    );
    if (!res.ok) return localCoupons;
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return localCoupons;
    return rows.map((r: any) => ({
      id: r.id,
      code: String(r.code || "").toUpperCase(),
      description: r.description || "",
      discountType: r.discount_type === "PERCENT" ? "PERCENT" : "FIXED",
      discountValue: Number(r.discount_value || 0),
      minOrderBrl: Number(r.min_order_brl || 0),
      maxUses: Number(r.max_uses || 100),
      currentUses: Number(r.current_uses || 0),
      expiresAt: r.expires_at || undefined,
      active: r.active !== false,
      createdAt: r.created_at || new Date().toISOString(),
    }));
  } catch {
    return localCoupons;
  }
}

export function calculateCouponDiscount(
  coupon: CouponItem,
  orderAmount: number
): { valid: boolean; discountAmount: number; error?: string } {
  if (!coupon.active) {
    return { valid: false, discountAmount: 0, error: "Este cupom está inativo." };
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
    return { valid: false, discountAmount: 0, error: "Este cupom expirou." };
  }
  if (coupon.currentUses >= coupon.maxUses) {
    return {
      valid: false,
      discountAmount: 0,
      error: "Limite de usos deste cupom foi atingido.",
    };
  }
  if (orderAmount < coupon.minOrderBrl) {
    return {
      valid: false,
      discountAmount: 0,
      error: `Pedido mínimo de R$ ${coupon.minOrderBrl.toLocaleString("pt-BR")} para este cupom.`,
    };
  }

  const rawDiscount =
    coupon.discountType === "PERCENT"
      ? Math.round((orderAmount * coupon.discountValue) / 100)
      : Math.round(coupon.discountValue);

  const safeDiscount = Math.max(0, Math.min(rawDiscount, Math.round(orderAmount * 0.3)));
  return { valid: true, discountAmount: safeDiscount };
}

export async function upsertCouponToSupabase(coupon: CouponItem): Promise<void> {
  const idx = localCoupons.findIndex(
    (c) => c.id === coupon.id || c.code.toUpperCase() === coupon.code.toUpperCase()
  );
  if (idx >= 0) localCoupons[idx] = coupon;
  else localCoupons.unshift(coupon);

  try {
    await fetch(`${SUPABASE_URL}/rest/v1/coupons?on_conflict=code`, {
      method: "POST",
      headers: supabaseHeaders({
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify({
        id: coupon.id,
        code: coupon.code.trim().toUpperCase(),
        description: coupon.description,
        discount_type: coupon.discountType,
        discount_value: coupon.discountValue,
        min_order_brl: coupon.minOrderBrl,
        max_uses: coupon.maxUses,
        current_uses: coupon.currentUses,
        expires_at: coupon.expiresAt || null,
        active: coupon.active,
        created_at: coupon.createdAt,
      }),
    });
  } catch (err) {
    console.warn("Local fallback para upsertCouponToSupabase:", err);
  }
}

export async function toggleCouponActiveInSupabase(
  couponId: string,
  active: boolean
): Promise<void> {
  const local = localCoupons.find((c) => c.id === couponId);
  if (local) local.active = active;

  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/coupons?id=eq.${encodeURIComponent(couponId)}`,
      {
        method: "PATCH",
        headers: supabaseHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify({ active }),
      }
    );
  } catch (err) {
    console.warn("Local fallback para toggleCouponActiveInSupabase:", err);
  }
}

export async function incrementCouponUsageInSupabase(
  coupon: CouponItem
): Promise<void> {
  const nextUses = coupon.currentUses + 1;
  const local = localCoupons.find((c) => c.id === coupon.id);
  if (local) local.currentUses = nextUses;

  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/coupons?id=eq.${encodeURIComponent(coupon.id)}`,
      {
        method: "PATCH",
        headers: supabaseHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify({ current_uses: nextUses }),
      }
    );
  } catch {
    // Fallback local já atualizado
  }
}

export async function fetchGroupQuotesFromSupabase(): Promise<GroupQuoteItem[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/group_quotes?select=*&order=created_at.desc&limit=50`,
      {
        headers: supabaseHeaders(),
        cache: "no-store",
      }
    );
    if (!res.ok) return localGroupQuotes;
    const rows = await res.json();
    if (!Array.isArray(rows)) return localGroupQuotes;
    return rows.map((r: any) => ({
      id: r.id,
      leaderName: r.leader_name,
      leaderEmail: r.leader_email,
      leaderWhatsapp: r.leader_whatsapp,
      eventOrDestination: r.event_or_destination,
      originIata: r.origin_iata,
      destinationIata: r.destination_iata,
      departureDate: r.departure_date,
      returnDate: r.return_date || undefined,
      passengersCount: Number(r.passengers_count || 4),
      needsHotel: Boolean(r.needs_hotel),
      splitPaymentLink: r.split_payment_link !== false,
      notes: r.notes || "",
      status: r.status || "NOVO",
      createdAt: r.created_at,
      requestType: r.request_type || "GRUPO",
      companyName: r.company_name || "",
      originCity: r.origin_city || "",
      eventCity: r.event_city || "",
      eventAddress: r.event_address || "",
      eventArrivalDeadline: r.event_arrival_deadline || null,
      checkedBagsCount: Number(r.checked_bags_count || 0),
      specialBagsCount: Number(r.special_bags_count || 0),
      instrumentsNotes: r.instruments_notes || "",
      needsGroundTransport: Boolean(r.needs_ground_transport),
      logisticsPlanId: r.logistics_plan_id || null,
    }));
  } catch {
    return localGroupQuotes;
  }
}

export async function insertGroupQuoteToSupabase(
  quote: GroupQuoteItem
): Promise<void> {
  localGroupQuotes.unshift(quote);
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/group_quotes`, {
      method: "POST",
      headers: supabaseHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        id: quote.id,
        leader_name: quote.leaderName,
        leader_email: quote.leaderEmail,
        leader_whatsapp: quote.leaderWhatsapp,
        event_or_destination: quote.eventOrDestination,
        origin_iata: quote.originIata,
        destination_iata: quote.destinationIata,
        departure_date: quote.departureDate,
        return_date: quote.returnDate || null,
        passengers_count: quote.passengersCount,
        needs_hotel: quote.needsHotel,
        split_payment_link: quote.splitPaymentLink,
        notes: quote.notes,
        status: quote.status,
        created_at: quote.createdAt,
        request_type: quote.requestType || "GRUPO",
        company_name: quote.companyName || "",
        origin_city: quote.originCity || "",
        event_city: quote.eventCity || "",
        event_address: quote.eventAddress || "",
        event_arrival_deadline: quote.eventArrivalDeadline || null,
        checked_bags_count: quote.checkedBagsCount || 0,
        special_bags_count: quote.specialBagsCount || 0,
        instruments_notes: quote.instrumentsNotes || "",
        needs_ground_transport: Boolean(quote.needsGroundTransport),
        logistics_plan_id: quote.logisticsPlanId || null,
      }),
    });
  } catch (err) {
    console.warn("Local fallback para insertGroupQuoteToSupabase:", err);
  }
}

/** Atualiza status e/ou vínculo logístico de uma solicitação de grupo (v5.1.0). */
export async function updateGroupQuoteInSupabase(
  groupQuoteId: string,
  patch: { status?: GroupQuoteItem["status"]; logisticsPlanId?: string | null }
): Promise<void> {
  const local = localGroupQuotes.find((g) => g.id === groupQuoteId);
  if (local) {
    if (patch.status) local.status = patch.status;
    if (patch.logisticsPlanId !== undefined) local.logisticsPlanId = patch.logisticsPlanId;
  }
  const body: Record<string, unknown> = {};
  if (patch.status) body.status = patch.status;
  if (patch.logisticsPlanId !== undefined) body.logistics_plan_id = patch.logisticsPlanId;
  if (Object.keys(body).length === 0) return;
  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/group_quotes?id=eq.${encodeURIComponent(groupQuoteId)}`,
      {
        method: "PATCH",
        headers: supabaseHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify(body),
      }
    );
  } catch (err) {
    console.warn("Local fallback para updateGroupQuoteInSupabase:", err);
  }
}
