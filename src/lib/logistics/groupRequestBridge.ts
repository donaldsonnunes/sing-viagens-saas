/**
 * Ponte Solicitação de Grupo/Corporativo (group_quotes) → Plano Logístico (logistics_plans) — v5.1.0
 *
 * Toda solicitação enviada pelo site (/servicos/viagens-corporativas-e-grupos ou /shows/[slug])
 * gera automaticamente um Plano Logístico em RASCUNHO, já preenchido, que aparece na
 * caixa de entrada do Admin em /admin/logistica.
 */

import { findAirportByIata } from "@/data/airports";
import type { GroupQuoteItem } from "@/lib/db";
import type { LogisticsPlanItem } from "@/lib/logistics/types";

export const GROUP_REQUEST_TYPE_LABELS: Record<
  NonNullable<GroupQuoteItem["requestType"]>,
  string
> = {
  GRUPO: "Grupo de Amigos / Família",
  BANDA: "Banda / Artista / Equipe Técnica",
  CORPORATIVO: "Viagem Corporativa / Evento de Empresa",
  EXCURSAO: "Excursão / Caravana",
};

function cityFromIata(iata?: string): string {
  const code = String(iata || "").trim().toUpperCase();
  if (code.length !== 3) return "";
  const ap = findAirportByIata(code);
  if (!ap) return "";
  const uf = String(ap.stateOrCountry || "").split(",")[0].trim();
  return uf ? `${ap.city}, ${uf}` : ap.city;
}

export function buildLogisticsPlanFromGroupQuote(
  gq: GroupQuoteItem,
  planId: string,
  nowIso = new Date().toISOString()
): LogisticsPlanItem {
  const originCity =
    String(gq.originCity || "").trim() || cityFromIata(gq.originIata) || gq.originIata || "";
  const eventCity =
    String(gq.eventCity || "").trim() ||
    cityFromIata(gq.destinationIata) ||
    gq.eventOrDestination ||
    "";

  const typeLabel = GROUP_REQUEST_TYPE_LABELS[gq.requestType || "GRUPO"];
  const notesParts = [
    `Solicitação do site (${typeLabel}) — ${gq.id}.`,
    gq.companyName ? `Empresa/Banda: ${gq.companyName}.` : "",
    gq.needsGroundTransport ? "Cliente pediu TRANSPORTE TERRESTRE (van/ônibus/transfer)." : "",
    gq.needsHotel ? "Cliente pediu HOSPEDAGEM." : "",
    gq.instrumentsNotes ? `Instrumentos/equipamentos: ${gq.instrumentsNotes}.` : "",
    gq.notes ? `Observações: ${gq.notes}` : "",
  ].filter(Boolean);

  return {
    id: planId,
    assistedQuoteId: null,
    groupQuoteId: gq.id,
    orderId: null,
    title: `${gq.eventOrDestination || eventCity} — ${gq.leaderName} (${gq.passengersCount} pax)`,
    customerName: gq.companyName
      ? `${gq.leaderName} (${gq.companyName})`
      : gq.leaderName,
    customerWhatsapp: gq.leaderWhatsapp,
    customerEmail: gq.leaderEmail,
    originCity,
    originAddress: "",
    originLat: null,
    originLon: null,
    eventName: gq.eventOrDestination || "",
    eventCity,
    eventAddress: gq.eventAddress || "",
    eventLat: null,
    eventLon: null,
    tripType: gq.returnDate ? "ROUND_TRIP" : "ONE_WAY",
    departureDate: gq.departureDate || "",
    returnDate: gq.returnDate || "",
    eventArrivalDeadline: gq.eventArrivalDeadline || null,
    connectionBufferMinutes: 90,
    airportSearchRadiusKm: 200,
    passengersCount: Math.max(1, Number(gq.passengersCount || 1)),
    checkedBagsCount: Math.max(
      0,
      Number(gq.checkedBagsCount ?? gq.passengersCount ?? 0)
    ),
    specialBagsCount: Math.max(0, Number(gq.specialBagsCount || 0)),
    instruments: [],
    flexibilityNotes: notesParts.join(" "),
    groundMarginPercent: 12,
    airOptionsSnapshot: [],
    selectedScenarioId: null,
    status: "RASCUNHO",
    createdByEmail: "site@singviagens.com.br",
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
