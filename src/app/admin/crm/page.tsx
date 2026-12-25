"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CurrencyBrlInput,
  FormattedIntegerInput,
} from "@/components/FormattedValueInputs";
import {
  ACTIVE_DEMAND_PIPELINE,
  ALL_DEMAND_STATUSES,
  buildTelegramSupplierShareMessage,
  computeDemandSlaStatus,
  DEMAND_STATUS_META,
  type DemandStatus,
} from "@/lib/travelDemandCrm";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  CreditCard,
  ExternalLink,
  GripVertical,
  History,
  Image as ImageIcon,
  KanbanSquare,
  ListFilter,
  Mail,
  MessageCircle,
  Plane,
  QrCode,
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
  XCircle,
} from "lucide-react";

import {
  TicketShareImageModal,
  type TicketCardRenderInput,
} from "@/components/TicketShareImageModal";
import { CrmLeadIntelligenceTab } from "@/components/CrmLeadIntelligenceTab";
import { CrmPostSaleDrawerSection } from "@/components/CrmPostSaleDrawerSection";
import { WhatsAppOfficialInboxPanel } from "@/components/WhatsAppOfficialInboxPanel";
import type { PostSaleEventItem } from "@/lib/postSaleAdjustments";
import type { CheckinReminderCandidate } from "@/lib/checkinReminders";
import {
  buildCardPaymentWhatsAppMessage,
  calculateCardInstallmentOption,
  getDefaultCardFeePercent,
} from "@/lib/cardInstallments";
import { generateBacenPixPayload } from "@/lib/pixEmv";
import { parseAirlineConfirmationText } from "@/lib/ticketConfirmationParser";
import type {
  MileRateAuditEvaluation,
  MileRateAuditSummaryResponse,
} from "@/lib/mileRateAudit";

interface CrmAuditEntry {
  at: string;
  actorEmail: string;
  actorName?: string;
  action: string;
  fromStatus?: string;
  toStatus?: string;
  summary: string;
}

interface MilesSupplierOption {
  id: string;
  name: string;
  email: string;
  telegramUsername: string;
  whatsappPhone: string;
  pixKey: string;
  pixKeyType?: string;
  airlines?: string[];
  active: boolean;
}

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
  milesSellerId?: string;
  milesSellerName?: string;
  milesSellerEmail?: string;
  milesSellerPixKey?: string;
  milesPurchaseAmountBrl?: number | null;
  milesSellerPaid?: boolean;
  milesSellerPaidAt?: string | null;
  assignedOperatorEmail?: string;
  lastUpdatedByEmail?: string;
  crmAuditLog?: CrmAuditEntry[];
  emissionDatetime?: string | null;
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
  postSaleEvents?: PostSaleEventItem[];
  clientExtraFeeBrl?: number;
  clientRefundBrl?: number;
  supplierAdjustmentBrl?: number;
  paymentConfirmedWaSentAt?: string | null;
  ticketIssuedWaSentAt?: string | null;
  checkinReminderSentAt?: string | null;
  postTripNpsSentAt?: string | null;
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
  const [suppliers, setSuppliers] = useState<MilesSupplierOption[]>([]);
  const [checkinReminders, setCheckinReminders] = useState<
    CheckinReminderCandidate[]
  >([]);
  const [sendingReminderKey, setSendingReminderKey] = useState<string | null>(
    null
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [viewMode, setViewMode] = useState<
    "KANBAN" | "LIST" | "LEADS" | "WHATSAPP"
  >("KANBAN");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [defaults, setDefaults] = useState({
    pixKey: "",
    pixBeneficiary: "Sing Viagens e Turismo Ltda",
    whatsappWebhookConfigured: false,
    recebeAquiConfigured: false,
    asaasConfigured: false,
    mercadoPagoConfigured: false,
    activePixGateway: "EMV_BACEN",
    siteUrl: "https://www.singviagens.com.br",
    telegramAlertsConfigured: false,
  });

  // Estado do Drawer de Edição da Demanda
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formStatus, setFormStatus] = useState<DemandStatus>("SOLICITACAO_PENDENTE");
  const [formPnr, setFormPnr] = useState("");
  const [formOutDepTime, setFormOutDepTime] = useState("");
  const [formOutArrTime, setFormOutArrTime] = useState("");
  const [formRetDepTime, setFormRetDepTime] = useState("");
  const [formRetArrTime, setFormRetArrTime] = useState("");
  const [formBaggageSummary, setFormBaggageSummary] = useState(
    "Mala de mão 10kg + item pessoal"
  );
  const [formOutStopsLabel, setFormOutStopsLabel] = useState("");
  const [formRetStopsLabel, setFormRetStopsLabel] = useState("");
  const [formTotalMiles, setFormTotalMiles] = useState("");
  const [formMilesPurchaseAmount, setFormMilesPurchaseAmount] = useState("");
  const [formSellerId, setFormSellerId] = useState("");
  const [formSellerName, setFormSellerName] = useState("");
  const [formSellerEmail, setFormSellerEmail] = useState("");
  const [formSellerPixKey, setFormSellerPixKey] = useState("");
  const [formSellerPaid, setFormSellerPaid] = useState(false);
  const [formEmissionDatetime, setFormEmissionDatetime] = useState("");
  const [formFinalAmount, setFormFinalAmount] = useState("");
  const [formPixKey, setFormPixKey] = useState("");
  const [formPixBeneficiary, setFormPixBeneficiary] = useState("");
  const [formPixCopyPaste, setFormPixCopyPaste] = useState("");
  const [formCardInstallments, setFormCardInstallments] = useState(12);
  const [formCardFeePercent, setFormCardFeePercent] = useState("0");
  const [formCardCheckoutUrl, setFormCardCheckoutUrl] = useState("");
  const [generatingCardLink, setGeneratingCardLink] = useState(false);
  const [cardLinkStatus, setCardLinkStatus] = useState<{
    type: "loading" | "ok" | "error";
    text: string;
  } | null>(null);
  const [formNotes, setFormNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [generatingPix, setGeneratingPix] = useState(false);
  const [draggedDemandId, setDraggedDemandId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<DemandStatus | null>(null);
  const [boardToast, setBoardToast] = useState<string>("");
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showTelegramPreview, setShowTelegramPreview] = useState(false);
  const [showTicketExtractor, setShowTicketExtractor] = useState(false);
  const [rawTicketPasteText, setRawTicketPasteText] = useState("");
  const [ticketParseFeedback, setTicketParseFeedback] = useState("");
  const [ticketModalData, setTicketModalData] = useState<TicketCardRenderInput | null>(null);
  const [lastWhatsappDispatch, setLastWhatsappDispatch] = useState<{
    whatsappSent: boolean;
    targetPhone: string;
    formattedMessage: string;
    whatsappDeepLink: string;
    pnrOnlyText?: string;
    pnrOnlyDeepLink?: string;
  } | null>(null);

  // Auditoria de Atualização de Milheiros (sinaliza propostas inferiores ao valor atual e retorna p/ reenvio)
  const [mileAudit, setMileAudit] =
    useState<MileRateAuditSummaryResponse | null>(null);
  const [evaluatingMileAudit, setEvaluatingMileAudit] = useState(false);
  const [showMileAuditPanel, setShowMileAuditPanel] = useState(false);
  const [updatingAuditKey, setUpdatingAuditKey] = useState<string | null>(null);
  const [boardResendWhatsapp, setBoardResendWhatsapp] = useState<{
    id: string;
    entityType: "CRM_DEMAND" | "ASSISTED_QUOTE";
    targetPhone: string;
    formattedMessage: string;
    whatsappDeepLink: string;
  } | null>(null);

  const selectedDemand = useMemo(
    () => demands.find((d) => d.id === selectedId) || null,
    [demands, selectedId]
  );

  const loadDemands = async () => {
    setLoading(true);
    setAuthError("");
    try {
      const [res, remRes, auditRes] = await Promise.all([
        fetch("/api/admin/demands", { cache: "no-store" }),
        fetch("/api/admin/checkin-reminders?hours=72", { cache: "no-store" }).catch(
          () => null
        ),
        fetch("/api/admin/mile-rate-audit", { cache: "no-store" }).catch(
          () => null
        ),
      ]);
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
      if (Array.isArray(data.suppliers)) {
        setSuppliers(data.suppliers);
      }
      if (data.defaults) {
        setDefaults((prev) => ({ ...prev, ...data.defaults }));
      }
      if (remRes && remRes.ok) {
        const remData = await remRes.json().catch(() => null);
        if (Array.isArray(remData?.reminders)) {
          setCheckinReminders(remData.reminders);
        }
      }
      if (auditRes && auditRes.ok) {
        const auditData = await auditRes.json().catch(() => null);
        if (auditData?.audit) {
          setMileAudit(auditData.audit);
        }
      }
    } catch {
      setAuthError("Erro de conexão ao carregar demandas do CRM.");
    } finally {
      setLoading(false);
    }
  };

  const handleEvaluateMileRates = async () => {
    setEvaluatingMileAudit(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/mile-rate-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "EVALUATE" }),
      });
      const data = await res.json();
      if (!res.ok || !data.audit) {
        setBoardToast(
          data.error || "Não foi possível avaliar os valores de milheiros."
        );
        return;
      }
      setMileAudit(data.audit);
      setShowMileAuditPanel(true);
      const count = Number(data.audit.totalOutdatedCount || 0);
      setBoardToast(
        count > 0
          ? `⚠️ Atenção: ${count} proposta(s)/demanda(s) identificada(s) com valor inferior ao milheiro atual!`
          : "✓ Todas as demandas e cotações abertas estão atualizadas com a tabela vigente de milheiros."
      );
    } catch {
      setBoardToast("Erro de rede ao avaliar tabela de milheiros.");
    } finally {
      setEvaluatingMileAudit(false);
    }
  };

  const handleUpdateOutdatedAndReturnForResend = async (
    ev: MileRateAuditEvaluation,
    openWhatsAppNow: boolean
  ) => {
    const key = `${ev.entityType}:${ev.id}`;
    setUpdatingAuditKey(key);
    try {
      const res = await fetch("/api/admin/mile-rate-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_AND_RETURN_FOR_RESEND",
          entityType: ev.entityType,
          id: ev.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setBoardToast(
          data.error || "Não foi possível atualizar a cotação/demanda."
        );
        return;
      }
      if (data.audit) {
        setMileAudit(data.audit);
      }
      if (data.resendWhatsApp) {
        setBoardResendWhatsapp({
          id: ev.id,
          entityType: ev.entityType,
          targetPhone: data.resendWhatsApp.targetPhone,
          formattedMessage: data.resendWhatsApp.formattedMessage,
          whatsappDeepLink: data.resendWhatsApp.whatsappDeepLink,
        });
        if (selectedId === ev.id) {
          setFormStatus("SOLICITACAO_PENDENTE");
          setFormMilesPurchaseAmount(String(ev.recalculatedMilesCostBrl));
          setFormFinalAmount(String(data.newPayableBrl));
          setLastWhatsappDispatch({
            whatsappSent: false,
            targetPhone: data.resendWhatsApp.targetPhone,
            formattedMessage: data.resendWhatsApp.formattedMessage,
            whatsappDeepLink: data.resendWhatsApp.whatsappDeepLink,
          });
        }
        if (openWhatsAppNow && data.resendWhatsApp.whatsappDeepLink) {
          window.open(
            data.resendWhatsApp.whatsappDeepLink,
            "_blank",
            "noopener,noreferrer"
          );
        }
      }
      await loadDemands();
      setBoardToast(
        ev.entityType === "CRM_DEMAND"
          ? `✓ Demanda ${ev.id} atualizada para ${formatBRL(
              data.newPayableBrl
            )} e retornada para Solicitação Pendente p/ reenvio ao cliente!`
          : `✓ Cotação ${ev.id} atualizada para ${formatBRL(
              data.newPayableBrl
            )} e retornada para Cotada (Pronta p/ Reenvio)!`
      );
    } catch {
      setBoardToast("Erro de rede ao atualizar e retornar para reenvio.");
    } finally {
      setUpdatingAuditKey(null);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const tab = (new URLSearchParams(window.location.search).get("tab") || "")
        .trim()
        .toLowerCase();
      if (tab === "leads") {
        setViewMode("LEADS");
      } else if (tab === "whatsapp" || tab === "zap") {
        setViewMode("WHATSAPP");
      } else if (tab === "list" || tab === "lista") {
        setViewMode("LIST");
      }
    }
    loadDemands();
  }, []);

  // Abre automaticamente o drawer se vier com ?demandId=DEM-... (ex.: vindo de /admin/cotacoes)
  const [deepLinkApplied, setDeepLinkApplied] = useState(false);
  useEffect(() => {
    if (deepLinkApplied || demands.length === 0 || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const targetId = params.get("demandId");
    if (targetId) {
      const found = demands.find((d) => d.id === targetId);
      if (found) {
        openDemandDrawer(found);
      }
      setDeepLinkApplied(true);
    }
  }, [demands, deepLinkApplied]);

  // Atualiza cronômetro de SLA visual a cada 30 segundos
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const openDemandDrawer = (d: DemandRecord) => {
    setSelectedId(d.id);
    setFormStatus(d.demandStatus);
    setFormPnr(d.pnr === "AGUARDANDO" ? "" : d.pnr || "");
    setFormOutDepTime(d.outboundDepartureTime || "");
    setFormOutArrTime(d.outboundArrivalTime || "");
    setFormRetDepTime(d.returnDepartureTime || "");
    setFormRetArrTime(d.returnArrivalTime || "");
    setFormBaggageSummary(d.baggageSummary || "Mala de mão 10kg + item pessoal");
    setFormOutStopsLabel(d.outboundStopsLabel || "");
    setFormRetStopsLabel(d.returnStopsLabel || "");
    setFormTotalMiles(String(d.totalMilesRequired ?? 0));
    setFormMilesPurchaseAmount(
      String(d.milesPurchaseAmountBrl ?? d.milesCostTotal ?? "")
    );
    setFormSellerId(d.milesSellerId || "");
    setFormSellerName(d.milesSellerName || "");
    setFormSellerEmail(d.milesSellerEmail || "");
    setFormSellerPixKey(d.milesSellerPixKey || "");
    setFormSellerPaid(Boolean(d.milesSellerPaid));
    setFormEmissionDatetime(toDatetimeLocalValue(d.emissionDatetime));
    setFormFinalAmount(String(d.finalAmountBrl ?? d.singTotalPrice ?? ""));
    setFormPixKey(d.pixKey || defaults.pixKey || "");
    setFormPixBeneficiary(
      d.pixBeneficiary || defaults.pixBeneficiary || "Sing Viagens e Turismo Ltda"
    );
    setFormPixCopyPaste(d.pixCopyPaste || "");
    const initInst =
      Number(d.cardInstallments || 0) >= 2
        ? Math.min(21, Number(d.cardInstallments))
        : 12;
    setFormCardInstallments(initInst);
    setFormCardFeePercent("0");
    setFormCardCheckoutUrl(d.cardCheckoutUrl || "");
    setCardLinkStatus(null);
    setFormNotes(d.crmNotes || "");
    setFeedbackMsg("");
    setErrorMsg("");
    setShowTelegramPreview(false);
    setShowTicketExtractor(false);
    setRawTicketPasteText("");
    setTicketParseFeedback("");
    setLastWhatsappDispatch(null);
  };

  const handleExtractTicketFromText = (sourceText?: string) => {
    const raw = (sourceText ?? rawTicketPasteText).trim();
    if (!raw) {
      setTicketParseFeedback(
        "Cole o texto do e-mail, PDF ou mensagem de confirmação da companhia aérea primeiro."
      );
      return;
    }
    const parsed = parseAirlineConfirmationText(raw);
    if (parsed.detectedFields.length === 0) {
      setTicketParseFeedback(
        "Não foram detectados PNR ou horários padrão no texto colado. Confira se o localizador/horários estão presentes."
      );
      return;
    }
    if (parsed.pnr) setFormPnr(parsed.pnr);
    if (parsed.outboundDepartureTime) setFormOutDepTime(parsed.outboundDepartureTime);
    if (parsed.outboundArrivalTime) setFormOutArrTime(parsed.outboundArrivalTime);
    if (parsed.returnDepartureTime) setFormRetDepTime(parsed.returnDepartureTime);
    if (parsed.returnArrivalTime) setFormRetArrTime(parsed.returnArrivalTime);
    if (parsed.baggageSummary) setFormBaggageSummary(parsed.baggageSummary);
    if (parsed.outboundStopsLabel) setFormOutStopsLabel(parsed.outboundStopsLabel);
    if (parsed.returnStopsLabel) setFormRetStopsLabel(parsed.returnStopsLabel);

    setTicketParseFeedback(
      `✓ Extraído automaticamente (${parsed.detectedFields.length}): ${parsed.detectedFields.join(
        " • "
      )}. Confira os campos abaixo e clique em Salvar.`
    );
  };

  const handlePasteAndExtractClipboard = async () => {
    try {
      const clip = await navigator.clipboard?.readText();
      if (clip) {
        setRawTicketPasteText(clip);
        handleExtractTicketFromText(clip);
      } else {
        setTicketParseFeedback("A área de transferência está vazia.");
      }
    } catch {
      setTicketParseFeedback(
        "Permita acesso à área de transferência ou cole o texto manualmente (Ctrl+V) abaixo."
      );
    }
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
          baggageSummary: formBaggageSummary.trim(),
          outboundStopsLabel: formOutStopsLabel.trim(),
          returnStopsLabel: formRetStopsLabel.trim(),
          totalMilesRequired: formTotalMiles !== "" ? Number(formTotalMiles) : undefined,
          milesPurchaseAmountBrl:
            formMilesPurchaseAmount !== ""
              ? Number(formMilesPurchaseAmount)
              : undefined,
          milesSellerId: formSellerId || "",
          milesSellerName: formSellerName,
          milesSellerEmail: formSellerEmail,
          milesSellerPixKey: formSellerPixKey,
          milesSellerPaid: formSellerPaid,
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
        setFormSellerPaid(Boolean(data.demand.milesSellerPaid));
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

  const handleDropCardOnStatus = async (targetStatus: DemandStatus) => {
    const movingId = draggedDemandId;
    setDraggedDemandId(null);
    setDragOverStatus(null);
    if (!movingId) return;

    const card = demands.find((d) => d.id === movingId);
    if (!card || card.demandStatus === targetStatus) return;

    if (
      targetStatus === "CANCELADO" &&
      !window.confirm(
        `Deseja realmente mover a demanda ${card.id} (${card.customerName}) para Pedido Cancelado?`
      )
    ) {
      return;
    }

    const previousStatus = card.demandStatus;
    // Atualização otimista imediata no Kanban
    setDemands((prev) =>
      prev.map((item) =>
        item.id === movingId ? { ...item, demandStatus: targetStatus } : item
      )
    );
    if (selectedId === movingId) {
      setFormStatus(targetStatus);
    }

    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_DEMAND",
          orderId: movingId,
          demandStatus: targetStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        // Rollback em caso de erro
        setDemands((prev) =>
          prev.map((item) =>
            item.id === movingId ? { ...item, demandStatus: previousStatus } : item
          )
        );
        setBoardToast(data.error || "Não foi possível mover a demanda.");
        return;
      }
      if (data.demand) {
        setDemands((prev) =>
          prev.map((item) => (item.id === data.demand.id ? data.demand : item))
        );
      }
      const noPnrHint =
        targetStatus === "PENDENTE_PAGAMENTO" &&
        (!card.pnr || card.pnr === "AGUARDANDO")
          ? " — abra o card para preencher o PNR e gerar cobrança PIX no WhatsApp."
          : "";
      setBoardToast(
        `${card.id} movido para "${DEMAND_STATUS_META[targetStatus].label}"${noPnrHint}`
      );
      setTimeout(() => setBoardToast(""), 5000);
    } catch {
      setDemands((prev) =>
        prev.map((item) =>
          item.id === movingId ? { ...item, demandStatus: previousStatus } : item
        )
      );
      setBoardToast("Erro de rede ao mover a demanda.");
    }
  };

  const handleGenerateCardLink = async () => {
    if (!selectedDemand) return;
    setGeneratingCardLink(true);
    setErrorMsg("");
    setFeedbackMsg("");
    setCardLinkStatus({
      type: "loading",
      text: "Gerando link de pagamento na RecebeAqui...",
    });
    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "GENERATE_CARD_LINK",
          orderId: selectedDemand.id,
          pnr: formPnr.trim() || selectedDemand.pnr || "AGUARDANDO",
          finalAmountBrl: formFinalAmount
            ? Number(formFinalAmount)
            : selectedDemand.finalAmountBrl ?? selectedDemand.singTotalPrice,
          installments: formCardInstallments || 12,
          feePercent: 0,
          manualCardUrl: "",
          forceGenerate: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        const msg = data.error || "Não foi possível gerar o link do cartão.";
        setErrorMsg(msg);
        setCardLinkStatus({ type: "error", text: msg });
        return;
      }
      if (data.demand) {
        setDemands((prev) =>
          prev.map((item) => (item.id === data.demand.id ? data.demand : item))
        );
      }
      if (data.card?.checkoutUrl) {
        setFormCardCheckoutUrl(data.card.checkoutUrl);
      }
      const okMsg =
        data.card?.provider === "RECEBEAQUI"
          ? `Link gerado com sucesso na RecebeAqui e preenchido abaixo! (${data.card.installments}x de ${formatBRL(
              data.card.installmentValueBrl
            )} • Baixa automática via webhook ativa)`
          : data.card?.provider === "MERCADOPAGO"
          ? `Link Cartão Mercado Pago gerado (${data.card.installments}x de ${formatBRL(
              data.card.installmentValueBrl
            )}).`
          : `Parcelamento no cartão salvo (${data.card?.installments}x de ${formatBRL(
              data.card?.installmentValueBrl || 0
            )} com repasse de taxa ${data.card?.feePercent}%).`;
      setFeedbackMsg(okMsg);
      setCardLinkStatus({ type: "ok", text: okMsg });
    } catch {
      const errText = "Erro de rede ao tentar gerar o link na RecebeAqui.";
      setErrorMsg(errText);
      setCardLinkStatus({ type: "error", text: errText });
    } finally {
      setGeneratingCardLink(false);
    }
  };

  const handleGenerateDynamicPix = async () => {
    if (!selectedDemand) return;
    setGeneratingPix(true);
    setErrorMsg("");
    setFeedbackMsg("");
    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "GENERATE_DYNAMIC_PIX",
          orderId: selectedDemand.id,
          pnr: formPnr.trim() || selectedDemand.pnr || "AGUARDANDO",
          finalAmountBrl: formFinalAmount
            ? Number(formFinalAmount)
            : selectedDemand.finalAmountBrl ?? selectedDemand.singTotalPrice,
          pixKey: formPixKey,
          pixBeneficiary: formPixBeneficiary,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível gerar o PIX Dinâmico.");
        return;
      }
      if (data.demand) {
        setDemands((prev) =>
          prev.map((item) => (item.id === data.demand.id ? data.demand : item))
        );
      }
      if (data.pix?.pixCopyPaste) {
        setFormPixCopyPaste(data.pix.pixCopyPaste);
      }
      setFeedbackMsg(
        data.pix?.provider === "ASAAS"
          ? "PIX Dinâmico Asaas gerado (QR Code + Copia e Cola)! Quando o cliente pagar, a baixa no CRM será automática."
          : data.pix?.provider === "MERCADOPAGO"
          ? "PIX Dinâmico Mercado Pago gerado! Quando o cliente pagar, a baixa no CRM será automática."
          : "Código PIX Copia e Cola (padrão oficial BACEN EMV) gerado com valor exato e pronto para envio!"
      );
    } catch {
      setErrorMsg("Erro de rede ao gerar PIX Dinâmico.");
    } finally {
      setGeneratingPix(false);
    }
  };

  const handleSendCheckinReminder = async (
    orderId: string,
    leg: "OUTBOUND" | "RETURN",
    passengerIndex: number
  ) => {
    const k = `${orderId}-${leg}-${passengerIndex}`;
    setSendingReminderKey(k);
    try {
      const res = await fetch("/api/admin/checkin-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, leg, passengerIndex }),
      });
      const data = await res.json();
      if (res.ok && data.whatsappDispatch) {
        if (
          !data.whatsappDispatch.whatsappSent &&
          data.whatsappDispatch.whatsappDeepLink
        ) {
          window.open(
            data.whatsappDispatch.whatsappDeepLink,
            "_blank",
            "noopener,noreferrer"
          );
        }
        loadDemands();
      }
    } finally {
      setSendingReminderKey(null);
    }
  };

  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testingRecebeAqui, setTestingRecebeAqui] = useState(false);
  const [testingPix, setTestingPix] = useState(false);
  const [testPixCode, setTestPixCode] = useState("");
  const [testEmailStatus, setTestEmailStatus] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const handleTestPixEmv = async () => {
    setTestingPix(true);
    setTestEmailStatus(null);
    setTestPixCode("");
    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TEST_PIX_EMV" }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.pixCopyPaste) {
        setTestPixCode(data.pixCopyPaste);
        navigator.clipboard?.writeText(data.pixCopyPaste).catch(() => {});
        setTestEmailStatus({
          type: "ok",
          text: `PIX Teste (R$ 1,00 • ${data.beneficiary}) gerado e copiado! Cole no app do seu banco em "PIX Copia e Cola" para validar o recebedor e valor.`,
        });
      } else {
        setTestEmailStatus({
          type: "error",
          text: data.error || "Não foi possível gerar o PIX teste.",
        });
      }
    } catch {
      setTestEmailStatus({
        type: "error",
        text: "Erro de rede ao gerar o PIX teste.",
      });
    } finally {
      setTestingPix(false);
    }
  };

  const handleTestRecebeAqui = async () => {
    setTestingRecebeAqui(true);
    setTestEmailStatus(null);
    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TEST_RECEBEAQUI_CHECKOUT" }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setTestEmailStatus({
          type: "ok",
          text: `RecebeAqui OK! ID: ${data.paymentId} • Status: ${data.status}${
            data.checkoutUrl ? ` • Link: ${data.checkoutUrl}` : ""
          }`,
        });
      } else {
        setTestEmailStatus({
          type: "error",
          text: `RecebeAqui retornou ${data.status || "erro"}: ${
            data.error || JSON.stringify(data.raw || {}).slice(0, 260)
          }`,
        });
      }
    } catch {
      setTestEmailStatus({
        type: "error",
        text: "Erro de rede ao testar a RecebeAqui.",
      });
    } finally {
      setTestingRecebeAqui(false);
    }
  };

  const handleSendTestCrmEmail = async () => {
    setSendingTestEmail(true);
    setTestEmailStatus(null);
    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SEND_TEST_EMAIL" }),
      });
      const data = await res.json();
      if (res.ok && data.sent) {
        setTestEmailStatus({
          type: "ok",
          text: `E-mail teste enviado para ${data.to} • Assunto: "${data.subject}"`,
        });
      } else {
        setTestEmailStatus({
          type: "error",
          text: `Falha no disparo (${data.reason || data.error || "erro desconhecido"}). Confira RESEND_API_KEY e o status Verified no Resend.`,
        });
      }
    } catch {
      setTestEmailStatus({
        type: "error",
        text: "Erro de rede ao tentar enviar o e-mail de teste.",
      });
    } finally {
      setSendingTestEmail(false);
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

  const slaAlertsSummary = useMemo(() => {
    let critical = 0;
    let warning = 0;
    for (const d of demands) {
      const sla = computeDemandSlaStatus(d.createdAt, d.demandStatus, nowMs);
      if (sla.level === "CRITICAL") critical += 1;
      else if (sla.level === "WARNING") warning += 1;
    }
    return { critical, warning };
  }, [demands, nowMs]);

  const outdatedDemandMap = useMemo(() => {
    const map = new Map<string, MileRateAuditEvaluation>();
    if (!mileAudit) return map;
    for (const ev of mileAudit.demandsEvaluations) {
      if (ev.isOutdated) {
        map.set(ev.id, ev);
      }
    }
    return map;
  }, [mileAudit]);

  const outdatedQuotesList = useMemo(
    () => (mileAudit?.quotesEvaluations || []).filter((e) => e.isOutdated),
    [mileAudit]
  );

  const selectedSupplierObj = useMemo(
    () => suppliers.find((s) => s.id === formSellerId) || null,
    [suppliers, formSellerId]
  );

  const handleSelectSupplierPreset = (supplierId: string) => {
    setFormSellerId(supplierId);
    const found = suppliers.find((s) => s.id === supplierId);
    if (!found) return;
    setFormSellerName(found.name);
    setFormSellerEmail(found.email || "");
    setFormSellerPixKey(found.pixKey || "");
  };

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
                defaults.telegramAlertsConfigured
                  ? "bg-sky-500/15 text-sky-200 border-sky-400/35"
                  : "bg-white/5 text-white/60 border-white/15"
              }`}
              title="Configure TELEGRAM_BOT_TOKEN + TELEGRAM_ALERTS_CHAT_ID (ou TELEGRAM_ALLOWED_USER_IDS) na Vercel para receber alerta instantâneo a cada nova demanda"
            >
              Alerta Telegram:{" "}
              {defaults.telegramAlertsConfigured ? "Ativo" : "Não configurado"}
            </span>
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
              onClick={handleTestPixEmv}
              disabled={testingPix}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/40 text-xs font-bold text-teal-200 transition disabled:opacity-50"
              title="Gera um PIX Copia e Cola BACEN de R$ 1,00 usando SING_PIX_KEY para validar no app do banco"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>{testingPix ? "Gerando PIX..." : "Testar PIX"}</span>
            </button>
            <button
              type="button"
              onClick={handleTestRecebeAqui}
              disabled={testingRecebeAqui}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-bold text-sky-200 transition disabled:opacity-50"
              title="Testa a criação de uma cobrança PIX de R$ 10,00 na RecebeAqui (sem gravar demanda no banco)"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{testingRecebeAqui ? "Testando..." : "Testar RecebeAqui"}</span>
            </button>
            <button
              type="button"
              onClick={handleSendTestCrmEmail}
              disabled={sendingTestEmail}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-bold text-emerald-200 transition disabled:opacity-50"
              title="Dispara um e-mail simulado para contato@singviagens.com.br via Resend sem criar registro no banco"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{sendingTestEmail ? "Enviando..." : "Enviar E-mail Teste"}</span>
            </button>
            <button
              type="button"
              onClick={loadDemands}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#BD9472]" />
              <span>Atualizar</span>
            </button>
            <Link
              href="/admin/cotacoes"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-[#0E1B24] text-xs font-extrabold transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Cotação via Atendente</span>
            </Link>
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

      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {testEmailStatus ? (
          <div
            className={`rounded-2xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 border ${
              testEmailStatus.type === "ok"
                ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                : "bg-red-50 text-red-900 border-red-200"
            }`}
          >
            <div className="space-y-1.5 min-w-0">
              <span className="block">{testEmailStatus.text}</span>
              {testPixCode ? (
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-[11px] bg-white/80 border border-emerald-200 rounded-lg px-2.5 py-1 font-mono break-all select-all">
                    {testPixCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(testPixCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700"
                  >
                    <ClipboardCopy className="w-3 h-3" />
                    <span>Copiar PIX</span>
                  </button>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => {
                setTestEmailStatus(null);
                setTestPixCode("");
              }}
              className="opacity-70 hover:opacity-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : null}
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

            {/* Alerta de SLA em Tempo Real (15+ min amarelo / 30+ min vermelho) */}
            {(slaAlertsSummary.critical > 0 || slaAlertsSummary.warning > 0) && (
              <div
                className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                  slaAlertsSummary.critical > 0
                    ? "bg-red-50 border-red-300 text-red-900"
                    : "bg-amber-50 border-amber-300 text-amber-900"
                }`}
              >
                <div className="flex items-center gap-2.5 text-xs">
                  <AlertTriangle
                    className={`w-5 h-5 shrink-0 ${
                      slaAlertsSummary.critical > 0
                        ? "text-red-600 animate-pulse"
                        : "text-amber-600"
                    }`}
                  />
                  <div>
                    <span className="font-extrabold">
                      Atenção ao SLA de Emissão:{" "}
                    </span>
                    {slaAlertsSummary.critical > 0 && (
                      <span className="font-bold text-red-700">
                        {slaAlertsSummary.critical} demanda(s) urgente(s) acima de 30 min
                      </span>
                    )}
                    {slaAlertsSummary.critical > 0 && slaAlertsSummary.warning > 0 && " • "}
                    {slaAlertsSummary.warning > 0 && (
                      <span className="font-bold text-amber-800">
                        {slaAlertsSummary.warning} demanda(s) entre 15 e 29 min
                      </span>
                    )}
                    <span className="text-[11px] opacity-80 ml-1.5">
                      (Tarifas em milhas podem oscilar rápido — priorize o atendimento.)
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusFilter("SOLICITACAO_PENDENTE")}
                  className="px-3 py-1.5 rounded-xl bg-white border border-current text-[11px] font-extrabold hover:opacity-90 transition"
                >
                  Filtrar Pendentes
                </button>
              </div>
            )}

            {/* Fila de Lembretes de Check-in (Voos nas próximas 72h — 48h/24h) */}
            {checkinReminders.length > 0 && (
              <div className="rounded-2xl bg-sky-50 border border-sky-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <Plane className="w-4 h-4 text-sky-700" />
                    <span className="font-extrabold text-sky-950">
                      Fila de Check-in VIP (Próximas 72h): {checkinReminders.length}{" "}
                      voo(s) confirmado(s)
                    </span>
                  </div>
                  <span className="text-[11px] text-sky-800">
                    Envie o lembrete com link de check-in, horário e localizador em 1 clique
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {checkinReminders.slice(0, 6).map((rem) => (
                    <div
                      key={`${rem.orderId}-${rem.leg}`}
                      className={`rounded-xl border p-3 bg-white space-y-2 text-xs ${
                        rem.urgency === "URGENT_24H" && !rem.alreadySentAt
                          ? "border-orange-400 ring-1 ring-orange-200"
                          : "border-sky-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono font-extrabold text-[#172C3B]">
                          {rem.origin} → {rem.destination} • PNR {rem.pnr}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            rem.alreadySentAt
                              ? "bg-emerald-100 text-emerald-800"
                              : rem.urgency === "URGENT_24H"
                              ? "bg-orange-500 text-white"
                              : "bg-sky-100 text-sky-900"
                          }`}
                        >
                          {rem.alreadySentAt
                            ? "Enviado ✓"
                            : `em ~${rem.hoursUntilFlight}h`}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-600">
                        <strong>{rem.legLabel}</strong> • {rem.flightDate}
                        {rem.departureTime ? ` (${rem.departureTime})` : ""} •{" "}
                        {rem.airline}
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {rem.passengers.map((pax, pIdx) => {
                          const rk = `${rem.orderId}-${rem.leg}-${pIdx}`;
                          return (
                            <button
                              key={rk}
                              type="button"
                              disabled={sendingReminderKey === rk}
                              onClick={() =>
                                handleSendCheckinReminder(
                                  rem.orderId,
                                  rem.leg,
                                  pIdx
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition disabled:opacity-60"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>
                                {sendingReminderKey === rk
                                  ? "Enviando..."
                                  : `Check-in: ${pax.fullName.split(" ")[0]}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
                <button
                  type="button"
                  disabled={evaluatingMileAudit}
                  onClick={handleEvaluateMileRates}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition shadow-2xs disabled:opacity-60 ${
                    (mileAudit?.totalOutdatedCount || 0) > 0
                      ? "bg-red-600 hover:bg-red-700 text-white border-red-700"
                      : "bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300"
                  }`}
                  title="Recalcula todas as demandas abertas do Kanban e cotações pendentes com a tabela atual de milheiros e sinaliza propostas defasadas"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      evaluatingMileAudit ? "animate-spin" : ""
                    }`}
                  />
                  <span>
                    {evaluatingMileAudit
                      ? "Avaliando Milheiros..."
                      : "Avaliar Atualização de Milheiros"}
                  </span>
                  {(mileAudit?.totalOutdatedCount || 0) > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white text-red-700 font-mono text-[10px] font-black">
                      {mileAudit?.totalOutdatedCount}
                    </span>
                  )}
                </button>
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
                  <button
                    type="button"
                    onClick={() => setViewMode("LEADS")}
                    className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition ${
                      viewMode === "LEADS"
                        ? "bg-[#2563EB] text-white"
                        : "text-gray-600 hover:text-[#2563EB]"
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Leads &amp; Intenções</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("WHATSAPP")}
                    className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition ${
                      viewMode === "WHATSAPP"
                        ? "bg-[#0E1B24] text-[#25D366]"
                        : "text-gray-600 hover:text-emerald-700"
                    }`}
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp Oficial</span>
                  </button>
                </div>
              </div>
            </div>

            {boardToast && (
              <div className="rounded-xl bg-[#0E1B24] text-white border border-[#BD9472]/50 px-4 py-3 text-xs font-bold flex items-center justify-between gap-2 shadow">
                <span>{boardToast}</span>
                <button
                  type="button"
                  onClick={() => setBoardToast("")}
                  className="text-white/70 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Prévia rápida de WhatsApp de Reenvio após Reajuste de Milheiro */}
            {boardResendWhatsapp && (
              <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-400 p-4 space-y-2.5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-emerald-950">
                    📲 Proposta Atualizada Pronta para Reenvio ao Cliente —{" "}
                    <span className="font-mono">{boardResendWhatsapp.id}</span>
                    {boardResendWhatsapp.targetPhone
                      ? ` (${boardResendWhatsapp.targetPhone})`
                      : ""}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          "board-resend-wa",
                          boardResendWhatsapp.formattedMessage
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 text-xs font-bold"
                    >
                      {copiedKey === "board-resend-wa" ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <ClipboardCopy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedKey === "board-resend-wa"
                          ? "Copiada!"
                          : "Copiar Mensagem"}
                      </span>
                    </button>
                    <a
                      href={boardResendWhatsapp.whatsappDeepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Reenviar no WhatsApp Agora</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setBoardResendWhatsapp(null)}
                      className="p-1 rounded-lg text-emerald-800 hover:bg-emerald-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <pre className="whitespace-pre-wrap text-[11px] font-sans bg-white rounded-xl border border-emerald-200 p-3 text-gray-800 max-h-48 overflow-y-auto">
                  {boardResendWhatsapp.formattedMessage}
                </pre>
              </div>
            )}

            {/* Painel de Auditoria de Atualização de Milheiros (Kanban CRM + Cotações Pendentes) */}
            {mileAudit &&
              (showMileAuditPanel || mileAudit.totalOutdatedCount > 0) && (
                <div
                  className={`rounded-2xl border-2 p-4 space-y-3 shadow-xs ${
                    mileAudit.totalOutdatedCount > 0
                      ? "bg-red-50/80 border-red-300"
                      : "bg-emerald-50/80 border-emerald-300"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      {mileAudit.totalOutdatedCount > 0 ? (
                        <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      )}
                      <div>
                        <div className="font-extrabold text-[#172C3B]">
                          {mileAudit.totalOutdatedCount > 0
                            ? `Auditoria de Milheiros: ${mileAudit.totalOutdatedCount} cotação(ões)/demanda(s) com proposta inferior ao milheiro atual`
                            : `Auditoria de Milheiros: todas as ${mileAudit.totalOpenEvaluated} propostas abertas estão atualizadas`}
                        </div>
                        <div className="text-[11px] text-gray-600 font-mono">
                          Tabela vigente → LATAM: R${" "}
                          {Number(mileAudit.mileCostTable.LATAM || 0).toFixed(2)} •
                          Smiles: R${" "}
                          {Number(mileAudit.mileCostTable.GOL || 0).toFixed(2)} •
                          Azul: R${" "}
                          {Number(mileAudit.mileCostTable.AZUL || 0).toFixed(2)} •
                          Azul Mundo: R${" "}
                          {Number(
                            mileAudit.mileCostTable.AZUL_PELO_MUNDO ||
                              mileAudit.mileCostTable.OUTRAS ||
                              80
                          ).toFixed(2)}{" "}
                          • TAP: R${" "}
                          {Number(mileAudit.mileCostTable.TAP || 0).toFixed(2)} •
                          AA: R${" "}
                          {Number(mileAudit.mileCostTable.AMERICAN || 0).toFixed(2)}{" "}
                          • Iberia: R${" "}
                          {Number(mileAudit.mileCostTable.IBERIA || 0).toFixed(2)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={evaluatingMileAudit}
                        onClick={handleEvaluateMileRates}
                        className="px-3 py-1.5 rounded-xl bg-white border border-gray-300 hover:border-[#172C3B] text-[11px] font-bold text-[#172C3B]"
                      >
                        Reavaliar Agora
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowMileAuditPanel(false)}
                        className="p-1.5 rounded-lg text-gray-500 hover:bg-white/60"
                        title="Minimizar painel"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {mileAudit.totalOutdatedCount > 0 && (
                    <div className="space-y-2">
                      {[
                        ...Array.from(outdatedDemandMap.values()),
                        ...outdatedQuotesList,
                      ].map((ev) => {
                        const rowKey = `${ev.entityType}:${ev.id}`;
                        const busy = updatingAuditKey === rowKey;
                        return (
                          <div
                            key={rowKey}
                            className={`rounded-xl bg-white border p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs ${
                              ev.severity === "CRITICAL_BELOW_COST"
                                ? "border-red-400 ring-1 ring-red-200"
                                : "border-amber-300"
                            }`}
                          >
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                                    ev.entityType === "CRM_DEMAND"
                                      ? "bg-[#172C3B] text-[#BD9472]"
                                      : "bg-sky-100 text-sky-900"
                                  }`}
                                >
                                  {ev.entityType === "CRM_DEMAND"
                                    ? "Demanda Kanban"
                                    : "Cotação Pendente"}
                                </span>
                                <span className="font-mono font-black text-[#172C3B]">
                                  {ev.id}
                                </span>
                                {ev.severity === "CRITICAL_BELOW_COST" ? (
                                  <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-extrabold">
                                    🚨 Proposta abaixo do custo atual!
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-300 text-[10px] font-extrabold">
                                    ⚠️ Proposta defasada
                                  </span>
                                )}
                                <span className="font-bold text-[#172C3B]">
                                  {ev.customerName} • {ev.origin} → {ev.destination}
                                </span>
                                <span className="text-[11px] text-gray-500">
                                  ({ev.programLabel} •{" "}
                                  {ev.totalMilesRequired.toLocaleString("pt-BR")} mi a
                                  R$ {ev.appliedCurrentMileRate.toFixed(2)}/mil)
                                </span>
                              </div>
                              <div className="text-[11px] text-gray-700 font-mono">
                                Custo milhas+taxas:{" "}
                                {formatBRL(ev.recordedMilesCostBrl)} →{" "}
                                <strong>
                                  {formatBRL(ev.recalculatedMilesCostBrl)}
                                </strong>{" "}
                                | Proposta cliente:{" "}
                                <span className="line-through text-red-600">
                                  {formatBRL(ev.currentPayableBrl)}
                                </span>{" "}
                                →{" "}
                                <strong className="text-emerald-700">
                                  {formatBRL(ev.recalculatedPayableBrl)}
                                </strong>{" "}
                                <span className="text-red-700 font-bold">
                                  (+{formatBRL(ev.proposalShortfallBrl)})
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleUpdateOutdatedAndReturnForResend(ev, false)
                                }
                                className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#0E1B24] text-[11px] font-extrabold transition disabled:opacity-60"
                              >
                                {busy
                                  ? "Atualizando..."
                                  : `Atualizar p/ ${formatBRL(
                                      ev.recalculatedPayableBrl
                                    )} & Voltar p/ Reenvio`}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleUpdateOutdatedAndReturnForResend(ev, true)
                                }
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold transition disabled:opacity-60"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>Atualizar &amp; Reenviar Zap</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

            {viewMode === "WHATSAPP" ? (
              <WhatsAppOfficialInboxPanel />
            ) : viewMode === "LEADS" ? (
              <CrmLeadIntelligenceTab />
            ) : loading ? (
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
              /* VISÃO KANBAN (6 Colunas do Funil incluindo Pedido Cancelado + Arrastar e Soltar) */
              <div className="space-y-2">
                <div className="text-[11px] text-gray-500 flex items-center gap-1.5 px-1">
                  <GripVertical className="w-3.5 h-3.5 text-[#BD9472]" />
                  <span>
                    Dica: <strong>arraste e solte</strong> qualquer card entre as 6 colunas (incluindo <strong>Pedido Cancelado</strong>) para mudar o status instantaneamente.
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 items-start">
                  {ALL_DEMAND_STATUSES.map((colStatus, colIdx) => {
                    const meta = DEMAND_STATUS_META[colStatus];
                    const colItems = filteredDemands.filter(
                      (d) => d.demandStatus === colStatus
                    );
                    const isDropTarget = dragOverStatus === colStatus;
                    const isCancelCol = colStatus === "CANCELADO";
                    return (
                      <div
                        key={colStatus}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragOverStatus !== colStatus) {
                            setDragOverStatus(colStatus);
                          }
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            setDragOverStatus((cur) =>
                              cur === colStatus ? null : cur
                            );
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleDropCardOnStatus(colStatus);
                        }}
                        className={`rounded-2xl bg-white border overflow-hidden shadow-xs transition ${
                          isDropTarget
                            ? isCancelCol
                              ? "border-red-500 ring-2 ring-red-400/50 bg-red-50/30"
                              : "border-[#BD9472] ring-2 ring-[#BD9472]/50 bg-[#FAF8F5]"
                            : isCancelCol
                            ? "border-red-200/80"
                            : "border-gray-200"
                        }`}
                      >
                        <div
                          className={`px-3.5 py-3 border-b flex items-center justify-between ${meta.headerBgClass}`}
                        >
                          <div className="min-w-0">
                            <div className="text-[10px] font-mono uppercase font-bold text-gray-500">
                              {isCancelCol ? "Encerrado" : `Etapa ${colIdx + 1}`}
                            </div>
                            <div
                              className={`text-xs font-extrabold truncate ${
                                isCancelCol ? "text-red-800" : "text-[#172C3B]"
                              }`}
                            >
                              {meta.label}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 font-mono text-xs font-black text-[#172C3B] shrink-0">
                            {colItems.length}
                          </span>
                        </div>

                        <div className="p-2.5 space-y-2.5 min-h-[200px] max-h-[72vh] overflow-y-auto">
                          {isDropTarget && (
                            <div
                              className={`p-2.5 rounded-xl border-2 border-dashed text-center text-[11px] font-extrabold ${
                                isCancelCol
                                  ? "border-red-400 bg-red-50 text-red-700"
                                  : "border-[#BD9472] bg-[#FAF8F5] text-[#172C3B]"
                              }`}
                            >
                              Soltar aqui → {meta.shortLabel}
                            </div>
                          )}
                          {colItems.length === 0 ? (
                            <div className="p-4 rounded-xl border border-dashed border-gray-200 text-center text-[11px] text-gray-400">
                              {isCancelCol
                                ? "Nenhum pedido cancelado"
                                : "Sem demandas nesta etapa"}
                            </div>
                          ) : (
                            colItems.map((d) => {
                              const sla = computeDemandSlaStatus(
                                d.createdAt,
                                d.demandStatus,
                                nowMs
                              );
                              const isDraggingThis = draggedDemandId === d.id;
                              const slaCardClasses =
                                selectedId === d.id
                                  ? "border-[#BD9472] bg-[#FAF8F5] ring-2 ring-[#BD9472]/30"
                                  : isCancelCol
                                  ? "border-red-200 bg-red-50/25 hover:border-red-400 opacity-85"
                                  : sla.level === "CRITICAL"
                                  ? "border-red-400 border-l-4 bg-red-50/40 hover:border-red-500"
                                  : sla.level === "WARNING"
                                  ? "border-amber-400 border-l-4 bg-amber-50/40 hover:border-amber-500"
                                  : "border-gray-200 bg-white hover:border-[#BD9472]";
                              return (
                                <div
                                  key={d.id}
                                  draggable
                                  role="button"
                                  tabIndex={0}
                                  onDragStart={(e) => {
                                    setDraggedDemandId(d.id);
                                    e.dataTransfer.effectAllowed = "move";
                                    e.dataTransfer.setData("text/plain", d.id);
                                  }}
                                  onDragEnd={() => {
                                    setDraggedDemandId(null);
                                    setDragOverStatus(null);
                                  }}
                                  onClick={() => openDemandDrawer(d)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      openDemandDrawer(d);
                                    }
                                  }}
                                  className={`w-full text-left rounded-xl border p-3 space-y-1.5 transition hover:shadow-md cursor-grab active:cursor-grabbing select-none ${slaCardClasses} ${
                                    isDraggingThis ? "opacity-40 scale-95" : ""
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                                    <span className="inline-flex items-center gap-1 text-gray-400 truncate">
                                      <GripVertical className="w-3 h-3 text-gray-300 shrink-0" />
                                      <span className="truncate">{d.id}</span>
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${
                                        d.pnr && d.pnr !== "AGUARDANDO"
                                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                          : "bg-amber-50 text-amber-800 border border-amber-200"
                                      }`}
                                    >
                                      {d.pnr && d.pnr !== "AGUARDANDO"
                                        ? d.pnr
                                        : "Sem PNR"}
                                    </span>
                                  </div>

                                  {sla.level !== "NONE" && (
                                    <div className="flex items-center justify-between gap-1">
                                      <span
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold ${
                                          sla.level === "CRITICAL"
                                            ? "bg-red-600 text-white"
                                            : sla.level === "WARNING"
                                            ? "bg-amber-400 text-[#0E1B24]"
                                            : "bg-gray-100 text-gray-600"
                                        }`}
                                      >
                                        <Clock className="w-2.5 h-2.5" />
                                        <span>{sla.label}</span>
                                      </span>
                                      {d.assignedOperatorEmail && (
                                        <span className="text-[9px] text-gray-500 truncate max-w-[90px]">
                                          {d.assignedOperatorEmail.split("@")[0]}
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  <div className="font-extrabold text-sm text-[#172C3B]">
                                    {d.origin} → {d.destination}
                                  </div>

                                  <div className="text-[11px] font-bold text-orange-600 truncate">
                                    {d.airline} • {d.flightCode}
                                  </div>

                                  <div className="text-[10px] text-gray-600 flex items-center gap-1">
                                    <Calendar className="w-3 h-3 text-[#BD9472] shrink-0" />
                                    <span className="truncate">
                                      {d.departureDate}
                                      {d.returnDate ? ` → ${d.returnDate}` : " (Ida)"}
                                    </span>
                                  </div>

                                  <div className="flex items-center justify-between text-[10px] text-gray-600 pt-1 border-t border-gray-100">
                                    <span className="inline-flex items-center gap-1 font-semibold">
                                      <Users className="w-3 h-3 text-[#BD9472]" />
                                      {d.passengersCount} pax
                                    </span>
                                    <span className="font-mono font-bold text-[#172C3B]">
                                      {Number(d.totalMilesRequired || 0).toLocaleString(
                                        "pt-BR"
                                      )}{" "}
                                      mi
                                    </span>
                                  </div>

                                  <div className="flex items-center justify-between pt-0.5">
                                    <span className="text-[10px] text-gray-500 truncate max-w-[100px]">
                                      {d.customerName}
                                    </span>
                                    <span
                                      className={`text-xs font-black font-mono ${
                                        isCancelCol
                                          ? "text-red-600 line-through"
                                          : "text-emerald-700"
                                      }`}
                                    >
                                      {formatBRL(d.finalAmountBrl ?? d.singTotalPrice)}
                                    </span>
                                  </div>

                                  {(() => {
                                    const drift = outdatedDemandMap.get(d.id);
                                    if (!drift) return null;
                                    const busy =
                                      updatingAuditKey === `CRM_DEMAND:${d.id}`;
                                    return (
                                      <div
                                        onClick={(e) => e.stopPropagation()}
                                        className={`mt-1.5 rounded-lg border p-2 space-y-1.5 ${
                                          drift.severity ===
                                          "CRITICAL_BELOW_COST"
                                            ? "bg-red-100/90 border-red-400 text-red-950"
                                            : "bg-amber-50 border-amber-300 text-amber-950"
                                        }`}
                                      >
                                        <div className="text-[10px] font-extrabold leading-tight flex items-center gap-1">
                                          <AlertTriangle className="w-3 h-3 shrink-0 text-red-600" />
                                          <span>
                                            Milheiro subiu: Atual{" "}
                                            {formatBRL(
                                              drift.recalculatedPayableBrl
                                            )}{" "}
                                            (+
                                            {formatBRL(
                                              drift.proposalShortfallBrl
                                            )}
                                            )
                                          </span>
                                        </div>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            void handleUpdateOutdatedAndReturnForResend(
                                              drift,
                                              true
                                            );
                                          }}
                                          className="w-full py-1 px-2 rounded-md bg-[#0E1B24] hover:bg-[#172C3B] text-[#BD9472] text-[10px] font-extrabold transition disabled:opacity-60"
                                        >
                                          {busy
                                            ? "Atualizando..."
                                            : "Atualizar & Voltar p/ Reenvio"}
                                        </button>
                                      </div>
                                    );
                                  })()}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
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
                      const sla = computeDemandSlaStatus(d.createdAt, d.demandStatus, nowMs);
                      return (
                        <tr key={d.id} className="hover:bg-[#FAF8F5]">
                          <td className="px-4 py-3 font-mono">
                            <div className="font-bold text-[#172C3B]">{d.id}</div>
                            <div className="text-[11px] text-gray-500">
                              PNR: {d.pnr || "AGUARDANDO"}
                            </div>
                          </td>
                          <td className="px-4 py-3 space-y-1">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            {sla.level === "CRITICAL" || sla.level === "WARNING" ? (
                              <div>
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-extrabold ${
                                    sla.level === "CRITICAL"
                                      ? "bg-red-600 text-white"
                                      : "bg-amber-400 text-[#0E1B24]"
                                  }`}
                                >
                                  {sla.label}
                                </span>
                              </div>
                            ) : null}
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
                {selectedDemand.demandStatus !== "CANCELADO" ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Confirma cancelar a demanda ${selectedDemand.id} (${selectedDemand.customerName})?`
                        )
                      ) {
                        handleSaveDemand("CANCELADO");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-extrabold transition"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancelar Pedido</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveDemand("SOLICITACAO_PENDENTE")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-extrabold transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reativar → Solicitação Pendente</span>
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

              {/* Alerta de Milheiro Desatualizado dentro do Drawer da Demanda */}
              {(() => {
                const drift = outdatedDemandMap.get(selectedDemand.id);
                if (!drift) return null;
                const busy =
                  updatingAuditKey === `CRM_DEMAND:${selectedDemand.id}`;
                return (
                  <div className="rounded-2xl bg-red-50 border-2 border-red-300 p-4 space-y-2.5 text-xs">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-extrabold text-red-950">
                          ⚠️ Valor Proposto Defasado pela Alta do Milheiro (
                          {drift.programLabel}: R${" "}
                          {drift.appliedCurrentMileRate.toFixed(2)}/mil)
                        </div>
                        <p className="text-[11px] text-red-900 mt-0.5">
                          Custo milhas+taxas subiu de{" "}
                          <strong>
                            {formatBRL(drift.recordedMilesCostBrl)}
                          </strong>{" "}
                          para{" "}
                          <strong>
                            {formatBRL(drift.recalculatedMilesCostBrl)}
                          </strong>
                          . A proposta atual (
                          <strong>{formatBRL(drift.currentPayableBrl)}</strong>)
                          está{" "}
                          <strong>
                            {formatBRL(drift.proposalShortfallBrl)} abaixo
                          </strong>{" "}
                          do valor recalculado (
                          <strong>
                            {formatBRL(drift.recalculatedPayableBrl)}
                          </strong>
                          ).
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleUpdateOutdatedAndReturnForResend(drift, true)
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition disabled:opacity-60"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>
                          {busy
                            ? "Atualizando..."
                            : `Atualizar p/ ${formatBRL(
                                drift.recalculatedPayableBrl
                              )}, Voltar p/ Pendente & Reenviar Zap`}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })()}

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

                {/* Portal Público VIP de Acompanhamento sem Login */}
                {selectedDemand.trackingToken && (
                  <div className="pt-2 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-[11px]">
                      <span className="font-extrabold text-[#172C3B]">
                        Portal VIP do Cliente (sem login):
                      </span>{" "}
                      <span className="font-mono text-gray-500">
                        /acompanhar/{selectedDemand.trackingToken}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const originBase =
                            typeof window !== "undefined"
                              ? window.location.origin
                              : defaults.siteUrl;
                          copyText(
                            "tracking-link",
                            `${originBase}/acompanhar/${selectedDemand.trackingToken}`
                          );
                          setFeedbackMsg(
                            "Link VIP de acompanhamento copiado! Basta enviar para o cliente."
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-300 hover:border-[#BD9472] text-[11px] font-bold text-[#172C3B]"
                      >
                        {copiedKey === "tracking-link" ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <ClipboardCopy className="w-3 h-3" />
                        )}
                        <span>
                          {copiedKey === "tracking-link" ? "Copiado!" : "Copiar Link"}
                        </span>
                      </button>
                      <a
                        href={`/acompanhar/${selectedDemand.trackingToken}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#172C3B] text-[#BD9472] text-[11px] font-extrabold hover:bg-[#0E1B24]"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Abrir Portal</span>
                      </a>
                    </div>
                  </div>
                )}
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
                                    baggageSummary:
                                      formBaggageSummary || selectedDemand.baggageSummary,
                                    outboundStopsLabel:
                                      formOutStopsLabel || selectedDemand.outboundStopsLabel,
                                    returnStopsLabel:
                                      formRetStopsLabel || selectedDemand.returnStopsLabel,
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#BD9472]" />
                    <span>3. Dados da Emissão, Fornecedor de Milhas & Pagamento PIX</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTicketExtractor((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#2563EB] text-[11px] font-extrabold transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {showTicketExtractor
                        ? "Ocultar Extrator Automático"
                        : "Colar Confirmação da Cia (Auto-Preencher)"}
                    </span>
                  </button>
                </div>

                {showTicketExtractor && (
                  <div className="rounded-xl bg-[#F8FAFC] border border-blue-200/90 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-extrabold text-[#0B0F19]">
                          Extrator Automático de Localizador &amp; Horários (LATAM, GOL, Azul, TAP, AA...)
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Cole o e-mail de confirmação, texto do PDF ou mensagem do fornecedor para preencher PNR, horários, conexões e bagagem em 1 clique.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handlePasteAndExtractClipboard}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-[#2563EB] text-[11px] font-bold text-[#0B0F19] transition"
                      >
                        <ClipboardCopy className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Colar e Extrair</span>
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={rawTicketPasteText}
                      onChange={(e) => setRawTicketPasteText(e.target.value)}
                      placeholder="Ex.: Código da reserva: K9X4MP | Ida: Voo LA3418 GRU -> GIG 10:40 - 12:05 (Voo Direto) | Volta: Voo LA3419 18:30 - 19:55 | 1 mala despachada 23kg"
                      className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs font-mono text-slate-800 focus:border-[#2563EB] focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleExtractTicketFromText()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold transition"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Extrair e Preencher Campos</span>
                      </button>
                      {rawTicketPasteText && (
                        <button
                          type="button"
                          onClick={() => {
                            setRawTicketPasteText("");
                            setTicketParseFeedback("");
                          }}
                          className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                        >
                          Limpar texto
                        </button>
                      )}
                    </div>
                    {ticketParseFeedback && (
                      <div
                        className={`rounded-lg px-3 py-2 text-[11px] font-bold ${
                          ticketParseFeedback.startsWith("✓")
                            ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                            : "bg-amber-50 border border-amber-200 text-amber-800"
                        }`}
                      >
                        {ticketParseFeedback}
                      </div>
                    )}
                  </div>
                )}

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

                  {/* Bagagem Inclusa e Escalas / Conexões (aparecem no Cartão PNG e Check-in) */}
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Franquia de Bagagem (PNG)
                      </label>
                      <input
                        type="text"
                        value={formBaggageSummary}
                        onChange={(e) => setFormBaggageSummary(e.target.value)}
                        placeholder="Mala de mão 10kg + item pessoal"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Escalas / Conexão Ida
                      </label>
                      <input
                        type="text"
                        value={formOutStopsLabel}
                        onChange={(e) => setFormOutStopsLabel(e.target.value)}
                        placeholder="Ex.: Voo Direto ou 1 conexão GRU"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Escalas / Conexão Volta
                      </label>
                      <input
                        type="text"
                        value={formRetStopsLabel}
                        onChange={(e) => setFormRetStopsLabel(e.target.value)}
                        placeholder="Ex.: Voo Direto ou 1 conexão BSB"
                        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Total de Milhas da Viagem
                    </label>
                    <FormattedIntegerInput
                      value={formTotalMiles}
                      onChangeValue={(raw) => setFormTotalMiles(raw)}
                      placeholder="Ex.: 34.000"
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono font-bold text-[#172C3B]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Valor de Compra das Milhas (R$)
                    </label>
                    <CurrencyBrlInput
                      value={formMilesPurchaseAmount}
                      onChangeValue={(raw) => setFormMilesPurchaseAmount(raw)}
                      placeholder="R$ 0,00"
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-mono font-extrabold text-sky-800"
                    />
                  </div>

                  {/* Seleção 1-Clique de Fornecedor / Vendedor de Milhas Cadastrado */}
                  <div className="sm:col-span-2 rounded-xl bg-sky-50/70 border border-sky-200 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-extrabold text-sky-950">
                        Selecionar Vendedor de Milhas Cadastrado (Preenche Nome, E-mail e PIX)
                      </label>
                      {selectedSupplierObj?.telegramUsername && (
                        <a
                          href={`https://t.me/${selectedSupplierObj.telegramUsername}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#229ED9] hover:bg-[#1b8abf] text-white text-[10px] font-extrabold transition"
                        >
                          <Send className="w-3 h-3" />
                          <span>Chat direto @{selectedSupplierObj.telegramUsername}</span>
                        </a>
                      )}
                    </div>
                    <select
                      value={formSellerId}
                      onChange={(e) => handleSelectSupplierPreset(e.target.value)}
                      className="w-full rounded-xl border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-[#172C3B]"
                    >
                      <option value="">
                        {suppliers.filter((s) => s.active).length > 0
                          ? "— Selecione um vendedor salvo (ou digite manualmente abaixo) —"
                          : "— Nenhum vendedor cadastrado ainda (cadastre em /admin → Fornecedores) —"}
                      </option>
                      {suppliers
                        .filter((s) => s.active || s.id === formSellerId)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                            {s.telegramUsername ? ` (@${s.telegramUsername})` : ""}
                            {s.airlines && s.airlines.length > 0
                              ? ` • ${s.airlines.join("/")}`
                              : ""}
                            {s.pixKey ? ` • PIX: ${s.pixKey}` : ""}
                          </option>
                        ))}
                    </select>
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
                    <label className="mt-2 inline-flex items-center gap-2 text-[11px] font-bold text-sky-950 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={formSellerPaid}
                        onChange={(e) => setFormSellerPaid(e.target.checked)}
                        className="rounded border-sky-400 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        Pagamento ao vendedor das milhas já efetuado (baixa no Contas a Pagar)
                      </span>
                      {selectedDemand.milesSellerPaidAt && (
                        <span className="font-mono text-[10px] text-emerald-700">
                          • Pago em{" "}
                          {new Date(selectedDemand.milesSellerPaidAt).toLocaleString("pt-BR")}
                        </span>
                      )}
                    </label>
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
                    <CurrencyBrlInput
                      value={formFinalAmount}
                      onChangeValue={(raw) => setFormFinalAmount(raw)}
                      placeholder="R$ 0,00"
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
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500">
                      PIX da Sing Viagens (Cobrança & Baixa Automática)
                    </div>
                    <button
                      type="button"
                      disabled={generatingPix}
                      onClick={handleGenerateDynamicPix}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold transition shadow-xs disabled:opacity-60"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>
                        {generatingPix
                          ? "Gerando PIX..."
                          : defaults.asaasConfigured
                          ? "Gerar PIX Dinâmico (Asaas)"
                          : defaults.mercadoPagoConfigured
                          ? "Gerar PIX Dinâmico (Mercado Pago)"
                          : "Gerar PIX Copia e Cola (BACEN EMV)"}
                      </span>
                    </button>
                  </div>
                  {selectedDemand.pixPaidAt && (
                    <div className="sm:col-span-2 rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-2 text-[11px] font-bold text-emerald-900">
                      ✅ PIX confirmado automaticamente em{" "}
                      {new Date(selectedDemand.pixPaidAt).toLocaleString("pt-BR")} (
                      {selectedDemand.pixProvider || "Gateway"}).
                    </div>
                  )}
                  {selectedDemand.pixQrCodeBase64 && (
                    <div className="sm:col-span-2 flex items-center gap-3 p-3 rounded-xl bg-[#FAF8F5] border border-gray-200">
                      <img
                        src={`data:image/png;base64,${selectedDemand.pixQrCodeBase64}`}
                        alt="QR Code PIX Dinâmico"
                        className="w-20 h-20 rounded-lg border border-gray-200 bg-white p-1"
                      />
                      <div className="text-[11px] space-y-1">
                        <div className="font-extrabold text-[#172C3B]">
                          QR Code PIX Dinâmico Ativo ({selectedDemand.pixProvider})
                        </div>
                        <div className="text-gray-600">
                          ID: <span className="font-mono">{selectedDemand.pixPaymentId}</span> — já visível no Portal VIP do cliente.
                        </div>
                      </div>
                    </div>
                  )}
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

                  {/* Link de Pagamento no Cartão de Crédito (1x-12x com Repasse Automático de Taxa) */}
                  {(() => {
                    const baseNet = Number(
                      formFinalAmount ||
                        selectedDemand.finalAmountBrl ||
                        selectedDemand.singTotalPrice ||
                        0
                    );
                    const cardCalc = calculateCardInstallmentOption(
                      baseNet,
                      formCardInstallments,
                      formCardFeePercent !== ""
                        ? Number(formCardFeePercent)
                        : undefined
                    );
                    const originBase =
                      typeof window !== "undefined"
                        ? window.location.origin
                        : defaults.siteUrl;
                    const effectivePixKey = (formPixKey || defaults.pixKey || "").trim();
                    const effectivePixBeneficiary = (
                      formPixBeneficiary ||
                      defaults.pixBeneficiary ||
                      "Sing Viagens e Turismo Ltda"
                    ).trim();
                    let effectivePixCopyPaste = (
                      formPixCopyPaste ||
                      selectedDemand.pixCopyPaste ||
                      ""
                    ).trim();
                    if (!effectivePixCopyPaste && effectivePixKey && baseNet > 0) {
                      try {
                        effectivePixCopyPaste = generateBacenPixPayload({
                          pixKey: effectivePixKey,
                          merchantName: effectivePixBeneficiary,
                          merchantCity: "SAO PAULO",
                          amount: baseNet,
                          txid:
                            formPnr.trim() && formPnr.trim() !== "AGUARDANDO"
                              ? formPnr.trim()
                              : selectedDemand.id,
                          description: `Sing Viagens ${selectedDemand.origin}-${selectedDemand.destination}`,
                        });
                      } catch {
                        // ignora se chave inválida
                      }
                    }
                    const cardWa = buildCardPaymentWhatsAppMessage({
                      id: selectedDemand.id,
                      pnr: formPnr.trim() || selectedDemand.pnr,
                      customerName: selectedDemand.customerName,
                      customerPhone: selectedDemand.customerPhone,
                      originCity: selectedDemand.originCity || selectedDemand.origin,
                      destinationCity:
                        selectedDemand.destinationCity || selectedDemand.destination,
                      baggageSummary:
                        formBaggageSummary || selectedDemand.baggageSummary,
                      netPixAmountBrl: cardCalc.netAmountToSingBrl,
                      installments: formCardInstallments,
                      grossTotalWithFeeBrl: cardCalc.grossTotalWithFeeBrl,
                      installmentValueBrl: cardCalc.installmentValueBrl,
                      cardCheckoutUrl: formCardCheckoutUrl.trim(),
                      pixKey: effectivePixKey || undefined,
                      pixBeneficiary: effectivePixBeneficiary || undefined,
                      pixCopyPaste: effectivePixCopyPaste || undefined,
                      trackingUrl: selectedDemand.trackingToken
                        ? `${originBase}/acompanhar/${selectedDemand.trackingToken}`
                        : undefined,
                    });
                    return (
                      <div className="sm:col-span-2 rounded-2xl bg-indigo-50/70 border border-indigo-200 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-950">
                            <CreditCard className="w-4 h-4 text-indigo-700" />
                            <span>
                              Cartão de Crédito Parcelado (Repasse Automático de Taxa)
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={generatingCardLink}
                            onClick={handleGenerateCardLink}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-extrabold transition shadow-xs disabled:opacity-60"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>
                              {generatingCardLink
                                ? "Gerando na RecebeAqui..."
                                : defaults.recebeAquiConfigured
                                ? formCardCheckoutUrl.trim()
                                  ? `Gerar Novo Link RecebeAqui (até ${formCardInstallments}x)`
                                  : `Gerar Link na RecebeAqui (até ${formCardInstallments}x)`
                                : !formCardCheckoutUrl.trim() && defaults.mercadoPagoConfigured
                                ? "Gerar Link Cartão (Mercado Pago)"
                                : "Salvar Link & Parcelamento"}
                            </span>
                          </button>
                        </div>

                        {cardLinkStatus && (
                          <div
                            className={`rounded-xl px-3 py-2 text-[11px] font-bold border ${
                              cardLinkStatus.type === "loading"
                                ? "bg-sky-50 border-sky-200 text-sky-900"
                                : cardLinkStatus.type === "ok"
                                ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                                : "bg-red-50 border-red-300 text-red-900"
                            }`}
                          >
                            {cardLinkStatus.type === "loading"
                              ? "⏳ "
                              : cardLinkStatus.type === "ok"
                              ? "✅ "
                              : "❌ "}
                            {cardLinkStatus.text}
                          </div>
                        )}

                        {selectedDemand.cardPaidAt && (
                          <div className="rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-2 text-[11px] font-bold text-emerald-900">
                            ✅ Pagamento no Cartão confirmado automaticamente em{" "}
                            {new Date(selectedDemand.cardPaidAt).toLocaleString("pt-BR")} (
                            {selectedDemand.cardInstallments || 1}x).
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-bold text-indigo-900 mb-1">
                              Parcelamento máximo no link (RecebeAqui)
                            </label>
                            <select
                              value={formCardInstallments}
                              onChange={(e) => {
                                setFormCardInstallments(Number(e.target.value));
                                setFormCardFeePercent("0");
                              }}
                              className="w-full rounded-xl border border-indigo-300 bg-white px-2.5 py-2 text-xs font-bold text-[#172C3B]"
                            >
                              {[1, 3, 6, 10, 12, 18, 21].map((n) => (
                                <option key={n} value={n}>
                                  Até {n}x no cartão (juros da operadora no link)
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-indigo-900 mb-1">
                              Valor base enviado à RecebeAqui (Líquido Sing)
                            </label>
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 font-mono text-xs font-black text-emerald-800">
                              {formatBRL(cardCalc.netAmountToSingBrl)}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
                          <strong>Aviso ao cliente:</strong> os valores no cartão de crédito são parcelados com os juros da operadora escolhidos pelo cliente no link da RecebeAqui. Caso queira pagar <strong>sem juros</strong>, realizar via <strong>PIX</strong>.
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-indigo-900">
                            Link de Pagamento Cartão (preenchido automaticamente pela RecebeAqui ou cole link externo)
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="url"
                              value={formCardCheckoutUrl}
                              onChange={(e) => setFormCardCheckoutUrl(e.target.value)}
                              placeholder="https://recebeaqui.com/pagar/..."
                              className="flex-1 min-w-[200px] rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-mono"
                            />
                            {formCardCheckoutUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  copyText("card-link", formCardCheckoutUrl)
                                }
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-indigo-300 text-indigo-900 text-[11px] font-bold"
                              >
                                {copiedKey === "card-link" ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <ClipboardCopy className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {copiedKey === "card-link"
                                    ? "Copiado!"
                                    : "Copiar Link"}
                                </span>
                              </button>
                            )}
                            <a
                              href={cardWa.whatsappDeepLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Enviar Opção Cartão no Zap</span>
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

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
                        baggageSummary:
                          formBaggageSummary || selectedDemand.baggageSummary,
                        outboundStopsLabel:
                          formOutStopsLabel || selectedDemand.outboundStopsLabel,
                        returnStopsLabel:
                          formRetStopsLabel || selectedDemand.returnStopsLabel,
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

              {/* 4 & 5. Pós-Venda Automático (Meta WhatsApp) + Pós-Emissão (Remarcação/Reembolso) */}
              <CrmPostSaleDrawerSection
                demand={selectedDemand}
                onDemandUpdated={(updated) => {
                  setDemands((prev) =>
                    prev.map((d) => (d.id === updated.id ? { ...d, ...updated } : d))
                  );
                  if (updated?.pnr && updated.pnr !== "AGUARDANDO") {
                    setFormPnr(updated.pnr);
                  }
                }}
              />

              {/* 6. Auditoria & Linha do Tempo por Operador (RBAC) */}
              <div className="rounded-2xl bg-[#FAF8F5] border border-gray-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172C3B] flex items-center gap-1.5">
                    <History className="w-4 h-4 text-[#BD9472]" />
                    <span>
                      6. Auditoria & Histórico por Operador (
                      {selectedDemand.crmAuditLog?.length || 0})
                    </span>
                  </div>
                  {selectedDemand.assignedOperatorEmail && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#172C3B] text-[#BD9472] font-mono text-[10px] font-bold">
                      Responsável: {selectedDemand.assignedOperatorEmail}
                    </span>
                  )}
                </div>

                {!selectedDemand.crmAuditLog || selectedDemand.crmAuditLog.length === 0 ? (
                  <p className="text-[11px] text-gray-500">
                    Nenhuma alteração operacional registrada ainda. As próximas mudanças de status, PNR, valores ou pagamento ao vendedor aparecerão aqui com data, hora e operador responsável.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {[...selectedDemand.crmAuditLog].reverse().map((entry, idx) => (
                      <div
                        key={`${entry.at}-${idx}`}
                        className="rounded-xl bg-white border border-gray-200 px-3 py-2 text-[11px] flex flex-col gap-0.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-bold text-[#172C3B]">
                            {entry.actorName || entry.actorEmail}
                            <span className="font-mono text-[10px] text-gray-400 ml-1.5">
                              ({entry.actorEmail})
                            </span>
                          </span>
                          <span className="font-mono text-[10px] text-gray-500">
                            {new Date(entry.at).toLocaleString("pt-BR")}
                          </span>
                        </div>
                        <div className="text-gray-700">{entry.summary}</div>
                      </div>
                    ))}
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
