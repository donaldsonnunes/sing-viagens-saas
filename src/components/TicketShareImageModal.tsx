"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  ClipboardCopy,
  Download,
  Image as ImageIcon,
  MessageCircle,
  Share2,
  X,
} from "lucide-react";
import { formatWhatsAppE164 } from "@/lib/travelDemandCrm";

export interface TicketCardRenderInput {
  pnr: string;
  recipientName: string;
  recipientPhone: string;
  passengerNames: string[];
  airline: string;
  flightCode: string;
  returnAirline?: string;
  returnFlightCode?: string;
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
  baggageSummary?: string;
  outboundStopsLabel?: string;
  returnStopsLabel?: string;
}

const SING_LOGO_SVG = `<svg viewBox="0 0 128 128" width="128" height="128" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0B151D"/>
      <stop offset="60%" stop-color="#172C3B"/>
      <stop offset="100%" stop-color="#0E1B24"/>
    </linearGradient>
    <linearGradient id="copper" x1="20" y1="108" x2="108" y2="20" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#A87C58"/>
      <stop offset="50%" stop-color="#BD9472"/>
      <stop offset="100%" stop-color="#E8C9A9"/>
    </linearGradient>
    <linearGradient id="silver" x1="28" y1="96" x2="88" y2="34" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#E8E2D9"/>
      <stop offset="100%" stop-color="#FFFFFF"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="28" fill="url(#bg)" stroke="#BD9472" stroke-width="4"/>
  <path d="M32 94 C18 86, 22 68, 44 64 C66 60, 74 78, 56 92 C40 104, 20 96, 24 78" stroke="url(#copper)" stroke-width="11" stroke-linecap="round" fill="none"/>
  <path d="M58 88 C74 76, 66 62, 44 56 C24 50, 26 34, 78 24" stroke="url(#silver)" stroke-width="9" stroke-linecap="round" fill="none"/>
  <path d="M28 48 C22 36, 42 26, 80 22" stroke="url(#copper)" stroke-width="6.5" stroke-linecap="round" fill="none"/>
  <g transform="translate(76, 10) rotate(-18)">
    <path d="M2 16 L30 8 L18 18 L22 28 L14 20 L4 22 L8 17 Z" fill="url(#copper)"/>
  </g>
  <path d="M94 58 C85.2 58 78 65.2 78 74 C78 85.5 94 100 94 100 C94 100 110 85.5 110 74 C110 65.2 102.8 58 94 58 Z" fill="url(#copper)"/>
  <circle cx="94" cy="73" r="6.5" fill="#0E1B24"/>
</svg>`;

function formatDateBr(iso?: string): string {
  const s = String(iso || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  }
  return s || "—";
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

async function renderTicketCardToBlob(
  data: TicketCardRenderInput
): Promise<{ dataUrl: string; blob: Blob }> {
  const hasReturn = Boolean(data.returnDate);
  const width = 1080;
  const paxShown = data.passengerNames.slice(0, 6);
  const extraPaxHeight = Math.max(0, paxShown.length - 1) * 42;
  const baggageBarHeight = 86;
  const height = (hasReturn ? 1320 : 1030) + extraPaxHeight + baggageBarHeight;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas não suportado.");

  // Fundo premium escuro nas bordas
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#0B151D");
  bgGrad.addColorStop(0.5, "#132634");
  bgGrad.addColorStop(1, "#0B151D");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Cartão principal
  const cardX = 48;
  const cardY = 48;
  const cardW = width - 96;
  const cardH = height - 96;

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 40);
  ctx.fillStyle = "#FAF8F5";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(189, 148, 114, 0.65)";
  ctx.stroke();

  // Cabeçalho do Cartão (Navy + Logo Sing Viagens)
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, 225, 40);
  ctx.clip();
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 225);
  headerGrad.addColorStop(0, "#0E1B24");
  headerGrad.addColorStop(1, "#1B3447");
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cardX, cardY, cardW, 225);
  ctx.restore();

  // Faixa inferior reta do header
  ctx.fillStyle = "#142938";
  ctx.fillRect(cardX, cardY + 185, cardW, 40);
  ctx.fillStyle = "#BD9472";
  ctx.fillRect(cardX, cardY + 223, cardW, 4);

  // Logo SVG oficial da Sing Viagens
  try {
    const logoImg = await loadSvgImage(SING_LOGO_SVG);
    ctx.drawImage(logoImg, cardX + 46, cardY + 46, 128, 128);
  } catch {
    // fallback silencioso se imagem falhar
  }

  // Wordmark SingTurismo
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 46px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Sing", cardX + 198, cardY + 106);
  const singWidth = ctx.measureText("Sing").width;
  ctx.fillStyle = "#BD9472";
  ctx.fillText("Turismo", cardX + 198 + singWidth, cardY + 106);

  ctx.fillStyle = "#E8E2D9";
  ctx.font = "700 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("PASSAGENS AÉREAS & EVENTOS", cardX + 200, cardY + 142);

  // Pill "BILHETE OFICIAL"
  drawRoundedRect(ctx, cardX + cardW - 292, cardY + 80, 246, 52, 26);
  ctx.fillStyle = "rgba(189, 148, 114, 0.18)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#BD9472";
  ctx.stroke();
  ctx.fillStyle = "#E8C9A9";
  ctx.font = "800 18px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("BILHETE OFICIAL", cardX + cardW - 169, cardY + 112);
  ctx.textAlign = "left";

  // Bloco Localizador Oficial (PNR)
  let y = cardY + 265;
  drawRoundedRect(ctx, cardX + 44, y, cardW - 88, 142, 26);
  ctx.fillStyle = "#0E1B24";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#BD9472";
  ctx.stroke();

  ctx.fillStyle = "#BD9472";
  ctx.font = "800 20px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("CÓDIGO LOCALIZADOR OFICIAL (PNR)", width / 2, y + 46);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 62px 'Consolas', 'Courier New', monospace";
  ctx.fillText(String(data.pnr || "—").toUpperCase(), width / 2, y + 114);
  ctx.textAlign = "left";

  // Bloco Passageiro(s)
  y += 172;
  const paxBoxH = 98 + extraPaxHeight;
  drawRoundedRect(ctx, cardX + 44, y, cardW - 88, paxBoxH, 24);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#E4E4E7";
  ctx.stroke();

  ctx.fillStyle = "#71717A";
  ctx.font = "800 18px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    paxShown.length > 1 ? "PASSAGEIROS CONFIRMADOS" : "PASSAGEIRO",
    cardX + 74,
    y + 38
  );

  ctx.fillStyle = "#0E1B24";
  ctx.font = "800 28px 'Segoe UI', Arial, sans-serif";
  paxShown.forEach((pName, idx) => {
    ctx.fillText(pName.toUpperCase(), cardX + 74, y + 76 + idx * 42);
  });

  // Helper para desenhar cartão de trecho (Ida ou Volta)
  const drawFlightLeg = (
    topY: number,
    badgeLabel: string,
    dateIso: string,
    fromIata: string,
    fromCity: string,
    toIata: string,
    toCity: string,
    airlineName: string,
    flightNum: string,
    depTime?: string,
    arrTime?: string,
    stopsLabel?: string
  ) => {
    const legH = 260;
    drawRoundedRect(ctx, cardX + 44, topY, cardW - 88, legH, 26);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#E4E4E7";
    ctx.stroke();

    // Header do trecho
    ctx.fillStyle = "#BD9472";
    ctx.font = "800 20px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(`${badgeLabel}  •  ${formatDateBr(dateIso)}`, cardX + 74, topY + 42);

    // Origem IATA + Cidade
    ctx.fillStyle = "#0E1B24";
    ctx.font = "900 58px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(fromIata.toUpperCase(), cardX + 74, topY + 112);

    ctx.fillStyle = "#52525B";
    ctx.font = "600 21px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(fromCity.slice(0, 24), cardX + 74, topY + 144);

    // Seta / Linha central
    ctx.strokeStyle = "#BD9472";
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(cardX + 310, topY + 95);
    ctx.lineTo(cardX + cardW - 350, topY + 95);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#BD9472";
    ctx.font = "800 32px 'Segoe UI', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("✈", width / 2, topY + 106);

    if (stopsLabel) {
      ctx.fillStyle = "#0F766E";
      ctx.font = "700 18px 'Segoe UI', Arial, sans-serif";
      ctx.fillText(stopsLabel.slice(0, 30), width / 2, topY + 140);
    }

    // Destino IATA + Cidade
    ctx.textAlign = "right";
    ctx.fillStyle = "#0E1B24";
    ctx.font = "900 58px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(toIata.toUpperCase(), cardX + cardW - 74, topY + 112);

    ctx.fillStyle = "#52525B";
    ctx.font = "600 21px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(toCity.slice(0, 24), cardX + cardW - 74, topY + 144);
    ctx.textAlign = "left";

    // Faixa inferior Laranja Negrito com Cia Aérea, Voo e Horário exato
    drawRoundedRect(ctx, cardX + 68, topY + 170, cardW - 136, 66, 16);
    ctx.fillStyle = "#FFF7ED";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#FDBA74";
    ctx.stroke();

    const timeText =
      depTime && arrTime
        ? `${depTime} → ${arrTime}`
        : depTime
        ? `Saída ${depTime}`
        : "Consulte horário no app da Cia";

    ctx.fillStyle = "#C2410C";
    ctx.font = "800 24px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(`${airlineName}  •  Voo ${flightNum}`, cardX + 92, topY + 211);

    ctx.textAlign = "right";
    ctx.fillStyle = "#EA580C";
    ctx.font = "900 27px 'Consolas', 'Courier New', monospace";
    ctx.fillText(`🕒 ${timeText}`, cardX + cardW - 92, topY + 212);
    ctx.textAlign = "left";

    return legH;
  };

  const cleanFromCity = (data.originCity || data.origin).replace(/\s*\([A-Z]{3}\)\s*/g, "");
  const cleanToCity = (data.destinationCity || data.destination).replace(/\s*\([A-Z]{3}\)\s*/g, "");
  const outFlight = data.flightCode.includes("/")
    ? data.flightCode.split("/")[0].trim()
    : data.flightCode;
  const retFlight =
    data.returnFlightCode ||
    (data.flightCode.includes("/")
      ? data.flightCode.split("/")[1].trim()
      : data.flightCode);

  y += paxBoxH + 28;
  y += drawFlightLeg(
    y,
    "1. VOO DE IDA",
    data.departureDate,
    data.origin,
    cleanFromCity,
    data.destination,
    cleanToCity,
    data.airline,
    outFlight,
    data.outboundDepartureTime,
    data.outboundArrivalTime,
    data.outboundStopsLabel
  );

  if (hasReturn && data.returnDate) {
    y += 26;
    y += drawFlightLeg(
      y,
      "2. VOO DE VOLTA",
      data.returnDate,
      data.destination,
      cleanToCity,
      data.origin,
      cleanFromCity,
      data.returnAirline || data.airline,
      retFlight,
      data.returnDepartureTime,
      data.returnArrivalTime,
      data.returnStopsLabel
    );
  }

  // Faixa de Franquia de Bagagem Inclusa
  y += 24;
  drawRoundedRect(ctx, cardX + 44, y, cardW - 88, 66, 18);
  ctx.fillStyle = "#F0FDF4";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#86EFAC";
  ctx.stroke();

  ctx.fillStyle = "#166534";
  ctx.font = "800 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    `🧳 BAGAGEM: ${(
      data.baggageSummary || "Mala de mão 10kg + item pessoal"
    ).slice(0, 62)}`,
    cardX + 74,
    y + 41
  );

  // Rodapé elegante
  const footerY = cardY + cardH - 96;
  ctx.strokeStyle = "#E4E4E7";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX + 48, footerY - 18);
  ctx.lineTo(cardX + cardW - 48, footerY - 18);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#3F3F46";
  ctx.font = "600 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    "Acompanhe seu voo e faça check-in no app da companhia aérea usando o localizador acima.",
    width / 2,
    footerY + 14
  );

  ctx.fillStyle = "#172C3B";
  ctx.font = "800 22px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    "Suporte humano direto pelo WhatsApp  •  www.singviagens.com.br",
    width / 2,
    footerY + 52
  );
  ctx.textAlign = "left";

  const dataUrl = canvas.toDataURL("image/png");
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Falha ao gerar PNG."));
    }, "image/png");
  });

  return { dataUrl, blob };
}

export function TicketShareImageModal({
  ticketData,
  onClose,
}: {
  ticketData: TicketCardRenderInput;
  onClose: () => void;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [copiedImg, setCopiedImg] = useState(false);
  const [copiedPnr, setCopiedPnr] = useState(false);

  const pnrClean = String(ticketData.pnr || "").trim().toUpperCase();
  const targetPhone = formatWhatsAppE164(ticketData.recipientPhone);
  const pnrOnlyWhatsAppUrl =
    targetPhone && pnrClean
      ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(pnrClean)}`
      : "";

  useEffect(() => {
    let active = true;
    renderTicketCardToBlob(ticketData)
      .then(({ dataUrl, blob }) => {
        if (!active) return;
        setImageUrl(dataUrl);
        setImageBlob(blob);
      })
      .catch(() => {
        if (active) setStatusMsg("Não foi possível gerar a imagem do bilhete.");
      });
    return () => {
      active = false;
    };
  }, [ticketData]);

  const safeFilename = `SingViagens-${pnrClean || "BILHETE"}-${ticketData.recipientName
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .slice(0, 24)}.png`;

  const handleCopyImageToClipboard = async () => {
    if (!imageBlob) return;
    setStatusMsg("");
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof ClipboardItem !== "undefined"
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": imageBlob }),
        ]);
        setCopiedImg(true);
        setStatusMsg(
          "Imagem copiada! Agora abra a conversa no WhatsApp Web e aperte Ctrl+V para colar."
        );
        setTimeout(() => setCopiedImg(false), 3000);
        return;
      }
      setStatusMsg(
        "Seu navegador não permite copiar imagem direto. Clique em 'Baixar PNG' ou 'Compartilhar Imagem'."
      );
    } catch {
      setStatusMsg(
        "Não foi possível copiar a imagem automaticamente. Use 'Baixar PNG' ou 'Compartilhar Imagem'."
      );
    }
  };

  const handleShareNativeImage = async () => {
    if (!imageBlob) return;
    setStatusMsg("");
    try {
      const file = new File([imageBlob], safeFilename, { type: "image/png" });
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({
          title: `Bilhete Sing Viagens — ${pnrClean}`,
          files: [file],
        });
        setStatusMsg("Imagem compartilhada! Agora envie o localizador separado abaixo.");
        return;
      }
      await handleCopyImageToClipboard();
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setStatusMsg("Use 'Copiar Imagem' ou 'Baixar PNG' para anexar no WhatsApp.");
      }
    }
  };

  const handleDownloadPng = () => {
    if (!imageUrl) return;
    const a = document.createElement("a");
    a.href = imageUrl;
    a.download = safeFilename;
    a.click();
  };

  const handleCopyPnrOnly = () => {
    if (!pnrClean) return;
    navigator.clipboard?.writeText(pnrClean);
    setCopiedPnr(true);
    setStatusMsg(`Localizador "${pnrClean}" copiado!`);
    setTimeout(() => setCopiedPnr(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white border-2 border-[#BD9472] shadow-2xl">
        <div className="sticky top-0 z-10 bg-[#0E1B24] text-white px-5 py-4 flex items-center justify-between border-b border-[#BD9472]/40">
          <div className="flex items-center gap-2.5">
            <ImageIcon className="w-5 h-5 text-[#BD9472]" />
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-[#BD9472] font-bold">
                Bilhete Visual VIP • Logo Sing Viagens + Horários
              </div>
              <h3 className="text-sm sm:text-base font-extrabold">
                Envio para {ticketData.recipientName} ({ticketData.recipientPhone || "Sem telefone"})
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Passo 1: Imagem do Bilhete */}
          <div className="rounded-xl bg-[#FAF8F5] border border-zinc-200 p-4 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#172C3B]">
              1. Imagem do Bilhete (com Logo Sing + Horários dos Voos)
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleShareNativeImage}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition shadow-sm disabled:opacity-50"
              >
                <Share2 className="w-4 h-4" />
                <span>Compartilhar Imagem (WhatsApp / Celular)</span>
              </button>

              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleCopyImageToClipboard}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-[#BD9472] text-xs font-extrabold transition shadow-sm disabled:opacity-50"
              >
                {copiedImg ? <Check className="w-4 h-4 text-emerald-400" /> : <ClipboardCopy className="w-4 h-4" />}
                <span>{copiedImg ? "Imagem Copiada! (Ctrl+V)" : "Copiar Imagem (Ctrl+V Zap Web)"}</span>
              </button>

              <button
                type="button"
                disabled={!imageUrl}
                onClick={handleDownloadPng}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-zinc-300 hover:bg-zinc-100 text-[#172C3B] text-xs font-bold transition disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>Baixar PNG</span>
              </button>
            </div>
          </div>

          {/* Passo 2: Somente o Localizador separado como texto */}
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-950">
                  2. Enviar Somente o Localizador Separado (Texto para 1 toque)
                </div>
                <p className="text-[11px] text-emerald-800">
                  Facilita para o cliente copiar o código direto no WhatsApp e colar no app da cia aérea.
                </p>
              </div>
              <code className="px-3.5 py-1.5 rounded-xl bg-[#0E1B24] text-[#BD9472] font-mono text-base font-black tracking-widest">
                {pnrClean || "—"}
              </code>
            </div>

            <div className="flex flex-wrap gap-2">
              {pnrOnlyWhatsAppUrl && (
                <a
                  href={pnrOnlyWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Enviar Só Localizador no Zap ({pnrClean})</span>
                </a>
              )}
              <button
                type="button"
                onClick={handleCopyPnrOnly}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-950 text-xs font-bold transition"
              >
                {copiedPnr ? <Check className="w-4 h-4 text-emerald-600" /> : <ClipboardCopy className="w-4 h-4" />}
                <span>{copiedPnr ? "Localizador Copiado!" : "Copiar Só Localizador"}</span>
              </button>
            </div>
          </div>

          {statusMsg && (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs font-bold text-sky-900">
              {statusMsg}
            </div>
          )}

          {/* Prévia da Imagem PNG Gerada */}
          <div className="rounded-xl bg-zinc-900 p-3 flex justify-center">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={`Bilhete Sing Viagens ${pnrClean}`}
                className="max-h-[540px] w-auto rounded-xl shadow-lg border border-white/10"
              />
            ) : (
              <div className="py-16 text-xs text-zinc-400">
                Gerando imagem PNG do bilhete com a logo Sing Viagens...
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
