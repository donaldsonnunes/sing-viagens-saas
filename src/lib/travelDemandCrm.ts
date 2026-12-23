import type { PassengerDetailItem } from "@/lib/db";
import { formatStandardBaggageDisclosure } from "@/lib/flightEngine";

export type DemandStatus =
  | "SOLICITACAO_PENDENTE"
  | "SOLICITACAO_EM_ANDAMENTO"
  | "PENDENTE_PAGAMENTO"
  | "PAGAMENTO_REALIZADO"
  | "PEDIDO_FINALIZADO"
  | "CANCELADO";

export const ACTIVE_DEMAND_PIPELINE: DemandStatus[] = [
  "SOLICITACAO_PENDENTE",
  "SOLICITACAO_EM_ANDAMENTO",
  "PENDENTE_PAGAMENTO",
  "PAGAMENTO_REALIZADO",
  "PEDIDO_FINALIZADO",
];

export const ALL_DEMAND_STATUSES: DemandStatus[] = [
  ...ACTIVE_DEMAND_PIPELINE,
  "CANCELADO",
];

export interface DemandStatusMeta {
  code: DemandStatus;
  label: string;
  shortLabel: string;
  description: string;
  legacyOrderStatus: "EM_EMISSAO" | "CONFIRMADO" | "CANCELADO";
  badgeClass: string;
  headerBgClass: string;
}

export const DEMAND_STATUS_META: Record<DemandStatus, DemandStatusMeta> = {
  SOLICITACAO_PENDENTE: {
    code: "SOLICITACAO_PENDENTE",
    label: "Solicitação Pendente",
    shortLabel: "Pendente",
    description: "Demanda recém-criada pelo cliente aguardando análise da equipe.",
    legacyOrderStatus: "EM_EMISSAO",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
    headerBgClass: "bg-amber-50/80 border-amber-200",
  },
  SOLICITACAO_EM_ANDAMENTO: {
    code: "SOLICITACAO_EM_ANDAMENTO",
    label: "Solicitação em Andamento",
    shortLabel: "Em Andamento",
    description: "Emissão em andamento com fornecedor/vendedor de milhas.",
    legacyOrderStatus: "EM_EMISSAO",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-300",
    headerBgClass: "bg-blue-50/80 border-blue-200",
  },
  PENDENTE_PAGAMENTO: {
    code: "PENDENTE_PAGAMENTO",
    label: "Pendente Pagamento",
    shortLabel: "Pend. Pagamento",
    description: "Localizador gerado e cobrança PIX enviada ao administrador.",
    legacyOrderStatus: "EM_EMISSAO",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-300",
    headerBgClass: "bg-orange-50/80 border-orange-200",
  },
  PAGAMENTO_REALIZADO: {
    code: "PAGAMENTO_REALIZADO",
    label: "Pagamento Realizado",
    shortLabel: "Pago",
    description: "Pagamento confirmado; pronto para envio dos bilhetes aos viajantes.",
    legacyOrderStatus: "CONFIRMADO",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-300",
    headerBgClass: "bg-emerald-50/80 border-emerald-200",
  },
  PEDIDO_FINALIZADO: {
    code: "PEDIDO_FINALIZADO",
    label: "Pedido Finalizado",
    shortLabel: "Finalizado",
    description: "Passagens emitidas, pagas e entregues a todos os passageiros.",
    legacyOrderStatus: "CONFIRMADO",
    badgeClass: "bg-[#172C3B] text-[#BD9472] border-[#BD9472]/50",
    headerBgClass: "bg-slate-100 border-slate-300",
  },
  CANCELADO: {
    code: "CANCELADO",
    label: "Pedido Cancelado",
    shortLabel: "Cancelado",
    description: "Pedido cancelado.",
    legacyOrderStatus: "CANCELADO",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
    headerBgClass: "bg-red-50/80 border-red-200",
  },
};

export function normalizeDemandStatus(
  demandStatus?: string | null,
  legacyStatus?: string | null
): DemandStatus {
  const upper = String(demandStatus || "").trim().toUpperCase();
  if ((ALL_DEMAND_STATUSES as string[]).includes(upper)) {
    return upper as DemandStatus;
  }
  const leg = String(legacyStatus || "").trim().toUpperCase();
  if (leg === "CANCELADO") return "CANCELADO";
  if (leg === "CONFIRMADO") return "PEDIDO_FINALIZADO";
  return "SOLICITACAO_PENDENTE";
}

export function formatWhatsAppE164(phone?: string | null): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export interface DemandWhatsAppPayloadInput {
  id: string;
  pnr: string;
  customerName: string;
  customerPhone: string;
  airline: string;
  flightCode: string;
  origin: string;
  destination: string;
  originCity?: string;
  destinationCity?: string;
  departureDate: string;
  returnDate?: string;
  outboundDepartureTime?: string;
  outboundArrivalTime?: string;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
  returnAirline?: string;
  returnFlightCode?: string;
  baggageSummary?: string;
  passengersSummary: string;
  passengersDetails?: PassengerDetailItem[];
  totalMilesRequired?: number;
  finalAmountBrl: number;
  airlineDirectReferencePrice?: number;
  pixKey: string;
  pixBeneficiary?: string;
  pixCopyPaste?: string;
  cardCheckoutUrl?: string;
  cardInstallments?: number;
  cardTotalWithFeeBrl?: number | null;
  trackingUrl?: string;
  emissionDatetime?: string | null;
}

/**
 * Monta a mensagem de WhatsApp de cobrança + localizador para o administrador/titular
 * ao mudar o status da demanda para PENDENTE_PAGAMENTO.
 */
export function buildAdminPaymentWhatsAppMessage(
  demand: DemandWhatsAppPayloadInput
): {
  targetPhone: string;
  formattedMessage: string;
  whatsappDeepLink: string;
  pnrOnlyText: string;
  pnrOnlyDeepLink: string;
} {
  const targetPhone = formatWhatsAppE164(demand.customerPhone);
  const fmtBrl = (v: number) =>
    Number(v || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  const routeFrom = demand.originCity || demand.origin;
  const routeTo = demand.destinationCity || demand.destination;
  const outboundTimeLabel =
    demand.outboundDepartureTime && demand.outboundArrivalTime
      ? ` • 🕒 ${demand.outboundDepartureTime} → ${demand.outboundArrivalTime}`
      : demand.outboundDepartureTime
      ? ` • 🕒 ${demand.outboundDepartureTime}`
      : "";
  const returnTimeLabel =
    demand.returnDepartureTime && demand.returnArrivalTime
      ? ` • 🕒 ${demand.returnDepartureTime} → ${demand.returnArrivalTime}`
      : demand.returnDepartureTime
      ? ` • 🕒 ${demand.returnDepartureTime}`
      : "";
  const savings =
    demand.airlineDirectReferencePrice &&
    demand.airlineDirectReferencePrice > demand.finalAmountBrl
      ? demand.airlineDirectReferencePrice - demand.finalAmountBrl
      : 0;

  const paxNames = Array.isArray(demand.passengersDetails)
    ? demand.passengersDetails
        .map((p) => {
          const name =
            p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim();
          const doc = p.cpf ? ` (CPF: ${p.cpf})` : "";
          return name ? `• ${name}${doc}` : "";
        })
        .filter(Boolean)
    : [];

  const lines: string[] = [
    `✈️ *Sing Viagens — Passagem Emitida & Dados para Pagamento*`,
    ``,
    `Olá, *${demand.customerName}*! Sua viagem foi emitida com sucesso pela nossa equipe. Confira os detalhes oficiais:`,
    ``,
    `🔖 *Localizador Oficial (PNR):* *${demand.pnr}*`,
    `🛫 *Ida:* ${routeFrom} → ${routeTo}`,
    `📅 *Data Ida:* ${formatDateBr(demand.departureDate)}${outboundTimeLabel}`,
    `🏢 *Cia / Voo Ida:* ${demand.airline} • ${demand.flightCode}`,
    ...(demand.returnDate
      ? [
          `🛬 *Volta:* ${routeTo} → ${routeFrom}`,
          `📅 *Data Volta:* ${formatDateBr(demand.returnDate)}${returnTimeLabel}`,
          ...(demand.returnAirline || demand.returnFlightCode
            ? [
                `🏢 *Cia / Voo Volta:* ${demand.returnAirline || demand.airline} • ${
                  demand.returnFlightCode || demand.flightCode
                }`,
              ]
            : []),
        ]
      : [`• *Tipo:* Somente Ida`]),
    `👥 *Passageiros (${demand.passengersSummary}):*`,
    ...(paxNames.length > 0 ? paxNames : [`• ${demand.passengersSummary}`]),
    `🧳 *Franquia de Bagagem:* ${formatStandardBaggageDisclosure(
      demand.baggageSummary
    )}`,
    ``,
    `💰 *Valor Final da Viagem:* *${fmtBrl(demand.finalAmountBrl)}*`,
  ];

  if (savings > 0) {
    lines.push(
      `💚 *Economia garantida vs. Cia Aérea:* *${fmtBrl(savings)}*`
    );
  }

  lines.push(
    ``,
    `💠 *Dados do PIX para Pagamento:*`,
    `• *Chave PIX:* ${demand.pixKey}`,
    ...(demand.pixBeneficiary
      ? [`• *Favorecido:* ${demand.pixBeneficiary}`]
      : []),
    ...(demand.pixCopyPaste
      ? [``, `📋 *PIX Copia e Cola:*`, demand.pixCopyPaste]
      : []),
    ...(demand.cardCheckoutUrl
      ? [
          ``,
          `💳 *Ou pague no Cartão de Crédito (parcelado com taxa inclusa):*`,
          ...(demand.cardInstallments && demand.cardTotalWithFeeBrl
            ? [
                `• Em até *${demand.cardInstallments}x de ${fmtBrl(
                  Math.round(
                    (demand.cardTotalWithFeeBrl / demand.cardInstallments) * 100
                  ) / 100
                )}* (Total: ${fmtBrl(demand.cardTotalWithFeeBrl)})`,
              ]
            : []),
          `🔗 ${demand.cardCheckoutUrl}`,
        ]
      : []),
    ...(demand.trackingUrl
      ? [
          ``,
          `🔗 *Acompanhar Viagem & QR Code PIX Online (sem login):*`,
          demand.trackingUrl,
        ]
      : []),
    ``,
    `Assim que realizar o pagamento, a confirmação é processada e encaminharemos os dados do voo para cada passageiro. Qualquer dúvida estamos à disposição!`
  );

  const formattedMessage = lines.join("\n");
  const whatsappDeepLink = targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(formattedMessage)}`
    : "";
  const pnrOnlyText = String(demand.pnr || "").trim().toUpperCase();
  const pnrOnlyDeepLink =
    targetPhone && pnrOnlyText
      ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(pnrOnlyText)}`
      : "";

  return {
    targetPhone,
    formattedMessage,
    whatsappDeepLink,
    pnrOnlyText,
    pnrOnlyDeepLink,
  };
}

/**
 * Monta mensagem individual para enviar o localizador oficial e horários ao celular de cada passageiro,
 * incluindo também o link/texto contendo SOMENTE o localizador para fácil cópia no WhatsApp.
 */
export function buildPassengerTicketWhatsAppMessage(
  demand: Pick<
    DemandWhatsAppPayloadInput,
    | "pnr"
    | "airline"
    | "flightCode"
    | "origin"
    | "destination"
    | "originCity"
    | "destinationCity"
    | "departureDate"
    | "returnDate"
    | "outboundDepartureTime"
    | "outboundArrivalTime"
    | "returnDepartureTime"
    | "returnArrivalTime"
    | "returnAirline"
    | "returnFlightCode"
    | "baggageSummary"
  >,
  passenger: PassengerDetailItem
): {
  targetPhone: string;
  formattedMessage: string;
  whatsappDeepLink: string;
  pnrOnlyText: string;
  pnrOnlyDeepLink: string;
} {
  const targetPhone = formatWhatsAppE164(passenger.phone);
  const passengerName =
    passenger.fullName ||
    `${passenger.firstName || ""} ${passenger.lastName || ""}`.trim() ||
    "Passageiro";
  const routeFrom = demand.originCity || demand.origin;
  const routeTo = demand.destinationCity || demand.destination;
  const outTime =
    demand.outboundDepartureTime && demand.outboundArrivalTime
      ? ` • 🕒 *${demand.outboundDepartureTime} → ${demand.outboundArrivalTime}*`
      : demand.outboundDepartureTime
      ? ` • 🕒 *${demand.outboundDepartureTime}*`
      : "";
  const retTime =
    demand.returnDepartureTime && demand.returnArrivalTime
      ? ` • 🕒 *${demand.returnDepartureTime} → ${demand.returnArrivalTime}*`
      : demand.returnDepartureTime
      ? ` • 🕒 *${demand.returnDepartureTime}*`
      : "";

  const formattedMessage = [
    `✈️ *Sing Viagens — Dados da Sua Passagem Aérea*`,
    ``,
    `Olá, *${passengerName}*! Seguem os dados oficiais do seu voo:`,
    ``,
    `🔖 *Localizador Oficial (PNR):* *${demand.pnr}*`,
    `🛫 *Voo de Ida:* ${routeFrom} → ${routeTo}`,
    `📅 *Data Ida:* ${formatDateBr(demand.departureDate)}${outTime}`,
    `🏢 *Cia / Voo:* ${demand.airline} • ${demand.flightCode}`,
    ...(demand.returnDate
      ? [
          ``,
          `🛬 *Voo de Volta:* ${routeTo} → ${routeFrom}`,
          `📅 *Data Volta:* ${formatDateBr(demand.returnDate)}${retTime}`,
          ...(demand.returnAirline || demand.returnFlightCode
            ? [
                `🏢 *Cia / Voo Volta:* ${demand.returnAirline || demand.airline} • ${
                  demand.returnFlightCode || demand.flightCode
                }`,
              ]
            : []),
        ]
      : []),
    `🧳 *Franquia de Bagagem:* ${formatStandardBaggageDisclosure(
      demand.baggageSummary
    )}`,
    ``,
    `Você pode usar o localizador *${demand.pnr}* no app da companhia aérea para acompanhar seu voo e fazer o check-in quando for necessário. Boa viagem!`,
  ].join("\n");

  const whatsappDeepLink = targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(formattedMessage)}`
    : "";
  const pnrOnlyText = String(demand.pnr || "").trim().toUpperCase();
  const pnrOnlyDeepLink =
    targetPhone && pnrOnlyText
      ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(pnrOnlyText)}`
      : "";

  return {
    targetPhone,
    formattedMessage,
    whatsappDeepLink,
    pnrOnlyText,
    pnrOnlyDeepLink,
  };
}

function formatDateBr(iso?: string | null): string {
  const s = String(iso || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  }
  return s || "—";
}

/**
 * Monta mensagem limpa e amigável para envio ao vendedor de milhas no Telegram
 * (ou compartilhamento nativo do celular), contendo todos os dados do voo e dos
 * passageiros necessários para emissão — SEM expor preço de venda ou margem da Sing.
 */
export function buildTelegramSupplierShareMessage(demand: {
  id: string;
  airline: string;
  flightCode: string;
  origin: string;
  destination: string;
  originCity?: string;
  destinationCity?: string;
  departureDate: string;
  returnDate?: string;
  outboundDepartureTime?: string;
  outboundArrivalTime?: string;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
  passengersSummary: string;
  passengersCount?: number;
  totalMilesRequired?: number;
  milesPurchaseAmountBrl?: number | null;
  milesCostTotal?: number;
  passengersDetails?: Array<Partial<PassengerDetailItem>>;
}): {
  title: string;
  formattedMessage: string;
  telegramShareUrl: string;
} {
  const routeFrom = demand.originCity || demand.origin;
  const routeTo = demand.destinationCity || demand.destination;
  const paxList = Array.isArray(demand.passengersDetails)
    ? demand.passengersDetails
    : [];
  const paxCount = demand.passengersCount || paxList.length || 1;
  const milesText =
    demand.totalMilesRequired && demand.totalMilesRequired > 0
      ? `${Number(demand.totalMilesRequired).toLocaleString("pt-BR")} milhas`
      : "A confirmar";
  const purchaseVal = Number(
    demand.milesPurchaseAmountBrl ?? demand.milesCostTotal ?? 0
  );
  const purchaseText =
    purchaseVal > 0
      ? purchaseVal.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })
      : "A combinar";

  const lines: string[] = [
    `✈️ SOLICITAÇÃO DE EMISSÃO — SING VIAGENS`,
    `Protocolo: ${demand.id}`,
    ``,
    `📌 DADOS DO VOO & MILHAS`,
    `• Cia Aérea: ${demand.airline}`,
    `• Voo(s): ${demand.flightCode}`,
    `• Trecho: ${routeFrom} → ${routeTo}`,
    `• Ida: ${formatDateBr(demand.departureDate)}${
      demand.outboundDepartureTime && demand.outboundArrivalTime
        ? ` (${demand.outboundDepartureTime} → ${demand.outboundArrivalTime})`
        : demand.outboundDepartureTime
        ? ` (${demand.outboundDepartureTime})`
        : ""
    }`,
    ...(demand.returnDate
      ? [
          `• Volta: ${formatDateBr(demand.returnDate)}${
            demand.returnDepartureTime && demand.returnArrivalTime
              ? ` (${demand.returnDepartureTime} → ${demand.returnArrivalTime})`
              : demand.returnDepartureTime
              ? ` (${demand.returnDepartureTime})`
              : ""
          }`,
        ]
      : [`• Tipo: Somente Ida`]),
    `• Total de milhas: ${milesText}`,
    `• Valor de compra das milhas: ${purchaseText}`,
    `• Passageiros: ${paxCount} (${demand.passengersSummary})`,
    ``,
    `👥 DADOS DOS PASSAGEIROS`,
  ];

  if (paxList.length === 0) {
    lines.push(`(Nenhum passageiro detalhado)`);
  } else {
    paxList.forEach((p, idx) => {
      const fullName = (
        p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim()
      ).toUpperCase();
      lines.push(``);
      lines.push(`${idx + 1}. ${fullName || `PASSAGEIRO ${idx + 1}`}${p.typeLabel ? ` (${p.typeLabel})` : ""}`);
      lines.push(`   • CPF: ${p.cpf || p.documentCpfOrPassport || "—"}`);
      lines.push(`   • Nascimento: ${formatDateBr(p.birthDate)}`);
      if (p.passport) {
        lines.push(
          `   • Passaporte: ${p.passport}${
            p.passportExpiry ? ` (Validade: ${formatDateBr(p.passportExpiry)})` : ""
          }`
        );
      }
      if (p.phone) {
        lines.push(`   • Celular: ${p.phone}`);
      }
      if (p.email) {
        lines.push(`   • E-mail: ${p.email}`);
      }
    });
  }

  lines.push(``, `Por favor, confirmar disponibilidade e enviar o localizador assim que emitir. Obrigado!`);

  const formattedMessage = lines.join("\n");
  const title = `Emissão ${demand.origin} → ${demand.destination} (${demand.airline})`;
  // Parâmetro url=%20 satisfaz o contrato oficial do t.me/share/url sem exibir link extra
  const telegramShareUrl = `https://t.me/share/url?url=%20&text=${encodeURIComponent(
    formattedMessage
  )}`;

  return { title, formattedMessage, telegramShareUrl };
}

export type DemandSlaLevel = "NONE" | "OK" | "WARNING" | "CRITICAL";

/**
 * Calcula o SLA de atendimento de uma solicitação no CRM Kanban.
 * - SOLICITACAO_PENDENTE / SOLICITACAO_EM_ANDAMENTO:
 *   < 15 min -> OK | 15..29 min -> WARNING (amarelo) | >= 30 min -> CRITICAL (vermelho urgente)
 */
export function computeDemandSlaStatus(
  createdAtIso: string,
  demandStatus: DemandStatus,
  nowMs: number = Date.now()
): {
  level: DemandSlaLevel;
  elapsedMinutes: number;
  label: string;
} {
  if (
    demandStatus !== "SOLICITACAO_PENDENTE" &&
    demandStatus !== "SOLICITACAO_EM_ANDAMENTO"
  ) {
    return { level: "NONE", elapsedMinutes: 0, label: "" };
  }

  const createdMs = new Date(createdAtIso).getTime();
  if (Number.isNaN(createdMs)) {
    return { level: "OK", elapsedMinutes: 0, label: "Agora" };
  }

  const elapsedMinutes = Math.max(0, Math.floor((nowMs - createdMs) / 60000));
  const timeText =
    elapsedMinutes < 60
      ? `${elapsedMinutes} min`
      : `${Math.floor(elapsedMinutes / 60)}h ${elapsedMinutes % 60}m`;

  if (elapsedMinutes >= 30) {
    return {
      level: "CRITICAL",
      elapsedMinutes,
      label: `URGENTE • ${timeText}`,
    };
  }
  if (elapsedMinutes >= 15) {
    return {
      level: "WARNING",
      elapsedMinutes,
      label: `SLA • ${timeText}`,
    };
  }
  return {
    level: "OK",
    elapsedMinutes,
    label: `há ${timeText}`,
  };
}

import {
  computeAdjustedOrderFinancials,
  type PostSaleEventItem,
} from "@/lib/postSaleAdjustments";

export interface FinanceSummarySnapshot {
  receivableFromClientsBrl: number;
  receivableCount: number;
  receivedFromClientsBrl: number;
  receivedCount: number;
  payableToSuppliersBrl: number;
  payableCount: number;
  paidToSuppliersBrl: number;
  realClosedNetProfitBrl: number;
}

/**
 * Calcula o resumo financeiro real (Contas a Receber, Recebido, Contas a Pagar Vendedores e Lucro Líquido Real).
 */
export function computeFinanceSummary(
  orders: Array<{
    demandStatus?: string | null;
    status?: string | null;
    finalAmountBrl?: number | null;
    singTotalPrice?: number;
    milesPurchaseAmountBrl?: number | null;
    milesCostTotal?: number;
    milesSellerName?: string;
    milesSellerPaid?: boolean;
    clientExtraFeeBrl?: number | null;
    clientRefundBrl?: number | null;
    supplierAdjustmentBrl?: number | null;
    postSaleEvents?: PostSaleEventItem[];
  }>
): FinanceSummarySnapshot {
  let receivableFromClientsBrl = 0;
  let receivableCount = 0;
  let receivedFromClientsBrl = 0;
  let receivedCount = 0;
  let payableToSuppliersBrl = 0;
  let payableCount = 0;
  let paidToSuppliersBrl = 0;
  let closedMilesCostBrl = 0;

  for (const o of orders) {
    const st = normalizeDemandStatus(o.demandStatus, o.status);
    const adj = computeAdjustedOrderFinancials(o);

    // Pedidos cancelados sem ocorrência financeira pós-emissão são ignorados;
    // se houve multa/reembolso parcial registrado, reflete o saldo líquido real!
    if (st === "CANCELADO" && !adj.hasAdjustments) continue;

    const saleVal = adj.netRevenueBrl;
    const milesBuyVal = adj.netMilesCostBrl;

    if (st === "PENDENTE_PAGAMENTO") {
      receivableFromClientsBrl += saleVal;
      receivableCount += 1;
    } else if (
      st === "PAGAMENTO_REALIZADO" ||
      st === "PEDIDO_FINALIZADO" ||
      (st === "CANCELADO" && adj.hasAdjustments)
    ) {
      receivedFromClientsBrl += saleVal;
      receivedCount += 1;
      closedMilesCostBrl += milesBuyVal;
    }

    // Contas a pagar a vendedores de milhas: qualquer demanda ativa com emissão/vendedor informado ou já emitida
    const hasSupplierCommitment =
      Boolean(String(o.milesSellerName || "").trim()) ||
      st === "PENDENTE_PAGAMENTO" ||
      st === "PAGAMENTO_REALIZADO" ||
      st === "PEDIDO_FINALIZADO";

    if (hasSupplierCommitment && milesBuyVal > 0) {
      if (o.milesSellerPaid) {
        paidToSuppliersBrl += milesBuyVal;
      } else {
        payableToSuppliersBrl += milesBuyVal;
        payableCount += 1;
      }
    }
  }

  return {
    receivableFromClientsBrl: Math.round(receivableFromClientsBrl * 100) / 100,
    receivableCount,
    receivedFromClientsBrl: Math.round(receivedFromClientsBrl * 100) / 100,
    receivedCount,
    payableToSuppliersBrl: Math.round(payableToSuppliersBrl * 100) / 100,
    payableCount,
    paidToSuppliersBrl: Math.round(paidToSuppliersBrl * 100) / 100,
    realClosedNetProfitBrl:
      Math.round((receivedFromClientsBrl - closedMilesCostBrl) * 100) / 100,
  };
}
