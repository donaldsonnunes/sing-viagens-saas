"use client";

import React, { useEffect, useState } from "react";
import {
  ADMIN_MODULE_META,
  ADMIN_PROFILE_META,
  ALL_ADMIN_MODULES,
  ASSIGNABLE_ADMIN_PROFILES,
  type AdminModule,
  type AdminProfile,
} from "@/lib/adminRbac";
import {
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserMinus,
  Users,
} from "lucide-react";

interface StaffUserRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  adminProfile: AdminProfile;
  adminModules: AdminModule[];
  isMaster: boolean;
  isSuperAdmin: boolean;
}

export function AdminTeamAccessCard() {
  const [adminUsers, setAdminUsers] = useState<StaffUserRow[]>([]);
  const [customerUsers, setCustomerUsers] = useState<StaffUserRow[]>([]);
  const [isActorSuperAdmin, setIsActorSuperAdmin] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Formulário de criação / edição de usuário administrativo
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState<AdminProfile>("ATENDENTE_CRM");
  const [modules, setModules] = useState<AdminModule[]>(["crm"]);

  const loadUsers = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErrorMsg(d.error || "Sem permissão para gerenciar equipe administrativa.");
        return;
      }
      const data = await res.json();
      setAdminUsers(Array.isArray(data.adminUsers) ? data.adminUsers : []);
      setCustomerUsers(Array.isArray(data.customerUsers) ? data.customerUsers : []);
      setIsActorSuperAdmin(Boolean(data.currentAdmin?.isSuperAdmin));
    } catch {
      setErrorMsg("Erro de rede ao carregar usuários administrativos.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const resetForm = () => {
    setEditingEmail(null);
    setName("");
    setEmail("");
    setPhone("");
    setPassword("");
    setProfile("ATENDENTE_CRM");
    setModules(["crm"]);
    setErrorMsg("");
  };

  const handleProfileChange = (nextProfile: AdminProfile) => {
    setProfile(nextProfile);
    if (nextProfile !== "PERSONALIZADO") {
      setModules([...ADMIN_PROFILE_META[nextProfile].defaultModules]);
    }
  };

  const toggleModule = (mod: AdminModule) => {
    if (profile === "SUPER_ADMIN") return;
    setModules((prev) => {
      const next = prev.includes(mod)
        ? prev.filter((m) => m !== mod)
        : [...prev, mod];
      // Se customizar os checkboxes manualmente, sinaliza perfil Personalizado caso difira do preset
      const preset = ADMIN_PROFILE_META[profile]?.defaultModules || [];
      const sameAsPreset =
        preset.length === next.length && preset.every((m) => next.includes(m));
      if (!sameAsPreset && profile !== "PERSONALIZADO") {
        setProfile("PERSONALIZADO");
      }
      return next;
    });
  };

  const handleEditUser = (u: StaffUserRow) => {
    setEditingEmail(u.email);
    setName(u.name || "");
    setEmail(u.email || "");
    setPhone(u.phone || "");
    setPassword("");
    setProfile(u.adminProfile === "CUSTOMER" ? "ATENDENTE_CRM" : u.adminProfile);
    setModules(
      u.adminModules && u.adminModules.length > 0 ? [...u.adminModules] : ["crm"]
    );
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    if (modules.length === 0) {
      setErrorMsg("Selecione pelo menos 1 módulo de acesso.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPSERT_ADMIN_USER",
          name,
          email,
          phone,
          password: password || undefined,
          adminProfile: profile,
          adminModules: modules,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível salvar o usuário.");
        return;
      }
      setSuccessMsg(data.message || "Usuário salvo com sucesso!");
      resetForm();
      await loadUsers();
    } catch {
      setErrorMsg("Erro de rede ao salvar usuário.");
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (targetEmail: string) => {
    setErrorMsg("");
    setSuccessMsg("");
    setSaving(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVOKE_ADMIN_ACCESS",
          email: targetEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "Não foi possível revogar o acesso.");
        return;
      }
      setSuccessMsg(data.message || "Acesso revogado.");
      if (editingEmail === targetEmail) resetForm();
      await loadUsers();
    } catch {
      setErrorMsg("Erro de rede ao revogar acesso.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-[#172C3B]/25 p-6 sm:p-7 shadow-sm space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#0E1B24] text-[#BD9472] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base sm:text-lg font-extrabold text-[#172C3B]">
              Equipe Administrativa & Perfis de Acesso (CRM • Gerenciamento • Operação)
            </h3>
            <p className="text-xs text-zinc-500">
              Crie ou promova usuários com acesso segmentado por módulo. Cada perfil enxerga e executa apenas os módulos autorizados no servidor e na tela.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadUsers}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-xs font-bold text-[#172C3B] transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Atualizar</span>
        </button>
      </div>

      {/* Resumo dos 3 Módulos */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        {ALL_ADMIN_MODULES.map((mod) => {
          const meta = ADMIN_MODULE_META[mod];
          const count = adminUsers.filter((u) => u.adminModules.includes(mod)).length;
          return (
            <div
              key={mod}
              className="rounded-xl bg-[#FAF8F5] border border-zinc-200 p-3.5 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#172C3B]">{meta.label}</span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-zinc-200 font-mono text-[10px] font-bold text-[#172C3B]">
                  {count} usuário(s)
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 leading-relaxed">
                {meta.description}
              </p>
            </div>
          );
        })}
      </div>

      {/* Formulário de Cadastro / Edição */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl bg-[#FAF8F5] border border-zinc-200 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#172C3B]">
            {editingEmail
              ? `Editando Permissões: ${editingEmail}`
              : "Cadastrar Novo Administrador ou Promover Usuário"}
          </div>
          {editingEmail && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-bold text-zinc-500 underline hover:text-[#172C3B]"
            >
              Cancelar edição
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-zinc-700 mb-1">
              Nome Completo *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Mariana Silva"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-700 mb-1">
              E-mail de Login *
            </label>
            <input
              type="email"
              required
              disabled={Boolean(editingEmail)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="equipe@singviagens.com.br"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs disabled:bg-zinc-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-700 mb-1">
              WhatsApp / Celular
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(11) 99999-9999"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-700 mb-1">
              {editingEmail ? "Nova Senha (opcional)" : "Senha Inicial *"}
            </label>
            <input
              type="password"
              required={!editingEmail}
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={editingEmail ? "Deixe vazio p/ manter" : "Mín. 6 caracteres"}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start text-xs">
          <div className="lg:col-span-5">
            <label className="block text-[11px] font-bold text-zinc-700 mb-1">
              Perfil de Acesso
            </label>
            <select
              value={profile}
              onChange={(e) => handleProfileChange(e.target.value as AdminProfile)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-xs font-bold text-[#172C3B]"
            >
              {ASSIGNABLE_ADMIN_PROFILES.filter(
                (p) => p !== "SUPER_ADMIN" || isActorSuperAdmin
              ).map((p) => (
                <option key={p} value={p}>
                  {ADMIN_PROFILE_META[p].label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-zinc-500 mt-1">
              {ADMIN_PROFILE_META[profile]?.description}
            </p>
          </div>

          <div className="lg:col-span-7 space-y-2">
            <div className="text-[11px] font-bold text-zinc-700">
              Módulos Liberados para este Usuário:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {ALL_ADMIN_MODULES.map((mod) => {
                const checked = modules.includes(mod);
                const disabled = profile === "SUPER_ADMIN";
                return (
                  <label
                    key={mod}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition ${
                      checked
                        ? "bg-[#172C3B] text-white border-[#BD9472]"
                        : "bg-white text-zinc-700 border-zinc-300 hover:border-[#BD9472]"
                    } ${disabled ? "opacity-80 cursor-not-allowed" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleModule(mod)}
                      className="accent-[#BD9472]"
                    />
                    <span className="font-bold text-xs">
                      {ADMIN_MODULE_META[mod].shortLabel}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {customerUsers.length > 0 && !editingEmail ? (
            <div className="flex items-center gap-2 text-[11px] text-zinc-600">
              <span>Promover conta existente:</span>
              <select
                defaultValue=""
                onChange={(e) => {
                  const found = customerUsers.find((c) => c.email === e.target.value);
                  if (found) handleEditUser(found);
                }}
                className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px]"
              >
                <option value="">Selecionar cliente...</option>
                {customerUsers.map((c) => (
                  <option key={c.id} value={c.email}>
                    {c.name} ({c.email})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div />
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] text-xs font-extrabold transition shadow disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>
              {saving
                ? "Salvando..."
                : editingEmail
                ? "Salvar Permissões do Usuário"
                : "Criar / Liberar Usuário Admin"}
            </span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}
      </form>

      {/* Lista de Administradores Ativos */}
      {loading ? (
        <div className="text-xs text-zinc-500 text-center py-4">
          Carregando equipe administrativa...
        </div>
      ) : (
        <div className="space-y-2.5">
          {adminUsers.map((u) => {
            const pMeta = ADMIN_PROFILE_META[u.adminProfile] || ADMIN_PROFILE_META.SUPER_ADMIN;
            return (
              <div
                key={u.id}
                className="rounded-xl border border-zinc-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#BD9472]/60 transition"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm text-[#172C3B]">{u.name}</span>
                    <span className="text-xs text-zinc-500 font-mono">{u.email}</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${pMeta.badgeClass}`}
                    >
                      {pMeta.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                    <span className="text-zinc-500">Módulos:</span>
                    {u.adminModules.map((m) => (
                      <span
                        key={m}
                        className="px-2 py-0.5 rounded bg-zinc-100 border border-zinc-200 font-bold text-[#172C3B]"
                      >
                        {ADMIN_MODULE_META[m]?.shortLabel || m}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!u.isMaster && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleEditUser(u)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-bold text-[#172C3B] transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleRevoke(u.email)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-xs font-bold text-red-700 transition"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        <span>Revogar</span>
                      </button>
                    </>
                  )}
                  {u.isMaster && (
                    <span className="text-[11px] font-mono text-[#BD9472] font-bold">
                      Master Protegido
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
