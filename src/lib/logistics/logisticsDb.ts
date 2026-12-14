/**
 * Camada de Persistência Supabase + Auditoria Imutável do Módulo Logístico (v5.0.0).
 */

import crypto from "crypto";
import { buildSupabaseServerHeaders, SUPABASE_URL } from "@/lib/db";
import type {
  EvaluatedLogisticsScenario,
  GroundProviderItem,
  GroundQuoteItem,
  GroundVehicleTypeItem,
  LogisticsPlanItem,
} from "@/lib/logistics/types";
import type { VenueLogisticsHistoryRecord, VenueOutcome } from "@/lib/logistics/venueIntelligence";
import type {
  CarRentalQuoteItem,
  ConsolidatorVertical,
  HotelQuoteItem,
  TravelConsolidatorItem,
} from "@/lib/logistics/consolidatorAdapter";

function hdr(extra?: Record<string, string>) {
  return buildSupabaseServerHeaders(extra);
}

export async function logLogisticsAudit(entry: {
  entityType: string;
  entityId: string;
  actorEmail: string;
  actorName?: string;
  action: string;
  previousValue?: unknown;
  newValue?: unknown;
}): Promise<void> {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/logistics_audit_logs`, {
      method: "POST",
      headers: hdr({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        entity_type: entry.entityType,
        entity_id: entry.entityId,
        actor_email: entry.actorEmail || "",
        actor_name: entry.actorName || entry.actorEmail || "",
        action: entry.action,
        previous_value: entry.previousValue ?? null,
        new_value: entry.newValue ?? null,
        created_at: new Date().toISOString(),
      }),
    });
  } catch {
    // auditoria não bloqueia operação
  }
}

export async function listGroundProviders(): Promise<GroundProviderItem[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/ground_providers?select=*&order=created_at.desc`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map((r: any) => ({
      id: r.id,
      name: r.name,
      modalities: Array.isArray(r.modalities) ? r.modalities : ["VAN_TRANSFER"],
      regionsServed: Array.isArray(r.regions_served) ? r.regions_served : [],
      contactName: r.contact_name || "",
      whatsapp: r.whatsapp || "",
      email: r.email || "",
      defaultConditions: r.default_conditions || "",
      apiAdapterKey: r.api_adapter_key || null,
      active: r.active !== false,
      createdByEmail: r.created_by_email || "",
      createdAt: r.created_at,
      updatedAt: r.updated_at || r.created_at,
    }));
  } catch {
    return [];
  }
}

export async function upsertGroundProvider(
  item: GroundProviderItem
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/ground_providers?on_conflict=id`,
    {
      method: "POST",
      headers: hdr({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({
        id: item.id,
        name: item.name,
        modalities: item.modalities,
        regions_served: item.regionsServed,
        contact_name: item.contactName,
        whatsapp: item.whatsapp,
        email: item.email,
        default_conditions: item.defaultConditions,
        api_adapter_key: item.apiAdapterKey || null,
        active: item.active,
        created_by_email: item.createdByEmail,
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!res.ok) {
    return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
  }
  return { ok: true };
}

export async function listGroundVehicleTypes(): Promise<GroundVehicleTypeItem[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/ground_vehicle_types?select=*&order=passenger_capacity.asc`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map((r: any) => ({
      id: r.id,
      providerId: r.provider_id || null,
      modality: r.modality,
      name: r.name,
      passengerCapacity: Number(r.passenger_capacity || 1),
      checkedBagsCapacity: Number(r.checked_bags_capacity || 0),
      cargoVolumeM3: Number(r.cargo_volume_m3 || 0),
      cargoWeightKg: Number(r.cargo_weight_kg || 0),
      avgFuelKmPerLiter: Number(r.avg_fuel_km_per_liter || 10),
      notes: r.notes || "",
      active: r.active !== false,
    }));
  } catch {
    return [];
  }
}

export async function upsertGroundVehicleType(
  item: GroundVehicleTypeItem
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/ground_vehicle_types?on_conflict=id`,
    {
      method: "POST",
      headers: hdr({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({
        id: item.id,
        provider_id: item.providerId || null,
        modality: item.modality,
        name: item.name,
        passenger_capacity: Math.max(1, Math.round(item.passengerCapacity)),
        checked_bags_capacity: Math.max(0, Math.round(item.checkedBagsCapacity)),
        cargo_volume_m3: Math.max(0, Number(item.cargoVolumeM3 || 0)),
        cargo_weight_kg: Math.max(0, Number(item.cargoWeightKg || 0)),
        avg_fuel_km_per_liter: Math.max(1, Number(item.avgFuelKmPerLiter || 8)),
        notes: item.notes || "",
        active: item.active !== false,
      }),
    }
  );
  if (!res.ok) {
    return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
  }
  return { ok: true };
}

function mapPlanRow(r: any): LogisticsPlanItem {
  return {
    id: r.id,
    assistedQuoteId: r.assisted_quote_id || null,
    groupQuoteId: r.group_quote_id || null,
    orderId: r.order_id || null,
    title: r.title || "",
    customerName: r.customer_name || "",
    customerWhatsapp: r.customer_whatsapp || "",
    customerEmail: r.customer_email || "",
    originCity: r.origin_city || "",
    originAddress: r.origin_address || "",
    originLat: r.origin_lat !== null && r.origin_lat !== undefined ? Number(r.origin_lat) : null,
    originLon: r.origin_lon !== null && r.origin_lon !== undefined ? Number(r.origin_lon) : null,
    eventName: r.event_name || "",
    eventCity: r.event_city || "",
    eventAddress: r.event_address || "",
    eventLat: r.event_lat !== null && r.event_lat !== undefined ? Number(r.event_lat) : null,
    eventLon: r.event_lon !== null && r.event_lon !== undefined ? Number(r.event_lon) : null,
    tripType: r.trip_type === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP",
    departureDate: r.departure_date || "",
    returnDate: r.return_date || "",
    eventArrivalDeadline: r.event_arrival_deadline || null,
    connectionBufferMinutes: Number(r.connection_buffer_minutes || 90),
    airportSearchRadiusKm: Number(r.airport_search_radius_km || 200),
    passengersCount: Number(r.passengers_count || 1),
    checkedBagsCount: Number(r.checked_bags_count || 0),
    specialBagsCount: Number(r.special_bags_count || 0),
    instruments: Array.isArray(r.instruments_payload) ? r.instruments_payload : [],
    flexibilityNotes: r.flexibility_notes || "",
    groundMarginPercent: Number(r.ground_margin_percent ?? 12),
    airOptionsSnapshot: Array.isArray(r.air_options_snapshot) ? r.air_options_snapshot : [],
    selectedScenarioId: r.selected_scenario_id || null,
    proposalToken: r.proposal_token || null,
    proposalApprovedScenarioCode: r.proposal_approved_scenario_code || null,
    proposalApprovedByName: r.proposal_approved_by_name || null,
    proposalApprovedByEmail: r.proposal_approved_by_email || null,
    proposalApprovedAt: r.proposal_approved_at || null,
    proposalClientNotes: r.proposal_client_notes || null,
    status: r.status || "RASCUNHO",
    createdByEmail: r.created_by_email || "",
    createdAt: r.created_at,
    updatedAt: r.updated_at || r.created_at,
  };
}

export async function listLogisticsPlans(): Promise<LogisticsPlanItem[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/logistics_plans?select=*&order=updated_at.desc&limit=100`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map(mapPlanRow);
  } catch {
    return [];
  }
}

export async function getLogisticsPlanById(
  planId: string
): Promise<LogisticsPlanItem | null> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/logistics_plans?id=eq.${encodeURIComponent(planId)}&select=*&limit=1`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] ? mapPlanRow(rows[0]) : null;
  } catch {
    return null;
  }
}

export async function getLogisticsPlanByProposalToken(
  token: string
): Promise<LogisticsPlanItem | null> {
  const clean = String(token || "").trim();
  if (!clean || clean.length < 10) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/logistics_plans?proposal_token=eq.${encodeURIComponent(clean)}&select=*&limit=1`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] ? mapPlanRow(rows[0]) : null;
  } catch {
    return null;
  }
}

export async function ensureProposalTokenForPlan(
  planId: string
): Promise<{ ok: boolean; token?: string; error?: string }> {
  const existing = await getLogisticsPlanById(planId);
  if (!existing) return { ok: false, error: "Plano logístico não encontrado." };
  if (existing.proposalToken) {
    return { ok: true, token: existing.proposalToken };
  }
  const token = `plg_${crypto.randomBytes(12).toString("hex")}`;
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/logistics_plans?id=eq.${encodeURIComponent(planId)}`,
    {
      method: "PATCH",
      headers: hdr({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        proposal_token: token,
        status: existing.status === "RASCUNHO" ? "PROPOSTA_PRONTA" : existing.status,
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!res.ok) {
    return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
  }
  return { ok: true, token };
}

export async function approveLogisticsPlanByProposalToken(params: {
  planId: string;
  scenarioCode: string;
  scenarioId?: string | null;
  approverName: string;
  approverEmail: string;
  clientNotes?: string;
}): Promise<{ ok: boolean; approvedAt?: string; error?: string }> {
  const nowIso = new Date().toISOString();
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/logistics_plans?id=eq.${encodeURIComponent(params.planId)}`,
    {
      method: "PATCH",
      headers: hdr({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        status: "APROVADO",
        selected_scenario_id: params.scenarioId || null,
        proposal_approved_scenario_code: params.scenarioCode,
        proposal_approved_by_name: params.approverName,
        proposal_approved_by_email: params.approverEmail,
        proposal_approved_at: nowIso,
        proposal_client_notes: params.clientNotes || "",
        updated_at: nowIso,
      }),
    }
  );
  if (!res.ok) {
    return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
  }
  return { ok: true, approvedAt: nowIso };
}

export async function upsertLogisticsPlan(
  plan: LogisticsPlanItem
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/logistics_plans?on_conflict=id`,
    {
      method: "POST",
      headers: hdr({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({
        id: plan.id,
        assisted_quote_id: plan.assistedQuoteId || null,
        group_quote_id: plan.groupQuoteId || null,
        order_id: plan.orderId || null,
        title: plan.title,
        customer_name: plan.customerName,
        customer_whatsapp: plan.customerWhatsapp,
        customer_email: plan.customerEmail,
        origin_city: plan.originCity,
        origin_address: plan.originAddress,
        origin_lat: plan.originLat ?? null,
        origin_lon: plan.originLon ?? null,
        event_name: plan.eventName,
        event_city: plan.eventCity,
        event_address: plan.eventAddress,
        event_lat: plan.eventLat ?? null,
        event_lon: plan.eventLon ?? null,
        trip_type: plan.tripType,
        departure_date: plan.departureDate,
        return_date: plan.returnDate,
        event_arrival_deadline: plan.eventArrivalDeadline || null,
        connection_buffer_minutes: plan.connectionBufferMinutes,
        airport_search_radius_km: plan.airportSearchRadiusKm,
        passengers_count: plan.passengersCount,
        checked_bags_count: plan.checkedBagsCount,
        special_bags_count: plan.specialBagsCount,
        instruments_payload: plan.instruments || [],
        flexibility_notes: plan.flexibilityNotes || "",
        ground_margin_percent: plan.groundMarginPercent,
        air_options_snapshot: plan.airOptionsSnapshot || [],
        selected_scenario_id: plan.selectedScenarioId || null,
        status: plan.status,
        created_by_email: plan.createdByEmail,
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!res.ok) {
    return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
  }
  return { ok: true };
}

function mapQuoteRow(r: any): GroundQuoteItem {
  return {
    id: r.id,
    logisticsPlanId: r.logistics_plan_id || null,
    providerId: r.provider_id || null,
    providerName: r.provider_name || "",
    vehicleTypeId: r.vehicle_type_id || null,
    vehicleName: r.vehicle_name || "",
    modality: r.modality,
    originLabel: r.origin_label || "",
    destinationLabel: r.destination_label || "",
    originIata: r.origin_iata || "",
    destinationIata: r.destination_iata || "",
    distanceKm: Number(r.distance_km || 0),
    durationMinutes: Number(r.duration_minutes || 0),
    pricingModel: r.pricing_model || "FIXED_PACKAGE",
    vehiclesQuantity: Number(r.vehicles_quantity || 1),
    daysCount: Number(r.days_count || 1),
    unitPriceBrl: Number(r.unit_price_brl || 0),
    basePriceBrl: Number(r.base_price_brl || 0),
    fuelCostBrl: Number(r.fuel_cost_brl || 0),
    tollCostBrl: Number(r.toll_cost_brl || 0),
    parkingCostBrl: Number(r.parking_cost_brl || 0),
    taxesFeesBrl: Number(r.taxes_fees_brl || 0),
    depositAmountBrl: Number(r.deposit_amount_brl || 0),
    currency: r.currency || "BRL",
    includesFuel: Boolean(r.includes_fuel),
    includesTolls: Boolean(r.includes_tolls),
    includesParking: Boolean(r.includes_parking),
    includesDriver: r.includes_driver !== false,
    includesRoundTrip: Boolean(r.includes_round_trip),
    totalCalculatedBrl: Number(r.total_calculated_brl || 0),
    priceStatus: r.price_status || "QUOTED",
    availabilityDeclared: r.availability_declared !== false,
    validUntil: r.valid_until || null,
    sourceType: r.source_type || "MANUAL",
    sourceChannel: r.source_channel || "WHATSAPP",
    conditionsNotes: r.conditions_notes || "",
    revisionNumber: Number(r.revision_number || 1),
    recordedByEmail: r.recorded_by_email || "",
    createdAt: r.created_at,
    updatedAt: r.updated_at || r.created_at,
  };
}

export async function listGroundQuotes(
  logisticsPlanId?: string
): Promise<GroundQuoteItem[]> {
  try {
    const filter = logisticsPlanId
      ? `logistics_plan_id=eq.${encodeURIComponent(logisticsPlanId)}&`
      : "";
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/ground_quotes?${filter}select=*&order=created_at.desc&limit=200`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map(mapQuoteRow);
  } catch {
    return [];
  }
}

export async function upsertGroundQuote(
  q: GroundQuoteItem
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/ground_quotes?on_conflict=id`,
    {
      method: "POST",
      headers: hdr({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({
        id: q.id,
        logistics_plan_id: q.logisticsPlanId || null,
        provider_id: q.providerId || null,
        provider_name: q.providerName,
        vehicle_type_id: q.vehicleTypeId || null,
        vehicle_name: q.vehicleName,
        modality: q.modality,
        origin_label: q.originLabel,
        destination_label: q.destinationLabel,
        origin_iata: q.originIata || "",
        destination_iata: q.destinationIata || "",
        distance_km: q.distanceKm,
        duration_minutes: Math.round(q.durationMinutes),
        pricing_model: q.pricingModel,
        vehicles_quantity: Math.max(1, Math.round(q.vehiclesQuantity)),
        days_count: Math.max(1, Math.round(q.daysCount)),
        unit_price_brl: q.unitPriceBrl,
        base_price_brl: q.basePriceBrl,
        fuel_cost_brl: q.fuelCostBrl,
        toll_cost_brl: q.tollCostBrl,
        parking_cost_brl: q.parkingCostBrl,
        taxes_fees_brl: q.taxesFeesBrl,
        deposit_amount_brl: q.depositAmountBrl,
        currency: q.currency || "BRL",
        includes_fuel: q.includesFuel,
        includes_tolls: q.includesTolls,
        includes_parking: q.includesParking,
        includes_driver: q.includesDriver,
        includes_round_trip: q.includesRoundTrip,
        total_calculated_brl: q.totalCalculatedBrl,
        price_status: q.priceStatus,
        availability_declared: q.availabilityDeclared,
        valid_until: q.validUntil || null,
        source_type: q.sourceType,
        source_channel: q.sourceChannel,
        conditions_notes: q.conditionsNotes,
        revision_number: q.revisionNumber,
        recorded_by_email: q.recordedByEmail,
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!res.ok) {
    return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
  }
  return { ok: true };
}

export async function saveLogisticsScenarios(
  planId: string,
  scenarios: EvaluatedLogisticsScenario[]
): Promise<void> {
  if (!planId || scenarios.length === 0) return;
  try {
    const rows = scenarios.map((s) => ({
      id: `${s.id}-v${s.version}`,
      logistics_plan_id: planId,
      scenario_code: s.scenarioCode,
      title: s.title,
      composition_summary: s.compositionSummary,
      version: s.version,
      legs: s.legs,
      cost_items: s.costItems,
      air_cost_brl: s.airCostBrl,
      ground_cost_brl: s.groundCostBrl,
      additional_cost_brl: s.additionalCostBrl,
      margin_brl: s.marginBrl,
      total_cost_brl: s.totalCostBrl,
      cost_per_passenger_brl: s.costPerPassengerBrl,
      total_duration_minutes: Math.round(s.totalDurationMinutes),
      classification: s.classification,
      is_feasible: s.isFeasible,
      infeasibility_reasons: s.infeasibilityReasons,
      warnings: s.warnings,
      is_recommended: s.isRecommended,
      created_at: new Date().toISOString(),
    }));
    await fetch(`${SUPABASE_URL}/rest/v1/logistics_scenarios?on_conflict=id`, {
      method: "POST",
      headers: hdr({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify(rows),
    });
  } catch {
    // persistência de cenários não derruba simulação
  }
}

export function buildLogisticsProposalWhatsApp(
  plan: LogisticsPlanItem,
  scenario: EvaluatedLogisticsScenario
): { formattedMessage: string; whatsappDeepLink: string } {
  const fmt = (n: number) =>
    Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const statusLabels: Record<string, string> = {
    CONFIRMED: "Confirmado ✅",
    QUOTED: "Cotado (sujeito à confirmação)",
    ESTIMATED: "Estimado (referência interna)",
    PENDING: "Pendente de cotação",
  };
  const hours = Math.floor(scenario.totalDurationMinutes / 60);
  const mins = scenario.totalDurationMinutes % 60;

  const lines = [
    `🎸 *PROPOSTA DE LOGÍSTICA COMPLETA — SING TURISMO*`,
    `Evento: *${plan.eventName || plan.eventCity}*`,
    `Grupo: *${plan.passengersCount} passageiro(s)* • ${plan.checkedBagsCount} mala(s) • ${plan.instruments.reduce((s, i) => s + i.quantity, 0)} instrumento(s)`,
    `Trecho: *${plan.originCity} → ${plan.eventCity}* (${plan.tripType === "ROUND_TRIP" ? "Ida e Volta" : "Somente Ida"})`,
    ``,
    `🏆 *${scenario.title}*`,
    `• *Status:* ${statusLabels[scenario.classification] || scenario.classification}`,
    `• *Composição:* ${scenario.compositionSummary}`,
    `• *Tempo estimado (ida):* ${hours}h ${String(mins).padStart(2, "0")}m`,
    ``,
    `💰 *COMPOSIÇÃO TRANSPARENTE DE CUSTOS*`,
    ...scenario.costItems.map(
      (c) => `• ${c.label}: *${fmt(c.amountBrl)}*`
    ),
    ``,
    `• *TOTAL DO GRUPO:* *${fmt(scenario.totalCostBrl)}*`,
    `• *Custo por passageiro:* *${fmt(scenario.costPerPassengerBrl)}*`,
    ...(scenario.warnings.length > 0
      ? [``, `⚠️ *Ressalvas importantes:*`, ...scenario.warnings.map((w) => `• ${w}`)]
      : []),
    ``,
    `Responda *"APROVAR LOGÍSTICA"* para seguirmos com as reservas imediatas junto às companhias e parceiros terrestres!`,
  ];

  const formattedMessage = lines.join("\n");
  const digits = String(plan.customerWhatsapp || "").replace(/\D/g, "");
  const phone = digits.length >= 10 ? (digits.startsWith("55") ? digits : `55${digits}`) : "";
  const whatsappDeepLink = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(formattedMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(formattedMessage)}`;

  return { formattedMessage, whatsappDeepLink };
}

// ============================================================================
// v5.2.0 — Memória Preditiva por Casa de Show (venue_logistics_history)
// ============================================================================


function mapVenueHistoryRow(r: any): VenueLogisticsHistoryRecord {
  return {
    id: r.id,
    venueKey: r.venue_key || "",
    venueName: r.venue_name || "",
    eventCity: r.event_city || "",
    eventLat: r.event_lat !== null && r.event_lat !== undefined ? Number(r.event_lat) : null,
    eventLon: r.event_lon !== null && r.event_lon !== undefined ? Number(r.event_lon) : null,
    logisticsPlanId: r.logistics_plan_id || null,
    scenarioId: r.scenario_id || null,
    scenarioCode: r.scenario_code || "",
    outcome: (r.outcome || "PROPOSED") as VenueOutcome,
    passengersCount: Number(r.passengers_count || 1),
    originCity: r.origin_city || "",
    destinationIata: r.destination_iata || "",
    groundProviderName: r.ground_provider_name || "",
    groundVehicleName: r.ground_vehicle_name || "",
    groundModality: r.ground_modality || "",
    groundOriginLabel: r.ground_origin_label || "",
    groundDistanceKm: Number(r.ground_distance_km || 0),
    groundDurationMinutes: Number(r.ground_duration_minutes || 0),
    airCostBrl: Number(r.air_cost_brl || 0),
    groundCostBrl: Number(r.ground_cost_brl || 0),
    totalCostBrl: Number(r.total_cost_brl || 0),
    costPerPaxBrl: Number(r.cost_per_pax_brl || 0),
    classification: r.classification || "PENDING",
    recordedByEmail: r.recorded_by_email || "",
    createdAt: r.created_at,
    hotelName: r.hotel_name || "",
    hotelConsolidatorName: r.hotel_consolidator_name || "",
    hotelNightlyBrl: Number(r.hotel_nightly_brl || 0),
    airSourceChannel: r.air_source_channel || "",
  };
}

export async function listVenueLogisticsHistory(limit = 500): Promise<VenueLogisticsHistoryRecord[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/venue_logistics_history?select=*&order=created_at.desc&limit=${limit}`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map(mapVenueHistoryRow);
  } catch {
    return [];
  }
}

/**
 * Registra (ou substitui) a logística escolhida para um plano na memória da casa de show.
 * Um plano mantém apenas 1 registro ativo: a última escolha substitui a anterior.
 */
export async function recordVenueLogisticsHistory(
  rec: VenueLogisticsHistoryRecord
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (rec.logisticsPlanId) {
      await fetch(
        `${SUPABASE_URL}/rest/v1/venue_logistics_history?logistics_plan_id=eq.${encodeURIComponent(
          rec.logisticsPlanId
        )}&outcome=eq.PROPOSED`,
        { method: "DELETE", headers: hdr({ Prefer: "return=minimal" }) }
      );
    }
    const res = await fetch(`${SUPABASE_URL}/rest/v1/venue_logistics_history`, {
      method: "POST",
      headers: hdr({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        id: rec.id,
        venue_key: rec.venueKey,
        venue_name: rec.venueName,
        event_city: rec.eventCity,
        event_lat: rec.eventLat ?? null,
        event_lon: rec.eventLon ?? null,
        logistics_plan_id: rec.logisticsPlanId || null,
        scenario_id: rec.scenarioId || null,
        scenario_code: rec.scenarioCode,
        outcome: rec.outcome,
        passengers_count: rec.passengersCount,
        origin_city: rec.originCity,
        destination_iata: rec.destinationIata,
        ground_provider_name: rec.groundProviderName,
        ground_vehicle_name: rec.groundVehicleName,
        ground_modality: rec.groundModality,
        ground_origin_label: rec.groundOriginLabel,
        ground_distance_km: rec.groundDistanceKm,
        ground_duration_minutes: rec.groundDurationMinutes,
        air_cost_brl: rec.airCostBrl,
        ground_cost_brl: rec.groundCostBrl,
        total_cost_brl: rec.totalCostBrl,
        cost_per_pax_brl: rec.costPerPaxBrl,
        classification: rec.classification,
        recorded_by_email: rec.recordedByEmail,
        created_at: rec.createdAt,
        updated_at: rec.createdAt,
        hotel_name: rec.hotelName || "",
        hotel_consolidator_name: rec.hotelConsolidatorName || "",
        hotel_nightly_brl: Number(rec.hotelNightlyBrl || 0),
        air_source_channel: rec.airSourceChannel || "",
      }),
    });
    if (!res.ok) return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function updateVenueHistoryOutcomeByPlan(
  planId: string,
  outcome: VenueOutcome
): Promise<void> {
  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/venue_logistics_history?logistics_plan_id=eq.${encodeURIComponent(planId)}`,
      {
        method: "PATCH",
        headers: hdr({ Prefer: "return=minimal" }),
        body: JSON.stringify({ outcome, updated_at: new Date().toISOString() }),
      }
    );
  } catch {
    // não bloqueia operação
  }
}

export interface FeaturedVenueItem {
  showId: string;
  showTitle: string;
  venueName: string;
  city: string;
  destinationIata: string;
}

/** Casas de show cadastradas na vitrine (featured_shows) para cruzar com a memória logística. */
export async function listFeaturedShowVenues(): Promise<FeaturedVenueItem[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/featured_shows?select=id,title,venue_name,city,destination_iata&order=created_at.asc`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map((r: any) => ({
      showId: r.id,
      showTitle: r.title || "",
      venueName: r.venue_name || "",
      city: r.city || "",
      destinationIata: r.destination_iata || "",
    }));
  } catch {
    return [];
  }
}

// ============================================================================
// v5.3.0 — Consolidadoras B2B (PassHub e outras) + Cotações de Hotéis
// ============================================================================

export async function listTravelConsolidators(): Promise<TravelConsolidatorItem[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/travel_consolidators?select=*&order=created_at.asc`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map((r: any) => ({
      id: r.id,
      name: r.name,
      adapterKey: r.adapter_key || null,
      verticals: (Array.isArray(r.verticals) ? r.verticals : ["AIR", "HOTEL"]) as ConsolidatorVertical[],
      portalUrl: r.portal_url || "",
      contactName: r.contact_name || "",
      whatsapp: r.whatsapp || "",
      email: r.email || "",
      defaultCommissionPercent: Number(r.default_commission_percent || 0),
      notes: r.notes || "",
      active: r.active !== false,
      createdByEmail: r.created_by_email || "",
      createdAt: r.created_at,
      updatedAt: r.updated_at || r.created_at,
    }));
  } catch {
    return [];
  }
}

export async function upsertTravelConsolidator(
  item: TravelConsolidatorItem
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/travel_consolidators?on_conflict=id`,
    {
      method: "POST",
      headers: hdr({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({
        id: item.id,
        name: item.name,
        adapter_key: item.adapterKey || null,
        verticals: item.verticals,
        portal_url: item.portalUrl,
        contact_name: item.contactName,
        whatsapp: item.whatsapp,
        email: item.email,
        default_commission_percent: Number(item.defaultCommissionPercent || 0),
        notes: item.notes,
        active: item.active !== false,
        created_by_email: item.createdByEmail,
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!res.ok) return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
  return { ok: true };
}

export async function listHotelQuotes(planId?: string): Promise<HotelQuoteItem[]> {
  try {
    const filter = planId
      ? `logistics_plan_id=eq.${encodeURIComponent(planId)}&`
      : "";
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/hotel_quotes?${filter}select=*&order=created_at.desc&limit=100`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map((r: any) => ({
      id: r.id,
      logisticsPlanId: r.logistics_plan_id,
      consolidatorId: r.consolidator_id || null,
      consolidatorName: r.consolidator_name || "PassHub",
      hotelName: r.hotel_name || "",
      hotelAddress: r.hotel_address || "",
      distanceToVenueKm: Number(r.distance_to_venue_km || 0),
      roomsCount: Number(r.rooms_count || 1),
      roomType: r.room_type || "Standard Duplo",
      nightsCount: Number(r.nights_count || 1),
      nightlyRateBrl: Number(r.nightly_rate_brl || 0),
      taxesFeesBrl: Number(r.taxes_fees_brl || 0),
      breakfastIncluded: r.breakfast_included !== false,
      freeCancellation: Boolean(r.free_cancellation),
      totalCalculatedBrl: Number(r.total_calculated_brl || 0),
      priceStatus: r.price_status || "QUOTED",
      availabilityDeclared: r.availability_declared !== false,
      validUntil: r.valid_until || null,
      sourceType: r.source_type === "API_ADAPTER" ? "API_ADAPTER" : "MANUAL",
      conditionsNotes: r.conditions_notes || "",
      revisionNumber: Number(r.revision_number || 1),
      recordedByEmail: r.recorded_by_email || "",
      createdAt: r.created_at,
      updatedAt: r.updated_at || r.created_at,
    }));
  } catch {
    return [];
  }
}

export async function upsertHotelQuote(
  item: HotelQuoteItem
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/hotel_quotes?on_conflict=id`,
    {
      method: "POST",
      headers: hdr({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({
        id: item.id,
        logistics_plan_id: item.logisticsPlanId,
        consolidator_id: item.consolidatorId || null,
        consolidator_name: item.consolidatorName,
        hotel_name: item.hotelName,
        hotel_address: item.hotelAddress,
        distance_to_venue_km: Number(item.distanceToVenueKm || 0),
        rooms_count: Math.max(1, Math.round(item.roomsCount)),
        room_type: item.roomType,
        nights_count: Math.max(1, Math.round(item.nightsCount)),
        nightly_rate_brl: Number(item.nightlyRateBrl || 0),
        taxes_fees_brl: Number(item.taxesFeesBrl || 0),
        breakfast_included: item.breakfastIncluded !== false,
        free_cancellation: Boolean(item.freeCancellation),
        total_calculated_brl: Number(item.totalCalculatedBrl || 0),
        price_status: item.priceStatus,
        availability_declared: item.availabilityDeclared !== false,
        valid_until: item.validUntil || null,
        source_type: item.sourceType,
        conditions_notes: item.conditionsNotes,
        revision_number: item.revisionNumber,
        recorded_by_email: item.recordedByEmail,
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!res.ok) return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
  return { ok: true };
}

export async function listCarRentalQuotes(planId?: string): Promise<CarRentalQuoteItem[]> {
  try {
    const filter = planId
      ? `logistics_plan_id=eq.${encodeURIComponent(planId)}&`
      : "";
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/car_rental_quotes?${filter}select=*&order=created_at.desc&limit=100`,
      { headers: hdr(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map((r: any) => ({
      id: r.id,
      logisticsPlanId: r.logistics_plan_id,
      consolidatorId: r.consolidator_id || null,
      consolidatorName: r.consolidator_name || "PassHub",
      rentalAgency: r.rental_agency || "",
      vehicleCategory: r.vehicle_category || "SUV",
      vehicleModel: r.vehicle_model || "",
      pickupLocation: r.pickup_location || "",
      dropoffLocation: r.dropoff_location || "",
      vehiclesCount: Number(r.vehicles_count || 1),
      daysCount: Number(r.days_count || 1),
      dailyRateBrl: Number(r.daily_rate_brl || 0),
      insuranceBrl: Number(r.insurance_brl || 0),
      taxesFeesBrl: Number(r.taxes_fees_brl || 0),
      unlimitedKm: r.unlimited_km !== false,
      freeCancellation: Boolean(r.free_cancellation),
      totalCalculatedBrl: Number(r.total_calculated_brl || 0),
      priceStatus: r.price_status || "QUOTED",
      availabilityDeclared: r.availability_declared !== false,
      validUntil: r.valid_until || null,
      sourceType: r.source_type === "API_ADAPTER" ? "API_ADAPTER" : "MANUAL",
      conditionsNotes: r.conditions_notes || "",
      revisionNumber: Number(r.revision_number || 1),
      recordedByEmail: r.recorded_by_email || "",
      createdAt: r.created_at,
      updatedAt: r.updated_at || r.created_at,
    }));
  } catch {
    return [];
  }
}

export async function upsertCarRentalQuote(
  item: CarRentalQuoteItem
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/car_rental_quotes?on_conflict=id`,
    {
      method: "POST",
      headers: hdr({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({
        id: item.id,
        logistics_plan_id: item.logisticsPlanId,
        consolidator_id: item.consolidatorId || null,
        consolidator_name: item.consolidatorName,
        rental_agency: item.rentalAgency,
        vehicle_category: item.vehicleCategory,
        vehicle_model: item.vehicleModel,
        pickup_location: item.pickupLocation,
        dropoff_location: item.dropoffLocation,
        vehicles_count: Math.max(1, Math.round(item.vehiclesCount)),
        days_count: Math.max(1, Math.round(item.daysCount)),
        daily_rate_brl: Number(item.dailyRateBrl || 0),
        insurance_brl: Number(item.insuranceBrl || 0),
        taxes_fees_brl: Number(item.taxesFeesBrl || 0),
        unlimited_km: item.unlimitedKm !== false,
        free_cancellation: Boolean(item.freeCancellation),
        total_calculated_brl: Number(item.totalCalculatedBrl || 0),
        price_status: item.priceStatus,
        availability_declared: item.availabilityDeclared !== false,
        valid_until: item.validUntil || null,
        source_type: item.sourceType,
        conditions_notes: item.conditionsNotes,
        revision_number: item.revisionNumber,
        recorded_by_email: item.recordedByEmail,
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!res.ok) return { ok: false, error: await res.text().catch(() => `HTTP ${res.status}`) };
  return { ok: true };
}
