/**
 * Motor puro (client-safe) de cálculo de parcelamento no Cartão de Crédito (1x a 12x)
 * com repasse automático de taxa (gross-up) para proteger 100% da margem líquida da Sing Viagens.
 *
 * Fórmula gross-up:
 *   valorBrutoCartao = valorLiquidoSing / (1 - taxaPercentual / 100)
 * Assim, após o desconto da taxa do gateway/maquininha, a Sing recebe exatamente `valorLiquidoSing`.
 */

import { formatWhatsAppE164 } from "@/lib/travelDemandCrm";
import { formatStandardBaggageDisclosure } from "@/lib/flightEngine";

export const DEFAULT_CARD_FEE_TABLE: Record<number, number> = {
  1: 4.99,
  2: 6.99,
  3: 8.49,
  4: 9.89,
  5: 11.19,
  6: 12.49,
  7: 13.79,
  8: 15.09,
  9: 16.39,
  10: 17.59,
  11: 18.79,
  12: 19.99,
};

export interface CardInstallmentCalculation {
  installments: number;
  feePercent: number;
  netAmountToSingBrl: number;
  grossTotalWithFeeBrl: number;
  installmentValueBrl: number;
  feeAmountBrl: number;
}

export function getDefaultCardFeePercent(installments: number): number {
  const clamped = Math.max(1, Math.min(12, Math.round(Number(installments) || 1)));
  return DEFAULT_CARD_FEE_TABLE[clamped] ?? 19.99;
}

/**
 * Calcula o valor bruto a cobrar no cartão para garantir que a Sing receba
 * exatamente `netAmountBrl` líquido após a taxa do gateway (`feePercent`).
 */
export function calculateCardInstallmentOption(
  netAmountBrl: number,
  installments: number = 1,
  customFeePercent?: number
): CardInstallmentCalculation {
  const safeNet = Math.max(0, Number(netAmountBrl) || 0);
  const clampedInst = Math.max(1, Math.min(12, Math.round(Number(installments) || 1)));
  const rawFee =
    customFeePercent !== undefined && Number.isFinite(Number(customFeePercent))
      ? Number(customFeePercent)
      : getDefaultCardFeePercent(clampedInst);
  // Trava de segurança: taxa entre 0% e 45% (evita divisão por zero)
  const feePercent = Math.max(0, Math.min(45, Math.round(rawFee * 100) / 100));

  const divisor = 1 - feePercent / 100;
  const grossTotalWithFeeBrl =
    safeNet > 0 && divisor > 0
      ? Math.round((safeNet / divisor) * 100) / 100
      : 0;
  const installmentValueBrl =
    grossTotalWithFeeBrl > 0
      ? Math.round((grossTotalWithFeeBrl / clampedInst) * 100) / 100
      : 0;
  const feeAmountBrl =
    Math.round(Math.max(0, grossTotalWithFeeBrl - safeNet) * 100) / 100;

  return {
    installments: clampedInst,
    feePercent,
    netAmountToSingBrl: Math.round(safeNet * 100) / 100,
    grossTotalWithFeeBrl,
    installmentValueBrl,
    feeAmountBrl,
  };
}

export function buildCardInstallmentTable(
  netAmountBrl: number,
  maxInstallments: number = 12
): CardInstallmentCalculation[] {
  const maxN = Math.max(1, Math.min(12, Math.round(Number(maxInstallments) || 12)));
  const rows: CardInstallmentCalculation[] = [];
  for (let n = 1; n <= maxN; n++) {
    rows.push(calculateCardInstallmentOption(netAmountBrl, n));
  }
  return rows;
}

function fmtBrl(v: number): string {
  return Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/**
 * Gera mensagem profissional de WhatsApp enviando o Link de Pagamento no Cartão
 * (junto com o comparativo à vista no PIX e o Portal VIP `/acompanhar/...`).
 */
export function buildCardPaymentWhatsAppMessage(input: {
  id: string;
  pnr?: string;
  customerName: string;
  customerPhone: string;
  originCity: string;
  destinationCity: string;
  baggageSummary?: string;
  netPixAmountBrl: number;
  installments: number;
  grossTotalWithFeeBrl: number;
  installmentValueBrl: number;
  cardCheckoutUrl: string;
  pixKey?: string;
  pixBeneficiary?: string;
  pixCopyPaste?: string;
  trackingUrl?: string;
}): {
  targetPhone: string;
  formattedMessage: string;
  whatsappDeepLink: string;
} {
  const targetPhone = formatWhatsAppE164(input.customerPhone);
  const firstName =
    String(input.customerName || "Cliente").trim().split(/\s+/)[0] || "Cliente";

  const lines: string[] = [
    `💳 *LINK DE PAGAMENTO NO CARTÃO — SING VIAGENS*`,
    `Olá, *${firstName}*! Segue o link seguro para pagamento parcelado da sua viagem:`,
    ``,
    `📌 *Protocolo:* ${input.id}${
      input.pnr && input.pnr !== "AGUARDANDO" ? ` • *Localizador:* ${input.pnr}` : ""
    }`,
    `🛫 *Trecho:* ${input.originCity} → ${input.destinationCity}`,
    `🧳 *Franquia de Bagagem:* ${formatStandardBaggageDisclosure(
      input.baggageSummary
    )}`,
    ``,
    `💳 *Opção Cartão de Crédito (parcelado com juros da operadora do cartão):*`,
    ...(input.grossTotalWithFeeBrl > input.netPixAmountBrl + 0.01
      ? [
          `• *${input.installments}x de ${fmtBrl(input.installmentValueBrl)}* (Total: ${fmtBrl(
            input.grossTotalWithFeeBrl
          )})`,
        ]
      : [
          `• Parcele em até *${input.installments}x* diretamente no link seguro abaixo`,
        ]),
    `_Obs.: os valores no cartão de crédito são parcelados com os juros da operadora do cartão._`,
    ...(input.cardCheckoutUrl
      ? [`🔗 *Pagar no Cartão Agora:* ${input.cardCheckoutUrl}`]
      : []),
    ``,
    `💠 *Quer pagar sem juros? Realize via PIX:*`,
    `• *Valor à vista no PIX (sem juros):* *${fmtBrl(input.netPixAmountBrl)}*`,
    ...(input.pixKey
      ? [
          `• *Chave PIX:* ${input.pixKey}${
            input.pixBeneficiary ? ` (${input.pixBeneficiary})` : ""
          }`,
        ]
      : []),
    ...(input.pixCopyPaste
      ? [`• *PIX Copia e Cola:*`, input.pixCopyPaste]
      : []),
    ...(input.trackingUrl
      ? [
          ``,
          `📱 *Acompanhe sua viagem e acesse PIX/Cartão online:*`,
          input.trackingUrl,
        ]
      : []),
    ``,
    `Assim que o pagamento for aprovado, confirmamos imediatamente a emissão dos bilhetes! ✈️`,
  ];

  const formattedMessage = lines.join("\n");
  const whatsappDeepLink = targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(formattedMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(formattedMessage)}`;

  return {
    targetPhone,
    formattedMessage,
    whatsappDeepLink,
  };
}
