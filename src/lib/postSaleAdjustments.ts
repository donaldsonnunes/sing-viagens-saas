/**
 * Motor de Pós-Emissão (Remarcação, Alteração de Malha, Reembolso Parcial, Cancelamento com Multa e No-Show)
 * e Elegibilidade de Pós-Viagem NPS (+2 dias) — v4.9.0.
 */

export type PostSaleEventType =
  | "REMARCACAO"
  | "ALTERACAO_MALHA"
  | "REEMBOLSO_PARCIAL"
  | "CANCELAMENTO_MULTA"
  | "NO_SHOW";

export interface PostSaleEventItem {
  id: string;
  type: PostSaleEventType;
  at: string;
  actorEmail: string;
  actorName: string;
  description: string;
  /** Taxa ou diferença tarifária adicional cobrada do cliente (+R$) */
  clientExtraFeeBrl: number;
  /** Valor estornado / devolvido ao cliente (-R$ na receita) */
  clientRefundBrl: number;
  /** Ajuste de custo com fornecedor/cia (+R$ custo extra; -R$ estorno recebido do fornecedor) */
  supplierAdjustmentBrl: number;
  newPnr?: string;
  newDepartureDate?: string;
  newReturnDate?: string;
  newFlightCode?: string;
}

export const POST_SALE_EVENT_META: Record<
  PostSaleEventType,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
  }
> = {
  REMARCACAO: {
    label: "Remarcação de Voo",
    shortLabel: "Remarcação",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-300",
  },
  ALTERACAO_MALHA: {
    label: "Alteração de Malha (Cia Aérea)",
    shortLabel: "Alteração Malha",
    badgeClass: "bg-purple-100 text-purple-800 border-purple-300",
  },
  REEMBOLSO_PARCIAL: {
    label: "Reembolso / Estorno Parcial",
    shortLabel: "Reembolso Parcial",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
  },
  CANCELAMENTO_MULTA: {
    label: "Cancelamento com Multa",
    shortLabel: "Cancel. c/ Multa",
    badgeClass: "bg-red-100 text-red-800 border-red-300",
  },
  NO_SHOW: {
    label: "No-Show (Não Comparecimento)",
    shortLabel: "No-Show",
    badgeClass: "bg-slate-200 text-slate-800 border-slate-300",
  },
};

export const ALL_POST_SALE_EVENT_TYPES: PostSaleEventType[] = [
  "REMARCACAO",
  "ALTERACAO_MALHA",
  "REEMBOLSO_PARCIAL",
  "CANCELAMENTO_MULTA",
  "NO_SHOW",
];

function round2(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

export function recalculateOrderPostSaleTotals(
  events: PostSaleEventItem[]
): {
  clientExtraFeeBrl: number;
  clientRefundBrl: number;
  supplierAdjustmentBrl: number;
} {
  let clientExtraFeeBrl = 0;
  let clientRefundBrl = 0;
  let supplierAdjustmentBrl = 0;

  for (const ev of Array.isArray(events) ? events : []) {
    clientExtraFeeBrl += Math.max(0, Number(ev.clientExtraFeeBrl || 0));
    clientRefundBrl += Math.max(0, Number(ev.clientRefundBrl || 0));
    supplierAdjustmentBrl += Number(ev.supplierAdjustmentBrl || 0);
  }

  return {
    clientExtraFeeBrl: round2(clientExtraFeeBrl),
    clientRefundBrl: round2(clientRefundBrl),
    supplierAdjustmentBrl: round2(supplierAdjustmentBrl),
  };
}

export interface AdjustedOrderFinancials {
  baseRevenueBrl: number;
  clientExtraFeeBrl: number;
  clientRefundBrl: number;
  netRevenueBrl: number;
  baseMilesCostBrl: number;
  supplierAdjustmentBrl: number;
  netMilesCostBrl: number;
  netProfitBrl: number;
  hasAdjustments: boolean;
}

/**
 * Calcula Receita Líquida, Custo Líquido e Lucro Líquido Real de uma demanda
 * incorporando remarcações, taxas extras, reembolsos parciais e estornos de fornecedor.
 */
export function computeAdjustedOrderFinancials(order: {
  finalAmountBrl?: number | null;
  singTotalPrice?: number;
  milesPurchaseAmountBrl?: number | null;
  milesCostTotal?: number;
  clientExtraFeeBrl?: number | null;
  clientRefundBrl?: number | null;
  supplierAdjustmentBrl?: number | null;
  postSaleEvents?: PostSaleEventItem[];
}): AdjustedOrderFinancials {
  const baseRevenueBrl = round2(
    Number(order.finalAmountBrl ?? order.singTotalPrice ?? 0)
  );
  const baseMilesCostBrl = round2(
    Number(order.milesPurchaseAmountBrl ?? order.milesCostTotal ?? 0)
  );

  // Se houver lista de eventos e os agregados estiverem zerados, recalcula diretamente
  const hasExplicitTotals =
    Number(order.clientExtraFeeBrl || 0) !== 0 ||
    Number(order.clientRefundBrl || 0) !== 0 ||
    Number(order.supplierAdjustmentBrl || 0) !== 0;

  const totals =
    !hasExplicitTotals &&
    Array.isArray(order.postSaleEvents) &&
    order.postSaleEvents.length > 0
      ? recalculateOrderPostSaleTotals(order.postSaleEvents)
      : {
          clientExtraFeeBrl: round2(Math.max(0, Number(order.clientExtraFeeBrl || 0))),
          clientRefundBrl: round2(Math.max(0, Number(order.clientRefundBrl || 0))),
          supplierAdjustmentBrl: round2(Number(order.supplierAdjustmentBrl || 0)),
        };

  const netRevenueBrl = round2(
    Math.max(0, baseRevenueBrl + totals.clientExtraFeeBrl - totals.clientRefundBrl)
  );
  const netMilesCostBrl = round2(
    Math.max(0, baseMilesCostBrl + totals.supplierAdjustmentBrl)
  );
  const netProfitBrl = round2(netRevenueBrl - netMilesCostBrl);
  const hasAdjustments =
    totals.clientExtraFeeBrl !== 0 ||
    totals.clientRefundBrl !== 0 ||
    totals.supplierAdjustmentBrl !== 0 ||
    (Array.isArray(order.postSaleEvents) && order.postSaleEvents.length > 0);

  return {
    baseRevenueBrl,
    clientExtraFeeBrl: totals.clientExtraFeeBrl,
    clientRefundBrl: totals.clientRefundBrl,
    netRevenueBrl,
    baseMilesCostBrl,
    supplierAdjustmentBrl: totals.supplierAdjustmentBrl,
    netMilesCostBrl,
    netProfitBrl,
    hasAdjustments,
  };
}

/**
 * Seleciona pedidos finalizados cuja viagem terminou entre 2 e 14 dias atrás
 * e que ainda não receberam a mensagem de Pós-Viagem (NPS + Cupom de Indicação).
 */
export function findEligiblePostTripNpsOrders<
  T extends {
    id: string;
    demandStatus?: string | null;
    status?: string | null;
    departureDate?: string | null;
    returnDate?: string | null;
    customerPhone?: string | null;
    postTripNpsSentAt?: string | null;
  }
>(orders: T[], nowMs = Date.now()): T[] {
  const MIN_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
  const MAX_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

  return (Array.isArray(orders) ? orders : []).filter((o) => {
    if (o.postTripNpsSentAt) return false;
    if (o.demandStatus !== "PEDIDO_FINALIZADO" && o.status !== "CONFIRMADO") {
      return false;
    }
    const phoneDigits = String(o.customerPhone || "").replace(/\D/g, "");
    if (phoneDigits.length < 10) return false;

    const tripEndDate = (o.returnDate || o.departureDate || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tripEndDate)) return false;

    const endMs = new Date(`${tripEndDate}T23:59:59-03:00`).getTime();
    if (Number.isNaN(endMs)) return false;

    const diff = nowMs - endMs;
    return diff >= MIN_DAYS_MS && diff <= MAX_DAYS_MS;
  });
}
