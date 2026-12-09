"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  X,
  User,
  SlidersHorizontal,
  ArrowUpRight,
  LogOut,
  MessageCircle,
} from "lucide-react";
import { resolveEffectiveAdminAccess, type AdminModule } from "@/lib/adminRbac";

export function SingCompactSymbol({ className = "w-10 h-10" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Sing Viagens e Turismo"
    >
      <defs>
        <linearGradient
          id="bgGradNav"
          x1="0"
          y1="0"
          x2="128"
          y2="128"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0B0F19" />
          <stop offset="55%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient
          id="brandGradNav"
          x1="20"
          y1="108"
          x2="108"
          y2="20"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="55%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
        <linearGradient
          id="silverRibbonNav"
          x1="28"
          y1="96"
          x2="88"
          y2="34"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>
      </defs>

      <rect
        x="4"
        y="4"
        width="120"
        height="120"
        rx="28"
        fill="url(#bgGradNav)"
        stroke="#60A5FA"
        strokeWidth="3"
        strokeOpacity="0.45"
      />

      <path
        d="M32 94 C18 86, 22 68, 44 64 C66 60, 74 78, 56 92 C40 104, 20 96, 24 78"
        stroke="url(#brandGradNav)"
        strokeWidth="11"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M58 88 C74 76, 66 62, 44 56 C24 50, 26 34, 78 24"
        stroke="url(#silverRibbonNav)"
        strokeWidth="9"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M28 48 C22 36, 42 26, 80 22"
        stroke="url(#brandGradNav)"
        strokeWidth="6.5"
        strokeLinecap="round"
        fill="none"
      />

      <g transform="translate(76, 10) rotate(-18)">
        <path
          d="M2 16 L30 8 L18 18 L22 28 L14 20 L4 22 L8 17 Z"
          fill="#60A5FA"
        />
        <path d="M8 14 L30 8 L16 17 Z" fill="#FFFFFF" fillOpacity="0.9" />
      </g>

      <path
        d="M94 58 C85.2 58 78 65.2 78 74 C78 85.5 94 100 94 100 C94 100 110 85.5 110 74 C110 65.2 102.8 58 94 58 Z"
        fill="#10B981"
      />
      <circle cx="94" cy="73" r="6.5" fill="#0B0F19" />
    </svg>
  );
}

const WHATSAPP_SUPPORT_URL =
  "https://wa.me/5511998007464?text=Ol%C3%A1%20Sing%20Turismo!%20Quero%20cotar%20uma%20passagem%20a%C3%A9rea.";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userName, setUserName] = useState<string | null>(null);
  const [adminModules, setAdminModules] = useState<AdminModule[]>([]);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleNavbarLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "LOGOUT" }),
      });
    } catch {
      // ignora erro de rede no logout
    } finally {
      localStorage.removeItem("sing_user");
      setUserName(null);
      setAdminModules([]);
      setMobileOpen(false);
      setLoggingOut(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("sing-auth-change"));
      }
      if (pathname.startsWith("/admin")) {
        router.push("/conta");
      }
    }
  };

  useEffect(() => {
    const syncUser = () => {
      const saved = localStorage.getItem("sing_user");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setUserName(parsed.name || null);
          const access = resolveEffectiveAdminAccess(parsed);
          setAdminModules(access.isAdminStaff ? access.adminModules : []);
        } catch {
          setUserName(null);
          setAdminModules([]);
        }
      } else {
        setUserName(null);
        setAdminModules([]);
      }
    };

    syncUser();
    window.addEventListener("sing-auth-change", syncUser);
    return () => window.removeEventListener("sing-auth-change", syncUser);
  }, [pathname]);

  const isAdminStaff = adminModules.length > 0;
  const canOpenAdminPanel =
    adminModules.includes("gerenciamento") || adminModules.includes("operacao");
  const canOpenCrm =
    adminModules.includes("crm") || adminModules.includes("gerenciamento");

  // Links minimalistas para clientes vs. Workspace Admin com RBAC
  const customerNavLinks = [
    { href: "/pesquisa", label: "Buscar Voos" },
    { href: "/servicos/viagens-para-shows-e-eventos", label: "Shows & Festivais" },
    { href: "/servicos/hospedagens-e-pacotes-vip", label: "Classe Executiva" },
    { href: "/#faq", label: "Dúvidas" },
  ];

  const adminNavLinks = [
    ...(canOpenAdminPanel ? [{ href: "/admin", label: "Painel Admin" }] : []),
    ...(canOpenCrm ? [{ href: "/admin/crm", label: "CRM Demandas" }] : []),
    { href: "/admin/cotacoes", label: "Cotações Atendente" },
    { href: "/admin/logistica", label: "Logística" },
    ...(canOpenAdminPanel ? [{ href: "/radar", label: "Radar Preços" }] : []),
  ];

  const activeNavLinks = isAdminStaff ? adminNavLinks : customerNavLinks;
  const brandHref = isAdminStaff
    ? canOpenAdminPanel
      ? "/admin"
      : "/admin/crm"
    : "/";

  return (
    <header className="sticky top-0 z-50 bg-[#0B0F19]/90 backdrop-blur-xl border-b border-white/10 text-white transition-all duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        {/* Logo Minimalista Sing Turismo */}
        <Link href={brandHref} className="flex items-center gap-2.5 shrink-0 group">
          <SingCompactSymbol className="w-9 h-9 transition-transform duration-300 group-hover:scale-105" />
          <div className="flex flex-col">
            <span className="font-display text-base font-extrabold tracking-tight text-white leading-none">
              Sing<span className="text-[#60A5FA]">Turismo</span>
            </span>
            <span className="text-[10px] text-slate-400 tracking-wider uppercase mt-0.5 font-medium">
              {isAdminStaff ? "Workspace Admin" : "Passagens & Eventos"}
            </span>
          </div>
        </Link>

        {/* Navegação Central Enxuta */}
        <nav className="hidden lg:flex items-center gap-1 min-w-0">
          {activeNavLinks.map((item) => {
            const isActive =
              item.href === "/" || item.href === "/admin"
                ? pathname === item.href
                : !item.href.startsWith("/#") && pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 ${
                  isActive
                    ? "bg-[#2563EB]/20 text-white border border-[#3B82F6]/40"
                    : "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Ações Direita */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          {isAdminStaff ? (
            <>
              <span className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2563EB]/20 border border-[#3B82F6]/40 text-[10px] font-mono font-bold uppercase text-blue-300">
                <SlidersHorizontal className="w-3 h-3" />
                <span>Admin</span>
              </span>
              <div className="inline-flex items-center rounded-xl bg-white/[0.06] border border-white/15 overflow-hidden">
                <Link
                  href="/conta"
                  className="whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10 transition"
                >
                  <User className="w-3.5 h-3.5 text-[#60A5FA]" />
                  <span>{userName ? userName.split(" ")[0] : "Conta"}</span>
                </Link>
                {userName && (
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={handleNavbarLogout}
                    title="Sair da conta"
                    className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1.5 border-l border-white/15 text-xs font-semibold text-slate-300 hover:bg-red-500/20 hover:text-red-200 transition disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5 text-slate-300" />
                    <span>Sair</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <a
                href={WHATSAPP_SUPPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200 transition"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#10B981]" />
                <span>WhatsApp</span>
              </a>

              {userName ? (
                <div className="inline-flex items-center rounded-xl bg-[#2563EB] shadow-[0_4px_16px_rgba(37,99,235,0.35)] overflow-hidden">
                  <Link
                    href="/conta"
                    className="whitespace-nowrap flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>{userName.split(" ")[0]}</span>
                  </Link>
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={handleNavbarLogout}
                    title="Sair da conta"
                    className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-2 border-l border-white/20 text-xs font-semibold text-blue-100 hover:bg-red-600 hover:text-white transition disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sair</span>
                  </button>
                </div>
              ) : (
                <Link
                  href="/conta"
                  className="whitespace-nowrap inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-[0_6px_20px_rgba(37,99,235,0.4)] transition-all duration-200"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Minha Conta / Entrar</span>
                </Link>
              )}
            </>
          )}
        </div>

        {/* Mobile Menu Trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="lg:hidden p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition"
          aria-label="Abrir menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#0B0F19] px-4 pt-3 pb-5 space-y-1.5 animate-fade-up">
          {activeNavLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-200 hover:bg-white/10 hover:text-white"
            >
              <span>{item.label}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#60A5FA]" />
            </Link>
          ))}
          <div className="pt-3 grid grid-cols-2 gap-2">
            {!isAdminStaff && (
              <a
                href={WHATSAPP_SUPPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileOpen(false)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-emerald-500/15 border border-emerald-500/35 text-emerald-300"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            )}
            <Link
              href="/conta"
              onClick={() => setMobileOpen(false)}
              className={`text-center py-2.5 rounded-xl text-xs font-bold bg-[#2563EB] text-white ${
                isAdminStaff && !userName ? "col-span-2" : ""
              }`}
            >
              {userName ? userName.split(" ")[0] : "Minha Conta / Entrar"}
            </Link>
            {userName && (
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleNavbarLogout}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-white/10 border border-white/15 text-slate-200 hover:bg-red-500/20"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair da Conta</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
