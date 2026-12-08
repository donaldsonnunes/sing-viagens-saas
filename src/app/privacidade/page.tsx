import React from "react";
import { ShieldCheck } from "lucide-react";
import { CookiePrefsButton } from "@/components/CookiePrefsButton";

export default function PrivacidadePage() {
  return (
    <div className="bg-[#F8FAFC] min-h-screen pb-20">
      <section className="bg-[#0B0F19] text-slate-200 py-14 border-b border-white/10">
        <div className="max-w-4xl mx-auto px-4 space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Adequação Integral à LGPD (Lei nº 13.709/2018)</span>
          </div>
          <h1 className="font-display text-3xl font-extrabold text-white">
            Política de Privacidade, Cookies e Proteção de Dados
          </h1>
        </div>
      </section>

      <section className="max-w-4xl mx-auto px-4 py-12">
        <div className="rounded-2xl bg-white border border-slate-200 p-8 space-y-6 text-sm text-slate-700 leading-relaxed shadow-xs">
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-[#0B0F19]">
              1. Coleta e Finalidade dos Dados Pessoais
            </h2>
            <p>
              A <strong>Sing Viagens e Turismo</strong> coleta os dados estritamente necessários para cotação, emissão de bilhetes aéreos junto às companhias (IATA/ANAC), reservas hoteleiras, alertas de queda de tarifas e manutenção do histórico de pesquisas e pedidos na Área do Cliente.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-bold text-[#0B0F19]">
              2. Cookies, Localização Aproximada e Inteligência de Navegação
            </h2>
            <p>
              Utilizamos cookies e armazenamento local divididos em três categorias controláveis pelo titular no banner de privacidade:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                <strong>Essenciais (sempre ativos):</strong> autenticação segura de sessão, proteção contra fraudes e funcionamento do buscador de voos e checkout.
              </li>
              <li>
                <strong>Analytics e Inteligência de Rotas (opcional):</strong> leitura de cidade/UF aproximada via cabeçalhos de rede (sem acesso ao GPS preciso do aparelho), parâmetros de campanha (UTM), rotas consultadas e Google Analytics 4 para sugerir aeroportos próximos e aprimorar tarifas.
              </li>
              <li>
                <strong>Marketing e Remarketing (opcional):</strong> ativação do Meta Pixel exclusivamente mediante consentimento expresso, para exibir ofertas pertinentes de shows, festivais e passagens aéreas.
              </li>
            </ul>
            <div className="pt-2">
              <CookiePrefsButton />
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-bold text-[#0B0F19]">
              3. Alertas Automáticos via WhatsApp Oficial (Meta Cloud API)
            </h2>
            <p>
              Ao cadastrar um Alerta de Tarifas informando seu WhatsApp, você concede opt-in específico para receber notificações automáticas sobre quedas de preço da rota e datas solicitadas. Você pode revogar o consentimento e cancelar os alertas a qualquer momento respondendo à mensagem ou solicitando pelo e-mail abaixo.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-bold text-[#0B0F19]">
              4. Dados de Menores de Idade em Emissões Aéreas
            </h2>
            <p>
              O tratamento de dados de crianças e adolescentes (como idade na data do voo e documento de identificação para embarque) é realizado exclusivamente mediante consentimento expresso dos pais ou responsáveis legais durante a pesquisa e checkout, em conformidade com o Art. 14 da LGPD e normas do CNJ/ANAC.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-bold text-[#0B0F19]">
              5. Direitos do Titular e Canal do Encarregado (DPO)
            </h2>
            <p>
              Você pode consultar, corrigir, exportar ou solicitar a exclusão dos seus dados pessoais e histórico de navegação a qualquer momento em sua conta ou pelo e-mail{" "}
              <strong>privacidade@singviagens.com.br</strong>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
