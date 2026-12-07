import crypto from "crypto";
import { buildSupabaseServerHeaders, SUPABASE_URL, type AirlineKey } from "@/lib/db";

export interface MilesSupplierItem {
  id: string;
  name: string;
  email: string;
  telegramUsername: string;
  whatsappPhone: string;
  pixKey: string;
  pixKeyType: "CPF" | "CNPJ" | "EMAIL" | "TELEFONE" | "ALEATORIA" | "CHAVE";
  airlines: AirlineKey[];
  notes: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export function normalizeTelegramUsername(raw?: string | null): string {
  return String(raw || "")
    .trim()
    .replace(/^https?:\/\/(www\.)?t\.me\//i, "")
    .replace(/^@+/, "")
    .replace(/[^a-zA-Z0-9_]/g, "");
}

export async function listMilesSuppliers(
  onlyActive: boolean = false
): Promise<MilesSupplierItem[]> {
  try {
    const filter = onlyActive ? "&active=eq.true" : "";
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/miles_suppliers?select=*${filter}&order=active.desc,name.asc`,
      {
        headers: buildSupabaseServerHeaders(),
        cache: "no-store",
      }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.map((r: any) => ({
      id: r.id,
      name: r.name || "",
      email: r.email || "",
      telegramUsername: r.telegram_username || "",
      whatsappPhone: r.whatsapp_phone || "",
      pixKey: r.pix_key || "",
      pixKeyType: r.pix_key_type || "CHAVE",
      airlines: Array.isArray(r.airlines) ? r.airlines : [],
      notes: r.notes || "",
      active: r.active !== false,
      createdBy: r.created_by || "",
      createdAt: r.created_at,
      updatedAt: r.updated_at || r.created_at,
    }));
  } catch (err) {
    console.error("[MilesSuppliers] Falha ao listar:", err);
    return [];
  }
}

export async function upsertMilesSupplier(input: {
  id?: string;
  name: string;
  email?: string;
  telegramUsername?: string;
  whatsappPhone?: string;
  pixKey?: string;
  pixKeyType?: MilesSupplierItem["pixKeyType"];
  airlines?: string[];
  notes?: string;
  active?: boolean;
  createdBy: string;
}): Promise<{ ok: boolean; supplier?: MilesSupplierItem; error?: string }> {
  const cleanName = String(input.name || "").trim();
  if (!cleanName) {
    return { ok: false, error: "Informe o nome do vendedor de milhas." };
  }

  const nowIso = new Date().toISOString();
  const id =
    String(input.id || "").trim() ||
    `sup-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
  const telegramUsername = normalizeTelegramUsername(input.telegramUsername);
  const validAirlines: AirlineKey[] = [
    "LATAM",
    "GOL",
    "AZUL",
    "TAP",
    "IBERIA",
    "AMERICAN",
    "AIRFRANCE",
  ];
  const airlines = Array.isArray(input.airlines)
    ? (input.airlines
        .map((a) => String(a).trim().toUpperCase())
        .filter((a) => (validAirlines as string[]).includes(a)) as AirlineKey[])
    : [];

  const record: MilesSupplierItem = {
    id,
    name: cleanName,
    email: String(input.email || "").trim().toLowerCase(),
    telegramUsername,
    whatsappPhone: String(input.whatsappPhone || "").trim(),
    pixKey: String(input.pixKey || "").trim(),
    pixKeyType: input.pixKeyType || "CHAVE",
    airlines,
    notes: String(input.notes || "").trim(),
    active: input.active !== false,
    createdBy: input.createdBy,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/miles_suppliers?on_conflict=id`, {
      method: "POST",
      headers: buildSupabaseServerHeaders({
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify({
        id: record.id,
        name: record.name,
        email: record.email,
        telegram_username: record.telegramUsername,
        whatsapp_phone: record.whatsappPhone,
        pix_key: record.pixKey,
        pix_key_type: record.pixKeyType,
        airlines: record.airlines,
        notes: record.notes,
        active: record.active,
        created_by: record.createdBy,
        updated_at: record.updatedAt,
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      return { ok: false, error: `HTTP ${res.status}: ${errTxt}` };
    }
    return { ok: true, supplier: record };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao salvar vendedor.",
    };
  }
}

export async function toggleMilesSupplierActive(
  id: string,
  active: boolean
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/miles_suppliers?id=eq.${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: buildSupabaseServerHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify({ active, updated_at: new Date().toISOString() }),
      }
    );
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao atualizar status.",
    };
  }
}

export async function deleteMilesSupplier(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/miles_suppliers?id=eq.${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: buildSupabaseServerHeaders({ Prefer: "return=minimal" }),
      }
    );
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao excluir vendedor.",
    };
  }
}
