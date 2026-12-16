import React from "react";
import Link from "next/link";
import { SingCompactSymbol } from "./Navbar";
import {
  ShieldCheck,
  Mail,
  Phone,
  MapPin,
  Lock,
  Award,
  MessageCircle,
  Plane,
} from "lucide-react";

const WHATSAPP_URL =
  "https://wa.me/5548991807905?text=Ol%C3%A1%20Sing%20Turismo!%20Gostaria%20de%20falar%20com%20um%20especialista.";

export function Footer() {
  return (
    <footer className="bg-[#0B0F19] text-slate-400 border-t border-white/10">
      {/* Banner CTA Superior */}
      <div className="border-b border-white/10 bg-gradient-to-r from-[#2563EB]/10 via-transparent to-purple-600/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <SingCompactSymbol className="w-11 h-11 shrink-0" />
            <div>
              <h3 className="font-display text-lg font-extrabold text-white tracking-tight">
                Sing Viagens e Turismo — O Elo entre Pessoas e Eventos
              </h3>
              <p className="text-xs sm:text-sm text-slate-400">
                Passagens aéreas com comparativo real ao lado das companhias aéreas para shows, festivais e grandes destinos.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/pesquisa"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-display font-bold text-xs sm:text-sm transition shadow-[0_6px_24px_rgba(37,99,235,0.4)]"
            >
              <Plane className="w-4 h-4" />
              <span>Buscar e Comparar Passagens</span>
            </Link>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-display font-bold text-xs sm:text-sm hover:bg-emerald-500/25 transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Suporte WhatsApp</span>
            </a>
          </div>
        </div>
      </div>

      {/* Colunas Principais */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
        {/* Coluna 1: Identidade + Contato */}
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <SingCompactSymbol className="w-9 h-9" />
            <div>
              <div className="font-display text-base font-extrabold text-white leading-none">
                Sing<span className="text-[#60A5FA]">Turismo</span>
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">
                Agência Oficial de Viagens
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Especialistas em conectar você aos maiores shows, festivais, eventos esportivos e destinos do Brasil e do mundo com passagens aéreas comparadas lado a lado com as companhias aéreas.
          </p>
          <div className="pt-1 space-y-2 text-xs text-slate-300">
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 hover:text-emerald-400 transition"
            >
              <Phone className="w-3.5 h-3.5 text-[#10B981]" />
              <span className="tabular-nums">(48) 99180-7905 (WhatsApp)</span>
            </a>
            <a
              href="mailto:contato@singviagens.com.br"
              className="flex items-center gap-2 hover:text-blue-400 transition"
            >
              <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>contato@singviagens.com.br</span>
            </a>
            <div className="flex items-center gap-2 text-slate-400">
              <MapPin className="w-3.5 h-3.5 text-slate-500" />
              <span>São Paulo, SP • Emissão Nacional e Internacional</span>
            </div>
          </div>
        </div>

        {/* Coluna 2: Passagens & Modalidades */}
        <div>
          <h4 className="font-display text-xs font-bold uppercase tracking-wider text-white mb-4">
            Passagens & Eventos
          </h4>
          <ul className="space-y-2.5 text-xs">
            <li>
              <Link href="/pesquisa" className="hover:text-white transition">
                Buscar e Comparar Voos
              </Link>
            </li>
            <li>
              <Link
                href="/servicos/viagens-para-shows-e-eventos"
                className="hover:text-white transition"
              >
                Shows & Eventos
              </Link>
            </li>
            <li>
              <Link
                href="/servicos/passagens-aereas-inteligentes"
                className="hover:text-white transition"
              >
                Menor Tarifa Auditada
              </Link>
            </li>
            <li>
              <Link
                href="/servicos/hospedagens-e-pacotes-vip"
                className="hover:text-white transition"
              >
                Classe Executiva (até 40% off)
              </Link>
            </li>
            <li>
              <Link
                href="/servicos/viagens-corporativas-e-grupos"
                className="hover:text-white transition"
              >
                Grupos & Bandas
              </Link>
            </li>
          </ul>
        </div>

        {/* Coluna 3: Atendimento & Institucional */}
        <div>
          <h4 className="font-display text-xs font-bold uppercase tracking-wider text-white mb-4">
            Atendimento & Institucional
          </h4>
          <ul className="space-y-2.5 text-xs">
            <li>
              <Link href="/radar" className="hover:text-white transition">
                Radar de Melhores Datas
              </Link>
            </li>
            <li>
              <Link href="/sobre" prefetch={false} className="hover:text-white transition">
                Sobre a Sing Viagens
              </Link>
            </li>
            <li>
              <Link href="/contato" className="hover:text-white transition">
                Falar com Especialista
              </Link>
            </li>
            <li>
              <Link href="/faq" className="hover:text-white transition">
                Perguntas Frequentes (FAQ)
              </Link>
            </li>
            <li>
              <Link href="/blog" className="hover:text-white transition">
                Guias de Viagem & Shows
              </Link>
            </li>
          </ul>
        </div>

        {/* Coluna 4: Área do Cliente & Selos */}
        <div className="space-y-5">
          <div>
            <h4 className="font-display text-xs font-bold uppercase tracking-wider text-white mb-4">
              Área do Cliente & Legal
            </h4>
            <ul className="space-y-2.5 text-xs">
              <li>
                <Link href="/conta" className="hover:text-white transition">
                  Minha Conta & Histórico de Voos
                </Link>
              </li>
              <li>
                <Link href="/checkout" className="hover:text-white transition">
                  Checkout & Emissão Segura
                </Link>
              </li>
              <li>
                <Link href="/privacidade" className="hover:text-white transition">
                  Política de Privacidade (LGPD)
                </Link>
              </li>
              <li>
                <Link href="/termos" className="hover:text-white transition">
                  Termos de Uso e Cancelamento
                </Link>
              </li>
            </ul>
          </div>

          {/* Selos Cadastur + Segurança */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 flex items-center gap-2">
              <Award className="w-4 h-4 text-[#10B981] shrink-0" />
              <div>
                <div className="text-[10px] font-bold text-white leading-tight">
                  CADASTUR
                </div>
                <div className="text-[9px] text-slate-400">Agência Regular</div>
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#60A5FA] shrink-0" />
              <div>
                <div className="text-[10px] font-bold text-white leading-tight">
                  SSL 256-bit
                </div>
                <div className="text-[9px] text-slate-400">Emissão Oficial</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Rodapé Legal */}
      <div className="border-t border-white/10 py-6 px-4 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#10B981]" />
            <span>
              © {new Date().getFullYear()} Sing Viagens e Turismo. Todos os direitos reservados.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <span>Cadastur Ministério do Turismo</span>
            <span className="hidden sm:inline text-slate-700">•</span>
            <span>Localizador Oficial da Companhia Aérea</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
