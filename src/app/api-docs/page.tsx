"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, KeyRound, ExternalLink, ShieldCheck } from "lucide-react";

declare global {
  interface Window {
    SwaggerUIBundle?: any;
    SwaggerUIStandalonePreset?: any;
  }
}

export default function ApiDocsPage() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const cssId = "swagger-ui-dist-css";
    if (!document.getElementById(cssId)) {
      const link = document.createElement("link");
      link.id = cssId;
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css";
      document.head.appendChild(link);
    }

    const mountSwagger = () => {
      if (!window.SwaggerUIBundle) {
        setStatus("error");
        return;
      }
      window.SwaggerUIBundle({
        url: "/api/docs/openapi.json",
        dom_id: "#sing-swagger-ui",
        deepLinking: true,
        persistAuthorization: true,
        docExpansion: "list",
        defaultModelsExpandDepth: 1,
        filter: true,
        tryItOutEnabled: true,
        presets: [
          window.SwaggerUIBundle.presets.apis,
          window.SwaggerUIStandalonePreset,
        ].filter(Boolean),
      });
      setStatus("ready");
    };

    if (window.SwaggerUIBundle) {
      mountSwagger();
      return;
    }

    const scriptId = "swagger-ui-dist-bundle-js";
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src =
        "https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js";
      script.async = true;
      script.onload = () => mountSwagger();
      script.onerror = () => setStatus("error");
      document.body.appendChild(script);
    } else {
      script.addEventListener("load", mountSwagger);
    }
  }, []);

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F]">
      <section className="bg-[#0E1B24] text-[#E8E2D9] border-b border-[#BD9472]/35 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#BD9472]">
              <BookOpen className="w-4 h-4" />
              <span>OpenAPI 3.1 • Swagger Interativo</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
              Sing Viagens — Documentação Partner API v1
            </h1>
            <p className="text-xs sm:text-sm text-[#E8E2D9]/80 mt-1 max-w-2xl">
              Teste em tempo real os endpoints de cadastro em lote de grupos, passageiros frequentes e pesquisa automática de voos com disparo no WhatsApp. Clique em <strong>Authorize</strong> e cole sua chave <code className="text-[#BD9472]">sk_sing_...</code>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="/api/docs/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#BD9472]" />
              <span>openapi.json</span>
            </a>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#BD9472] hover:bg-[#D4AF8E] text-[#0E1B24] text-xs font-extrabold transition"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Gerar Chave de API (/admin)</span>
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="mb-4 rounded-xl bg-white border border-gray-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-700 shadow-sm">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Autenticação obrigatória via header{" "}
              <code className="px-1.5 py-0.5 rounded bg-gray-100 font-mono font-bold text-[#172C3B]">
                x-sing-api-key
              </code>{" "}
              ou{" "}
              <code className="px-1.5 py-0.5 rounded bg-gray-100 font-mono font-bold text-[#172C3B]">
                Authorization: Bearer sk_sing_...
              </code>
              . Chaves armazenadas em hash SHA-256 com Rate Limit por minuto.
            </span>
          </div>
        </div>

        {status === "loading" && (
          <div className="rounded-2xl bg-white border border-gray-200 p-8 text-center text-sm text-gray-600 shadow-sm">
            Carregando Swagger UI da Sing Viagens...
          </div>
        )}

        {status === "error" && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-6 text-sm text-amber-900 space-y-2">
            <p className="font-bold">
              Não foi possível carregar o script externo do Swagger UI neste navegador.
            </p>
            <p>
              Você ainda pode baixar ou importar a especificação OpenAPI 3.1 diretamente em{" "}
              <a
                href="/api/docs/openapi.json"
                className="underline font-mono font-bold"
              >
                /api/docs/openapi.json
              </a>{" "}
              (compatível com Postman, Insomnia e Swagger Editor).
            </p>
          </div>
        )}

        <div className="rounded-2xl bg-white border border-gray-200 shadow-sm overflow-hidden p-2 sm:p-4">
          <div id="sing-swagger-ui" />
        </div>
      </div>
    </div>
  );
}
