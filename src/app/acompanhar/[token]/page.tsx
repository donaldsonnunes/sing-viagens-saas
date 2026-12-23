"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ACTIVE_DEMAND_PIPELINE,
  DEMAND_STATUS_META,
  type DemandStatus,
} from "@/lib/travelDemandCrm";
import {
  TicketShareImageModal,
  type TicketCardRenderInput,
} from "@/components/TicketShareImageModal";
import {
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  MessageCircle,
  Plane,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { buildCardInstallmentTable } from "@/lib/cardInstallments";

interface PublicTrackingData {
  id: string;
  trackingToken: string;
  demandStatus: DemandStatus;
  statusLabel: string;
  statusDescription: string;
  customerFirstName: string;
  customerName: string;
  pnr: string | null;
  airline: string;
  flightCode: string;
  returnAirline: string;
  returnFlightCode: string;
  origin: string;
  destination: string;
  originCity: string;
  destinationCity: string;
  departureDate: string;
  returnDate: string | null;
  outboundDepartureTime: string;
  outboundArrivalTime: string;
  returnDepartureTime: string;
  returnArrivalTime: string;
  baggageSummary?: string;
  outboundStopsLabel?: string;
  returnStopsLabel?: string;
  passengersSummary: string;
  passengersCount: number;
  passengers: Array<{
    typeLabel: string;
    fullName: string;
    maskedCpf: string;
  }>;
  finalAmountBrl: number;
  airlineDirectReferencePrice: number;
  savingsAmount: number;
  emissionDatetime: string | null;
  pixPaidAt: string | null;
  cardPaidAt?: string | null;
  cardInstallments?: number;
  createdAt: string;
  updatedAt: string;
  payment: {
    pixKey: string;
    pixBeneficiary: string;
    pixCopyPaste: string;
    pixQrCodeBase64: string | null;
    pixExpiresAt: string | null;
    pixProvider: string;
    cardCheckoutUrl?: string;
    cardInstallments?: number;
    cardFeePercent?: number;
    cardTotalWithFeeBrl?: number | null;
    cardProvider?: string;
  } | null;
  supportWhatsapp: string;
}

function formatDateBr(iso?: string | null): string {
  if (!iso) return "—";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export default function PublicClientTrackingPage() {
  const params = useParams();
  const token = String(params?.token || "");

  const [data, setData] = useState<PublicTrackingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showCardTable, setShowCardTable] = useState(false);
  const [ticketModalData, setTicketModalData] =
    useState<TicketCardRenderInput | null>(null);

  const loadTracking = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/tracking/${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok || !json.tracking) {
          setErrorMsg(json.error || "Não foi possível localizar sua viagem.");
          setData(null);
          return;
        }
        setData(json.tracking);
        setErrorMsg("");
      } catch {
        if (!silent) setErrorMsg("Erro de conexão ao consultar sua viagem.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    loadTracking(false);
  }, [loadTracking]);

  // Polling automático a cada 10s enquanto aguarda emissão ou confirmação de PIX
  useEffect(() => {
    if (!data) return;
    if (
      data.demandStatus === "PEDIDO_FINALIZADO" ||
      data.demandStatus === "CANCELADO"
    ) {
      return;
    }
    const timer = setInterval(() => {
      loadTracking(true);
    }, 10000);
    return () => clearInterval(timer);
  }, [data, loadTracking]);

  const copyText = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const formatBRL = (val: number) =>
    Number(val || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  const currentStageIndex = data
    ? ACTIVE_DEMAND_PIPELINE.indexOf(data.demandStatus)
    : -1;

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#172C3B] pb-20">
      {/* Header VIP */}
      <section className="bg-[#0E1B24] text-[#E8E2D9] pt-24 pb-10 -mt-20 border-b border-[#BD9472]/35">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#BD9472]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Acompanhamento VIP em Tempo Real • Sing Viagens</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
              {data
                ? `Olá, ${data.customerFirstName}! Acompanhe sua viagem`
                : "Acompanhamento de Viagem"}
            </h1>
            {data && (
              <p className="text-xs text-[#E8E2D9]/80 mt-1">
                Protocolo{" "}
                <strong className="font-mono text-[#BD9472]">{data.id}</strong> •{" "}
                {data.originCity} → {data.destinationCity}
              </p>
            )}
          </div>
          {data && (
            <button
              type="button"
              onClick={() => loadTracking(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#BD9472]" />
              <span>Atualizar Status</span>
            </button>
          )}
        </div>
      </section>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {loading ? (
          <div className="rounded-2xl bg-white border border-gray-200 p-12 text-center text-sm text-gray-500 shadow-xs">
            Carregando status da sua solicitação de viagem...
          </div>
        ) : errorMsg || !data ? (
          <div className="rounded-2xl bg-white border border-red-200 p-10 text-center space-y-4 shadow-xs">
            <Plane className="w-10 h-10 text-gray-300 mx-auto" />
            <div className="text-base font-extrabold text-[#172C3B]">
              {errorMsg || "Link de acompanhamento não encontrado."}
            </div>
            <p className="text-xs text-gray-500">
              Verifique se o link foi copiado por completo ou acesse sua conta Sing Viagens.
            </p>
            <Link
              href="/conta"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#172C3B] text-white text-xs font-bold"
            >
              Acessar Minha Conta
            </Link>
          </div>
        ) : (
          <>
            {/* 1. TIMELINE INTERATIVA DE 5 ETAPAS */}
            <div className="rounded-2xl bg-white border border-gray-200 p-6 shadow-xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                    Status Atual da Sua Viagem
                  </div>
                  <div className="text-lg font-extrabold text-[#172C3B] mt-0.5">
                    {data.statusLabel}
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {data.statusDescription}
                  </p>
                </div>
                <span
                  className={`px-3 py-1.5 rounded-full border text-xs font-extrabold ${
                    DEMAND_STATUS_META[data.demandStatus].badgeClass
                  }`}
                >
                  {data.statusLabel}
                </span>
              </div>

              {data.demandStatus !== "CANCELADO" && (
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-2">
                  {ACTIVE_DEMAND_PIPELINE.map((st, idx) => {
                    const meta = DEMAND_STATUS_META[st];
                    const done = currentStageIndex > idx;
                    const current = currentStageIndex === idx;
                    return (
                      <div
                        key={st}
                        className={`rounded-xl border p-3 transition ${
                          current
                            ? "bg-[#172C3B] text-white border-[#BD9472] shadow-md"
                            : done
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : "bg-gray-50 border-gray-200 text-gray-400"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-black">
                            0{idx + 1}
                          </span>
                          {done ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : current ? (
                            <Clock className="w-4 h-4 text-[#BD9472] animate-pulse" />
                          ) : null}
                        </div>
                        <div className="text-xs font-extrabold mt-1.5 leading-tight">
                          {meta.shortLabel}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {(data.pixPaidAt || data.cardPaidAt) && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {data.cardPaidAt
                      ? `Pagamento no Cartão (${data.cardInstallments || 1}x) confirmado em ${new Date(
                          data.cardPaidAt
                        ).toLocaleString("pt-BR")}!`
                      : `Pagamento PIX confirmado em ${new Date(
                          data.pixPaidAt!
                        ).toLocaleString("pt-BR")}!`}
                  </span>
                </div>
              )}
            </div>

            {/* 2. LOCALIZADOR OFICIAL (PNR) + BILHETE VIP EM PNG */}
            {data.pnr && (
              <div className="rounded-2xl bg-[#0E1B24] text-white border border-[#BD9472]/50 p-6 shadow-md space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-widest text-[#BD9472]">
                      Localizador Oficial da Companhia Aérea (PNR)
                    </div>
                    <div className="font-mono text-3xl sm:text-4xl font-black tracking-[0.2em] text-white mt-1">
                      {data.pnr}
                    </div>
                    <p className="text-[11px] text-[#E8E2D9]/75 mt-1">
                      Use este código no site ou aplicativo da{" "}
                      <strong>{data.airline}</strong> para consultar sua reserva e fazer check-in.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => copyText("pnr-only", data.pnr || "")}
                      className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-extrabold transition"
                    >
                      {copiedKey === "pnr-only" ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ClipboardCopy className="w-4 h-4 text-[#BD9472]" />
                      )}
                      <span>
                        {copiedKey === "pnr-only"
                          ? "Localizador Copiado!"
                          : "Copiar Localizador"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setTicketModalData({
                          pnr: data.pnr || "",
                          recipientName: data.customerName,
                          recipientPhone: "",
                          passengerNames: data.passengers.map((p) => p.fullName),
                          airline: data.airline,
                          flightCode: data.flightCode,
                          returnAirline: data.returnAirline,
                          returnFlightCode: data.returnFlightCode,
                          origin: data.origin,
                          destination: data.destination,
                          originCity: data.originCity,
                          destinationCity: data.destinationCity,
                          departureDate: data.departureDate,
                          returnDate: data.returnDate || undefined,
                          outboundDepartureTime: data.outboundDepartureTime,
                          outboundArrivalTime: data.outboundArrivalTime,
                          returnDepartureTime: data.returnDepartureTime,
                          returnArrivalTime: data.returnArrivalTime,
                          baggageSummary: data.baggageSummary,
                          outboundStopsLabel: data.outboundStopsLabel,
                          returnStopsLabel: data.returnStopsLabel,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-[#0E1B24] text-xs font-extrabold transition shadow"
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>Baixar Bilhete VIP (PNG)</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 3. PAGAMENTO PIX ONLINE (QUANDO EM PENDENTE_PAGAMENTO) */}
            {data.demandStatus === "PENDENTE_PAGAMENTO" && data.payment && (
              <div className="rounded-2xl bg-white border-2 border-emerald-400 p-6 shadow-md space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                      <QrCode className="w-4 h-4" />
                      <span>Pagamento via PIX Disponível</span>
                    </div>
                    <h2 className="text-lg font-extrabold text-[#172C3B] mt-0.5">
                      Finalize o pagamento de {formatBRL(data.finalAmountBrl)}
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
                    <Clock className="w-3.5 h-3.5 animate-pulse" />
                    <span>Aguardando pagamento</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                  {data.payment.pixQrCodeBase64 && (
                    <div className="md:col-span-4 flex flex-col items-center justify-center p-4 rounded-2xl bg-[#FAF8F5] border border-gray-200">
                      <img
                        src={`data:image/png;base64,${data.payment.pixQrCodeBase64}`}
                        alt="QR Code PIX Sing Viagens"
                        className="w-48 h-48 object-contain rounded-lg"
                      />
                      <span className="text-[10px] font-bold text-gray-500 mt-2">
                        Escaneie no app do seu banco
                      </span>
                    </div>
                  )}

                  <div
                    className={`${
                      data.payment.pixQrCodeBase64
                        ? "md:col-span-8"
                        : "md:col-span-12"
                    } space-y-3`}
                  >
                    {data.payment.pixCopyPaste && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-extrabold text-[#172C3B]">
                          PIX Copia e Cola (Recomendado — valor já preenchido):
                        </div>
                        <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 font-mono text-[11px] break-all text-gray-700 max-h-24 overflow-y-auto">
                          {data.payment.pixCopyPaste}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              "pix-copypaste",
                              data.payment?.pixCopyPaste || ""
                            )
                          }
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition shadow"
                        >
                          {copiedKey === "pix-copypaste" ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <ClipboardCopy className="w-4 h-4" />
                          )}
                          <span>
                            {copiedKey === "pix-copypaste"
                              ? "PIX Copia e Cola Copiado!"
                              : "Copiar PIX Copia e Cola"}
                          </span>
                        </button>
                      </div>
                    )}

                    {data.payment.pixKey && (
                      <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="text-gray-500">Chave PIX: </span>
                          <strong className="font-mono text-[#172C3B]">
                            {data.payment.pixKey}
                          </strong>
                          <div className="text-[11px] text-gray-500">
                            Favorecido: {data.payment.pixBeneficiary}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            copyText("pix-key", data.payment?.pixKey || "")
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAF8F5] border border-gray-300 hover:border-[#BD9472] text-[11px] font-bold"
                        >
                          {copiedKey === "pix-key" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <ClipboardCopy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedKey === "pix-key" ? "Copiado!" : "Copiar Chave"}
                          </span>
                        </button>
                      </div>
                    )}

                    <p className="text-[11px] text-gray-500">
                      {data.payment.pixProvider === "ASAAS" ||
                      data.payment.pixProvider === "MERCADOPAGO"
                        ? "Baixa automática ativa: assim que você concluir o PIX, esta tela será atualizada automaticamente em instantes."
                        : "Após efetuar o PIX, envie o comprovante no WhatsApp da Sing Viagens para conclusão imediata do seu pedido."}
                    </p>
                  </div>
                </div>

                {/* Opção 2: Cartão de Crédito Parcelado (1x a 12x com taxa inclusa) */}
                <div className="pt-4 border-t border-gray-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
                      <CreditCard className="w-4 h-4 text-indigo-600" />
                      <span>Prefere parcelar no Cartão de Crédito (até 12x)?</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCardTable((v) => !v)}
                      className="text-[11px] font-bold text-indigo-700 hover:underline"
                    >
                      {showCardTable
                        ? "Ocultar tabela 1x–12x"
                        : "Ver simulação 1x a 12x"}
                    </button>
                  </div>

                  {data.payment.cardCheckoutUrl ? (
                    <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs space-y-0.5">
                        <div className="font-extrabold text-indigo-950">
                          Link de Cartão Pronto —{" "}
                          {data.payment.cardInstallments &&
                          data.payment.cardTotalWithFeeBrl
                            ? `em até ${data.payment.cardInstallments}x de ${formatBRL(
                                Math.round(
                                  (data.payment.cardTotalWithFeeBrl /
                                    data.payment.cardInstallments) *
                                    100
                                ) / 100
                              )}`
                            : "Parcelamento disponível"}
                        </div>
                        {data.payment.cardTotalWithFeeBrl && (
                          <div className="text-[11px] text-indigo-800">
                            Total no cartão com taxa de parcelamento:{" "}
                            <strong className="font-mono">
                              {formatBRL(data.payment.cardTotalWithFeeBrl)}
                            </strong>{" "}
                            (à vista no PIX sai por{" "}
                            <strong className="font-mono">
                              {formatBRL(data.finalAmountBrl)}
                            </strong>
                            )
                          </div>
                        )}
                      </div>
                      <a
                        href={data.payment.cardCheckoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold transition shadow shrink-0"
                      >
                        <CreditCard className="w-4 h-4" />
                        <span>Pagar no Cartão Agora</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-indigo-50/60 border border-indigo-200 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-indigo-950">
                        Parcelamento em até <strong>12x no cartão</strong> (com taxa de
                        parcelamento da operadora). Peça o link direto ao nosso consultor:
                      </span>
                      {data.supportWhatsapp && (
                        <a
                          href={`https://wa.me/${
                            data.supportWhatsapp.length <= 11
                              ? `55${data.supportWhatsapp}`
                              : data.supportWhatsapp
                          }?text=${encodeURIComponent(
                            `Olá Sing Viagens! Gostaria do link para pagar minha viagem protocolo ${data.id} parcelado no cartão de crédito.`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-extrabold transition"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>Pedir Link Cartão no WhatsApp</span>
                        </a>
                      )}
                    </div>
                  )}

                  {showCardTable && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-[11px]">
                      {buildCardInstallmentTable(data.finalAmountBrl, 12).map(
                        (row) => (
                          <div
                            key={row.installments}
                            className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-2.5"
                          >
                            <div className="font-mono font-extrabold text-[#172C3B]">
                              {row.installments}x de{" "}
                              {formatBRL(row.installmentValueBrl)}
                            </div>
                            <div className="text-[10px] text-gray-500">
                              Total {formatBRL(row.grossTotalWithFeeBrl)}
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. DETALHES DOS VOOS & PASSAGEIROS */}
            <div className="rounded-2xl bg-white border border-gray-200 p-6 shadow-xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#172C3B]">
                  <Plane className="w-4 h-4 text-[#BD9472]" />
                  <span>Itinerário & Horários dos Voos</span>
                </div>
                <div className="text-right">
                  <span className="font-mono text-base font-black text-emerald-700">
                    {formatBRL(data.finalAmountBrl)}
                  </span>
                  {data.savingsAmount > 0 && (
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                      Economia de {formatBRL(data.savingsAmount)}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-4 space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                    Voo de Ida
                  </div>
                  <div className="text-base font-extrabold text-[#172C3B]">
                    {data.originCity} → {data.destinationCity}
                  </div>
                  <div className="flex items-center gap-1.5 text-gray-700 font-semibold">
                    <Calendar className="w-3.5 h-3.5 text-[#BD9472]" />
                    <span>{formatDateBr(data.departureDate)}</span>
                    {data.outboundDepartureTime && (
                      <span className="font-mono font-black text-orange-600">
                        • {data.outboundDepartureTime}
                        {data.outboundArrivalTime
                          ? ` → ${data.outboundArrivalTime}`
                          : ""}
                      </span>
                    )}
                  </div>
                  <div className="text-gray-600">
                    {data.airline} • Voo{" "}
                    <strong className="font-mono">{data.flightCode}</strong>
                  </div>
                </div>

                {data.returnDate && (
                  <div className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-4 space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                      Voo de Volta
                    </div>
                    <div className="text-base font-extrabold text-[#172C3B]">
                      {data.destinationCity} → {data.originCity}
                    </div>
                    <div className="flex items-center gap-1.5 text-gray-700 font-semibold">
                      <Calendar className="w-3.5 h-3.5 text-[#BD9472]" />
                      <span>{formatDateBr(data.returnDate)}</span>
                      {data.returnDepartureTime && (
                        <span className="font-mono font-black text-orange-600">
                          • {data.returnDepartureTime}
                          {data.returnArrivalTime
                            ? ` → ${data.returnArrivalTime}`
                            : ""}
                        </span>
                      )}
                    </div>
                    <div className="text-gray-600">
                      {data.returnAirline || data.airline} • Voo{" "}
                      <strong className="font-mono">
                        {data.returnFlightCode || data.flightCode}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Franquia de Bagagem da Viagem */}
              <div className="rounded-xl bg-amber-50/75 border border-amber-200 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-900 block">
                    🧳 Franquia de Bagagem do Bilhete
                  </span>
                  <span className="font-bold text-[#172C3B]">
                    {data.baggageSummary ||
                      "1 item pessoal + 1 mala de mão (até 10kg) — sem mala despachada inclusa"}
                  </span>
                </div>
              </div>

              {/* Passageiros */}
              <div className="space-y-2 pt-2 border-t border-gray-100">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#BD9472]" />
                  <span>
                    Passageiros ({data.passengersCount} — {data.passengersSummary})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {data.passengers.map((p, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-[#FAF8F5] border border-gray-200 px-3.5 py-2.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="text-[10px] font-bold text-[#BD9472] uppercase">
                          {p.typeLabel}
                        </div>
                        <div className="font-extrabold text-[#172C3B]">
                          {p.fullName}
                        </div>
                      </div>
                      {p.maskedCpf && (
                        <span className="font-mono text-[11px] text-gray-500">
                          CPF {p.maskedCpf}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Rodapé de Confiança & Suporte */}
            <div className="rounded-2xl bg-white border border-gray-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-gray-600">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Ambiente seguro Sing Viagens • Atualização automática a cada 10 segundos.
                </span>
              </div>
              {data.supportWhatsapp && (
                <a
                  href={`https://wa.me/${
                    data.supportWhatsapp.length <= 11
                      ? `55${data.supportWhatsapp}`
                      : data.supportWhatsapp
                  }?text=${encodeURIComponent(
                    `Olá Sing Viagens! Gostaria de falar sobre minha viagem protocolo ${data.id}.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Falar com Consultor no WhatsApp</span>
                </a>
              )}
            </div>
          </>
        )}
      </div>

      {ticketModalData && (
        <TicketShareImageModal
          ticketData={ticketModalData}
          onClose={() => setTicketModalData(null)}
        />
      )}
    </div>
  );
}
