"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  ClipboardCopy,
  Download,
  Image as ImageIcon,
  MessageCircle,
  Send,
  Share2,
  X,
} from "lucide-react";
import { formatWhatsAppE164 } from "@/lib/travelDemandCrm";
import type { AssistedQuoteHotelInclusion } from "@/lib/assistedQuotes";

export interface QuoteProposalCardInput {
  id: string;
  customerName: string;
  customerPhone?: string;
  consultantName?: string;
  origin: string;
  destination: string;
  originCity?: string;
  destinationCity?: string;
  tripType: "ROUND_TRIP" | "ONE_WAY";
  departureDate: string;
  returnDate?: string | null;
  airline?: string;
  flightCode?: string;
  outboundDepartureTime?: string;
  outboundArrivalTime?: string;
  returnAirline?: string;
  returnFlightCode?: string;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
  passengersSummary: string;
  cabinClass?: string;
  baggageSummary?: string;
  hotelInclusion?: AssistedQuoteHotelInclusion | null;
  singTotalPrice: number;
  airlineDirectReferencePrice?: number;
  savingsAmount?: number;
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

function formatDateBr(iso?: string | null): string {
  const s = String(iso || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  }
  return s || "—";
}

function formatBrl(v: number): string {
  return Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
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

async function renderQuoteProposalToBlob(
  data: QuoteProposalCardInput
): Promise<{ dataUrl: string; blob: Blob }> {
  const hotel =
    data.hotelInclusion &&
    data.hotelInclusion.included &&
    data.hotelInclusion.hotelName
      ? data.hotelInclusion
      : null;
  const isOnlyHotel = Boolean(hotel?.onlyHotel);
  const hasReturn =
    !isOnlyHotel && data.tripType === "ROUND_TRIP" && Boolean(data.returnDate);
  const width = 1080;
  let height = isOnlyHotel ? 1140 : hasReturn ? 1515 : 1245;
  if (hotel && !isOnlyHotel) {
    height += 224;
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas não suportado.");

  // Fundo premium escuro
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#0B151D");
  bgGrad.addColorStop(0.5, "#172C3B");
  bgGrad.addColorStop(1, "#0E1B24");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Cartão principal
  const cardX = 44;
  const cardY = 44;
  const cardW = width - 88;
  const cardH = height - 88;

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = "#FAF8F5";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#BD9472";
  ctx.stroke();

  // Cabeçalho Dark Navy
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, 215, 36);
  ctx.clip();
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 215);
  headerGrad.addColorStop(0, "#0B151D");
  headerGrad.addColorStop(1, "#172C3B");
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cardX, cardY, cardW, 215);
  ctx.restore();

  ctx.fillStyle = "#BD9472";
  ctx.fillRect(cardX, cardY + 211, cardW, 4);

  try {
    const logoImg = await loadSvgImage(SING_LOGO_SVG);
    ctx.drawImage(logoImg, cardX + 44, cardY + 46, 120, 120);
  } catch {
    // Segue sem logo
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 40px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("SING VIAGENS", cardX + 186, cardY + 96);

  ctx.fillStyle = "#BD9472";
  ctx.font = "700 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    isOnlyHotel
      ? "COTAÇÃO PERSONALIZADA DE HOSPEDAGEM"
      : hotel
      ? "PACOTE EXCLUSIVO — VOO + HOSPEDAGEM"
      : "COTAÇÃO PERSONALIZADA DE PASSAGEM",
    cardX + 186,
    cardY + 132
  );

  ctx.fillStyle = "#E8E2D9";
  ctx.font = "600 18px 'Consolas', 'Courier New', monospace";
  ctx.fillText(`PROTOCOLO ${data.id}`, cardX + 186, cardY + 164);

  // Badge Cliente + Passageiros
  let y = cardY + 244;
  drawRoundedRect(ctx, cardX + 44, y, cardW - 88, 108, 22);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#E4E4E7";
  ctx.stroke();

  const cabinLabel =
    data.cabinClass === "BUSINESS"
      ? "Executiva (Business)"
      : data.cabinClass === "PREMIUM_ECONOMY"
      ? "Premium Economy"
      : "Econômica";

  ctx.fillStyle = "#71717A";
  ctx.font = "800 17px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("PREPARADA EXCLUSIVAMENTE PARA", cardX + 72, y + 36);

  ctx.fillStyle = "#0E1B24";
  ctx.font = "800 30px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    String(data.customerName || "Cliente VIP").slice(0, 34).toUpperCase(),
    cardX + 72,
    y + 78
  );

  ctx.textAlign = "right";
  ctx.fillStyle = "#BD9472";
  ctx.font = "800 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(data.passengersSummary, cardX + cardW - 72, y + 48);
  ctx.fillStyle = "#52525B";
  ctx.font = "700 18px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    isOnlyHotel
      ? `Destino: ${(data.destinationCity || data.destination).slice(0, 24)}`
      : `Classe ${cabinLabel}`,
    cardX + cardW - 72,
    y + 80
  );
  ctx.textAlign = "left";

  // Helper Trecho
  const drawLeg = (
    topY: number,
    badge: string,
    dateIso: string,
    fromIata: string,
    fromCity: string,
    toIata: string,
    toCity: string,
    airlineName: string,
    flightNum: string,
    depTime?: string,
    arrTime?: string
  ) => {
    const legH = 236;
    drawRoundedRect(ctx, cardX + 44, topY, cardW - 88, legH, 24);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#E4E4E7";
    ctx.stroke();

    ctx.fillStyle = "#BD9472";
    ctx.font = "800 19px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(`${badge}  •  ${formatDateBr(dateIso)}`, cardX + 72, topY + 38);

    ctx.fillStyle = "#0E1B24";
    ctx.font = "900 54px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(fromIata.toUpperCase(), cardX + 72, topY + 102);

    ctx.fillStyle = "#52525B";
    ctx.font = "600 19px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(fromCity.slice(0, 24), cardX + 72, topY + 132);

    ctx.strokeStyle = "#BD9472";
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(cardX + 310, topY + 88);
    ctx.lineTo(cardX + cardW - 340, topY + 88);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#BD9472";
    ctx.font = "800 30px 'Segoe UI', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("✈", width / 2, topY + 98);

    ctx.textAlign = "right";
    ctx.fillStyle = "#0E1B24";
    ctx.font = "900 54px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(toIata.toUpperCase(), cardX + cardW - 72, topY + 102);

    ctx.fillStyle = "#52525B";
    ctx.font = "600 19px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(toCity.slice(0, 24), cardX + cardW - 72, topY + 132);
    ctx.textAlign = "left";

    // Faixa laranja de horários
    drawRoundedRect(ctx, cardX + 68, topY + 154, cardW - 136, 60, 14);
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
        : "Horário a confirmar";

    ctx.fillStyle = "#C2410C";
    ctx.font = "800 22px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(
      `${airlineName || "Cia Aérea"}${flightNum ? `  •  Voo ${flightNum}` : ""}`,
      cardX + 90,
      topY + 192
    );

    ctx.textAlign = "right";
    ctx.fillStyle = "#EA580C";
    ctx.font = "900 25px 'Consolas', 'Courier New', monospace";
    ctx.fillText(`🕒 ${timeText}`, cardX + cardW - 90, topY + 193);
    ctx.textAlign = "left";

    return legH;
  };

  const cleanFrom = (data.originCity || data.origin).replace(/\s*\([A-Z]{3}\)\s*/g, "");
  const cleanTo = (data.destinationCity || data.destination).replace(
    /\s*\([A-Z]{3}\)\s*/g,
    ""
  );

  y += 132;
  if (!isOnlyHotel) {
    y += drawLeg(
      y,
      "1. VOO DE IDA",
      data.departureDate,
      data.origin,
      cleanFrom,
      data.destination,
      cleanTo,
      data.airline || "Cia Aérea",
      data.flightCode || "",
      data.outboundDepartureTime,
      data.outboundArrivalTime
    );

    if (hasReturn && data.returnDate) {
      y += 24;
      y += drawLeg(
        y,
        "2. VOO DE VOLTA",
        data.returnDate,
        data.destination,
        cleanTo,
        data.origin,
        cleanFrom,
        data.returnAirline || data.airline || "Cia Aérea",
        data.returnFlightCode || "",
        data.returnDepartureTime,
        data.returnArrivalTime
      );
    }

    // Faixa de Franquia de Bagagem (destaque obrigatório em todos os comunicados aéreos)
    y += 20;
    const rawBaggage = String(data.baggageSummary || "").trim();
    const baggageText =
      rawBaggage ||
      (data.cabinClass === "BUSINESS"
        ? "1 item pessoal + 1 mala de mão (10kg) + 2 malas despachadas (23kg)"
        : data.cabinClass === "PREMIUM_ECONOMY"
        ? "1 item pessoal + 1 mala de mão (10kg) + 1 mala despachada (23kg)"
        : "1 item pessoal + 1 mala de mão (até 10kg) • Sem mala despachada (23kg)");
    const bagLower = baggageText.toLowerCase();
    const hasCheckedBag =
      /\b[1-9]\s*(mala|bagagem|malas|bagagens)\s*despachad/i.test(baggageText) &&
      !bagLower.includes("sem mala despachada") &&
      !bagLower.includes("sem bagagem despachada") &&
      !bagLower.includes("não inclusa");

    const bagBoxH = 76;
    drawRoundedRect(ctx, cardX + 44, y, cardW - 88, bagBoxH, 20);
    ctx.fillStyle = hasCheckedBag ? "#ECFDF5" : "#FFFBEB";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = hasCheckedBag ? "#34D399" : "#FCD34D";
    ctx.stroke();

    ctx.fillStyle = hasCheckedBag ? "#065F46" : "#92400E";
    ctx.font = "800 15px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(
      hasCheckedBag
        ? "🧳 FRANQUIA DE BAGAGEM INCLUSA NESTA COTAÇÃO"
        : "🎒 FRANQUIA DE BAGAGEM CONSIDERADA NESTA COTAÇÃO",
      cardX + 70,
      y + 27
    );

    ctx.fillStyle = "#0E1B24";
    ctx.font = "700 19px 'Segoe UI', Arial, sans-serif";
    const maxBagChars = 76;
    const displayBaggage =
      baggageText.length > maxBagChars
        ? `${baggageText.slice(0, maxBagChars - 1)}…`
        : baggageText;
    ctx.fillText(displayBaggage, cardX + 70, y + 56);
    y += bagBoxH;
  }

  // Bloco de Hospedagem Inclusa (quando houver Hotel ou Pacote Voo + Hotel)
  if (hotel) {
    if (!isOnlyHotel) {
      y += 22;
    }
    const hotelBoxH = isOnlyHotel ? 270 : 202;
    drawRoundedRect(ctx, cardX + 44, y, cardW - 88, hotelBoxH, 24);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#BD9472";
    ctx.stroke();

    const starsBadge =
      hotel.stars && hotel.stars > 0 ? `  •  ${"★".repeat(hotel.stars)}` : "";
    const ratingBadge =
      hotel.rating && hotel.rating > 0 ? `  •  Nota ${hotel.rating.toFixed(1)}/5` : "";

    ctx.fillStyle = "#BD9472";
    ctx.font = "800 18px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(
      `🏨 ${isOnlyHotel ? "HOSPEDAGEM SELECIONADA" : "HOSPEDAGEM INCLUSA NO PACOTE"}${starsBadge}${ratingBadge}`,
      cardX + 72,
      y + 38
    );

    ctx.fillStyle = "#0E1B24";
    ctx.font = isOnlyHotel
      ? "900 34px 'Segoe UI', Arial, sans-serif"
      : "900 28px 'Segoe UI', Arial, sans-serif";
    const cleanHotelTitle =
      hotel.hotelName.length > 44
        ? `${hotel.hotelName.slice(0, 43)}…`
        : hotel.hotelName;
    ctx.fillText(cleanHotelTitle, cardX + 72, y + (isOnlyHotel ? 86 : 78));

    const subLoc =
      hotel.locationLabel || cleanTo || data.destinationCity || data.destination;
    ctx.fillStyle = "#52525B";
    ctx.font = "600 18px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(
      `${subLoc.slice(0, 48)}  •  ${hotel.roomsCount} quarto${
        hotel.roomsCount > 1 ? "s" : ""
      } (${hotel.roomType.slice(0, 26)})`,
      cardX + 72,
      y + (isOnlyHotel ? 120 : 108)
    );

    // Faixa de Check-in / Check-out & Benefícios
    const barY = y + (isOnlyHotel ? 148 : 126);
    const barH = isOnlyHotel ? 96 : 58;
    drawRoundedRect(ctx, cardX + 68, barY, cardW - 136, barH, 14);
    ctx.fillStyle = "#FAF8F5";
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = "#E4D5C5";
    ctx.stroke();

    const inStr = formatDateBr(hotel.checkInDate || data.departureDate);
    const outStr = formatDateBr(hotel.checkOutDate || data.returnDate);
    ctx.fillStyle = "#0E1B24";
    ctx.font = "800 20px 'Consolas', 'Courier New', monospace";
    ctx.fillText(
      `📅 ${inStr} → ${outStr} (${hotel.nightsCount} diária${
        hotel.nightsCount > 1 ? "s" : ""
      })`,
      cardX + 88,
      barY + (isOnlyHotel ? 38 : 37)
    );

    const perksText = `${
      hotel.breakfastIncluded ? "☕ Café incluso" : "Sem café incluso"
    }${hotel.freeCancellation ? "  •  ✓ Cancelamento grátis" : ""}`;

    if (isOnlyHotel) {
      ctx.fillStyle = "#065F46";
      ctx.font = "800 19px 'Segoe UI', Arial, sans-serif";
      ctx.fillText(perksText, cardX + 88, barY + 74);
    } else {
      ctx.textAlign = "right";
      ctx.fillStyle = "#065F46";
      ctx.font = "800 17px 'Segoe UI', Arial, sans-serif";
      ctx.fillText(perksText, cardX + cardW - 88, barY + 36);
      ctx.textAlign = "left";
    }

    y += hotelBoxH;
  }

  // Bloco Destaque de Preço & Economia Sing Viagens
  y += 28;
  const priceBoxH = 235;
  drawRoundedRect(ctx, cardX + 44, y, cardW - 88, priceBoxH, 28);
  const priceGrad = ctx.createLinearGradient(cardX + 44, y, cardX + cardW - 44, y + priceBoxH);
  priceGrad.addColorStop(0, "#0E1B24");
  priceGrad.addColorStop(1, "#172C3B");
  ctx.fillStyle = priceGrad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#BD9472";
  ctx.stroke();

  const singPrice = Number(data.singTotalPrice || 0);
  const refPrice = Number(data.airlineDirectReferencePrice || 0);
  const savings =
    data.savingsAmount && data.savingsAmount > 0
      ? Number(data.savingsAmount)
      : refPrice > singPrice
      ? Math.round((refPrice - singPrice) * 100) / 100
      : 0;
  const pctOff =
    refPrice > singPrice && refPrice > 0
      ? Math.round((savings / refPrice) * 100)
      : 0;

  ctx.textAlign = "center";
  ctx.fillStyle = "#BD9472";
  ctx.font = "800 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    isOnlyHotel
      ? "CONDIÇÃO EXCLUSIVA SING — HOSPEDAGEM (TAXAS INCLUSAS)"
      : hotel
      ? "CONDIÇÃO EXCLUSIVA SING — VOO + HOSPEDAGEM (TAXAS INCLUSAS)"
      : "CONDIÇÃO EXCLUSIVA SING VIAGENS (TAXAS INCLUSAS)",
    width / 2,
    y + 44
  );

  if (refPrice > singPrice) {
    const refText = isOnlyHotel
      ? `Tarifa pública no Hotel: ${formatBrl(refPrice)}`
      : hotel
      ? `Valor médio Cia + Hotel: ${formatBrl(refPrice)}`
      : `Valor médio na Cia Aérea: ${formatBrl(refPrice)}`;
    ctx.fillStyle = "#A1A1AA";
    ctx.font = "700 23px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(refText, width / 2, y + 84);
    const metrics = ctx.measureText(refText);
    ctx.strokeStyle = "#F87171";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(width / 2 - metrics.width / 2, y + 77);
    ctx.lineTo(width / 2 + metrics.width / 2, y + 77);
    ctx.stroke();
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 66px 'Consolas', 'Courier New', monospace";
  ctx.fillText(formatBrl(singPrice), width / 2, y + 154);

  if (savings > 0) {
    drawRoundedRect(ctx, width / 2 - 260, y + 174, 520, 44, 22);
    ctx.fillStyle = "#10B981";
    ctx.fill();
    ctx.fillStyle = "#06281E";
    ctx.font = "900 22px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(
      `VOCÊ ECONOMIZA ${formatBrl(savings)}${pctOff > 0 ? ` (${pctOff}% OFF)` : ""}`,
      width / 2,
      y + 204
    );
  }
  ctx.textAlign = "left";

  // Rodapé com Consultor Originador
  const footerY = cardY + cardH - 86;
  ctx.strokeStyle = "#E4E4E7";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX + 48, footerY - 18);
  ctx.lineTo(cardX + cardW - 48, footerY - 18);
  ctx.stroke();

  ctx.fillStyle = "#52525B";
  ctx.font = "600 18px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    "Tarifas dinâmicas sujeitas à disponibilidade no momento da emissão.",
    cardX + 52,
    footerY + 14
  );

  ctx.fillStyle = "#0E1B24";
  ctx.font = "800 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    `Consultor: ${data.consultantName || "Equipe Sing Viagens"}  •  www.singviagens.com.br`,
    cardX + 52,
    footerY + 46
  );

  const dataUrl = canvas.toDataURL("image/png");
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Falha ao gerar PNG."));
    }, "image/png");
  });

  return { dataUrl, blob };
}

export function QuoteProposalImageModal({
  proposal,
  onClose,
}: {
  proposal: QuoteProposalCardInput;
  onClose: () => void;
}) {
  const [dataUrl, setDataUrl] = useState("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorStatus, setErrorStatus] = useState("");
  const [sendingApi, setSendingApi] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);

  const fileName = `SingViagens-Cotacao-${proposal.id}-${proposal.origin}-${proposal.destination}.png`;
  const targetPhone = formatWhatsAppE164(proposal.customerPhone);
  const waQuickLink = targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(
        `Olá ${proposal.customerName.split(" ")[0]}! Acabei de preparar a cotação ${proposal.id} (${proposal.origin} → ${proposal.destination}). Confira os valores na imagem abaixo!`
      )}`
    : "";

  useEffect(() => {
    let active = true;
    setRendering(true);
    renderQuoteProposalToBlob(proposal)
      .then((res) => {
        if (!active) return;
        setDataUrl(res.dataUrl);
        setBlob(res.blob);
      })
      .catch(() => {
        if (!active) return;
        setStatusMsg("Erro ao renderizar a imagem da cotação.");
      })
      .finally(() => {
        if (active) setRendering(false);
      });
    return () => {
      active = false;
    };
  }, [proposal]);

  const handleCopyImage = async () => {
    if (!blob) return;
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof ClipboardItem !== "undefined"
      ) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        setCopiedImg(true);
        setStatusMsg(
          "Imagem da cotação copiada! Abra o WhatsApp Web do cliente e aperte Ctrl+V."
        );
        setTimeout(() => setCopiedImg(false), 2500);
        return;
      }
    } catch {
      // Fallback para download
    }
    handleDownload();
    setStatusMsg("Imagem baixada! Anexe o PNG direto na conversa do cliente.");
  };

  const handleShareNative = async () => {
    if (!blob) return;
    const file = new File([blob], fileName, { type: "image/png" });
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          title: `Cotação Sing Viagens • ${proposal.origin} → ${proposal.destination}`,
          text: `Proposta Sing Viagens (${proposal.id}) — ${proposal.origin} → ${proposal.destination}`,
          files: [file],
        });
        setStatusMsg("Proposta visual compartilhada com sucesso!");
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    handleCopyImage();
  };

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = fileName;
    a.click();
  };

  const handleSendViaOfficialMetaApi = async () => {
    if (!dataUrl || !targetPhone) {
      setErrorStatus("Cadastre o WhatsApp do cliente na cotação para enviar direto pela API.");
      return;
    }
    setSendingApi(true);
    setErrorStatus("");
    setStatusMsg("");
    try {
      const firstName = proposal.customerName.split(" ")[0] || "Cliente";
      const caption = `✈️ Olá, ${firstName}! Segue o cartão da sua cotação personalizada ${proposal.id} (${proposal.origin} → ${proposal.destination}) preparada pela Sing Viagens.`;
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_IMAGE",
          toPhone: targetPhone,
          customerName: proposal.customerName,
          linkedQuoteId: proposal.id,
          imageBase64OrUrl: dataUrl,
          fileName,
          caption,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorStatus(
          data.error ||
            "Não foi possível enviar o PNG pela API Oficial (use Copiar Imagem ou Abrir WhatsApp abaixo)."
        );
        return;
      }
      setStatusMsg(
        "✓ Cartão PNG enviado direto para o WhatsApp do cliente via API Oficial da Meta e registrado no Chat do CRM!"
      );
    } catch {
      setErrorStatus("Erro de rede ao enviar PNG pela API Oficial Meta.");
    } finally {
      setSendingApi(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-gray-200 flex flex-col">
        <div className="sticky top-0 z-10 bg-[#0E1B24] text-white px-6 py-4 flex items-center justify-between border-b border-[#BD9472]/40">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-[#BD9472]" />
            <div>
              <div className="text-sm font-extrabold">
                Cartão Visual de Proposta (PNG) — {proposal.id}
              </div>
              <div className="text-[11px] text-[#E8E2D9]/75">
                Logo Sing Viagens + Horários + Comparativo de Economia para WhatsApp
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {statusMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
              {statusMsg}
            </div>
          )}
          {errorStatus && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-bold">
              {errorStatus}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {targetPhone && (
              <button
                type="button"
                disabled={rendering || !dataUrl || sendingApi}
                onClick={handleSendViaOfficialMetaApi}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0E1B24] hover:bg-[#172C3B] text-[#25D366] border border-[#25D366]/50 text-xs font-extrabold transition shadow disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>
                  {sendingApi
                    ? "Enviando PNG na API Meta..."
                    : "Enviar PNG via API Oficial Meta"}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={rendering || !blob}
              onClick={handleShareNative}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#172C3B] hover:bg-[#0E1B24] text-white text-xs font-extrabold transition shadow"
            >
              <Share2 className="w-4 h-4 text-[#BD9472]" />
              <span>Compartilhar Imagem (Celular / Zap)</span>
            </button>

            <button
              type="button"
              disabled={rendering || !blob}
              onClick={handleCopyImage}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition shadow"
            >
              {copiedImg ? (
                <Check className="w-4 h-4" />
              ) : (
                <ClipboardCopy className="w-4 h-4" />
              )}
              <span>
                {copiedImg ? "Imagem Copiada!" : "Copiar Imagem (Ctrl+V no Zap Web)"}
              </span>
            </button>

            <button
              type="button"
              disabled={rendering || !dataUrl}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-gray-300 hover:border-[#BD9472] text-[#172C3B] text-xs font-bold transition"
            >
              <Download className="w-4 h-4" />
              <span>Baixar PNG</span>
            </button>

            {waQuickLink && (
              <a
                href={waQuickLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1fb857] text-[#0E1B24] text-xs font-extrabold transition"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Abrir WhatsApp do Cliente</span>
              </a>
            )}
          </div>

          <div className="rounded-2xl bg-[#0E1B24] p-4 flex items-center justify-center">
            {rendering ? (
              <div className="py-16 text-xs text-[#E8E2D9]">
                Gerando cartão visual de cotação em alta resolução...
              </div>
            ) : dataUrl ? (
              <img
                src={dataUrl}
                alt={`Proposta Sing Viagens ${proposal.id}`}
                className="max-h-[62vh] w-auto rounded-xl shadow-2xl border border-[#BD9472]/40"
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
