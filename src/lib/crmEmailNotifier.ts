/**
 * Notificação automática por e-mail para contato@singviagens.com.br
 * sempre que uma nova solicitação/demanda entra no CRM (Checkout ou Cotação Assistida).
 *
 * Usa a mesma infraestrutura Resend já configurada no portal (`RESEND_API_KEY` + `ALERT_FROM_EMAIL`).
 */

import { formatStandardBaggageDisclosure } from "@/lib/flightEngine";

export interface CrmDemandEmailInput {
  id: string;
  customerName?: string;
  customerPhone?: string;
  userEmail?: string;
  customerCpf?: string;
  origin?: string;
  originCity?: string;
  destination?: string;
  destinationCity?: string;
  tripType?: string;
  departureDate?: string;
  returnDate?: string;
  airline?: string;
  flightCode?: string;
  returnAirline?: string;
  returnFlightCode?: string;
  outboundDepartureTime?: string;
  outboundArrivalTime?: string;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
  baggageSummary?: string;
  passengersCount?: number;
  passengersSummary?: string;
  passengersDetails?: Array<Record<string, any>>;
  totalMilesRequired?: number;
  milesCostTotal?: number;
  singTotalPrice?: number;
  finalAmountBrl?: number | null;
  airlineDirectReferencePrice?: number;
  savingsAmount?: number;
  singProfit?: number;
  couponCode?: string;
  couponDiscountBrl?: number;
  paymentMethod?: string;
  demandStatus?: string;
  status?: string;
  crmNotes?: string;
}

const DEFAULT_CRM_NOTIFY_EMAIL = "contato@singviagens.com.br";

function fmtBRL(value?: number | null): string {
  return Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtDatePt(iso?: string | null): string {
  const clean = String(iso || "").trim().slice(0, 10);
  const parts = clean.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : clean || "—";
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function resolveLoyaltyProgramLabel(airline?: string | null): string {
  const raw = String(airline || "").trim();
  if (!raw) return "A confirmar";
  const lower = raw.toLowerCase();
  if (lower.includes("azul pelo mundo") || lower.includes("interline")) {
    return "Azul Pelo Mundo (Azul)";
  }
  if (lower.includes("azul") || lower.includes("tudoazul")) {
    return "Azul Fidelidade (Azul)";
  }
  if (lower.includes("latam")) {
    return "LATAM Pass (LATAM)";
  }
  if (lower.includes("gol") || lower.includes("smiles")) {
    return "Smiles (GOL)";
  }
  if (lower.includes("tap")) {
    return "TAP Miles&Go (TAP)";
  }
  if (lower.includes("american") || lower.includes("aadvantage")) {
    return "AAdvantage (American)";
  }
  if (lower.includes("iberia") || lower.includes("avios")) {
    return "Iberia Plus (Avios)";
  }
  if (lower.includes("air france") || lower.includes("airfrance") || lower.includes("klm")) {
    return "Flying Blue (Air France/KLM)";
  }
  if (lower.includes("copa") || lower.includes("connectmiles")) {
    return "ConnectMiles (Copa)";
  }
  if (lower.includes("british")) {
    return "Executive Club (British)";
  }
  if (lower.includes("delta")) {
    return "SkyMiles (Delta)";
  }
  if (lower.includes("turkish")) {
    return "Miles&Smiles (Turkish)";
  }
  if (lower.includes("qatar")) {
    return "Privilege Club (Qatar)";
  }
  return raw;
}

export interface BuiltCrmDemandEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export function buildCrmDemandNotificationEmail(
  order: CrmDemandEmailInput,
  sourceLabel = "Checkout do Site"
): BuiltCrmDemandEmail {
  const to =
    process.env.SING_CRM_NOTIFY_EMAIL?.trim() || DEFAULT_CRM_NOTIFY_EMAIL;
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
  ).replace(/\/+$/, "");

  const originLabel = order.originCity || order.origin || "—";
  const destLabel = order.destinationCity || order.destination || "—";
  const routeTitle = `${order.origin || originLabel} → ${order.destination || destLabel}`;
  const tripLabel = order.tripType === "ONE_WAY" ? "Somente Ida" : "Ida e Volta";

  const totalMiles = Math.max(0, Number(order.totalMilesRequired || 0));
  const milesCost = Math.max(0, Number(order.milesCostTotal || 0));
  const singTotal = Math.max(
    0,
    Number(order.finalAmountBrl ?? order.singTotalPrice ?? 0)
  );
  const airlineRef = Math.max(0, Number(order.airlineDirectReferencePrice || 0));
  const savings = Math.max(
    0,
    Number(order.savingsAmount ?? Math.max(0, airlineRef - singTotal))
  );
  const singProfit = Number(order.singProfit || 0);
  const paxList = Array.isArray(order.passengersDetails)
    ? order.passengersDetails
    : [];
  const paxCount = Math.max(
    1,
    Number(order.passengersCount || paxList.length || 1)
  );

  const outboundTime =
    order.outboundDepartureTime || order.outboundArrivalTime
      ? `${order.outboundDepartureTime || "—"} → ${order.outboundArrivalTime || "—"}`
      : "A confirmar";
  const returnTime =
    order.returnDepartureTime || order.returnArrivalTime
      ? `${order.returnDepartureTime || "—"} → ${order.returnArrivalTime || "—"}`
      : "—";

  const firstName =
    String(order.customerName || "Cliente")
      .trim()
      .split(/\s+/)[0] || "Cliente";
  const crmDemandUrl = `${siteUrl}/admin/crm?demandId=${encodeURIComponent(order.id)}`;
  const outboundProgram = resolveLoyaltyProgramLabel(order.airline);
  const returnProgram = order.returnAirline
    ? resolveLoyaltyProgramLabel(order.returnAirline)
    : outboundProgram;
  const loyaltySummary =
    order.returnDate && returnProgram !== outboundProgram
      ? `Ida: ${outboundProgram} • Volta: ${returnProgram}`
      : outboundProgram;

  const subject = `[Sing] Nova solicitação de passagem - ${firstName}`;

  const paxLinesText =
    paxList.length > 0
      ? paxList.map((p: any, idx: number) => {
          const name = p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim() || `Passageiro ${idx + 1}`;
          return `  ${idx + 1}. ${name} | CPF: ${p.cpf || "—"} | Nasc: ${p.birthDate || "—"} | Tel: ${p.phone || "—"}`;
        })
      : [`  Resumo: ${order.passengersSummary || `${paxCount} passageiro(s)`}`];

  const baggageDisclosure = formatStandardBaggageDisclosure(order.baggageSummary);

  const text = [
    `NOVA SOLICITAÇÃO NO CRM — SING VIAGENS`,
    `==========================================`,
    `ID da Demanda: ${order.id}`,
    `Origem do Cadastro: ${sourceLabel}`,
    `Status Inicial: ${order.demandStatus || order.status || "SOLICITACAO_PENDENTE"}`,
    ``,
    `CLIENTE:`,
    `• Nome: ${order.customerName || "—"}`,
    `• WhatsApp/Telefone: ${order.customerPhone || "—"}`,
    `• E-mail: ${order.userEmail || "—"}`,
    `• CPF: ${order.customerCpf || "—"}`,
    ``,
    `VOOS & ROTA (${tripLabel}):`,
    `• Trecho: ${originLabel} → ${destLabel}`,
    `• Ida: ${fmtDatePt(order.departureDate)} | ${order.airline || "—"} ${order.flightCode || ""} (${outboundTime})`,
    ...(order.returnDate
      ? [
          `• Volta: ${fmtDatePt(order.returnDate)} | ${order.returnAirline || order.airline || "—"} ${order.returnFlightCode || ""} (${returnTime})`,
        ]
      : []),
    `• Passageiros (${paxCount}): ${order.passengersSummary || `${paxCount} pax`}`,
    `• Franquia de Bagagem: ${baggageDisclosure}`,
    ...paxLinesText,
    ``,
    `MILHAS & FINANCEIRO:`,
    `• Cia Aérea / Programa de Milhas: ${loyaltySummary}`,
    `• Total de Milhas Necessárias: ${totalMiles.toLocaleString("pt-BR")} milhas`,
    `• Custo Real das Milhas: ${fmtBRL(milesCost)}`,
    `• Valor Final de Venda Sing: ${fmtBRL(singTotal)}`,
    ...(airlineRef > 0
      ? [
          `• Preço Direto Cia Aérea: ${fmtBRL(airlineRef)} (Economia cliente: ${fmtBRL(savings)})`,
        ]
      : []),
    ...(singProfit > 0 ? [`• Lucro Estimado Sing: ${fmtBRL(singProfit)}`] : []),
    ...(order.couponCode
      ? [`• Cupom Aplicado: ${order.couponCode} (-${fmtBRL(order.couponDiscountBrl)})`]
      : []),
    `• Pagamento: ${order.paymentMethod || "A definir"}`,
    ...(order.crmNotes ? [``, `OBSERVAÇÕES / CRM:`, order.crmNotes] : []),
    ``,
    `Abrir registro no CRM: ${crmDemandUrl}`,
  ].join("\n");

  const paxRowsHtml =
    paxList.length > 0
      ? paxList
          .map((p: any, idx: number) => {
            const name =
              p.fullName ||
              `${p.firstName || ""} ${p.lastName || ""}`.trim() ||
              `Passageiro ${idx + 1}`;
            return `<tr>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${idx + 1}. ${escapeHtml(name)}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${escapeHtml(p.cpf || "—")}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(p.birthDate || "—")}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(p.phone || "—")}</td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="4" style="padding:8px;color:#475569;">${escapeHtml(
          order.passengersSummary || `${paxCount} passageiro(s)`
        )}</td></tr>`;

  const html = `
  <div style="font-family:Inter,Arial,sans-serif;max-width:680px;margin:0 auto;background:#f8fafc;padding:24px;color:#0f172a;">
    <div style="background:#0b0f19;color:#ffffff;padding:20px 24px;border-radius:16px 16px 0 0;">
      <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#10b981;font-weight:700;">
        Sing Viagens • Nova Solicitação no CRM
      </div>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;">
        ${escapeHtml(order.customerName || "Cliente")} — ${escapeHtml(routeTitle)}
      </h1>
      <div style="margin-top:6px;font-size:12px;color:#94a3b8;">
        Demanda <strong style="color:#ffffff;font-family:monospace;">${escapeHtml(order.id)}</strong> • Origem: ${escapeHtml(sourceLabel)}
      </div>
    </div>

    <div style="background:#ffffff;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 16px 16px;padding:22px 24px;">
      <table style="width:100%;border-collapse:collapse;margin-bottom:18px;background:#f1f5f9;border-radius:12px;">
        <tr>
          <td style="padding:12px 14px;">
            <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Total de Milhas</div>
            <div style="font-size:18px;font-weight:800;color:#4f46e5;font-family:monospace;">
              ${totalMiles.toLocaleString("pt-BR")} milhas
            </div>
            <div style="font-size:11px;font-weight:700;color:#1e293b;margin-top:2px;">
              ${escapeHtml(loyaltySummary)}
            </div>
            <div style="font-size:11px;color:#475569;">Custo milhas: ${fmtBRL(milesCost)}</div>
          </td>
          <td style="padding:12px 14px;">
            <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Valor Final Sing</div>
            <div style="font-size:18px;font-weight:800;color:#059669;font-family:monospace;">
              ${fmtBRL(singTotal)}
            </div>
            <div style="font-size:11px;color:#475569;">
              ${singProfit > 0 ? `Lucro est.: ${fmtBRL(singProfit)}` : `Pagamento: ${escapeHtml(order.paymentMethod || "A definir")}`}
            </div>
          </td>
          <td style="padding:12px 14px;">
            <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Ref. Cia Aérea</div>
            <div style="font-size:16px;font-weight:700;color:#0f172a;font-family:monospace;">
              ${airlineRef > 0 ? fmtBRL(airlineRef) : "—"}
            </div>
            <div style="font-size:11px;color:#059669;">
              ${savings > 0 ? `Economia: ${fmtBRL(savings)}` : ""}
            </div>
          </td>
        </tr>
      </table>

      <h3 style="font-size:13px;text-transform:uppercase;color:#334155;margin:16px 0 8px;">Dados do Cliente</h3>
      <p style="margin:0;font-size:13px;line-height:1.6;">
        <strong>Nome:</strong> ${escapeHtml(order.customerName || "—")}<br/>
        <strong>WhatsApp:</strong> ${escapeHtml(order.customerPhone || "—")} • <strong>E-mail:</strong> ${escapeHtml(order.userEmail || "—")}<br/>
        <strong>CPF:</strong> ${escapeHtml(order.customerCpf || "—")}
      </p>

      <h3 style="font-size:13px;text-transform:uppercase;color:#334155;margin:16px 0 8px;">Trecho e Voos (${escapeHtml(tripLabel)})</h3>
      <p style="margin:0;font-size:13px;line-height:1.6;">
        <strong>Rota:</strong> ${escapeHtml(originLabel)} → ${escapeHtml(destLabel)}<br/>
        <strong>Ida:</strong> ${escapeHtml(fmtDatePt(order.departureDate))} — ${escapeHtml(order.airline || "—")} ${escapeHtml(order.flightCode || "")} (${escapeHtml(outboundTime)})<br/>
        ${
          order.returnDate
            ? `<strong>Volta:</strong> ${escapeHtml(fmtDatePt(order.returnDate))} — ${escapeHtml(order.returnAirline || order.airline || "—")} ${escapeHtml(order.returnFlightCode || "")} (${escapeHtml(returnTime)})<br/>`
            : ""
        }
        <strong>Franquia de Bagagem:</strong> ${escapeHtml(baggageDisclosure)}<br/>
        ${order.couponCode ? `<strong>Cupom:</strong> ${escapeHtml(order.couponCode)} (-${fmtBRL(order.couponDiscountBrl)})<br/>` : ""}
      </p>

      <h3 style="font-size:13px;text-transform:uppercase;color:#334155;margin:16px 0 8px;">Passageiros (${paxCount})</h3>
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead>
          <tr style="background:#f8fafc;text-align:left;color:#64748b;">
            <th style="padding:6px 8px;border-bottom:1px solid #cbd5e1;">Nome</th>
            <th style="padding:6px 8px;border-bottom:1px solid #cbd5e1;">CPF</th>
            <th style="padding:6px 8px;border-bottom:1px solid #cbd5e1;">Nascimento</th>
            <th style="padding:6px 8px;border-bottom:1px solid #cbd5e1;">Telefone</th>
          </tr>
        </thead>
        <tbody>${paxRowsHtml}</tbody>
      </table>

      ${
        order.crmNotes
          ? `<div style="margin-top:16px;padding:12px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;font-size:12px;color:#78350f;">
              <strong>Observações / Notas CRM:</strong><br/>${escapeHtml(order.crmNotes).replace(/\n/g, "<br/>")}
            </div>`
          : ""
      }

      <div style="margin-top:22px;text-align:center;">
        <a href="${crmDemandUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 24px;border-radius:10px;">
          Abrir Registro ${escapeHtml(order.id)} no CRM →
        </a>
      </div>
    </div>
  </div>`;

  return { to, subject, text, html };
}

export async function sendCrmDemandCreatedEmail(
  order: CrmDemandEmailInput,
  sourceLabel = "Checkout do Site"
): Promise<{ sent: boolean; reason?: string }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (!resendKey) {
    console.warn(
      `[CRM Email] RESEND_API_KEY não configurada — e-mail da demanda ${order.id} não enviado.`
    );
    return { sent: false, reason: "RESEND_API_KEY_MISSING" };
  }

  const fromEmail =
    process.env.ALERT_FROM_EMAIL?.trim() || "Sing Viagens <contato@singviagens.com.br>";
  const mail = buildCrmDemandNotificationEmail(order, sourceLabel);

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => `HTTP ${res.status}`);
      console.warn("[CRM Email] Falha Resend:", errTxt);
      return { sent: false, reason: errTxt };
    }
    return { sent: true };
  } catch (err) {
    console.warn("[CRM Email] Erro de rede ao enviar:", err);
    return { sent: false, reason: String(err) };
  }
}
