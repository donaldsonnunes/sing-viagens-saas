"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  SlidersHorizontal,
  Save,
  CheckCircle2,
  Calculator,
  ArrowRight,
  RefreshCw,
  Coins,
  TrendingUp,
  Calendar,
  BarChart3,
  XCircle,
  ShoppingBag,
  Search,
  Music,
  BellRing,
  MessageCircle,
  Plus,
  Pencil,
  Trash2,
  Wallet,
  ShieldCheck,
  KeyRound,
  Cpu,
  KanbanSquare,
  FileText,
  Sparkles,
} from "lucide-react";
import { AdminV3ModulesPanel } from "@/components/AdminV3ModulesPanel";
import { LcmMilesImporterCard } from "@/components/LcmMilesImporterCard";
import { AdminTeamAccessCard } from "@/components/AdminTeamAccessCard";
import { AdminFinanceAndSuppliersCard } from "@/components/AdminFinanceAndSuppliersCard";
import { LeadIntelligenceCharts } from "@/components/LeadIntelligenceCharts";
import { buildAssistedQuotePrefillUrl } from "@/lib/assistedQuotes";
import {
  ADMIN_MODULE_META,
  ADMIN_PROFILE_META,
  resolveEffectiveAdminAccess,
} from "@/lib/adminRbac";
import {
  AWARD_ZONE_LABELS,
  DEFAULT_FIXED_AWARD_RULES,
  type FixedAwardRule,
} from "@/lib/fixedAwardTable";

export default function AdminPricingPage() {
  const [config, setConfig] = useState({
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
  });

  const [allSearches, setAllSearches] = useState<any[]>([]);
  const [fixedAwardRules, setFixedAwardRules] = useState<FixedAwardRule[]>(
    DEFAULT_FIXED_AWARD_RULES
  );
  const [allOrders, setAllOrders] = useState<any[]>([]);
  const [showsList, setShowsList] = useState<any[]>([]);
  const [alertsList, setAlertsList] = useState<any[]>([]);
  const [runningAlertSweep, setRunningAlertSweep] = useState(false);
  const [alertSweepMsg, setAlertSweepMsg] = useState("");
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [activeSection, setActiveSection] = useState<
    | "dashboard"
    | "financeiro"
    | "precificacao"
    | "shows_cupons"
    | "equipe"
    | "integracoes"
    | "motores"
    | "alertas_leads"
  >("dashboard");
  const [apiViagensStatus, setApiViagensStatus] = useState<any>(null);
  const [loadingApiBalance, setLoadingApiBalance] = useState(false);
  const [syncOrigin, setSyncOrigin] = useState("GRU");
  const [syncDest, setSyncDest] = useState("REC");
  const [syncMonth, setSyncMonth] = useState("2026-12");
  const [syncStatusMsg, setSyncStatusMsg] = useState<string | null>(null);
  const [syncingMonth, setSyncingMonth] = useState(false);
  const [indexedMonths, setIndexedMonths] = useState<any[]>([]);

  // Novo / Editar Show no Admin
  const [editingShowId, setEditingShowId] = useState<string | null>(null);
  const [newShowTitle, setNewShowTitle] = useState("");
  const [newShowArtist, setNewShowArtist] = useState("");
  const [newShowVenue, setNewShowVenue] = useState("");
  const [newShowCity, setNewShowCity] = useState("São Paulo");
  const [newShowIata, setNewShowIata] = useState("GRU");
  const [newShowDateLabel, setNewShowDateLabel] = useState("Março/2027");
  const [newShowDepDate, setNewShowDepDate] = useState("2027-03-19");
  const [newShowRetDate, setNewShowRetDate] = useState("2027-03-22");
  const [newShowCategory, setNewShowCategory] = useState("Show em Destaque");
  const [newShowImageUrl, setNewShowImageUrl] = useState("");
  const [generatingShowImage, setGeneratingShowImage] = useState(false);
  const [showStatusMsg, setShowStatusMsg] = useState("");
  const [showErrorMsg, setShowErrorMsg] = useState("");

  const canGenerateShowAiImage = Boolean(
    newShowTitle.trim() &&
      newShowCity.trim() &&
      newShowCategory.trim() &&
      (newShowVenue.trim() || newShowArtist.trim())
  );

  const handleGenerateShowImageByAi = async () => {
    if (!canGenerateShowAiImage || generatingShowImage) return;
    setGeneratingShowImage(true);
    setShowErrorMsg("");
    setShowStatusMsg("");
    try {
      const res = await fetch("/api/admin/generate-event-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newShowTitle,
          artistOrTour: newShowArtist,
          venueName: newShowVenue,
          city: newShowCity,
          categoryBadge: newShowCategory,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.imageUrl) {
        setShowErrorMsg(data.error || "Não foi possível gerar a imagem por IA.");
        return;
      }
      setNewShowImageUrl(data.imageUrl);
      setShowStatusMsg(data.message || "Imagem gerada por IA inserida no evento!");
    } catch {
      setShowErrorMsg("Erro de rede ao solicitar imagem por IA.");
    } finally {
      setGeneratingShowImage(false);
    }
  };

  // Filtro de Período da Dashboard Admin (Padrão: últimos 30 dias até hoje)
  const [startDate, setStartDate] = useState("2026-10-15");
  const [endDate, setEndDate] = useState("2026-12-31");

  // Simulador em Tempo Real no Admin
  const [simAirline, setSimAirline] =
    useState<keyof typeof config.mileCostPerThousand>("LATAM");
  const [simMilesAmount, setSimMilesAmount] = useState(35000);
  const [simBoardingTax, setSimBoardingTax] = useState(142.5);
  const [simDirectAirlineCashPrice, setSimDirectAirlineCashPrice] = useState(1500);

  const refreshApiViagensBalance = () => {
    setLoadingApiBalance(true);
    fetch("/api/apiviagens/account")
      .then((r) => r.json())
      .then((res) => setApiViagensStatus(res))
      .catch(() => {})
      .finally(() => setLoadingApiBalance(false));
  };

  const handleWarmupMonthlyCalendar = async (useApiAnchors: boolean) => {
    setSyncingMonth(true);
    setSyncStatusMsg(null);
    try {
      const res = await fetch("/api/apiviagens/monthly-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: syncOrigin,
          destination: syncDest,
          yearMonth: syncMonth,
          useApiAnchors,
        }),
      });
      const data = await res.json();
      if (Array.isArray(data.indexedMonths)) {
        setIndexedMonths(data.indexedMonths);
      }
      if (data.daysIndexed) {
        setSyncStatusMsg(
          `Mês ${data.yearMonth} (${data.origin}→${data.destination}) indexado: ${data.daysIndexed} dias gravados no Supabase (${data.creditsConsumed} créd. gastos).`
        );
        if (useApiAnchors) refreshApiViagensBalance();
      }
    } finally {
      setSyncingMonth(false);
    }
  };

  const handleDeleteIndexedMonth = async (item: {
    origin: string;
    destination: string;
    yearMonth: string;
    cabinClass?: string;
  }) => {
    setSyncStatusMsg(null);
    const res = await fetch("/api/apiviagens/monthly-sync", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(item),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      if (Array.isArray(data.indexedMonths)) {
        setIndexedMonths(data.indexedMonths);
      } else {
        setIndexedMonths((prev) =>
          prev.filter(
            (m) =>
              !(
                m.origin === item.origin &&
                m.destination === item.destination &&
                m.yearMonth === item.yearMonth
              )
          )
        );
      }
      setSyncStatusMsg(
        `Calendário ${item.origin}→${item.destination} (${item.yearMonth}) excluído do Supabase.`
      );
    } else {
      setSyncStatusMsg(data.error || "Não foi possível excluir o mês pré-aquecido.");
    }
  };

  const loadAdminData = () => {
    setLoading(true);
    Promise.all([
      fetch("/api/admin/pricing").then((r) => r.json()),
      fetch("/api/portal").then((r) => r.json()),
      fetch("/api/apiviagens/account").then((r) => r.json()).catch(() => null),
      fetch("/api/apiviagens/monthly-sync?list=all", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([data, portalData, apiAcc, monthsData]) => {
        if (data.pricingConfig) {
          setConfig(data.pricingConfig);
        }
        if (data.pricingConfig?.fixedAwardRules?.length) {
          setFixedAwardRules(data.pricingConfig.fixedAwardRules);
        }
        if (Array.isArray(data.searchHistory)) {
          setAllSearches(data.searchHistory);
        }
        if (Array.isArray(data.orders)) {
          setAllOrders(data.orders);
        }
        if (Array.isArray(portalData?.shows)) {
          setShowsList(portalData.shows);
        }
        if (Array.isArray(portalData?.alerts)) {
          setAlertsList(portalData.alerts);
        }
        if (apiAcc) {
          setApiViagensStatus(apiAcc);
        }
        if (Array.isArray(monthsData?.indexedMonths)) {
          setIndexedMonths(monthsData.indexedMonths);
        }
      })
      .finally(() => setLoading(false));
  };

  const resetShowForm = () => {
    setEditingShowId(null);
    setNewShowTitle("");
    setNewShowArtist("");
    setNewShowVenue("");
    setNewShowCity("São Paulo");
    setNewShowIata("GRU");
    setNewShowDateLabel("Março/2027");
    setNewShowDepDate("2027-03-19");
    setNewShowRetDate("2027-03-22");
    setNewShowCategory("Show em Destaque");
    setNewShowImageUrl("");
  };

  const handleEditFeaturedShow = (sh: any) => {
    setEditingShowId(sh.id);
    setNewShowTitle(sh.title || "");
    setNewShowArtist(sh.artistOrTour || "");
    setNewShowVenue(sh.venueName || "");
    setNewShowCity(sh.city || "");
    setNewShowIata(sh.destinationIata || "GRU");
    setNewShowDateLabel(sh.eventDateLabel || "");
    setNewShowDepDate(sh.suggestedDepartureDate || "2027-03-19");
    setNewShowRetDate(sh.suggestedReturnDate || "2027-03-22");
    setNewShowCategory(sh.categoryBadge || "Show em Destaque");
    setNewShowImageUrl(sh.imageUrl || "");
    setShowErrorMsg("");
    setShowStatusMsg("");
  };

  const handleAddFeaturedShow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShowTitle.trim()) return;
    setShowErrorMsg("");
    setShowStatusMsg("");
    const res = await fetch("/api/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: editingShowId ? "UPDATE_FEATURED_SHOW" : "CREATE_FEATURED_SHOW",
        showId: editingShowId || undefined,
        title: newShowTitle,
        artistOrTour: newShowArtist || "Turnê Oficial",
        venueName: newShowVenue || "Arena Principal",
        city: newShowCity,
        destinationIata: newShowIata,
        eventDateLabel: newShowDateLabel,
        suggestedDepartureDate: newShowDepDate,
        suggestedReturnDate: newShowRetDate,
        categoryBadge: newShowCategory || "Show em Destaque",
        imageUrl: newShowImageUrl.trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      setShowErrorMsg(data.error || "Não foi possível salvar o show.");
      return;
    }
    setShowStatusMsg(
      editingShowId
        ? "Show atualizado na vitrine!"
        : "Novo show publicado na vitrine!"
    );
    resetShowForm();
    loadAdminData();
  };

  const handleDeleteFeaturedShow = async (showId: string) => {
    setShowErrorMsg("");
    setShowStatusMsg("");
    const res = await fetch("/api/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "DELETE_FEATURED_SHOW",
        showId,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      setShowErrorMsg(data.error || "Não foi possível excluir o show.");
      return;
    }
    if (editingShowId === showId) resetShowForm();
    setShowStatusMsg("Show excluído da vitrine.");
    loadAdminData();
  };

  const handleToggleShowActive = async (showId: string, active: boolean) => {
    setShowErrorMsg("");
    const res = await fetch("/api/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "TOGGLE_SHOW_ACTIVE",
        showId,
        active,
      }),
    });
    if (!res.ok) {
      setShowErrorMsg("Não foi possível alterar a visibilidade do show.");
      return;
    }
    loadAdminData();
  };

  const handleUpdateAlertStatus = async (alertId: string, status: string) => {
    await fetch("/api/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "UPDATE_ALERT_STATUS",
        alertId,
        status,
      }),
    });
    loadAdminData();
  };

  const handleRunAlertCacheSweep = async () => {
    setRunningAlertSweep(true);
    setAlertSweepMsg("");
    try {
      const res = await fetch("/api/alerts/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "CACHE_SWEEP" }),
      });
      const data = await res.json();
      if (res.ok) {
        setAlertSweepMsg(
          `Varredura concluída: ${data.updatedCount || 0} alerta(s) atualizado(s), ${
            data.triggeredAlerts?.length || 0
          } com queda de tarifa.`
        );
        loadAdminData();
      }
    } finally {
      setRunningAlertSweep(false);
    }
  };

  useEffect(() => {
    const checkAdminAuth = () => {
      try {
        const raw = localStorage.getItem("sing_user");
        if (!raw) {
          setAdminUser(null);
          setAllSearches([]);
          setAllOrders([]);
          setShowsList([]);
          setAlertsList([]);
          setLoading(false);
          return;
        }
        const parsed = JSON.parse(raw);
        const access = resolveEffectiveAdminAccess(parsed);
        if (access.isAdminStaff) {
          setAdminUser(parsed);
          loadAdminData();
        } else {
          setAdminUser(null);
          setAllSearches([]);
          setAllOrders([]);
          setShowsList([]);
          setAlertsList([]);
          setLoading(false);
        }
      } catch {
        setAdminUser(null);
        setLoading(false);
      }
    };

    checkAdminAuth();
    window.addEventListener("sing-auth-change", checkAdminAuth);
    return () => window.removeEventListener("sing-auth-change", checkAdminAuth);
  }, []);

  // Filtragem de Pesquisas e Pedidos pelo Período Informado (startDate -> endDate)
  const filteredMetrics = useMemo(() => {
    const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : 0;
    const endMs = endDate
      ? new Date(`${endDate}T23:59:59.999`).getTime()
      : Number.MAX_SAFE_INTEGER;

    const searchesInPeriod = allSearches.filter((s) => {
      const t = new Date(s.createdAt || Date.now()).getTime();
      return t >= startMs && t <= endMs;
    });

    const ordersInPeriod = allOrders.filter((o) => {
      const t = new Date(o.createdAt || Date.now()).getTime();
      return t >= startMs && t <= endMs;
    });

    const confirmedOrders = ordersInPeriod.filter((o) => o.status !== "CANCELADO");
    const cancelledOrders = ordersInPeriod.filter((o) => o.status === "CANCELADO");

    const totalRevenueSing = confirmedOrders.reduce(
      (acc, o) => acc + Number(o.singTotalPrice || 0),
      0
    );
    const totalMilesCost = confirmedOrders.reduce((acc, o) => {
      const singTotal = Number(o.singTotalPrice || 0);
      const profit = Number(o.singProfitAmount ?? o.savingsAmount ?? 0);
      const cost = Number(o.milesCostTotal ?? Math.max(0, singTotal - profit));
      return acc + cost;
    }, 0);

    const totalProfitBRL = Math.max(0, totalRevenueSing - totalMilesCost);
    const profitMarginOnRevenuePercent =
      totalRevenueSing > 0
        ? Math.round((totalProfitBRL / totalRevenueSing) * 1000) / 10
        : 0;
    const roiOnMilesCostPercent =
      totalMilesCost > 0
        ? Math.round((totalProfitBRL / totalMilesCost) * 1000) / 10
        : 0;

    const cancelledVolumeBRL = cancelledOrders.reduce(
      (acc, o) => acc + Number(o.singTotalPrice || 0),
      0
    );
    const cancellationRatePercent =
      ordersInPeriod.length > 0
        ? Math.round((cancelledOrders.length / ordersInPeriod.length) * 1000) / 10
        : 0;

    const conversionRatePercent =
      searchesInPeriod.length > 0
        ? Math.round((confirmedOrders.length / searchesInPeriod.length) * 1000) / 10
        : 0;

    return {
      searchesCount: searchesInPeriod.length,
      totalOrdersInPeriod: ordersInPeriod.length,
      confirmedCount: confirmedOrders.length,
      cancelledCount: cancelledOrders.length,
      totalRevenueSing,
      totalMilesCost,
      totalProfitBRL,
      profitMarginOnRevenuePercent,
      roiOnMilesCostPercent,
      cancelledVolumeBRL,
      cancellationRatePercent,
      conversionRatePercent,
      ordersList: ordersInPeriod,
    };
  }, [allSearches, allOrders, startDate, endDate]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedSuccess(false);
    const res = await fetch("/api/admin/pricing", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...config, fixedAwardRules }),
    });
    const data = await res.json();
    if (data.success) {
      setConfig(data.pricingConfig);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 4000);
    }
  };

  const handleToggleOrderStatus = async (
    orderId: string,
    newStatus: "CONFIRMADO" | "CANCELADO"
  ) => {
    const res = await fetch("/api/admin/pricing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, status: newStatus }),
    });
    const data = await res.json();
    if (Array.isArray(data.orders)) {
      setAllOrders(data.orders);
    }
  };

  const applyQuickPeriod = (days: number | "ALL") => {
    if (days === "ALL") {
      setStartDate("2025-01-01");
      setEndDate("2027-12-31");
      return;
    }
    const now = new Date();
    const past = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    setStartDate(past.toISOString().slice(0, 10));
    setEndDate(now.toISOString().slice(0, 10));
  };

  // Cálculo do Simulador (Milheiro + Taxas vs. Valor Cia Aérea)
  const selectedMileRate = config.mileCostPerThousand[simAirline] || 24.5;
  const simMilesPureCost =
    Math.round((simMilesAmount / 1000) * selectedMileRate * 100) / 100;
  const simTotalCostInMilesWithTaxes =
    Math.round((simMilesPureCost + simBoardingTax) * 100) / 100;
  const simGrossDifference = Math.max(
    0,
    simDirectAirlineCashPrice - simTotalCostInMilesWithTaxes
  );
  const simSingProfit =
    Math.round(
      simGrossDifference * (config.profitShareOnSavingsPercent / 100) * 100
    ) / 100;
  const simSingFinalPrice =
    Math.round((simTotalCostInMilesWithTaxes + simSingProfit) * 100) / 100;
  const simCustomerSavings =
    Math.round((simDirectAirlineCashPrice - simSingFinalPrice) * 100) / 100;

  const formatBRL = (val: number) =>
    val.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const adminAccess = resolveEffectiveAdminAccess(adminUser);
  const canCrm = adminAccess.adminModules.includes("crm");
  const canManage = adminAccess.adminModules.includes("gerenciamento");
  const canOperate = adminAccess.adminModules.includes("operacao");
  const profileLabel =
    ADMIN_PROFILE_META[adminAccess.adminProfile]?.label || "Administrador";

  // Lê aba inicial (?tab=...) e ajusta automaticamente se perfil for só Operação
  useEffect(() => {
    if (!adminUser) return;
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      const validTabs = [
        "dashboard",
        "financeiro",
        "precificacao",
        "shows_cupons",
        "equipe",
        "integracoes",
        "motores",
        "alertas_leads",
      ];
      if (tab && validTabs.includes(tab)) {
        setActiveSection(tab as any);
        return;
      }
    }
    if (!canManage && canOperate) {
      setActiveSection("motores");
    }
  }, [adminUser, canManage, canOperate]);

  const handleSelectSection = (
    key:
      | "dashboard"
      | "financeiro"
      | "precificacao"
      | "shows_cupons"
      | "equipe"
      | "integracoes"
      | "motores"
      | "alertas_leads"
  ) => {
    setActiveSection(key);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", key);
      window.history.replaceState({}, "", url.toString());
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const sidebarItems: Array<{
    key:
      | "dashboard"
      | "financeiro"
      | "precificacao"
      | "shows_cupons"
      | "equipe"
      | "integracoes"
      | "motores"
      | "alertas_leads";
    group: "GERENCIAMENTO" | "OPERACAO";
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    ...(canManage
      ? [
          {
            key: "dashboard" as const,
            group: "GERENCIAMENTO" as const,
            label: "Dashboard & Pedidos",
            subtitle: "KPIs, vendas e margem",
            icon: BarChart3,
          },
          {
            key: "financeiro" as const,
            group: "GERENCIAMENTO" as const,
            label: "Financeiro & Fornecedores",
            subtitle: "Contas a pagar/receber",
            icon: Wallet,
          },
          {
            key: "precificacao" as const,
            group: "GERENCIAMENTO" as const,
            label: "Precificação & LCM",
            subtitle: "Milheiros, simulador e Bot",
            icon: SlidersHorizontal,
          },
          {
            key: "shows_cupons" as const,
            group: "GERENCIAMENTO" as const,
            label: "Shows & Cupons",
            subtitle: "Vitrine Home e descontos",
            icon: Music,
          },
          {
            key: "equipe" as const,
            group: "GERENCIAMENTO" as const,
            label: "Equipe & Perfis RBAC",
            subtitle: "Usuários e permissões",
            icon: ShieldCheck,
          },
          {
            key: "integracoes" as const,
            group: "GERENCIAMENTO" as const,
            label: "APIs & Auditoria",
            subtitle: "Chaves v1, Swagger e logs",
            icon: KeyRound,
          },
        ]
      : []),
    ...(canOperate
      ? [
          {
            key: "motores" as const,
            group: "OPERACAO" as const,
            label: "Motores de Voos",
            subtitle: "APIVIAGENS, EconoMilha e rotas",
            icon: Cpu,
          },
          {
            key: "alertas_leads" as const,
            group: "OPERACAO" as const,
            label: "Alertas & Grupos",
            subtitle: "Leads, MCP e excursões",
            icon: BellRing,
          },
        ]
      : []),
  ];

  const effectiveSection = sidebarItems.some((i) => i.key === activeSection)
    ? activeSection
    : sidebarItems[0]?.key || "dashboard";

  if (!adminUser) {
    return (
      <div className="bg-[#FAF8F5] min-h-screen py-20 px-4 flex items-center justify-center">
        <div className="max-w-md w-full rounded-2xl bg-white border border-gray-200 p-8 text-center space-y-4 shadow-md">
          <div className="w-12 h-12 rounded-2xl bg-[#172C3B] text-[#BD9472] flex items-center justify-center mx-auto font-bold">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-extrabold text-[#172C3B]">
            Acesso Exclusivo para Administrador Logado
          </h1>
          <p className="text-xs text-gray-600 leading-relaxed">
            As informações de Dashboard Gerencial, Histórico de Pesquisas, Pedidos e Precificação são restritas e só podem ser visualizadas após fazer login como Administrador.
          </p>
          <Link
            href="/conta"
            className="inline-flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#172C3B] text-[#E8E2D9] font-bold text-xs hover:bg-[#BD9472] hover:text-[#0E1B24] transition"
          >
            <span>Fazer Login em Minha Conta</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  // Perfil exclusivo de CRM (ex.: ATENDENTE_CRM) é direcionado ao seu módulo dedicado /admin/crm
  if (canCrm && !canManage && !canOperate) {
    return (
      <div className="bg-[#FAF8F5] min-h-screen py-20 px-4 flex items-center justify-center">
        <div className="max-w-md w-full rounded-2xl bg-white border border-emerald-200 p-8 text-center space-y-4 shadow-md">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
            Perfil: {profileLabel}
          </div>
          <h1 className="text-xl font-extrabold text-[#172C3B]">
            Seu acesso está habilitado para o módulo CRM
          </h1>
          <p className="text-xs text-gray-600 leading-relaxed">
            Logado como <strong>{adminUser.email}</strong>. Utilize o painel do CRM de Demandas de Viagens para acompanhar solicitações, enviar dados ao vendedor de milhas e concluir emissões.
          </p>
          <Link
            href="/admin/crm"
            className="inline-flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-emerald-600 text-white font-extrabold text-xs hover:bg-emerald-700 transition shadow"
          >
            <span>Abrir CRM de Demandas de Viagens</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/admin/cotacoes"
            className="inline-flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#172C3B] text-[#BD9472] font-extrabold text-xs hover:bg-[#0E1B24] transition shadow"
          >
            <span>Abrir Cotação via Atendente</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#FAFAFA] min-h-screen pb-20 text-[#09090B]">
      {/* Header Dark Mode Sofisticado */}
      <section className="bg-[#09090B] text-white pt-24 pb-8 -mt-20 border-b border-white/10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-bold uppercase tracking-widest text-[#BD9472]">
              <SlidersHorizontal className="w-4 h-4" />
              <span>
                {profileLabel}: {String(adminUser.email || "").toUpperCase()}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              {canManage
                ? "Painel Administrativo — Gestão, Financeiro & Operação"
                : "Painel de Operação de Voos, APIs e Alertas"}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-zinc-400">Módulos ativos:</span>
              {adminAccess.adminModules.map((mod) => (
                <span
                  key={mod}
                  className="px-2.5 py-0.5 rounded-full bg-white/10 border border-[#BD9472]/40 font-mono text-[10px] font-bold text-[#BD9472]"
                >
                  {ADMIN_MODULE_META[mod]?.shortLabel || mod}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/admin/logistica"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-500 text-white font-display font-extrabold text-xs hover:bg-indigo-400 transition shadow"
            >
              <span>Inteligência Logística</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/admin/cotacoes"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 text-[#09090B] font-display font-extrabold text-xs hover:bg-sky-400 transition shadow"
            >
              <span>Cotação via Atendente</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            {canCrm && (
              <Link
                href="/admin/crm"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-[#09090B] font-display font-extrabold text-xs hover:bg-emerald-400 transition shadow"
              >
                <span>CRM de Demandas</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        </div>
      </section>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Menu Horizontal Compacto (Mobile / Tablet) */}
        <div className="lg:hidden mb-5 flex items-center gap-2 overflow-x-auto pb-2">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = effectiveSection === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectSection(item.key)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                  active
                    ? "bg-[#0E1B24] text-[#BD9472] border-[#BD9472]"
                    : "bg-white text-zinc-700 border-zinc-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* SUBMENU LATERAL ESQUERDO (Desktop Sticky) */}
          <aside className="hidden lg:block lg:col-span-3 xl:col-span-3 lg:sticky lg:top-24">
            <div className="rounded-2xl bg-white border border-zinc-200/90 shadow-sm overflow-hidden">
              <div className="bg-[#0E1B24] px-4 py-3 border-b border-[#BD9472]/30">
                <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#BD9472]">
                  Navegação do Painel
                </div>
                <div className="text-xs font-extrabold text-white mt-0.5">
                  Selecione um submódulo
                </div>
              </div>

              <div className="p-2.5 space-y-4">
                {canManage && (
                  <div className="space-y-1">
                    <div className="px-2.5 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                      Gerenciamento
                    </div>
                    {sidebarItems
                      .filter((i) => i.group === "GERENCIAMENTO")
                      .map((item) => {
                        const Icon = item.icon;
                        const active = effectiveSection === item.key;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => handleSelectSection(item.key)}
                            className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition ${
                              active
                                ? "bg-[#0E1B24] text-white shadow-sm ring-1 ring-[#BD9472]/40"
                                : "text-zinc-700 hover:bg-[#FAF8F5] hover:text-[#0E1B24]"
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active ? "text-[#BD9472]" : "text-zinc-400"
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold truncate">
                                {item.label}
                              </div>
                              <div
                                className={`text-[10px] truncate ${
                                  active ? "text-zinc-300" : "text-zinc-400"
                                }`}
                              >
                                {item.subtitle}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                )}

                {canOperate && (
                  <div className="space-y-1 pt-2 border-t border-zinc-100">
                    <div className="px-2.5 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                      Operação & Motores
                    </div>
                    {sidebarItems
                      .filter((i) => i.group === "OPERACAO")
                      .map((item) => {
                        const Icon = item.icon;
                        const active = effectiveSection === item.key;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => handleSelectSection(item.key)}
                            className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition ${
                              active
                                ? "bg-[#0E1B24] text-white shadow-sm ring-1 ring-[#BD9472]/40"
                                : "text-zinc-700 hover:bg-[#FAF8F5] hover:text-[#0E1B24]"
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active ? "text-[#BD9472]" : "text-zinc-400"
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold truncate">
                                {item.label}
                              </div>
                              <div
                                className={`text-[10px] truncate ${
                                  active ? "text-zinc-300" : "text-zinc-400"
                                }`}
                              >
                                {item.subtitle}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                )}

                <div className="space-y-1 pt-2 border-t border-zinc-100">
                  <div className="px-2.5 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                    Atendimento & Balcão
                  </div>
                  {canCrm && (
                    <Link
                      href="/admin/crm"
                      className="w-full px-3 py-2 rounded-xl flex items-center justify-between text-xs font-bold text-emerald-800 bg-emerald-50/70 hover:bg-emerald-100/80 transition"
                    >
                      <span className="inline-flex items-center gap-2">
                        <KanbanSquare className="w-4 h-4 text-emerald-600" />
                        <span>CRM de Demandas</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                  <Link
                    href="/admin/cotacoes"
                    className="w-full px-3 py-2 rounded-xl flex items-center justify-between text-xs font-bold text-sky-900 bg-sky-50/70 hover:bg-sky-100/80 transition"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileText className="w-4 h-4 text-sky-600" />
                      <span>Cotação via Atendente</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </aside>

          {/* CONTEÚDO PRINCIPAL DO SUBMÓDULO SELECIONADO */}
          <main className="lg:col-span-9 xl:col-span-9 min-w-0 space-y-6">
        {/* =====================================================================
            DASHBOARD DO ADMINISTRADOR POR PERÍODO INFORMADO (Módulo Gerenciamento)
           ===================================================================== */}
        {canManage && effectiveSection === "dashboard" && (
        <div className="rounded-2xl bg-white border border-zinc-200/90 shadow-md p-6 sm:p-7 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-zinc-100 pb-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#BD9472]">
                <BarChart3 className="w-4 h-4" />
                <span>Indicadores de Performance & Resultado por Período</span>
              </div>
              <h2 className="font-display text-xl font-extrabold text-[#09090B]">
                Dashboard Administrativo — Pesquisas, Vendas, Lucro e Cancelamentos
              </h2>
            </div>

            {/* Filtro de Data Inicial e Data Final + Atalhos */}
            <div className="flex flex-wrap items-center gap-2.5 bg-[#FAFAFA] p-2.5 rounded-2xl border border-zinc-200">
              <div className="flex items-center gap-1.5 px-2">
                <Calendar className="w-4 h-4 text-[#BD9472]" />
                <span className="text-xs font-bold text-[#172C3B]">Período:</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  aria-label="Data Inicial"
                  className="rounded-xl bg-white border border-zinc-300 px-2.5 py-1.5 font-mono text-xs font-bold text-[#09090B]"
                />
                <span className="text-xs text-zinc-400">até</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  aria-label="Data Final"
                  className="rounded-xl bg-white border border-zinc-300 px-2.5 py-1.5 font-mono text-xs font-bold text-[#09090B]"
                />
              </div>
              <div className="flex items-center gap-1 pl-1 border-l border-zinc-200">
                <button
                  type="button"
                  onClick={() => applyQuickPeriod(7)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-zinc-200/70 hover:bg-[#172C3B] hover:text-white transition"
                >
                  7 dias
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPeriod(30)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-zinc-200/70 hover:bg-[#172C3B] hover:text-white transition"
                >
                  30 dias
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPeriod("ALL")}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#172C3B] text-[#BD9472] hover:opacity-90 transition"
                >
                  Todo o Período
                </button>
              </div>
            </div>
          </div>

          {/* 4 Cards Principais do Período */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Pesquisas no Período */}
            <div className="rounded-2xl bg-[#FAFAFA] border border-zinc-200/90 p-5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-zinc-500">
                <span>1. Pesquisas no Período</span>
                <Search className="w-4 h-4 text-[#172C3B]" />
              </div>
              <div className="font-mono text-3xl font-extrabold text-[#09090B]">
                {filteredMetrics.searchesCount}
              </div>
              <div className="text-[11px] text-zinc-500">
                Taxa de conversão em compra:{" "}
                <strong className="text-[#172C3B]">
                  {filteredMetrics.conversionRatePercent}%
                </strong>
              </div>
            </div>

            {/* 2. Passagens Compradas (Confirmadas) */}
            <div className="rounded-2xl bg-[#FAFAFA] border border-zinc-200/90 p-5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-zinc-500">
                <span>2. Passagens Compradas</span>
                <ShoppingBag className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-extrabold text-[#09090B]">
                  {filteredMetrics.confirmedCount}
                </span>
                <span className="text-xs font-semibold text-emerald-700">
                  ativas
                </span>
              </div>
              <div className="text-[11px] text-zinc-500">
                Faturamento Sing:{" "}
                <strong className="font-mono text-[#09090B]">
                  {formatBRL(filteredMetrics.totalRevenueSing)}
                </strong>
              </div>
            </div>

            {/* 3. Margem de Lucro Realizada no Período */}
            <div className="rounded-2xl bg-[#172C3B] text-white border border-[#BD9472]/50 p-5 space-y-2 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold text-[#BD9472]">
                <span>3. Lucro & Margem Real</span>
                <TrendingUp className="w-4 h-4 text-[#BD9472]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold text-white">
                  {formatBRL(filteredMetrics.totalProfitBRL)}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono text-xs font-bold">
                  {filteredMetrics.profitMarginOnRevenuePercent}%
                </span>
              </div>
              <div className="text-[11px] text-[#E8E2D9]/80">
                Custo Milhas: {formatBRL(filteredMetrics.totalMilesCost)} (ROI:{" "}
                +{filteredMetrics.roiOnMilesCostPercent}%)
              </div>
            </div>

            {/* 4. Cancelamentos no Período */}
            <div className="rounded-2xl bg-red-50/60 border border-red-200 p-5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-red-800">
                <span>4. Cancelamentos</span>
                <XCircle className="w-4 h-4 text-red-600" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-extrabold text-red-700">
                  {filteredMetrics.cancelledCount}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-mono text-xs font-bold">
                  {filteredMetrics.cancellationRatePercent}% dos pedidos
                </span>
              </div>
              <div className="text-[11px] text-red-700/80">
                Volume cancelado:{" "}
                <strong className="font-mono">
                  {formatBRL(filteredMetrics.cancelledVolumeBRL)}
                </strong>
              </div>
            </div>
          </div>

          {/* Lista Auditável de Pedidos do Período (Com botão para testar Cancelamento / Reativação) */}
          <div className="pt-2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Passagens do Período Selecionado ({filteredMetrics.ordersList.length}{" "}
                registros)
              </div>
              <span className="text-[11px] text-zinc-400">
                Você pode simular um cancelamento ou reativação abaixo para testar o impacto imediato na margem
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-zinc-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-100 text-zinc-600 border-b border-zinc-200 font-semibold">
                    <th className="py-2.5 px-3">PNR / Data</th>
                    <th className="py-2.5 px-3">Cliente</th>
                    <th className="py-2.5 px-3">Rota / Cia</th>
                    <th className="py-2.5 px-3">Custo Milhas</th>
                    <th className="py-2.5 px-3">Venda Sing</th>
                    <th className="py-2.5 px-3">Lucro Sing</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 bg-white">
                  {filteredMetrics.ordersList.map((ord) => {
                    const isCancelled = ord.status === "CANCELADO";
                    const singTotal = Number(ord.singTotalPrice || 0);
                    const profit = Number(
                      ord.singProfitAmount ?? ord.savingsAmount ?? 0
                    );
                    const milesCost = Number(
                      ord.milesCostTotal ?? Math.max(0, singTotal - profit)
                    );
                    const marginPct =
                      singTotal > 0 ? Math.round((profit / singTotal) * 100) : 0;

                    return (
                      <tr
                        key={ord.id}
                        className={isCancelled ? "bg-red-50/30 text-zinc-400" : ""}
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-[#172C3B]">
                          <div>{ord.pnr}</div>
                          <div className="text-[10px] font-normal text-zinc-400">
                            {new Date(ord.createdAt).toLocaleDateString("pt-BR")}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-[#09090B]">
                            {ord.customerName}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {ord.userEmail}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-bold">
                            {ord.origin} → {ord.destination}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {ord.airline} ({ord.flightCode})
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono">
                          {formatBRL(milesCost)}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#09090B]">
                          {formatBRL(singTotal)}
                        </td>
                        <td className="py-2.5 px-3 font-mono">
                          <span
                            className={`font-bold ${
                              isCancelled ? "line-through text-zinc-400" : "text-emerald-700"
                            }`}
                          >
                            +{formatBRL(profit)} ({marginPct}%)
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isCancelled
                                ? "bg-red-100 text-red-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {ord.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {isCancelled ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleOrderStatus(ord.id, "CONFIRMADO")
                              }
                              className="px-2.5 py-1 rounded-lg bg-[#172C3B] text-white font-semibold text-[11px] hover:opacity-90"
                            >
                              Reativar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleOrderStatus(ord.id, "CANCELADO")
                              }
                              className="px-2.5 py-1 rounded-lg bg-red-100 text-red-800 font-semibold text-[11px] hover:bg-red-200"
                            >
                              Cancelar
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Gauges, Funil e Gráficos de Inteligência de Leads First-Party (v4.7) */}
          <div className="pt-2">
            <LeadIntelligenceCharts
              showCrmShortcut
              title="Gauges & Gráficos de Leads, GeoIP, UTMs e Conversão"
            />
          </div>
        </div>
        )}

        {/* =====================================================================
            GATEWAY APIVIAGENS — SALDO EM TEMPO REAL & ECONOMIA DO CACHE (Módulo Operação)
           ===================================================================== */}
        {canOperate && effectiveSection === "motores" && (
        <div className="rounded-2xl bg-[#09090B] text-white border border-white/10 shadow-md p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#BD9472]">
                <Coins className="w-4 h-4" />
                <span>Gateway APIVIAGENS — Monitoramento de Saldo & Economia (0 Créditos)</span>
              </div>
              <p className="text-xs text-zinc-400">
                Conta:{" "}
                <strong className="text-white">
                  {apiViagensStatus?.accountBalance?.account || "Carregando..."}
                </strong>{" "}
                • Status:{" "}
                <span className="text-emerald-400 font-semibold">
                  {apiViagensStatus?.liveApiConfigured ? "Chaves Ativas (.env.local)" : "Sandbox Local"}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={refreshApiViagensBalance}
              disabled={loadingApiBalance}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingApiBalance ? "animate-spin" : ""}`} />
              <span>Atualizar Saldo (Grátis)</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-white/5 border border-white/10 p-4">
              <div className="text-[11px] text-zinc-400 uppercase font-semibold">
                Saldo Atual APIVIAGENS
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#BD9472] mt-1">
                {apiViagensStatus?.accountBalance?.balance_credits ?? "—"} créd.
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                {apiViagensStatus?.accountBalance?.balance_credits != null
                  ? `Equivalente a R$ ${(
                      apiViagensStatus.accountBalance.balance_credits * 0.01
                    )
                      .toFixed(2)
                      .replace(".", ",")}`
                  : "Aguardando consulta"}
              </div>
            </div>

            <div className="rounded-xl bg-white/5 border border-white/10 p-4">
              <div className="text-[11px] text-zinc-400 uppercase font-semibold">
                Custo / Concorrência
              </div>
              <div className="font-mono text-2xl font-extrabold text-white mt-1">
                {apiViagensStatus?.accountBalance?.credits_per_search ?? 25} créd.
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                R$ 0,25/resultado • Máx {apiViagensStatus?.accountBalance?.max_concurrent ?? 5} simultâneos
              </div>
            </div>

            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4">
              <div className="text-[11px] text-emerald-300 uppercase font-semibold">
                Poupado pelo Gateway
              </div>
              <div className="font-mono text-2xl font-extrabold text-emerald-400 mt-1">
                {apiViagensStatus?.optimizationMetrics?.totalCreditsSaved ?? 0} créd.
              </div>
              <div className="text-[11px] text-emerald-300/80 mt-0.5 font-mono">
                R${" "}
                {(
                  (apiViagensStatus?.optimizationMetrics?.totalCreditsSaved ?? 0) * 0.01
                )
                  .toFixed(2)
                  .replace(".", ",")}{" "}
                economizados
              </div>
            </div>

            <div className="rounded-xl bg-white/5 border border-white/10 p-4">
              <div className="text-[11px] text-zinc-400 uppercase font-semibold">
                Rotas no Cache / Hits
              </div>
              <div className="font-mono text-2xl font-extrabold text-white mt-1">
                {apiViagensStatus?.optimizationMetrics?.activeCachedRoutesCount ?? 0} /{" "}
                {apiViagensStatus?.optimizationMetrics?.totalCacheHits ?? 0}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                Eficiência:{" "}
                {apiViagensStatus?.optimizationMetrics?.savingsRatioPercent ?? 0}%
              </div>
            </div>
          </div>

          {/* Alimentador / Pré-aquecimento de Calendário Mensal (30 dias) */}
          <div className="pt-3 border-t border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-zinc-300">
                Pré-Aquecer Mês no Supabase:
              </span>
              <input
                type="text"
                maxLength={3}
                value={syncOrigin}
                onChange={(e) => setSyncOrigin(e.target.value.toUpperCase())}
                className="w-16 rounded-lg bg-white/10 border border-white/20 px-2.5 py-1.5 font-mono text-xs font-bold text-white uppercase text-center"
                aria-label="Origem IATA"
              />
              <span className="text-zinc-500">→</span>
              <input
                type="text"
                maxLength={3}
                value={syncDest}
                onChange={(e) => setSyncDest(e.target.value.toUpperCase())}
                className="w-16 rounded-lg bg-white/10 border border-white/20 px-2.5 py-1.5 font-mono text-xs font-bold text-white uppercase text-center"
                aria-label="Destino IATA"
              />
              <input
                type="month"
                value={syncMonth}
                onChange={(e) => setSyncMonth(e.target.value)}
                className="rounded-lg bg-white/10 border border-white/20 px-2.5 py-1.5 font-mono text-xs text-white"
                aria-label="Mês de referência"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncingMonth}
                onClick={() => handleWarmupMonthlyCalendar(false)}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition"
              >
                {syncingMonth ? "Indexando..." : "Indexar Mês (0 Créd.)"}
              </button>
              <button
                type="button"
                disabled={syncingMonth}
                onClick={() => handleWarmupMonthlyCalendar(true)}
                className="px-3.5 py-2 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-xs font-bold text-[#09090B] transition"
              >
                Amostrar 6 Âncoras Reais (25 Créd.)
              </button>
            </div>
          </div>
          {syncStatusMsg && (
            <div className="text-xs text-emerald-400 font-medium bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3.5 py-2">
              {syncStatusMsg}
            </div>
          )}

          {indexedMonths.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="text-[11px] font-semibold text-zinc-400">
                Meses pré-aquecidos no Supabase ({indexedMonths.length}):
              </div>
              <div className="flex flex-wrap gap-2">
                {indexedMonths.map((m) => (
                  <div
                    key={`${m.origin}-${m.destination}-${m.yearMonth}-${m.cabinClass}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-mono text-[#E8E2D9]"
                  >
                    <span className="font-bold text-[#BD9472]">
                      {m.origin}→{m.destination}
                    </span>
                    <span>{m.yearMonth}</span>
                    <span className="text-zinc-400">
                      ({m.daysCount}d • min R$ {Number(m.lowestSingBrl || 0).toLocaleString("pt-BR")})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteIndexedMonth(m)}
                      title="Excluir mês pré-aquecido"
                      className="p-1 rounded-md bg-red-500/20 hover:bg-red-500/40 text-red-300 transition"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        )}

        {/* =====================================================================
            PARAMETRIZAÇÃO DE MILHEIRO E SIMULADOR (Módulo Gerenciamento)
           ===================================================================== */}
        {canManage && effectiveSection === "precificacao" && (
        <>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Coluna Esquerda (7 cols): Formulário de Parametrização */}
          <form
            onSubmit={handleSave}
            className="lg:col-span-7 rounded-2xl bg-white border border-zinc-200/80 p-7 shadow-sm space-y-6"
          >
            <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
              <div className="flex items-center gap-2">
                <Coins className="w-5 h-5 text-[#BD9472]" />
                <h2 className="font-display text-lg font-extrabold text-[#09090B]">
                  1. Valor de Compra por Milheiro em Cada Companhia (R$)
                </h2>
              </div>
              {loading && (
                <span className="text-xs text-zinc-400 flex items-center gap-1">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Carregando...
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {(
                Object.keys(config.mileCostPerThousand) as Array<
                  keyof typeof config.mileCostPerThousand
                >
              ).map((cia) => (
                <div
                  key={cia}
                  className="p-3.5 rounded-2xl bg-[#FAFAFA] border border-zinc-200/90 hover:border-[#BD9472] transition"
                >
                  <label className="block font-mono text-xs font-bold text-[#172C3B] mb-1">
                    Milheiro{" "}
                    {cia === "AZUL_PELO_MUNDO"
                      ? "Azul Pelo Mundo"
                      : cia === "OUTRAS"
                      ? "Outras Cias Intl"
                      : cia}{" "}
                    (R$)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={config.mileCostPerThousand[cia]}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        mileCostPerThousand: {
                          ...config.mileCostPerThousand,
                          [cia]: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full rounded-xl bg-white border border-zinc-300 px-3 py-2 font-mono text-sm font-bold text-[#09090B]"
                  />
                  <span className="text-[10px] text-zinc-400 mt-1 block">
                    Custo p/ 1.000 milhas
                  </span>
                </div>
              ))}
            </div>

            {/* Seção 2: Margem de Lucro sobre a Diferença */}
            <div className="pt-4 border-t border-zinc-100 space-y-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-[#BD9472]" />
                <h2 className="font-display text-lg font-extrabold text-[#09090B]">
                  2. Margem de Lucro (%) entre Custo em Milhas e Valor da Cia
                </h2>
              </div>

              <div className="p-4 rounded-2xl bg-[#E8E2D9]/45 border border-[#BD9472]/40 text-xs text-[#172C3B] leading-relaxed">
                <strong>Como o sistema calcula:</strong> Se a passagem fica{" "}
                <strong>R$ 1.000,00</strong> no custo em milhas (já com taxas) e está custando{" "}
                <strong>R$ 1.500,00</strong> na companhia aérea, a diferença é de{" "}
                <strong>R$ 500,00</strong>. Com <strong>50%</strong> parametrizado abaixo, o lucro da Sing será{" "}
                <strong>R$ 250,00</strong> e o preço final exibido ao cliente será{" "}
                <strong>R$ 1.250,00</strong>.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#09090B] mb-1">
                    Margem de Lucro sobre a Diferença (%)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    value={config.profitShareOnSavingsPercent}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        profitShareOnSavingsPercent: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 font-mono text-sm font-bold text-[#09090B]"
                  />
                  <span className="text-[11px] text-zinc-500">
                    Ex: 50% divide a economia ao meio com o cliente
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#09090B] mb-1">
                    Desconto Criança (2 a 11 anos) (%)
                  </label>
                  <input
                    type="number"
                    step="1"
                    value={config.childDiscountPercent}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        childDiscountPercent: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 font-mono text-sm font-bold text-[#09090B]"
                  />
                  <span className="text-[11px] text-zinc-500">
                    Aplicado para viajantes crianças
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#09090B] mb-1">
                    Desconto Bebê (0 a 1 ano) (%)
                  </label>
                  <input
                    type="number"
                    step="1"
                    value={config.infantDiscountPercent}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        infantDiscountPercent: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 font-mono text-sm font-bold text-[#09090B]"
                  />
                  <span className="text-[11px] text-zinc-500">
                    Aplicado para bebês de colo
                  </span>
                </div>
              </div>
            </div>

            {/* Seção 3: Tabelas Fixas de Parceiras (Acordos & Sweet Spots) */}
            <div className="pt-5 border-t border-zinc-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-[#09090B]">
                    3. Tabelas Fixas de Parceiras (Acordos &amp; Sweet Spots)
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Referências automáticas exibidas ao atendente em /admin/cotacoes quando uma emissão parceira (ex.: AAdvantage GOL 7.500 mi, Iberia Avios, TAP Star Alliance, LATAM Parceiras) pode sair mais barata que a tarifa dinâmica.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFixedAwardRules(DEFAULT_FIXED_AWARD_RULES)}
                  className="text-[11px] font-bold text-[#172C3B] hover:underline"
                >
                  Restaurar padrão 2026
                </button>
              </div>

              <div className="overflow-x-auto max-h-80 overflow-y-auto rounded-2xl border border-zinc-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase text-zinc-500 font-mono">
                      <th className="py-2.5 px-3">Ativo</th>
                      <th className="py-2.5 px-3">Programa / Parceiras</th>
                      <th className="py-2.5 px-3">Zona &amp; Cabine</th>
                      <th className="py-2.5 px-3">Milhas / Trecho</th>
                      <th className="py-2.5 px-3 text-right">Custo Est. (c/ milheiro atual)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {fixedAwardRules.map((rule, idx) => {
                      const rate =
                        Number((config.mileCostPerThousand as any)[rule.programKey]) ||
                        Number((config.mileCostPerThousand as any).OUTRAS) ||
                        80;
                      const estBrl = Math.round(
                        (rule.milesPerLegPerPax / 1000) * rate + rule.estimatedTaxPerLegBrl
                      );
                      return (
                        <tr
                          key={rule.id}
                          className={rule.active ? "bg-white" : "bg-zinc-50/70 opacity-60"}
                        >
                          <td className="py-2 px-3">
                            <input
                              type="checkbox"
                              checked={rule.active}
                              onChange={(e) =>
                                setFixedAwardRules((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, active: e.target.checked } : item
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-bold text-[#172C3B]">{rule.programName}</div>
                            <div className="text-[10px] text-zinc-500">
                              {rule.operatingPartners}
                              {rule.seasonLabel ? ` • ${rule.seasonLabel}` : ""}
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-semibold text-zinc-800">
                              {AWARD_ZONE_LABELS[rule.zone]}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-500">
                              {rule.cabinClass}
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              step="500"
                              min={1000}
                              value={rule.milesPerLegPerPax}
                              onChange={(e) =>
                                setFixedAwardRules((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          milesPerLegPerPax: Math.max(
                                            0,
                                            Math.round(Number(e.target.value) || 0)
                                          ),
                                        }
                                      : item
                                  )
                                )
                              }
                              className="w-24 rounded-lg border border-zinc-300 px-2 py-1 font-mono text-xs font-bold text-[#09090B]"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                            ~R$ {estBrl.toLocaleString("pt-BR")}
                            <span className="block text-[9px] text-zinc-400 font-normal">
                              (R$ {rate.toFixed(2)}/mil + taxa)
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {savedSuccess && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>
                  Valores de milheiro e margem de lucro salvos no Supabase! O motor de pesquisa já está aplicando esta parametrização.
                </span>
              </div>
            )}

            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 py-4 rounded-xl bg-[#09090B] text-white font-display font-bold text-sm hover:bg-[#BD9472] hover:text-[#09090B] transition shadow"
            >
              <Save className="w-4 h-4" />
              <span>Salvar Valores de Milheiro e Margem de Lucro</span>
            </button>
          </form>

          {/* Coluna Direita (5 cols): Simulador Interativo do Exemplo Oficial */}
          <div className="lg:col-span-5 rounded-2xl bg-[#09090B] text-white p-7 border border-white/10 space-y-5 h-fit">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-widest text-[#BD9472]">
                <Calculator className="w-4 h-4" />
                <span>Simulador de Milhas vs. Cia Aérea</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSimAirline("LATAM");
                  setSimMilesAmount(35000);
                  setSimBoardingTax(142.5);
                  setSimDirectAirlineCashPrice(1500);
                }}
                className="font-mono text-[10px] underline text-[#BD9472] hover:text-white"
              >
                Carregar Exemplo (R$ 1.000 vs R$ 1.500)
              </button>
            </div>

            <h3 className="font-display text-lg font-bold text-white">
              Simule o retorno da API (Milhas + Valor na Cia)
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Companhia Aérea
                </label>
                <select
                  value={simAirline}
                  onChange={(e) =>
                    setSimAirline(
                      e.target.value as keyof typeof config.mileCostPerThousand
                    )
                  }
                  className="w-full rounded-xl bg-white/5 border border-white/15 px-3 py-2 text-xs font-bold text-white"
                >
                  <option value="LATAM" className="text-black">
                    LATAM (R$ {config.mileCostPerThousand.LATAM}/mil)
                  </option>
                  <option value="GOL" className="text-black">
                    GOL (R$ {config.mileCostPerThousand.GOL}/mil)
                  </option>
                  <option value="AZUL" className="text-black">
                    AZUL (R$ {config.mileCostPerThousand.AZUL}/mil)
                  </option>
                  <option value="TAP" className="text-black">
                    TAP (R$ {config.mileCostPerThousand.TAP}/mil)
                  </option>
                  <option value="AMERICAN" className="text-black">
                    AMERICAN (R$ {config.mileCostPerThousand.AMERICAN}/mil)
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Milhas Retornadas na API
                </label>
                <input
                  type="number"
                  step="500"
                  value={simMilesAmount}
                  onChange={(e) => setSimMilesAmount(Number(e.target.value))}
                  className="w-full rounded-xl bg-white/5 border border-white/15 px-3 py-2 font-mono text-xs font-bold text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Taxas de Embarque (R$)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={simBoardingTax}
                  onChange={(e) => setSimBoardingTax(Number(e.target.value))}
                  className="w-full rounded-xl bg-white/5 border border-white/15 px-3 py-2 font-mono text-xs font-bold text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Valor na Cia c/ Taxas (R$)
                </label>
                <input
                  type="number"
                  step="10"
                  value={simDirectAirlineCashPrice}
                  onChange={(e) =>
                    setSimDirectAirlineCashPrice(Number(e.target.value))
                  }
                  className="w-full rounded-xl bg-white/5 border border-white/15 px-3 py-2 font-mono text-xs font-bold text-white"
                />
              </div>
            </div>

            {/* Resultado Passo a Passo do Simulador */}
            <div className="rounded-2xl bg-white/[0.03] p-4 border border-white/10 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-400">
                  Custo Puro das Milhas ({simMilesAmount.toLocaleString("pt-BR")} milhas × R${" "}
                  {selectedMileRate}):
                </span>
                <strong className="font-mono text-white">
                  {formatBRL(simMilesPureCost)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">+ Taxas de Embarque:</span>
                <strong className="font-mono text-white">
                  {formatBRL(simBoardingTax)}
                </strong>
              </div>
              <div className="flex justify-between pt-2 border-t border-white/10">
                <span className="text-zinc-200 font-semibold">
                  1. Custo Total em Milhas (c/ Taxas):
                </span>
                <strong className="font-mono text-white">
                  {formatBRL(simTotalCostInMilesWithTaxes)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-200 font-semibold">
                  2. Preço Direto na Companhia Aérea:
                </span>
                <strong className="font-mono text-zinc-400 line-through">
                  {formatBRL(simDirectAirlineCashPrice)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">
                  Diferença Bruta (Cia - Custo Milhas):
                </span>
                <strong className="font-mono text-emerald-400">
                  {formatBRL(simGrossDifference)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">
                  3. Lucro Sing ({config.profitShareOnSavingsPercent}% da diferença):
                </span>
                <strong className="font-mono text-[#BD9472]">
                  + {formatBRL(simSingProfit)}
                </strong>
              </div>

              <div className="pt-3 border-t border-white/10 flex justify-between items-baseline">
                <span className="font-display text-sm font-bold text-white">
                  Preço Final de Venda Sing:
                </span>
                <span className="font-mono text-xl font-extrabold text-[#BD9472]">
                  {formatBRL(simSingFinalPrice)}
                </span>
              </div>

              <div className="pt-1 text-center">
                <span className="inline-block px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-mono font-bold text-[11px]">
                  Cliente economiza {formatBRL(simCustomerSavings)} frente à Cia Aérea
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* =====================================================================
            IMPORTADOR DE BOLETIM LCM ALERTAS & BOT TELEGRAM (+R$ 0,50)
           ===================================================================== */}
        <LcmMilesImporterCard
          currentMileCosts={config.mileCostPerThousand}
          onPricingApplied={(newPricing) => {
            if (newPricing?.mileCostPerThousand) {
              setConfig(newPricing);
            }
          }}
        />
        </>
        )}

        {/* =====================================================================
            GESTÃO DE PRÓXIMOS SHOWS EM DESTAQUE (Gerenciamento) & LEADS DE ALERTA (Operação)
           ===================================================================== */}
        {((canManage && effectiveSection === "shows_cupons") ||
          (canOperate && effectiveSection === "alertas_leads")) && (
        <div className="space-y-6">
          {/* Gestão de Shows & Festivais da Home */}
          {canManage && effectiveSection === "shows_cupons" && (
          <div className="rounded-2xl bg-white border border-zinc-200/80 p-7 shadow-sm space-y-5">
            <div className="flex items-center gap-2 border-b border-zinc-100 pb-4">
              <Music className="w-5 h-5 text-[#BD9472]" />
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#09090B]">
                  3. Gestão da Vitrine de Shows & Eventos (Home)
                </h2>
                <p className="text-xs text-zinc-500">
                  Cadastre os grandes shows, festivais e eventos esportivos do momento para conectar fãs e atletas direto à pesquisa de passagens.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleAddFeaturedShow}
              className="p-4 rounded-2xl bg-[#FAFAFA] border border-zinc-200 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#172C3B] flex items-center gap-1.5">
                  {editingShowId ? (
                    <Pencil className="w-3.5 h-3.5 text-[#BD9472]" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 text-[#BD9472]" />
                  )}
                  <span>
                    {editingShowId
                      ? "Editando Show da Vitrine"
                      : "Adicionar Novo Show ou Festival à Vitrine"}
                  </span>
                </div>
                {editingShowId && (
                  <button
                    type="button"
                    onClick={resetShowForm}
                    className="text-[11px] font-bold text-zinc-500 hover:text-[#172C3B] underline"
                  >
                    Cancelar edição
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={newShowTitle}
                  onChange={(e) => setNewShowTitle(e.target.value)}
                  placeholder="Nome do Show / Festival (Ex: Lollapalooza)"
                  className="rounded-xl bg-white border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newShowArtist}
                  onChange={(e) => setNewShowArtist(e.target.value)}
                  placeholder="Artista / Subtítulo"
                  className="rounded-xl bg-white border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newShowVenue}
                  onChange={(e) => setNewShowVenue(e.target.value)}
                  placeholder="Local / Arena (Ex: Autódromo Interlagos)"
                  className="rounded-xl bg-white border border-zinc-300 px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newShowCity}
                    onChange={(e) => setNewShowCity(e.target.value)}
                    placeholder="Cidade"
                    className="rounded-xl bg-white border border-zinc-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    maxLength={3}
                    value={newShowIata}
                    onChange={(e) => setNewShowIata(e.target.value.toUpperCase())}
                    placeholder="Sigla (GRU)"
                    className="rounded-xl bg-white border border-zinc-300 px-3 py-2 font-mono text-xs uppercase"
                  />
                </div>
                <input
                  type="text"
                  value={newShowDateLabel}
                  onChange={(e) => setNewShowDateLabel(e.target.value)}
                  placeholder="Rótulo Data (Ex: Março/2027)"
                  className="rounded-xl bg-white border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newShowCategory}
                  onChange={(e) => setNewShowCategory(e.target.value)}
                  placeholder="Selo / Categoria (Ex: Mega Festival)"
                  className="rounded-xl bg-white border border-zinc-300 px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-zinc-500 mb-0.5">
                      Ida sugerida
                    </label>
                    <input
                      type="date"
                      value={newShowDepDate}
                      onChange={(e) => setNewShowDepDate(e.target.value)}
                      className="w-full rounded-xl bg-white border border-zinc-300 px-2.5 py-1.5 font-mono text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-zinc-500 mb-0.5">
                      Volta sugerida
                    </label>
                    <input
                      type="date"
                      value={newShowRetDate}
                      onChange={(e) => setNewShowRetDate(e.target.value)}
                      className="w-full rounded-xl bg-white border border-zinc-300 px-2.5 py-1.5 font-mono text-[11px]"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[10px] font-semibold text-zinc-500">
                      Imagem do Banner (Gere por IA livre de direitos autorais ou escolha um tema)
                    </label>
                    <button
                      type="button"
                      disabled={!canGenerateShowAiImage || generatingShowImage}
                      onClick={handleGenerateShowImageByAi}
                      title={
                        canGenerateShowAiImage
                          ? "Gerar arte exclusiva livre de direitos autorais com base nos dados do evento"
                          : "Preencha Nome do Evento, Local/Subtítulo, Cidade e Categoria para habilitar"
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-zinc-200 disabled:text-zinc-500 disabled:cursor-not-allowed text-white text-[11px] font-extrabold transition shadow-xs"
                    >
                      <Sparkles className={`w-3.5 h-3.5 ${generatingShowImage ? "animate-spin" : ""}`} />
                      <span>
                        {generatingShowImage
                          ? "Gerando imagem por IA..."
                          : "Gerar Foto por IA"}
                      </span>
                    </button>
                  </div>

                  {!canGenerateShowAiImage && (
                    <p className="text-[10px] text-amber-700 font-medium">
                      Preencha <strong>Nome do Evento</strong>, <strong>Local ou Subtítulo</strong>, <strong>Cidade</strong> e <strong>Categoria</strong> para habilitar o botão de gerar foto por IA.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: "Festival Rio", url: "/event-media/rock-in-rio-gig.jpg" },
                      { label: "Estádio SP", url: "/event-media/the-town-gru.jpg" },
                      { label: "Festival Europa", url: "/event-media/rock-in-rio-lis.jpg" },
                      { label: "Eletrônico", url: "/event-media/festival-electronic-stage.jpg" },
                      { label: "Tênis Saibro", url: "/event-media/tennis-clay-stadium.jpg" },
                      { label: "Tênis Quadra Dura", url: "/event-media/tennis-hard-court-night.jpg" },
                      { label: "Tênis Juvenil", url: "/event-media/tennis-junior-tournament.jpg" },
                    ].map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setNewShowImageUrl(preset.url)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
                          newShowImageUrl === preset.url
                            ? "bg-[#2563EB] text-white border-[#2563EB]"
                            : "bg-white text-zinc-600 border-zinc-300 hover:border-[#2563EB]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    value={newShowImageUrl}
                    onChange={(e) => setNewShowImageUrl(e.target.value)}
                    placeholder="Opcional: clique em 'Gerar Foto por IA', escolha um tema acima ou cole uma URL"
                    className="w-full rounded-xl bg-white border border-zinc-300 px-3 py-2 text-xs"
                  />

                  {newShowImageUrl && (
                    <div className="relative rounded-xl overflow-hidden border border-zinc-200 h-28 bg-zinc-900">
                      <img
                        src={newShowImageUrl}
                        alt="Pré-visualização do banner do evento"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-1.5 right-2 px-2 py-0.5 rounded bg-black/70 text-[10px] font-mono text-white">
                        Prévia da foto selecionada
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-end sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-[#172C3B] text-[#E8E2D9] font-bold text-xs py-2.5 px-4 hover:bg-[#BD9472] hover:text-[#0E1B24] transition"
                  >
                    {editingShowId
                      ? "Salvar Alterações do Show"
                      : "Publicar Show na Vitrine"}
                  </button>
                </div>
              </div>
              {showErrorMsg && (
                <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-3 py-2 text-xs font-semibold">
                  {showErrorMsg}
                </div>
              )}
              {showStatusMsg && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 text-xs font-semibold">
                  {showStatusMsg}
                </div>
              )}
            </form>

            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {showsList.length === 0 ? (
                <div className="p-6 rounded-xl bg-zinc-50 border border-dashed border-zinc-300 text-center text-xs text-zinc-500">
                  Nenhum show cadastrado na vitrine. Use o formulário acima para publicar eventos reais na Home.
                </div>
              ) : (
                showsList.map((sh) => (
                  <div
                    key={sh.id}
                    className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
                      editingShowId === sh.id
                        ? "border-[#BD9472] bg-[#FAF8F5]"
                        : "border-zinc-200"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[#09090B]">
                        {sh.title}{" "}
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-zinc-100">
                          {sh.destinationIata}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {sh.venueName} ({sh.city}) • {sh.eventDateLabel}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleShowActive(sh.id, !sh.active)}
                        className={`px-2.5 py-1 rounded-lg font-bold text-[11px] ${
                          sh.active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-zinc-200 text-zinc-600"
                        }`}
                      >
                        {sh.active ? "Ativo na Home" : "Oculto"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditFeaturedShow(sh)}
                        title="Editar show"
                        className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:border-[#BD9472] text-[#172C3B] transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFeaturedShow(sh.id)}
                        title="Excluir show"
                        className="p-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          )}

          {/* Central de Leads / Alertas de Preço de Shows (Operação) */}
          {canOperate && effectiveSection === "alertas_leads" && (
          <div className="space-y-6">
          <LeadIntelligenceCharts
            showCrmShortcut
            title="Gauges & Conversão de Alertas (Home vs. 1-Clique) e Leads"
          />
          <div className="rounded-2xl bg-white border border-zinc-200/80 p-7 shadow-sm space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
              <div className="flex items-center gap-2">
                <BellRing className="w-5 h-5 text-[#BD9472]" />
                <div>
                  <h2 className="font-display text-lg font-extrabold text-[#09090B]">
                    4. Leads de Alertas de Passagem para Shows
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Clientes que pediram monitoramento de voo para seus shows e eventos.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={runningAlertSweep}
                  onClick={handleRunAlertCacheSweep}
                  className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 transition"
                >
                  {runningAlertSweep ? "Varrendo..." : "Varrer Cache (0 Créd.)"}
                </button>
                <span className="px-2.5 py-1 rounded-full bg-[#172C3B] text-[#BD9472] font-mono text-xs font-bold">
                  {alertsList.length} leads
                </span>
              </div>
            </div>

            {alertSweepMsg && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                {alertSweepMsg}
              </div>
            )}

            <div className="space-y-3 max-h-[420px] overflow-y-auto">
              {alertsList.map((al) => {
                const cleanPhone = (al.customerWhatsapp || "").replace(/\D/g, "");
                const waText = encodeURIComponent(
                  `Olá ${al.customerName}! Aqui é da Sing Viagens. Identificamos uma excelente oportunidade de passagem aérea (${al.originIata} -> ${al.destinationIata}) para o seu evento "${al.showOrEventName}" em ${al.targetMonthOrDate}!`
                );

                return (
                  <div
                    key={al.id}
                    className="p-4 rounded-2xl bg-[#FAFAFA] border border-zinc-200 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-[#09090B] text-sm">
                        {al.customerName}{" "}
                        <span className="font-mono text-xs text-[#172C3B] font-semibold">
                          ({al.originIata} → {al.destinationIata})
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          al.status === "ATENDIDO"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {al.status}
                      </span>
                    </div>

                    <div className="text-zinc-600 flex flex-wrap items-center gap-2">
                      <span>
                        Evento: <strong className="text-[#172C3B]">{al.showOrEventName}</strong> • Data:{" "}
                        <strong>{al.targetDepartureDate || al.targetMonthOrDate}</strong>
                      </span>
                      {al.lowestSeenPrice && (
                        <span className="px-2 py-0.5 rounded bg-white border border-zinc-200 font-mono text-[10px] font-bold text-[#172C3B]">
                          Menor visto: {formatBRL(Number(al.lowestSeenPrice))}
                        </span>
                      )}
                      {al.alertTriggered && (
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                          ⚡ Tarifa Baixou
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/70">
                      <span className="font-mono text-[11px] text-zinc-500">
                        WhatsApp: {al.customerWhatsapp}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={buildAssistedQuotePrefillUrl({
                            origin: al.originIata,
                            destination: al.destinationIata,
                            departureDate: al.targetDepartureDate || "",
                            returnDate: al.targetReturnDate || "",
                            customerName: al.customerName || "",
                            customerPhone: al.customerWhatsapp || "",
                            customerEmail: al.customerEmail || "",
                            notes: `Alerta WhatsApp: ${al.showOrEventName || ""} (${al.targetMonthOrDate || ""})`,
                            sourceLabel: "Alerta de Tarifa",
                          })}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#2563EB] text-white font-bold text-[11px] hover:bg-[#1D4ED8] transition"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                          <span>Cotar este Alerta</span>
                        </Link>
                        <a
                          href={`https://wa.me/55${cleanPhone}?text=${waText}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-[11px] hover:bg-emerald-700 transition"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Chamar no WhatsApp</span>
                        </a>
                        {al.status !== "ATENDIDO" && (
                          <button
                            type="button"
                            onClick={() => handleUpdateAlertStatus(al.id, "ATENDIDO")}
                            className="px-2.5 py-1.5 rounded-xl bg-zinc-200 text-zinc-800 font-semibold text-[11px] hover:bg-zinc-300"
                          >
                            Marcar Atendido
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          </div>
          )}
        </div>
        )}

        {/* Financeiro Real (Contas a Receber / Contas a Pagar) & Cadastro de Fornecedores de Milhas */}
        {canManage && effectiveSection === "financeiro" && (
          <AdminFinanceAndSuppliersCard />
        )}

        {/* Gestão de Usuários Administradores & Perfis RBAC (Módulo Gerenciamento) */}
        {canManage && effectiveSection === "equipe" && <AdminTeamAccessCard />}

        {/* Módulos v3.0 organizados por submenu */}
        {canManage && effectiveSection === "shows_cupons" && (
          <AdminV3ModulesPanel
            canManage={canManage}
            canOperate={false}
            visibleGroup="CUPONS"
          />
        )}
        {canManage && effectiveSection === "integracoes" && (
          <AdminV3ModulesPanel
            canManage={canManage}
            canOperate={false}
            visibleGroup="INTEGRACOES"
          />
        )}
        {canOperate && effectiveSection === "motores" && (
          <AdminV3ModulesPanel
            canManage={false}
            canOperate={canOperate}
            visibleGroup="MOTORES"
          />
        )}
        {canOperate && effectiveSection === "alertas_leads" && (
          <AdminV3ModulesPanel
            canManage={false}
            canOperate={canOperate}
            visibleGroup="ALERTAS_GRUPOS"
          />
        )}
          </main>
        </div>
      </div>
    </div>
  );
}
