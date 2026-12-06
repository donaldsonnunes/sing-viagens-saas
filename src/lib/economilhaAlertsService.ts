import { getEconomilhaCredentials } from "@/lib/economilhaService";
import { logExternalApiTestToSupabase } from "@/lib/db";

export const ECONOMILHA_MCP_URL =
  process.env.ECONOMILHA_MCP_URL || "https://mcp.economilha.com/mcp";

export interface EconomilhaAlertItem {
  alert_id: string;
  name?: string | null;
  origin: string;
  destination: string;
  departure_dates?: string[];
  return_dates?: string[] | null;
  price_type?: "MILES" | "CASH";
  max_price?: number;
  cabin?: "ECONOMY" | "BUSINESS";
  passengers?: number;
  programs?: string[] | null;
  max_stops?: number | null;
  active?: boolean;
  status?: string;
  best_prices?: Record<string, any> | any[];
  created_at?: string;
  last_checked_at?: string | null;
  [key: string]: any;
}

export interface EconomilhaAlertsListResponse {
  configured: boolean;
  alerts: EconomilhaAlertItem[];
  used: number;
  limit: number;
  note?: string;
  error?: string;
}

export interface CreateEconomilhaAlertInput {
  name?: string;
  origin: string;
  destination: string;
  departureDates: string[];
  returnDates?: string[];
  maxPrice: number;
  priceType: "MILES" | "CASH";
  cabin: "ECONOMY" | "BUSINESS";
  passengers?: number;
  programs?: string[];
  maxStops?: number | null;
}

/**
 * Faz parse de resposta MCP Streamable HTTP (aceita JSON direto ou SSE `data: {...}`).
 */
export function parseMcpJsonRpcPayload(rawText: string): any {
  const trimmed = (rawText || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed);
  }
  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith("data:")) {
      const payload = line.replace(/^data:\s*/, "").trim();
      if (payload && payload !== "[DONE]") {
        return JSON.parse(payload);
      }
    }
  }
  return JSON.parse(trimmed);
}

function extractStructuredResult(mcpResult: any): any {
  if (!mcpResult) return null;
  if (mcpResult.structuredContent) return mcpResult.structuredContent;
  const textChunk = Array.isArray(mcpResult.content)
    ? mcpResult.content.find((c: any) => typeof c?.text === "string")?.text
    : null;
  if (textChunk) {
    try {
      return JSON.parse(textChunk);
    } catch {
      return { text: textChunk };
    }
  }
  return mcpResult;
}

export async function callEconomilhaMcpTool(
  toolName: string,
  args: Record<string, unknown> = {},
  overrideKey?: string
): Promise<{ ok: boolean; data: any; error?: string; latencyMs: number }> {
  const startMs = Date.now();
  const creds = getEconomilhaCredentials(overrideKey);
  if (!creds.isConfigured) {
    return {
      ok: false,
      data: null,
      error: "ECONOMILHA_API_KEY não configurada neste ambiente.",
      latencyMs: 0,
    };
  }

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${creds.apiKey}`,
    };

    const res = await fetch(ECONOMILHA_MCP_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: {
          name: toolName,
          arguments: args,
        },
      }),
      cache: "no-store",
    });

    const rawText = await res.text();
    const latencyMs = Date.now() - startMs;

    if (!res.ok) {
      return {
        ok: false,
        data: null,
        error: `EconoMilha MCP HTTP ${res.status}`,
        latencyMs,
      };
    }

    const parsed = parseMcpJsonRpcPayload(rawText);
    if (parsed?.error) {
      return {
        ok: false,
        data: parsed.error,
        error: parsed.error?.message || "Erro JSON-RPC no MCP EconoMilha.",
        latencyMs,
      };
    }

    const result = parsed?.result;
    const structured = extractStructuredResult(result);
    if (result?.isError) {
      const errMsg =
        structured?.error?.message ||
        structured?.message ||
        structured?.text ||
        "A EconoMilha recusou a operação do alerta.";
      return {
        ok: false,
        data: structured,
        error: errMsg,
        latencyMs,
      };
    }

    return {
      ok: true,
      data: structured,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      data: null,
      error: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - startMs,
    };
  }
}

export async function listEconomilhaAlerts(): Promise<EconomilhaAlertsListResponse> {
  const creds = getEconomilhaCredentials();
  if (!creds.isConfigured) {
    return {
      configured: false,
      alerts: [],
      used: 0,
      limit: 10,
      error: "Configure ECONOMILHA_API_KEY nas variáveis de ambiente para gerenciar alertas.",
    };
  }

  const call = await callEconomilhaMcpTool("list_alerts", {});
  if (!call.ok) {
    return {
      configured: true,
      alerts: [],
      used: 0,
      limit: 10,
      error: call.error,
    };
  }

  return {
    configured: true,
    alerts: Array.isArray(call.data?.alerts) ? call.data.alerts : [],
    used: Number(call.data?.used ?? 0),
    limit: Number(call.data?.limit ?? 10),
    note: call.data?.note,
  };
}

export async function getEconomilhaAlertDetail(alertId: string) {
  return callEconomilhaMcpTool("get_alert", { alert_id: alertId });
}

export async function createEconomilhaAlert(input: CreateEconomilhaAlertInput) {
  const origin = input.origin.trim().toUpperCase();
  const destination = input.destination.trim().toUpperCase();
  const departureDates = input.departureDates
    .map((d) => d.trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .slice(0, 7);
  const returnDates = Array.isArray(input.returnDates)
    ? input.returnDates
        .map((d) => d.trim())
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .slice(0, departureDates.length)
    : [];

  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination)) {
    return {
      ok: false,
      data: null,
      error: "Informe códigos IATA válidos de 3 letras para Origem e Destino.",
      latencyMs: 0,
    };
  }
  if (departureDates.length === 0) {
    return {
      ok: false,
      data: null,
      error: "Informe pelo menos 1 data de partida válida (AAAA-MM-DD).",
      latencyMs: 0,
    };
  }
  const maxPrice = Math.round(Number(input.maxPrice || 0));
  if (maxPrice <= 0) {
    return {
      ok: false,
      data: null,
      error: "Informe um preço/milhas alvo maior que zero.",
      latencyMs: 0,
    };
  }

  const args: Record<string, unknown> = {
    origin,
    destination,
    departure_dates: departureDates,
    max_price: maxPrice,
    price_type: input.priceType === "CASH" ? "CASH" : "MILES",
    cabin: input.cabin === "BUSINESS" ? "BUSINESS" : "ECONOMY",
    passengers: Math.max(1, Math.min(9, Number(input.passengers || 1))),
    confirm: true,
  };

  if (returnDates.length === departureDates.length && returnDates.length > 0) {
    args.return_dates = returnDates;
  }
  if (input.name && input.name.trim()) {
    args.name = input.name.trim().slice(0, 80);
  }
  if (Array.isArray(input.programs) && input.programs.length > 0) {
    args.programs = input.programs;
  }
  if (
    input.maxStops !== null &&
    input.maxStops !== undefined &&
    Number.isFinite(Number(input.maxStops))
  ) {
    args.max_stops = Math.max(0, Math.min(3, Math.floor(Number(input.maxStops))));
  }

  const res = await callEconomilhaMcpTool("create_alert", args);

  void logExternalApiTestToSupabase({
    providerName: "ECONOMILHA_MCP_ALERT",
    endpoint: "/mcp#create_alert",
    requestPayload: args,
    responsePayload: res.data ?? { error: res.error },
    httpStatus: res.ok ? 200 : 400,
    latencyMs: res.latencyMs,
    notes: res.ok
      ? `Alerta EconoMilha criado: ${origin}->${destination} (${departureDates.join(",")}) <= ${maxPrice} ${args.price_type}`
      : `Erro ao criar alerta ${origin}->${destination}: ${res.error}`,
  });

  return res;
}

export async function toggleEconomilhaAlert(alertId: string, active: boolean) {
  return callEconomilhaMcpTool("update_alert", {
    alert_id: alertId,
    active,
  });
}

export async function deleteEconomilhaAlert(alertId: string) {
  return callEconomilhaMcpTool("delete_alert", {
    alert_id: alertId,
    confirm: true,
  });
}
