"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Coins,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { computeFinanceSummary } from "@/lib/travelDemandCrm";

interface SupplierRow {
  id: string;
  name: string;
  email: string;
  telegramUsername: string;
  whatsappPhone: string;
  pixKey: string;
  pixKeyType: string;
  airlines: string[];
  notes: string;
  active: boolean;
}

const ALL_AIRLINE_OPTIONS = ["LATAM", "GOL", "AZUL", "TAP", "IBERIA", "AMERICAN", "AIRFRANCE"];

export function AdminFinanceAndSuppliersCard() {
  const [demands, setDemands] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Form de Fornecedor / Vendedor de Milhas
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [telegramUsername, setTelegramUsername] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [pixKey, setPixKey] = useState("");
  const [airlines, setAirlines] = useState<string[]>(["LATAM", "GOL", "AZUL"]);
  const [notes, setNotes] = useState("");

  const loadData = async () => {
    setLoading(true);
    try {
      const [demRes, supRes] = await Promise.all([
        fetch("/api/admin/demands", { cache: "no-store" }),
        fetch("/api/admin/suppliers", { cache: "no-store" }),
      ]);
      if (demRes.ok) {
        const d = await demRes.json();
        if (Array.isArray(d.demands)) setDemands(d.demands);
      }
      if (supRes.ok) {
        const s = await supRes.json();
        if (Array.isArray(s.suppliers)) setSuppliers(s.suppliers);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const finance = useMemo(() => computeFinanceSummary(demands), [demands]);

  const openPayables = useMemo(
    () =>
      demands.filter((d) => {
        const st = String(d.demandStatus || "").toUpperCase();
        if (st === "CANCELADO") return false;
        const val = Number(d.milesPurchaseAmountBrl ?? d.milesCostTotal ?? 0);
        const committed =
          Boolean(String(d.milesSellerName || "").trim()) ||
          st === "PENDENTE_PAGAMENTO" ||
          st === "PAGAMENTO_REALIZADO" ||
          st === "PEDIDO_FINALIZADO";
        return committed && val > 0 && !d.milesSellerPaid;
      }),
    [demands]
  );

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setEmail("");
    setTelegramUsername("");
    setWhatsappPhone("");
    setPixKey("");
    setAirlines(["LATAM", "GOL", "AZUL"]);
    setNotes("");
    setErrorMsg("");
  };

  const handleEditSupplier = (s: SupplierRow) => {
    setEditingId(s.id);
    setName(s.name || "");
    setEmail(s.email || "");
    setTelegramUsername(s.telegramUsername || "");
    setWhatsappPhone(s.whatsappPhone || "");
    setPixKey(s.pixKey || "");
    setAirlines(Array.isArray(s.airlines) && s.airlines.length > 0 ? s.airlines : ["LATAM"]);
    setNotes(s.notes || "");
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    setSaving(true);
    try {
      const res = await fetch("/api/admin/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPSERT",
          id: editingId || undefined,
          name,
          email,
          telegramUsername,
          whatsappPhone,
          pixKey,
          airlines,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Falha ao salvar vendedor.");
        return;
      }
      if (Array.isArray(data.suppliers)) setSuppliers(data.suppliers);
      setSuccessMsg(
        editingId
          ? "Vendedor de milhas atualizado com sucesso!"
          : "Novo vendedor de milhas cadastrado e disponível no CRM!"
      );
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSupplier = async (id: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE", id }),
      });
      const data = await res.json();
      if (Array.isArray(data.suppliers)) setSuppliers(data.suppliers);
      if (editingId === id) resetForm();
    } finally {
      setSaving(false);
    }
  };

  const handleMarkSellerPaid = async (orderId: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/demands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_SELLER_PAID",
          orderId,
          paid: true,
        }),
      });
      if (res.ok) {
        setDemands((prev) =>
          prev.map((d) =>
            d.id === orderId ? { ...d, milesSellerPaid: true } : d
          )
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const fmt = (v: number) =>
    Number(v || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  return (
    <div className="space-y-8">
      {/* BLOCO A: FINANCEIRO REAL (CONTAS A RECEBER x A PAGAR VENDEDORES x LUCRO REAL) */}
      <div className="rounded-2xl bg-white border border-emerald-200 p-6 sm:p-7 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/15 text-emerald-700 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base sm:text-lg font-extrabold text-[#172C3B]">
                Financeiro Real do Balcão (A Receber × A Pagar Vendedores × Lucro Líquido)
              </h3>
              <p className="text-xs text-zinc-500">
                Consolidado automaticamente das demandas do CRM comparando valor final recebido dos clientes com o custo real de compra das milhas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-xs font-bold text-[#172C3B] transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-orange-50 border border-orange-200 p-4">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-800">
              A Receber (Clientes • Pend. Pagamento)
            </div>
            <div className="font-mono text-2xl font-black text-orange-700 mt-1">
              {fmt(finance.receivableFromClientsBrl)}
            </div>
            <div className="text-[11px] text-orange-900/70 mt-0.5">
              {finance.receivableCount} demanda(s) aguardando PIX
            </div>
          </div>

          <div className="rounded-xl bg-sky-50 border border-sky-200 p-4">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-900">
              Recebido (Clientes • Pago/Finalizado)
            </div>
            <div className="font-mono text-2xl font-black text-sky-800 mt-1">
              {fmt(finance.receivedFromClientsBrl)}
            </div>
            <div className="text-[11px] text-sky-900/70 mt-0.5">
              {finance.receivedCount} emissão(ões) quitada(s)
            </div>
          </div>

          <div className="rounded-xl bg-red-50 border border-red-200 p-4">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-800">
              A Pagar (Vendedores de Milhas)
            </div>
            <div className="font-mono text-2xl font-black text-red-700 mt-1">
              {fmt(finance.payableToSuppliersBrl)}
            </div>
            <div className="text-[11px] text-red-900/70 mt-0.5">
              {finance.payableCount} compra(s) pendente(s) • Já pago:{" "}
              {fmt(finance.paidToSuppliersBrl)}
            </div>
          </div>

          <div className="rounded-xl bg-[#0E1B24] border border-[#BD9472]/50 p-4 text-white">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#BD9472]">
              Lucro Líquido Real Fechado
            </div>
            <div className="font-mono text-2xl font-black text-emerald-400 mt-1">
              {fmt(finance.realClosedNetProfitBrl)}
            </div>
            <div className="text-[11px] text-zinc-400 mt-0.5">
              Recebido − Compra real das milhas
            </div>
          </div>
        </div>

        {openPayables.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-red-800">
              Pendências de Pagamento a Vendedores de Milhas ({openPayables.length})
            </div>
            <div className="space-y-2">
              {openPayables.map((d) => {
                const buyVal = Number(d.milesPurchaseAmountBrl ?? d.milesCostTotal ?? 0);
                return (
                  <div
                    key={d.id}
                    className="rounded-xl bg-red-50/40 border border-red-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-[#172C3B]">
                        {d.milesSellerName || "Vendedor não informado"} •{" "}
                        <span className="font-mono text-red-700">{fmt(buyVal)}</span>
                        <span className="text-zinc-500 font-normal ml-2">
                          ({d.origin}→{d.destination} • PNR: {d.pnr || "AGUARDANDO"} •{" "}
                          {Number(d.totalMilesRequired || 0).toLocaleString("pt-BR")} mi)
                        </span>
                      </div>
                      {d.milesSellerPixKey && (
                        <div className="text-[11px] font-mono text-zinc-600">
                          PIX Vendedor: <strong>{d.milesSellerPixKey}</strong>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {d.milesSellerPixKey && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(d.milesSellerPixKey);
                            setCopiedId(d.id);
                            setTimeout(() => setCopiedId(null), 2000);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-zinc-300 text-zinc-800 font-bold text-[11px]"
                        >
                          {copiedId === d.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <ClipboardCopy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === d.id ? "Copiado!" : "Copiar PIX"}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleMarkSellerPaid(d.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Marcar Pago ao Vendedor</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* BLOCO B: CADASTRO DE FORNECEDORES / VENDEDORES DE MILHAS */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-6 sm:p-7 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#172C3B] text-[#BD9472] flex items-center justify-center shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base sm:text-lg font-extrabold text-[#172C3B]">
                Cadastro de Vendedores / Fornecedores de Milhas ({suppliers.length})
              </h3>
              <p className="text-xs text-zinc-500">
                Cadastre seus vendedores frequentes 1 vez para selecionar em 1 clique no <code>/admin/crm</code> com Chave PIX, E-mail e link direto para o Telegram deles.
              </p>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSaveSupplier}
          className="rounded-xl bg-[#FAF8F5] border border-zinc-200 p-4 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-extrabold uppercase tracking-wider text-[#172C3B]">
              {editingId ? "Editando Vendedor de Milhas" : "Novo Vendedor de Milhas"}
            </span>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-zinc-500 underline font-bold"
              >
                Cancelar edição
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                Nome / Balcão *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: João Milhas Balcão"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                @Usuário Telegram
              </label>
              <input
                type="text"
                value={telegramUsername}
                onChange={(e) => setTelegramUsername(e.target.value)}
                placeholder="@joaomilhas"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                E-mail do Vendedor
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="joao@milhas.com.br"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                Chave PIX do Vendedor
              </label>
              <input
                type="text"
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="CPF, CNPJ, E-mail ou Aleatória"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-zinc-600">Cias que vende:</span>
              {ALL_AIRLINE_OPTIONS.map((cia) => {
                const active = airlines.includes(cia);
                return (
                  <button
                    key={cia}
                    type="button"
                    onClick={() =>
                      setAirlines((prev) =>
                        prev.includes(cia)
                          ? prev.filter((a) => a !== cia)
                          : [...prev, cia]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold border transition ${
                      active
                        ? "bg-[#172C3B] text-[#BD9472] border-[#BD9472]"
                        : "bg-white text-zinc-600 border-zinc-300"
                    }`}
                  >
                    {cia}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] font-extrabold text-xs transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? "Salvando..." : editingId ? "Salvar Vendedor" : "Cadastrar Vendedor"}</span>
            </button>
          </div>

          {errorMsg && <div className="text-xs font-bold text-red-700">{errorMsg}</div>}
          {successMsg && (
            <div className="text-xs font-bold text-emerald-700">{successMsg}</div>
          )}
        </form>

        {suppliers.length === 0 ? (
          <div className="p-5 rounded-xl bg-zinc-50 border border-dashed border-zinc-300 text-center text-xs text-zinc-500">
            Nenhum vendedor cadastrado ainda. Cadastre seus vendedores de milhas acima para preenchimento automático no CRM.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {suppliers.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-zinc-200 p-4 flex items-start justify-between gap-3 hover:border-[#BD9472]/60 transition"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm text-[#172C3B]">{s.name}</span>
                    {s.telegramUsername && (
                      <a
                        href={`https://t.me/${s.telegramUsername}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[10px] font-mono font-bold text-sky-800 hover:bg-sky-100"
                      >
                        <Send className="w-2.5 h-2.5" />
                        <span>@{s.telegramUsername}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-600 truncate">
                    {s.pixKey ? `PIX: ${s.pixKey}` : "Sem PIX cadastrado"}
                    {s.email ? ` • ${s.email}` : ""}
                  </div>
                  {s.airlines.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {s.airlines.map((a) => (
                        <span
                          key={a}
                          className="px-1.5 py-0.5 rounded bg-zinc-100 text-[10px] font-mono font-bold text-zinc-700"
                        >
                          {a}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEditSupplier(s)}
                    className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:border-[#172C3B] text-[#172C3B]"
                    title="Editar"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSupplier(s.id)}
                    className="p-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700"
                    title="Excluir"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
