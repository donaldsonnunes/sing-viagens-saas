import { buildSupabaseServerHeaders, SUPABASE_URL } from "@/lib/db";
import {
  normalizeAssistedQuoteHotelInclusion,
  normalizeAssistedQuoteStatus,
  normalizeBaggageDisclosureText,
  type AssistedQuoteItem,
} from "@/lib/assistedQuotes";

function mapRowToAssistedQuote(r: any): AssistedQuoteItem {
  const cabinClass =
    r.cabin_class === "BUSINESS" || r.cabin_class === "PREMIUM_ECONOMY"
      ? r.cabin_class
      : "ECONOMY";
  const snapshot =
    r.selected_options_snapshot && typeof r.selected_options_snapshot === "object"
      ? r.selected_options_snapshot
      : {};
  const rawBaggage =
    typeof r.baggage_summary === "string" && r.baggage_summary.trim()
      ? r.baggage_summary.trim()
      : typeof snapshot.baggageSummary === "string" &&
        snapshot.baggageSummary.trim()
      ? snapshot.baggageSummary.trim()
      : "";

  return {
    id: r.id,
    originatedByAdminEmail: r.originated_by_admin_email || "",
    originatedByAdminName: r.originated_by_admin_name || "",
    createdByAdminEmail: r.created_by_admin_email || "",
    status: normalizeAssistedQuoteStatus(r.status),
    customerUserId: r.customer_user_id || null,
    customerName: r.customer_name || "",
    customerEmail: r.customer_email || "",
    customerPhone: r.customer_phone || "",
    customerCpf: r.customer_cpf || "",
    contactChannel: r.contact_channel || "WHATSAPP",
    clientRequestNotes: r.client_request_notes || "",
    origin: r.origin || "",
    destination: r.destination || "",
    originCity: r.origin_city || "",
    destinationCity: r.destination_city || "",
    tripType: r.trip_type === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP",
    departureDate: r.departure_date || "",
    returnDate: r.return_date || null,
    cabinClass,
    baggageSummary: normalizeBaggageDisclosureText(rawBaggage, cabinClass),
    adults: Number(r.adults || 1),
    childrenAges: Array.isArray(r.children_ages) ? r.children_ages : [],
    passengersSummary: r.passengers_summary || "1 Adulto",
    passengersDetails: Array.isArray(r.passengers_details)
      ? r.passengers_details
      : [],
    airline: r.airline || "",
    flightCode: r.flight_code || "",
    outboundDepartureTime: r.outbound_departure_time || "",
    outboundArrivalTime: r.outbound_arrival_time || "",
    returnAirline: r.return_airline || "",
    returnFlightCode: r.return_flight_code || "",
    returnDepartureTime: r.return_departure_time || "",
    returnArrivalTime: r.return_arrival_time || "",
    totalMilesRequired: Number(r.total_miles_required || 0),
    milesCostTotal: Number(r.miles_cost_total || 0),
    singTotalPrice: Number(r.sing_total_price || 0),
    creditDeductionBrl: Number(r.credit_deduction_brl || 0),
    creditDeductionReason: r.credit_deduction_reason || "",
    airlineDirectReferencePrice: Number(r.airline_direct_reference_price || 0),
    savingsAmount: Number(r.savings_amount || 0),
    hotelInclusion: normalizeAssistedQuoteHotelInclusion(snapshot.hotelInclusion),
    selectedOptionsSnapshot:
      r.selected_options_snapshot && typeof r.selected_options_snapshot === "object"
        ? r.selected_options_snapshot
        : {},
    convertedOrderId: r.converted_order_id || null,
    convertedAt: r.converted_at || null,
    sentToClientAt: r.sent_to_client_at || null,
    internalNotes: r.internal_notes || "",
    createdAt: r.created_at,
    updatedAt: r.updated_at || r.created_at,
  };
}

export async function listAssistedQuotes(): Promise<AssistedQuoteItem[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/assisted_quotes?select=*&order=created_at.desc&limit=300`,
      {
        headers: buildSupabaseServerHeaders(),
        cache: "no-store",
      }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.map(mapRowToAssistedQuote);
  } catch (err) {
    console.error("[AssistedQuotes] Falha ao listar:", err);
    return [];
  }
}

export async function getAssistedQuoteById(
  id: string
): Promise<AssistedQuoteItem | null> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/assisted_quotes?id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
      {
        headers: buildSupabaseServerHeaders(),
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return mapRowToAssistedQuote(rows[0]);
  } catch (err) {
    console.error("[AssistedQuotes] Falha ao buscar por ID:", err);
    return null;
  }
}

export async function insertAssistedQuoteToSupabase(
  item: AssistedQuoteItem
): Promise<{ ok: boolean; quote?: AssistedQuoteItem; error?: string }> {
  try {
    const payload = {
      id: item.id,
      originated_by_admin_email: item.originatedByAdminEmail.trim().toLowerCase(),
      originated_by_admin_name: item.originatedByAdminName || "",
      created_by_admin_email: item.createdByAdminEmail.trim().toLowerCase(),
      status: item.status,
      customer_user_id: item.customerUserId || null,
      customer_name: item.customerName,
      customer_email: item.customerEmail || "",
      customer_phone: item.customerPhone || "",
      customer_cpf: item.customerCpf || "",
      contact_channel: item.contactChannel || "WHATSAPP",
      client_request_notes: item.clientRequestNotes || "",
      origin: item.origin.toUpperCase(),
      destination: item.destination.toUpperCase(),
      origin_city: item.originCity || "",
      destination_city: item.destinationCity || "",
      trip_type: item.tripType,
      departure_date: item.departureDate,
      return_date: item.returnDate || null,
      cabin_class: item.cabinClass,
      adults: item.adults,
      children_ages: item.childrenAges || [],
      passengers_summary: item.passengersSummary,
      passengers_details: item.passengersDetails || [],
      airline: item.airline || "",
      flight_code: item.flightCode || "",
      outbound_departure_time: item.outboundDepartureTime || "",
      outbound_arrival_time: item.outboundArrivalTime || "",
      return_airline: item.returnAirline || "",
      return_flight_code: item.returnFlightCode || "",
      return_departure_time: item.returnDepartureTime || "",
      return_arrival_time: item.returnArrivalTime || "",
      total_miles_required: Math.max(0, Math.round(Number(item.totalMilesRequired || 0))),
      miles_cost_total: Number(item.milesCostTotal || 0),
      sing_total_price: Number(item.singTotalPrice || 0),
      credit_deduction_brl: Math.max(0, Number(item.creditDeductionBrl || 0)),
      credit_deduction_reason: item.creditDeductionReason || "",
      airline_direct_reference_price: Number(item.airlineDirectReferencePrice || 0),
      savings_amount: Number(item.savingsAmount || 0),
      selected_options_snapshot: {
        ...(item.selectedOptionsSnapshot || {}),
        baggageSummary: normalizeBaggageDisclosureText(
          item.baggageSummary || item.selectedOptionsSnapshot?.baggageSummary,
          item.cabinClass
        ),
        hotelInclusion: normalizeAssistedQuoteHotelInclusion(
          item.hotelInclusion ?? item.selectedOptionsSnapshot?.hotelInclusion
        ),
      },
      converted_order_id: item.convertedOrderId || null,
      converted_at: item.convertedAt || null,
      sent_to_client_at: item.sentToClientAt || null,
      internal_notes: item.internalNotes || "",
      created_at: item.createdAt,
      updated_at: item.updatedAt,
    };

    const res = await fetch(`${SUPABASE_URL}/rest/v1/assisted_quotes`, {
      method: "POST",
      headers: buildSupabaseServerHeaders({
        "Content-Type": "application/json",
        Prefer: "return=representation",
      }),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.error("[AssistedQuotes] Erro ao inserir:", res.status, txt);
      return { ok: false, error: "Não foi possível registrar a cotação no banco." };
    }
    const rows = await res.json().catch(() => []);
    return {
      ok: true,
      quote: Array.isArray(rows) && rows[0] ? mapRowToAssistedQuote(rows[0]) : item,
    };
  } catch (err) {
    console.error("[AssistedQuotes] Exceção ao inserir:", err);
    return { ok: false, error: "Erro de conexão ao registrar cotação." };
  }
}

export async function updateAssistedQuoteInSupabase(
  id: string,
  patch: Partial<AssistedQuoteItem>
): Promise<{ ok: boolean; quote?: AssistedQuoteItem; error?: string }> {
  try {
    const dbPatch: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (patch.originatedByAdminEmail !== undefined)
      dbPatch.originated_by_admin_email = patch.originatedByAdminEmail.trim().toLowerCase();
    if (patch.originatedByAdminName !== undefined)
      dbPatch.originated_by_admin_name = patch.originatedByAdminName;
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.customerUserId !== undefined)
      dbPatch.customer_user_id = patch.customerUserId || null;
    if (patch.customerName !== undefined) dbPatch.customer_name = patch.customerName;
    if (patch.customerEmail !== undefined) dbPatch.customer_email = patch.customerEmail;
    if (patch.customerPhone !== undefined) dbPatch.customer_phone = patch.customerPhone;
    if (patch.customerCpf !== undefined) dbPatch.customer_cpf = patch.customerCpf;
    if (patch.contactChannel !== undefined)
      dbPatch.contact_channel = patch.contactChannel;
    if (patch.clientRequestNotes !== undefined)
      dbPatch.client_request_notes = patch.clientRequestNotes;
    if (patch.origin !== undefined) dbPatch.origin = patch.origin.toUpperCase();
    if (patch.destination !== undefined)
      dbPatch.destination = patch.destination.toUpperCase();
    if (patch.originCity !== undefined) dbPatch.origin_city = patch.originCity;
    if (patch.destinationCity !== undefined)
      dbPatch.destination_city = patch.destinationCity;
    if (patch.tripType !== undefined) dbPatch.trip_type = patch.tripType;
    if (patch.departureDate !== undefined) dbPatch.departure_date = patch.departureDate;
    if (patch.returnDate !== undefined) dbPatch.return_date = patch.returnDate || null;
    if (patch.cabinClass !== undefined) dbPatch.cabin_class = patch.cabinClass;
    if (patch.adults !== undefined) dbPatch.adults = patch.adults;
    if (patch.childrenAges !== undefined) dbPatch.children_ages = patch.childrenAges;
    if (patch.passengersSummary !== undefined)
      dbPatch.passengers_summary = patch.passengersSummary;
    if (patch.passengersDetails !== undefined)
      dbPatch.passengers_details = patch.passengersDetails;
    if (patch.airline !== undefined) dbPatch.airline = patch.airline;
    if (patch.flightCode !== undefined) dbPatch.flight_code = patch.flightCode;
    if (patch.outboundDepartureTime !== undefined)
      dbPatch.outbound_departure_time = patch.outboundDepartureTime;
    if (patch.outboundArrivalTime !== undefined)
      dbPatch.outbound_arrival_time = patch.outboundArrivalTime;
    if (patch.returnAirline !== undefined) dbPatch.return_airline = patch.returnAirline;
    if (patch.returnFlightCode !== undefined)
      dbPatch.return_flight_code = patch.returnFlightCode;
    if (patch.returnDepartureTime !== undefined)
      dbPatch.return_departure_time = patch.returnDepartureTime;
    if (patch.returnArrivalTime !== undefined)
      dbPatch.return_arrival_time = patch.returnArrivalTime;
    if (patch.totalMilesRequired !== undefined)
      dbPatch.total_miles_required = Math.max(0, Math.round(Number(patch.totalMilesRequired || 0)));
    if (patch.milesCostTotal !== undefined)
      dbPatch.miles_cost_total = Number(patch.milesCostTotal || 0);
    if (patch.singTotalPrice !== undefined)
      dbPatch.sing_total_price = Number(patch.singTotalPrice || 0);
    if (patch.creditDeductionBrl !== undefined)
      dbPatch.credit_deduction_brl = Math.max(0, Number(patch.creditDeductionBrl || 0));
    if (patch.creditDeductionReason !== undefined)
      dbPatch.credit_deduction_reason = String(patch.creditDeductionReason || "").trim();
    if (patch.airlineDirectReferencePrice !== undefined)
      dbPatch.airline_direct_reference_price = Number(
        patch.airlineDirectReferencePrice || 0
      );
    if (patch.savingsAmount !== undefined)
      dbPatch.savings_amount = Number(patch.savingsAmount || 0);
    if (patch.selectedOptionsSnapshot !== undefined) {
      dbPatch.selected_options_snapshot =
        patch.hotelInclusion !== undefined
          ? {
              ...patch.selectedOptionsSnapshot,
              hotelInclusion: normalizeAssistedQuoteHotelInclusion(
                patch.hotelInclusion
              ),
            }
          : patch.selectedOptionsSnapshot;
    }
    if (patch.convertedOrderId !== undefined)
      dbPatch.converted_order_id = patch.convertedOrderId;
    if (patch.convertedAt !== undefined) dbPatch.converted_at = patch.convertedAt;
    if (patch.sentToClientAt !== undefined)
      dbPatch.sent_to_client_at = patch.sentToClientAt;
    if (patch.internalNotes !== undefined) dbPatch.internal_notes = patch.internalNotes;

    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/assisted_quotes?id=eq.${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: buildSupabaseServerHeaders({
          "Content-Type": "application/json",
          Prefer: "return=representation",
        }),
        body: JSON.stringify(dbPatch),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.error("[AssistedQuotes] Erro ao atualizar:", res.status, txt);
      return { ok: false, error: "Falha ao atualizar cotação." };
    }
    const rows = await res.json().catch(() => []);
    return {
      ok: true,
      quote: Array.isArray(rows) && rows[0] ? mapRowToAssistedQuote(rows[0]) : undefined,
    };
  } catch (err) {
    console.error("[AssistedQuotes] Exceção ao atualizar:", err);
    return { ok: false, error: "Erro de rede ao atualizar cotação." };
  }
}

export async function deleteAssistedQuoteFromSupabase(
  id: string
): Promise<boolean> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/assisted_quotes?id=eq.${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: buildSupabaseServerHeaders(),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}
