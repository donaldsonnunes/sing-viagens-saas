"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ACTIVE_DEMAND_PIPELINE,
  ALL_DEMAND_STATUSES,
  buildTelegramSupplierShareMessage,
  DEMAND_STATUS_META,
  type DemandStatus,
} from "@/lib/travelDemandCrm";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  KanbanSquare,
  ListFilter,
  MessageCircle,
  Plane,
  RefreshCw,
  Save,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
} from "lucide-react";

import {
  TicketShareImageModal,
  type TicketCardRenderInput,
} from "@/components/TicketShareImageModal";

interface DemandRecord {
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
  passengersSummary: string;
  passengersCount: number;
  passengersDetails?: Array<{
    typeLabel?: string;
    firstName?: string;
    lastName?: string;
    fullName?: string;
    birthDate?: string;
    cpf?: string;
    email?: string;
    phone?: string;
    passport?: string;
    passportExpiry?: string;
  }>;
  totalMilesRequired?: number;
  milesCostTotal?: number;
  singTotalPrice: number;
  finalAmountBrl: number;
  airlineDirectReferencePrice: number;
  savingsAmount: number;
  paymentMethod: string;
  status: string;
  demandStatus: DemandStatus;
  milesSellerName?: string;
  milesSellerEmail?: string;
  milesSellerPixKey?: string;
  milesPurchaseAmountBrl?: number | null;
  emissionDatetime?: string | null;
  pixKey?: string;
  pixBeneficiary?: string;
  pixCopyPaste?: string;
  crmNotes?: string;
  whatsappPaymentSentAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  } catch {
    return "";
  }
}

export default function AdminCrmPage() {
  const [demands, setDemands] = useState<DemandRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [viewMode, setViewMode] = useState<"KANBAN" | "LIST">("KANBAN");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [defaults, setDefaults] = useState({
    pixKey: "",
    pixBeneficiary: "Sing Viagens e Turismo Ltda",
    whatsappWebhookConfigured: false,
  });

  // Estado do Drawer de Edição da Demanda
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formStatus, setFormStatus] = useState<DemandStatus>("SOLICITACAO_PENDENTE");
  const [formPnr, setFormPnr] = useState("");
  const [formOutDepTime, setFormOutDepTime] = useState("");
  const [formOutArrTime, setFormOutArrTime] = useState("");
  const [formRetDepTime, setFormRetDepTime] = useState("");
  const [formRetArrTime, setFormRetArrTime] = useState("");
  const [formTotalMiles, setFormTotalMiles] = useState("");
  const [formMilesPurchaseAmount, setFormMilesPurchaseAmount] = useState("");
  const [formSellerName, setFormSellerName] = useState("");
  const [formSellerEmail, setFormSellerEmail] = useState("");
  const [formSellerPixKey, setFormSellerPixKey] = useState("");
  const [formEmissionDatetime, setFormEmissionDatetime] = useState("");
  const [formFinalAmount, setFormFinalAmount] = useState("");
  const [formPixKey, setFormPixKey] = useState("");
  const [formPixBeneficiary, setFormPixBeneficiary] = useState("");
  const [formPixCopyPaste, setFormPixCopyPaste] = useState("");
  const [formNotes, setFormNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showTelegramPreview, setShowTelegramPreview] = useState(false);
  const [ticketModalData, setTicketModalData] = useState<TicketCardRenderInput | null>(null);
  const [lastWhatsappDispatch, setLastWhatsappDispatch] = useState<{
    whatsappSent: boolean;
    targetPhone: string;
    formattedMessage: string;
    whatsappDeepLink: string;
    pnrOnlyText?: string;
    pnrOnlyDeepLink?: string;
  } | null>(null);

  const selectedDemand = useMemo(
    () => demands.find((d) => d.id === selectedId) || null,
    [demands, selectedId]
  );

  const loadDemands = async () => {
    setLoading(true);
    setAuthError("");
    try {
      const res = await fetch("/api/admin/demands", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setAuthError(
          "Acesso restrito a administradores. Faça login em /conta com sua conta Admin."
        );
        return;
      }
      const data = await res.json();
      if (Array.isArray(data.demands)) {
        setDemands(data.demands);
      }
      if (data.defaults) {
        setDefaults(data.defaults);
      }
    } catch {
      setAuthError("Erro de conexão ao carregar demandas do CRM.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDemands();
  }, []);

  const openDemandDrawer = (d: DemandRecord) => {
    setSelectedId(d.id);
    setFormStatus(d.demandStatus);
    setFormPnr(d.pnr === "AGUARDANDO" ? "" : d.pnr || "");
    setFormOutDepTime(d.outboundDepartureTime || "");
    setFormOutArrTime(d.outboundArrivalTime || "");
    setFormRetDepTime(d.returnDepartureTime || "");
    setFormRetArrTime(d.returnArrivalTime || "");
    setFormTotalMiles(String(d.totalMilesRequired ?? 0));
    setFormMilesPurchaseAmount(
      String(d.milesPurchaseAmountBrl ?? d.milesCostTotal ?? "")
    );
    setFormSellerName(d.milesSellerName || "");
    setFormSellerEmail(d.milesSellerEmail || "");
    setFormSellerPixKey(d.milesSellerPixKey || "");
    setFormEmissionDatetime(toDatetimeLocalValue(d.emissionDatetime));
    setFormFinalAmount(String(d.finalAmountBrl ?? d.singTotalPrice ?? ""));
    setFormPixKey(d.pixKey || defaults.pixKey || "");
    setFormPixBeneficiary(
      d.pixBeneficiary || defaults.pixBeneficiary || "Sing Viagens e Turismo Ltda"
    );
    setFormPixCopyPaste(d.pixCopyPaste || "");
    setFormNotes(d.crmNotes || "");
    setFeedbackMsg("");
    setErrorMsg("");
    setShowTelegramPreview(false);
    setLastWhatsappDispatch(null);
  };

  const handleNativeShareToApps = async () => {
    if (!selectedDemand) return;
    const sharePayload = buildTelegramSupplierShareMessage({
      ...selectedDemand,
      totalMilesRequired:
        formTotalMiles !== ""
          ? Number(formTotalMiles)
          : selectedDemand.totalMilesRequired,
      milesPurchaseAmountBrl:
        formMilesPurchaseAmount !== ""
          ? Number(formMilesPurchaseAmount)
          : selectedDemand.milesPurchaseAmountBrl ?? selectedDemand.milesCostTotal,
    });
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: sharePayload.title,
          text: sharePayload.formattedMessage,
        });
        setFeedbackMsg("Compartilhado com sucesso via menu do dispositivo!");
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    copyText("telegram-supplier", sharePayload.formattedMessage);
    setFeedbackMsg(
      "Texto amigável copiado! No computador sem menu nativo, clique em 'Abrir no Telegram' ou cole (Ctrl+V) direto na conversa."
    );
  };

  const copyText = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSaveDemand = async (
    overrideStatus?: DemandStatus,
    action: "UPDATE_DEMAND" | "MOVE_TO_PENDING_PAYMENT" = "UPDATE_DEMAND"
  ) => {
    if (!selectedDemand) return;
    setSaving(true);
    setFeedbackMsg("");
    setErrorMsg("");
    try {
      const targetStatus =
        action === "MOVE_TO_PENDING_PAYMENT"
          ? "PENDENTE_PAGAMENTO"
          : overrideStatus || formStatus;

      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          orderId: selectedDemand.id,
          demandStatus: targetStatus,
          pnr: formPnr.trim() || "AGUARDANDO",
          outboundDepartureTime: formOutDepTime.trim(),
          outboundArrivalTime: formOutArrTime.trim(),
          returnDepartureTime: formRetDepTime.trim(),
          returnArrivalTime: formRetArrTime.trim(),
          totalMilesRequired: formTotalMiles !== "" ? Number(formTotalMiles) : undefined,
          milesPurchaseAmountBrl:
            formMilesPurchaseAmount !== ""
              ? Number(formMilesPurchaseAmount)
              : undefined,
          milesSellerName: formSellerName,
          milesSellerEmail: formSellerEmail,
          milesSellerPixKey: formSellerPixKey,
          emissionDatetime: formEmissionDatetime || null,
          finalAmountBrl: formFinalAmount ? Number(formFinalAmount) : undefined,
          pixKey: formPixKey,
          pixBeneficiary: formPixBeneficiary,
          pixCopyPaste: formPixCopyPaste,
          crmNotes: formNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível salvar a demanda.");
        return;
      }
      if (data.demand) {
        setDemands((prev) =>
          prev.map((item) => (item.id === data.demand.id ? data.demand : item))
        );
        setFormStatus(data.demand.demandStatus);
      }
      if (data.whatsappDispatch) {
        setLastWhatsappDispatch(data.whatsappDispatch);
        setFeedbackMsg(
          data.whatsappDispatch.whatsappSent
            ? "Status alterado para Pendente Pagamento e mensagem enviada automaticamente no WhatsApp!"
            : "Status alterado para Pendente Pagamento! Clique em 'Abrir no WhatsApp Agora' abaixo para enviar ao cliente."
        );
        if (
          !data.whatsappDispatch.whatsappSent &&
          data.whatsappDispatch.whatsappDeepLink &&
          typeof window !== "undefined"
        ) {
          window.open(data.whatsappDispatch.whatsappDeepLink, "_blank", "noopener,noreferrer");
        }
      } else {
        setFeedbackMsg(
          `Demanda atualizada (${DEMAND_STATUS_META[targetStatus].label}).`
        );
      }
    } catch {
      setErrorMsg("Erro de rede ao salvar demanda.");
    } finally {
      setSaving(false);
    }
  };

  const handleSendPassengerTicket = async (passengerIndex: number) => {
    if (!selectedDemand) return;
    setErrorMsg("");
    setFeedbackMsg("");
    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_PASSENGER_TICKET_WHATSAPP",
          orderId: selectedDemand.id,
          passengerIndex,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível gerar o envio do passageiro.");
        return;
      }
      if (data.whatsappDispatch?.whatsappSent) {
        setFeedbackMsg("Bilhete enviado automaticamente no WhatsApp do passageiro!");
      } else if (data.whatsappDispatch?.whatsappDeepLink) {
        window.open(data.whatsappDispatch.whatsappDeepLink, "_blank", "noopener,noreferrer");
        setFeedbackMsg("WhatsApp do passageiro aberto com os dados da passagem!");
      }
    } catch {
      setErrorMsg("Erro ao gerar WhatsApp do passageiro.");
    }
  };

  const filteredDemands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return demands.filter((d) => {
      if (statusFilter !== "ALL" && d.demandStatus !== statusFilter) return false;
      if (!q) return true;
      const paxText = (d.passengersDetails || [])
        .map((p) => `${p.fullName || ""} ${p.firstName || ""} ${p.lastName || ""} ${p.cpf || ""}`)
        .join(" ")
        .toLowerCase();
      return (
        d.id.toLowerCase().includes(q) ||
        (d.pnr || "").toLowerCase().includes(q) ||
        d.customerName.toLowerCase().includes(q) ||
        d.userEmail.toLowerCase().includes(q) ||
        d.origin.toLowerCase().includes(q) ||
        d.destination.toLowerCase().includes(q) ||
        d.airline.toLowerCase().includes(q) ||
        paxText.includes(q)
      );
    });
  }, [demands, statusFilter, searchQuery]);

  const formatBRL = (val: number) =>
    Number(val || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] pb-20">
      {/* Header CRM */}
      <section className="bg-[#0E1B24] text-[#E8E2D9] border-b border-[#BD9472]/35 py-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#BD9472]">
              <KanbanSquare className="w-4 h-4" />
              <span>CRM de Emissão de Passagens & Milhas</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
              Demandas de Viagens — Pipeline Operacional
            </h1>
            <p className="text-xs sm:text-sm text-[#E8E2D9]/80 mt-1">
              Acompanhe solicitações da entrada até a finalização, preencha vendedor de milhas, localizador e envie cobrança PIX no WhatsApp com 1 clique.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`px-3 py-1.5 rounded-xl font-mono text-[11px] font-bold border ${
                defaults.whatsappWebhookConfigured
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/35"
                  : "bg-amber-500/15 text-amber-200 border-amber-400/35"
              }`}
            >
              WhatsApp:{" "}
              {defaults.whatsappWebhookConfigured
                ? "Webhook Automático Ativo"
                : "Modo 1-Clique (wa.me)"}
            </span>
            <button
              type="button"
              onClick={loadDemands}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#BD9472]" />
              <span>Atualizar</span>
            </button>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-[#0E1B24] text-xs font-extrabold transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar ao Admin</span>
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {authError ? (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-6 text-center space-y-3">
            <div className="text-sm font-bold text-red-800">{authError}</div>
            <Link
              href="/conta?redirect=/admin/crm"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#172C3B] text-white text-xs font-bold"
            >
              Entrar como Administrador
            </Link>
          </div>
        ) : (
          <>
            {/* KPIs do Funil */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {ALL_DEMAND_STATUSES.map((st) => {
                const meta = DEMAND_STATUS_META[st];
                const count = demands.filter((d) => d.demandStatus === st).length;
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(active ? "ALL" : st)}
                    className={`rounded-2xl p-4 text-left border transition shadow-xs ${
                      active
                        ? "bg-[#172C3B] text-white border-[#BD9472] ring-2 ring-[#BD9472]/40"
                        : "bg-white text-[#172C3B] border-gray-200 hover:border-[#BD9472]"
                    }`}
                  >
                    <div
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        active ? "text-[#BD9472]" : "text-gray-500"
                      }`}
                    >
                      {meta.shortLabel}
                    </div>
                    <div className="text-2xl font-black font-mono mt-1">{count}</div>
                    <div
                      className={`text-[10px] truncate mt-0.5 ${
                        active ? "text-white/75" : "text-gray-400"
                      }`}
                    >
                      {meta.label}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Barra de Filtros */}
            <div className="rounded-2xl bg-white border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por protocolo, PNR, cliente, CPF, origem/destino ou cia..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-300 text-xs focus:border-[#BD9472] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {statusFilter !== "ALL" && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("ALL")}
                    className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-[#172C3B]"
                  >
                    Limpar filtro ({DEMAND_STATUS_META[statusFilter as DemandStatus]?.shortLabel}) ×
                  </button>
                )}
                <div className="inline-flex rounded-xl bg-gray-100 p-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setViewMode("KANBAN")}
                    className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition ${
                      viewMode === "KANBAN"
                        ? "bg-[#172C3B] text-white"
                        : "text-gray-600 hover:text-[#172C3B]"
                    }`}
                  >
                    <KanbanSquare className="w-3.5 h-3.5" />
                    <span>Kanban</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("LIST")}
                    className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition ${
                      viewMode === "LIST"
                        ? "bg-[#172C3B] text-white"
                        : "text-gray-600 hover:text-[#172C3B]"
                    }`}
                  >
                    <ListFilter className="w-3.5 h-3.5" />
                    <span>Lista</span>
                  </button>
                </div>
              </div>
            </div>

            {loading ? (
              <div className="rounded-2xl bg-white border border-gray-200 p-12 text-center text-sm text-gray-500">
                Carregando demandas de viagens do Supabase...
              </div>
            ) : filteredDemands.length === 0 ? (
              <div className="rounded-2xl bg-white border border-dashed border-gray-300 p-12 text-center space-y-2">
                <Plane className="w-8 h-8 text-gray-300 mx-auto" />
                <div className="text-sm font-bold text-[#172C3B]">
                  Nenhuma demanda de viagem encontrada
                </div>
                <p className="text-xs text-gray-500">
                  Assim que um cliente finalizar uma solicitação em <code>/checkout</code>, ela aparecerá automaticamente aqui na coluna <strong>1. Solicitação Pendente</strong>.
                </p>
              </div>
            ) : viewMode === "KANBAN" ? (
              /* VISÃO KANBAN (5 Colunas do Funil) */
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-start">
                {ACTIVE_DEMAND_PIPELINE.map((colStatus, colIdx) => {
                  const meta = DEMAND_STATUS_META[colStatus];
                  const colItems = filteredDemands.filter(
                    (d) => d.demandStatus === colStatus
                  );
                  return (
                    <div
                      key={colStatus}
                      className="rounded-2xl bg-white border border-gray-200 overflow-hidden shadow-xs"
                    >
                      <div
                        className={`px-4 py-3 border-b flex items-center justify-between ${meta.headerBgClass}`}
                      >
                        <div>
                          <div className="text-[10px] font-mono uppercase font-bold text-gray-500">
                            Etapa {colIdx + 1}
                          </div>
                          <div className="text-xs font-extrabold text-[#172C3B]">
                            {meta.label}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 font-mono text-xs font-black text-[#172C3B]">
                          {colItems.length}
                        </span>
                      </div>

                      <div className="p-3 space-y-3 min-h-[180px] max-h-[72vh] overflow-y-auto">
                        {colItems.length === 0 ? (
                          <div className="p-4 rounded-xl border border-dashed border-gray-200 text-center text-[11px] text-gray-400">
                            Sem demandas nesta etapa
                          </div>
                        ) : (
                          colItems.map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => openDemandDrawer(d)}
                              className={`w-full text-left rounded-xl border p-3.5 space-y-2 transition hover:shadow-md ${
                                selectedId === d.id
                                  ? "border-[#BD9472] bg-[#FAF8F5] ring-2 ring-[#BD9472]/30"
                                  : "border-gray-200 bg-white hover:border-[#BD9472]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                                <span className="text-gray-400 truncate">{d.id}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded font-bold ${
                                    d.pnr && d.pnr !== "AGUARDANDO"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : "bg-amber-50 text-amber-800 border border-amber-200"
                                  }`}
                                >
                                  {d.pnr && d.pnr !== "AGUARDANDO"
                                    ? `PNR: ${d.pnr}`
                                    : "Sem PNR"}
                                </span>
                              </div>

                              <div className="font-extrabold text-sm text-[#172C3B]">
                                {d.origin} → {d.destination}
                              </div>

                              <div className="text-[11px] font-bold text-orange-600">
                                {d.airline} • {d.flightCode}
                              </div>

                              <div className="text-[11px] text-gray-600 flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-[#BD9472] shrink-0" />
                                <span>
                                  {d.departureDate}
                                  {d.returnDate ? ` → ${d.returnDate}` : " (Só Ida)"}
                                </span>
                              </div>

                              <div className="flex items-center justify-between text-[11px] text-gray-600 pt-1 border-t border-gray-100">
                                <span className="inline-flex items-center gap-1 font-semibold">
                                  <Users className="w-3 h-3 text-[#BD9472]" />
                                  {d.passengersCount} pax
                                </span>
                                <span className="font-mono font-bold text-[#172C3B]">
                                  {Number(d.totalMilesRequired || 0).toLocaleString("pt-BR")} mi
                                </span>
                              </div>

                              <div className="flex items-center justify-between pt-1">
                                <span className="text-[11px] text-gray-500 truncate max-w-[120px]">
                                  {d.customerName}
                                </span>
                                <span className="text-xs font-black text-emerald-700 font-mono">
                                  {formatBRL(d.finalAmountBrl ?? d.singTotalPrice)}
                                </span>
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* VISÃO LISTA DETALHADA */
              <div className="rounded-2xl bg-white border border-gray-200 overflow-x-auto shadow-xs">
                <table className="w-full text-xs text-left">
                  <thead className="bg-gray-50 border-b border-gray-200 text-[11px] font-mono uppercase text-gray-500">
                    <tr>
                      <th className="px-4 py-3">Protocolo / PNR</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Trecho & Datas</th>
                      <th className="px-4 py-3">Cia & Milhas</th>
                      <th className="px-4 py-3">Solicitante / Pax</th>
                      <th className="px-4 py-3">Vendedor Milhas</th>
                      <th className="px-4 py-3">Valor Final</th>
                      <th className="px-4 py-3">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredDemands.map((d) => {
                      const meta = DEMAND_STATUS_META[d.demandStatus];
                      return (
                        <tr key={d.id} className="hover:bg-[#FAF8F5]">
                          <td className="px-4 py-3 font-mono">
                            <div className="font-bold text-[#172C3B]">{d.id}</div>
                            <div className="text-[11px] text-gray-500">
                              PNR: {d.pnr || "AGUARDANDO"}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-[#172C3B]">
                              {d.originCity || d.origin} → {d.destinationCity || d.destination}
                            </div>
                            <div className="text-[11px] text-gray-500">
                              Ida: {d.departureDate}
                              {d.returnDate ? ` • Volta: ${d.returnDate}` : ""}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-orange-600">{d.airline}</div>
                            <div className="text-[11px] font-mono text-gray-600">
                              {Number(d.totalMilesRequired || 0).toLocaleString("pt-BR")} milhas
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-[#172C3B]">{d.customerName}</div>
                            <div className="text-[11px] text-gray-500">
                              {d.passengersCount} pax ({d.passengersSummary})
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[11px] text-gray-600">
                            {d.milesSellerName || "—"}
                          </td>
                          <td className="px-4 py-3 font-mono font-extrabold text-emerald-700">
                            {formatBRL(d.finalAmountBrl ?? d.singTotalPrice)}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => openDemandDrawer(d)}
                              className="px-3 py-1.5 rounded-lg bg-[#172C3B] text-white font-bold text-[11px] hover:bg-[#BD9472] hover:text-[#0E1B24] transition"
                            >
                              Gerenciar
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* DRAWER LATERAL DE GESTÃO DA DEMANDA */}
      {selectedDemand && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto shadow-2xl border-l border-gray-200 flex flex-col">
            {/* Cabeçalho do Drawer */}
            <div className="sticky top-0 z-10 bg-[#0E1B24] text-white px-6 py-4 flex items-center justify-between border-b border-[#BD9472]/40">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-[#BD9472] font-bold">
                    {selectedDemand.id}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      DEMAND_STATUS_META[selectedDemand.demandStatus].badgeClass
                    }`}
                  >
                    {DEMAND_STATUS_META[selectedDemand.demandStatus].label}
                  </span>
                </div>
                <h2 className="text-lg font-extrabold mt-0.5">
                  {selectedDemand.originCity || selectedDemand.origin} →{" "}
                  {selectedDemand.destinationCity || selectedDemand.destination}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1">
              {/* Atalhos rápidos de transição de etapa */}
              <div className="flex flex-wrap items-center gap-2">
                {selectedDemand.demandStatus === "SOLICITACAO_PENDENTE" && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveDemand("SOLICITACAO_EM_ANDAMENTO")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition shadow-sm"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Assumir → Mudar para Em Andamento</span>
                  </button>
                )}
                {selectedDemand.demandStatus === "PENDENTE_PAGAMENTO" && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveDemand("PAGAMENTO_REALIZADO")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition shadow-sm"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirmar Pagamento Realizado</span>
                  </button>
                )}
                {selectedDemand.demandStatus === "PAGAMENTO_REALIZADO" && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveDemand("PEDIDO_FINALIZADO")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] text-xs font-extrabold transition shadow-sm"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Concluir → Pedido Finalizado</span>
                  </button>
                )}
              </div>

              {feedbackMsg && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold">
                  {feedbackMsg}
                </div>
              )}
              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                  {errorMsg}
                </div>
              )}

              {/* 1. Dados da Solicitação (Preenchidos Automaticamente) */}
              <div className="rounded-2xl bg-[#FAF8F5] border border-gray-200 p-4 space-y-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                  1. Dados da Solicitação (Preenchidos Automaticamente)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <div className="text-[10px] text-gray-500 uppercase font-bold">
                      Total de Milhas
                    </div>
                    <div className="font-mono font-black text-sm text-[#172C3B]">
                      {Number(
                        formTotalMiles || selectedDemand.totalMilesRequired || 0
                      ).toLocaleString("pt-BR")}{" "}
                      milhas
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-gray-500 uppercase font-bold">
                      Valor Compra Milhas
                    </div>
                    <div className="font-mono font-black text-sm text-sky-800">
                      {formatBRL(
                        Number(
                          formMilesPurchaseAmount ||
                            selectedDemand.milesPurchaseAmountBrl ||
                            selectedDemand.milesCostTotal ||
                            0
                        )
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-gray-500 uppercase font-bold">
                      Empresa Aérea / Voo
                    </div>
                    <div className="font-bold text-orange-600">
                      {selectedDemand.airline} ({selectedDemand.flightCode})
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-gray-500 uppercase font-bold">
                      Qtd. Passageiros
                    </div>
                    <div className="font-bold text-[#172C3B]">
                      {selectedDemand.passengersCount} ({selectedDemand.passengersSummary})
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-gray-500 uppercase font-bold">
                      Cidade Origem → Destino
                    </div>
                    <div className="font-bold text-[#172C3B]">
                      {selectedDemand.originCity || selectedDemand.origin} →{" "}
                      {selectedDemand.destinationCity || selectedDemand.destination}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-gray-500 uppercase font-bold">
                      Datas & Horários (Ida / Volta)
                    </div>
                    <div className="font-bold text-[#172C3B]">
                      {selectedDemand.departureDate}
                      {(formOutDepTime || selectedDemand.outboundDepartureTime) && (
                        <span className="text-orange-600 font-mono ml-1">
                          ({formOutDepTime || selectedDemand.outboundDepartureTime}
                          {formOutArrTime || selectedDemand.outboundArrivalTime
                            ? `→${formOutArrTime || selectedDemand.outboundArrivalTime}`
                            : ""}
                          )
                        </span>
                      )}
                      {selectedDemand.returnDate ? (
                        <>
                          {" "}
                          → {selectedDemand.returnDate}
                          {(formRetDepTime || selectedDemand.returnDepartureTime) && (
                            <span className="text-orange-600 font-mono ml-1">
                              ({formRetDepTime || selectedDemand.returnDepartureTime}
                              {formRetArrTime || selectedDemand.returnArrivalTime
                                ? `→${formRetArrTime || selectedDemand.returnArrivalTime}`
                                : ""}
                              )
                            </span>
                          )}
                        </>
                      ) : (
                        " (Somente Ida)"
                      )}
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>
                    <strong>Administrador / Titular:</strong> {selectedDemand.customerName} •{" "}
                    <span className="font-mono">{selectedDemand.customerPhone}</span> ({selectedDemand.userEmail})
                  </span>
                  <span className="font-mono text-gray-500">
                    Ref. Cia: {formatBRL(selectedDemand.airlineDirectReferencePrice)}
                  </span>
                </div>
              </div>

              {/* Bloco de Compartilhamento Rápido para Vendedor de Milhas (Telegram / App Celular) */}
              {(() => {
                const tgShare = buildTelegramSupplierShareMessage({
                  ...selectedDemand,
                  outboundDepartureTime:
                    formOutDepTime || selectedDemand.outboundDepartureTime,
                  outboundArrivalTime:
                    formOutArrTime || selectedDemand.outboundArrivalTime,
                  returnDepartureTime:
                    formRetDepTime || selectedDemand.returnDepartureTime,
                  returnArrivalTime:
                    formRetArrTime || selectedDemand.returnArrivalTime,
                  totalMilesRequired:
                    formTotalMiles !== ""
                      ? Number(formTotalMiles)
                      : selectedDemand.totalMilesRequired,
                  milesPurchaseAmountBrl:
                    formMilesPurchaseAmount !== ""
                      ? Number(formMilesPurchaseAmount)
                      : selectedDemand.milesPurchaseAmountBrl ??
                        selectedDemand.milesCostTotal,
                });
                return (
                  <div className="rounded-2xl bg-sky-50 border border-sky-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-900">
                          Enviar para Vendedor de Milhas (Telegram / Balcão)
                        </div>
                        <p className="text-[11px] text-sky-800/80">
                          Inclui voo, <strong>total de milhas</strong>, <strong>valor de compra das milhas</strong> e dados completos dos passageiros (sem expor preço final ao cliente ou margem).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowTelegramPreview((v) => !v)}
                        className="text-[11px] font-bold text-sky-800 underline hover:text-sky-950"
                      >
                        {showTelegramPreview ? "Ocultar prévia" : "Ver prévia do texto"}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={tgShare.telegramShareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#229ED9] hover:bg-[#1b8abf] text-white text-xs font-extrabold transition shadow-sm"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Enviar no Telegram (Escolher Usuário)</span>
                      </a>

                      <button
                        type="button"
                        onClick={handleNativeShareToApps}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-white text-xs font-extrabold transition shadow-sm"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[#BD9472]" />
                        <span>Compartilhar p/ App (Celular)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          copyText("telegram-supplier", tgShare.formattedMessage);
                          setFeedbackMsg("Resumo para o Telegram copiado para a área de transferência!");
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-sky-300 hover:bg-sky-100 text-sky-900 text-xs font-bold transition"
                      >
                        {copiedKey === "telegram-supplier" ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <ClipboardCopy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedKey === "telegram-supplier" ? "Copiado!" : "Copiar Texto"}
                        </span>
                      </button>
                    </div>

                    {showTelegramPreview && (
                      <pre className="whitespace-pre-wrap text-[11px] font-sans bg-white rounded-xl border border-sky-200 p-3 text-gray-800 max-h-64 overflow-y-auto">
                        {tgShare.formattedMessage}
                      </pre>
                    )}
                  </div>
                );
              })()}

              {/* 2. Passageiros da Viagem (Todos Visíveis + Copiar + Enviar Bilhete Individual) */}
              <div className="rounded-2xl bg-white border border-gray-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B] flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-[#BD9472]" />
                    <span>
                      2. Dados dos Passageiros ({selectedDemand.passengersDetails?.length || 0})
                    </span>
                  </div>
                  <span className="text-[10px] text-gray-400">
                    Clique em qualquer dado para copiar para a emissão
                  </span>
                </div>

                <div className="space-y-2.5">
                  {(selectedDemand.passengersDetails || []).map((pax, idx) => {
                    const fullName =
                      pax.fullName ||
                      `${pax.firstName || ""} ${pax.lastName || ""}`.trim();
                    return (
                      <div
                        key={idx}
                        className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-3 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-mono uppercase text-[#BD9472] font-bold mr-2">
                              {pax.typeLabel || `Passageiro ${idx + 1}`}
                            </span>
                            <span className="font-extrabold text-[#172C3B]">
                              {fullName}
                            </span>
                          </div>
                          {(formPnr.trim() ||
                            (selectedDemand.pnr && selectedDemand.pnr !== "AGUARDANDO")) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setTicketModalData({
                                    pnr: (formPnr.trim() || selectedDemand.pnr).toUpperCase(),
                                    recipientName: fullName,
                                    recipientPhone: pax.phone || selectedDemand.customerPhone,
                                    passengerNames: [fullName],
                                    airline: selectedDemand.airline,
                                    flightCode: selectedDemand.flightCode,
                                    returnAirline: selectedDemand.returnAirline,
                                    returnFlightCode: selectedDemand.returnFlightCode,
                                    origin: selectedDemand.origin,
                                    destination: selectedDemand.destination,
                                    originCity: selectedDemand.originCity,
                                    destinationCity: selectedDemand.destinationCity,
                                    departureDate: selectedDemand.departureDate,
                                    returnDate: selectedDemand.returnDate,
                                    outboundDepartureTime:
                                      formOutDepTime || selectedDemand.outboundDepartureTime,
                                    outboundArrivalTime:
                                      formOutArrTime || selectedDemand.outboundArrivalTime,
                                    returnDepartureTime:
                                      formRetDepTime || selectedDemand.returnDepartureTime,
                                    returnArrivalTime:
                                      formRetArrTime || selectedDemand.returnArrivalTime,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] text-[10px] font-extrabold transition"
                              >
                                <ImageIcon className="w-3 h-3" />
                                <span>Bilhete PNG + Localizador</span>
                              </button>
                              {pax.phone && (
                                <button
                                  type="button"
                                  onClick={() => handleSendPassengerTicket(idx)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>Texto Zap</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                          {[
                            { k: `name-${idx}`, label: "Nome", v: fullName },
                            { k: `cpf-${idx}`, label: "CPF", v: pax.cpf || "" },
                            { k: `birth-${idx}`, label: "Nasc", v: pax.birthDate || "" },
                            { k: `phone-${idx}`, label: "Zap", v: pax.phone || "" },
                            { k: `email-${idx}`, label: "E-mail", v: pax.email || "" },
                            ...(pax.passport
                              ? [
                                  {
                                    k: `pass-${idx}`,
                                    label: "Passaporte",
                                    v: `${pax.passport}${
                                      pax.passportExpiry ? ` (val ${pax.passportExpiry})` : ""
                                    }`,
                                  },
                                ]
                              : []),
                          ]
                            .filter((item) => Boolean(item.v))
                            .map((item) => (
                              <button
                                key={item.k}
                                type="button"
                                onClick={() => copyText(item.k, item.v)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-gray-200 hover:border-[#BD9472] text-gray-700 transition"
                                title="Clique para copiar"
                              >
                                <span className="text-gray-400">{item.label}:</span>
                                <span className="font-bold">{item.v}</span>
                                {copiedKey === item.k ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <ClipboardCopy className="w-3 h-3 text-gray-400" />
                                )}
                              </button>
                            ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. Preenchimento Operacional (Vendedor das Milhas, Emissão, Localizador & PIX) */}
              <div className="rounded-2xl bg-white border-2 border-[#172C3B]/20 p-5 space-y-4">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#BD9472]" />
                  <span>3. Dados da Emissão, Fornecedor de Milhas & Pagamento PIX</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Status da Demanda
                    </label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as DemandStatus)}
                      className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-[#172C3B]"
                    >
                      {ALL_DEMAND_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {DEMAND_STATUS_META[st].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Localizador Oficial (PNR) *
                    </label>
                    <input
                      type="text"
                      value={formPnr}
                      onChange={(e) => setFormPnr(e.target.value.toUpperCase())}
                      placeholder="Ex.: ABC123"
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono font-extrabold uppercase text-[#172C3B]"
                    />
                  </div>

                  {/* Horários exatos dos voos (para cartão PNG e WhatsApp) */}
                  <div>
                    <label className="block text-[11px] font-bold text-orange-700 mb-1">
                      Horário Voo de Ida (Saída → Chegada)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={formOutDepTime}
                        onChange={(e) => setFormOutDepTime(e.target.value)}
                        placeholder="Saída 10:40"
                        className="w-full rounded-xl border border-orange-200 bg-orange-50/40 px-2.5 py-2 text-xs font-mono font-bold text-orange-900"
                      />
                      <input
                        type="text"
                        value={formOutArrTime}
                        onChange={(e) => setFormOutArrTime(e.target.value)}
                        placeholder="Chegada 19:00"
                        className="w-full rounded-xl border border-orange-200 bg-orange-50/40 px-2.5 py-2 text-xs font-mono font-bold text-orange-900"
                      />
                    </div>
                  </div>

                  {selectedDemand.returnDate && (
                    <div>
                      <label className="block text-[11px] font-bold text-orange-700 mb-1">
                        Horário Voo de Volta (Saída → Chegada)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={formRetDepTime}
                          onChange={(e) => setFormRetDepTime(e.target.value)}
                          placeholder="Saída 12:10"
                          className="w-full rounded-xl border border-orange-200 bg-orange-50/40 px-2.5 py-2 text-xs font-mono font-bold text-orange-900"
                        />
                        <input
                          type="text"
                          value={formRetArrTime}
                          onChange={(e) => setFormRetArrTime(e.target.value)}
                          placeholder="Chegada 16:20"
                          className="w-full rounded-xl border border-orange-200 bg-orange-50/40 px-2.5 py-2 text-xs font-mono font-bold text-orange-900"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Total de Milhas da Viagem
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={formTotalMiles}
                      onChange={(e) => setFormTotalMiles(e.target.value)}
                      placeholder="Ex.: 34000"
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono font-bold text-[#172C3B]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Valor de Compra das Milhas (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={formMilesPurchaseAmount}
                      onChange={(e) => setFormMilesPurchaseAmount(e.target.value)}
                      placeholder="Ex.: 780.00"
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono font-extrabold text-sky-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Vendedor das Milhas
                    </label>
                    <input
                      type="text"
                      value={formSellerName}
                      onChange={(e) => setFormSellerName(e.target.value)}
                      placeholder="Nome do fornecedor / balcão"
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      E-mail do Vendedor
                    </label>
                    <input
                      type="email"
                      value={formSellerEmail}
                      onChange={(e) => setFormSellerEmail(e.target.value)}
                      placeholder="vendedor@milhas.com.br"
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-sky-900 mb-1">
                      Chave PIX do Vendedor das Milhas (para pagar o vendedor)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={formSellerPixKey}
                        onChange={(e) => setFormSellerPixKey(e.target.value)}
                        placeholder="Chave PIX (CPF, CNPJ, E-mail, Celular ou Aleatória) do vendedor"
                        className="flex-1 rounded-xl border border-sky-300 bg-sky-50/40 px-3 py-2 text-xs font-mono"
                      />
                      {formSellerPixKey && (
                        <button
                          type="button"
                          onClick={() => copyText("seller-pix", formSellerPixKey)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-[11px] font-bold transition shrink-0"
                        >
                          {copiedKey === "seller-pix" ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <ClipboardCopy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === "seller-pix" ? "Copiado!" : "Copiar PIX"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-gray-700">
                        Data e Hora da Emissão
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setFormEmissionDatetime(
                            toDatetimeLocalValue(new Date().toISOString())
                          )
                        }
                        className="text-[10px] font-bold text-[#BD9472] hover:underline"
                      >
                        Preencher Agora
                      </button>
                    </div>
                    <input
                      type="datetime-local"
                      value={formEmissionDatetime}
                      onChange={(e) => setFormEmissionDatetime(e.target.value)}
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Valor Final ao Cliente (R$) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={1}
                      value={formFinalAmount}
                      onChange={(e) => setFormFinalAmount(e.target.value)}
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono font-extrabold text-emerald-700"
                    />
                  </div>
                </div>

                {/* Margem Líquida Real (Venda - Compra das Milhas) */}
                {Number(formFinalAmount || 0) > 0 &&
                  Number(formMilesPurchaseAmount || 0) > 0 && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-emerald-900">
                        Lucro Líquido Real (Valor Final − Compra das Milhas):
                      </span>
                      <span className="font-mono font-black text-sm text-emerald-700">
                        {formatBRL(
                          Number(formFinalAmount) - Number(formMilesPurchaseAmount)
                        )}
                      </span>
                    </div>
                  )}

                {/* Dados do PIX da Sing para cobrança enviada ao cliente no WhatsApp */}
                <div className="pt-3 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="sm:col-span-2 text-[11px] font-extrabold uppercase tracking-wider text-gray-500">
                    PIX da Sing Viagens (enviado ao cliente no WhatsApp ao mudar para Pendente Pagamento)
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Chave PIX Sing Viagens (Cobrança Cliente) *
                    </label>
                    <input
                      type="text"
                      value={formPixKey}
                      onChange={(e) => setFormPixKey(e.target.value)}
                      placeholder="CNPJ, E-mail, Celular ou Chave Aleatória"
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Favorecido / Titular do PIX
                    </label>
                    <input
                      type="text"
                      value={formPixBeneficiary}
                      onChange={(e) => setFormPixBeneficiary(e.target.value)}
                      placeholder="Sing Viagens e Turismo Ltda"
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Código PIX Copia e Cola (opcional)
                    </label>
                    <input
                      type="text"
                      value={formPixCopyPaste}
                      onChange={(e) => setFormPixCopyPaste(e.target.value)}
                      placeholder="00020126..."
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Observações Internas (não enviadas ao cliente)
                    </label>
                    <textarea
                      rows={2}
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      placeholder="Ex.: Emitido na conta LATAM parceiro João, taxa embarque paga no cartão..."
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Botões de Ação */}
                <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveDemand(undefined, "UPDATE_DEMAND")}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-[#172C3B] text-[#172C3B] hover:bg-gray-50 font-extrabold text-xs transition"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? "Salvando..." : "Salvar Alterações"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      handleSaveDemand("PENDENTE_PAGAMENTO", "MOVE_TO_PENDING_PAYMENT")
                    }
                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs transition shadow-md disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      Gerar WhatsApp (Localizador + PIX) & Mudar p/ Pendente Pagamento
                    </span>
                  </button>
                </div>

                {(formPnr.trim() ||
                  (selectedDemand.pnr && selectedDemand.pnr !== "AGUARDANDO")) && (
                  <button
                    type="button"
                    onClick={() =>
                      setTicketModalData({
                        pnr: (formPnr.trim() || selectedDemand.pnr).toUpperCase(),
                        recipientName: selectedDemand.customerName,
                        recipientPhone: selectedDemand.customerPhone,
                        passengerNames: (selectedDemand.passengersDetails || []).map(
                          (p) =>
                            p.fullName ||
                            `${p.firstName || ""} ${p.lastName || ""}`.trim()
                        ),
                        airline: selectedDemand.airline,
                        flightCode: selectedDemand.flightCode,
                        returnAirline: selectedDemand.returnAirline,
                        returnFlightCode: selectedDemand.returnFlightCode,
                        origin: selectedDemand.origin,
                        destination: selectedDemand.destination,
                        originCity: selectedDemand.originCity,
                        destinationCity: selectedDemand.destinationCity,
                        departureDate: selectedDemand.departureDate,
                        returnDate: selectedDemand.returnDate,
                        outboundDepartureTime:
                          formOutDepTime || selectedDemand.outboundDepartureTime,
                        outboundArrivalTime:
                          formOutArrTime || selectedDemand.outboundArrivalTime,
                        returnDepartureTime:
                          formRetDepTime || selectedDemand.returnDepartureTime,
                        returnArrivalTime:
                          formRetArrTime || selectedDemand.returnArrivalTime,
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0E1B24] hover:bg-[#172C3B] text-[#BD9472] border border-[#BD9472]/50 font-extrabold text-xs transition shadow"
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>
                      Gerar Imagem PNG do Bilhete VIP (c/ Logo + Horários) + Localizador Separado
                    </span>
                  </button>
                )}

                {/* Prévia & Abertura 1-Clique do WhatsApp Gerado */}
                {lastWhatsappDispatch && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-emerald-900">
                        Mensagem WhatsApp Pronta ({lastWhatsappDispatch.targetPhone})
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            copyText("wa-msg", lastWhatsappDispatch.formattedMessage)
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 text-[11px] font-bold"
                        >
                          {copiedKey === "wa-msg" ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <ClipboardCopy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === "wa-msg" ? "Copiada!" : "Copiar Texto"}</span>
                        </button>
                        {lastWhatsappDispatch.pnrOnlyDeepLink && (
                          <a
                            href={lastWhatsappDispatch.pnrOnlyDeepLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#172C3B] text-[#BD9472] text-[11px] font-extrabold"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Enviar Só Localizador ({lastWhatsappDispatch.pnrOnlyText})</span>
                          </a>
                        )}
                        {lastWhatsappDispatch.whatsappDeepLink && (
                          <a
                            href={lastWhatsappDispatch.whatsappDeepLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Abrir no WhatsApp Agora</span>
                          </a>
                        )}
                      </div>
                    </div>
                    <pre className="whitespace-pre-wrap text-[11px] font-sans bg-white rounded-lg border border-emerald-200 p-3 text-gray-800 max-h-60 overflow-y-auto">
                      {lastWhatsappDispatch.formattedMessage}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {ticketModalData && (
        <TicketShareImageModal
          ticketData={ticketModalData}
          onClose={() => setTicketModalData(null)}
        />
      )}
    </div>
  );
}
