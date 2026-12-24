import { NextResponse } from "next/server";
import { requireAnyAdminModule } from "@/lib/authSession";
import {
  fetchDatabaseFromSupabase,
  updateOrderCrmInSupabase,
  writeDb,
  type CrmAuditLogEntry,
} from "@/lib/db";
import {
  getAssistedQuoteById,
  listAssistedQuotes,
  updateAssistedQuoteInSupabase,
} from "@/lib/assistedQuotesDb";
import { buildDirectCheckoutUrl } from "@/lib/assistedQuotes";
import {
  buildUpdatedProposalResendWhatsApp,
  evaluateAllOpenRecordsForMileRateDrift,
  evaluateAssistedQuoteMileRateDrift,
  evaluateCrmDemandMileRateDrift,
} from "@/lib/mileRateAudit";

function getSiteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.singviagens.com.br"
  ).replace(/\/+$/, "");
}

export async function GET(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  const [db, quotes] = await Promise.all([
    fetchDatabaseFromSupabase(),
    listAssistedQuotes(),
  ]);

  const audit = evaluateAllOpenRecordsForMileRateDrift({
    orders: db.orders,
    quotes,
    pricingConfig: db.pricingConfig,
  });

  return NextResponse.json({
    ok: true,
    audit,
  });
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAnyAdminModule(request, [
    "crm",
    "gerenciamento",
    "operacao",
  ]);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await request.json();
    const action = String(body?.action || "EVALUATE").toUpperCase();

    const [db, quotes] = await Promise.all([
      fetchDatabaseFromSupabase(),
      listAssistedQuotes(),
    ]);

    if (action === "EVALUATE") {
      const audit = evaluateAllOpenRecordsForMileRateDrift({
        orders: db.orders,
        quotes,
        pricingConfig: db.pricingConfig,
      });
      return NextResponse.json({ ok: true, audit });
    }

    if (action === "UPDATE_AND_RETURN_FOR_RESEND") {
      const entityType = String(body?.entityType || "").toUpperCase();
      const targetId = String(body?.id || "").trim();
      const customNewPayable =
        body?.customPayableBrl !== undefined &&
        Number.isFinite(Number(body.customPayableBrl)) &&
        Number(body.customPayableBrl) > 0
          ? Math.round(Number(body.customPayableBrl) * 100) / 100
          : null;

      if (!targetId) {
        return NextResponse.json(
          { error: "ID do registro é obrigatório." },
          { status: 400 }
        );
      }

      const siteUrl = getSiteUrl();
      const nowIso = new Date().toISOString();

      if (entityType === "CRM_DEMAND") {
        const orderIdx = db.orders.findIndex((o) => o.id === targetId);
        if (orderIdx < 0) {
          return NextResponse.json(
            { error: "Demanda não encontrada no CRM." },
            { status: 404 }
          );
        }
        const order = db.orders[orderIdx];
        const linkedQuote =
          quotes.find((q) => q.convertedOrderId === order.id) || null;
        const ev = evaluateCrmDemandMileRateDrift(
          order,
          db.pricingConfig,
          linkedQuote
        );
        if (!ev) {
          return NextResponse.json(
            {
              error:
                "Esta demanda já foi paga, finalizada ou não utiliza milhas.",
            },
            { status: 400 }
          );
        }

        const nextPayableBrl = customNewPayable ?? ev.recalculatedPayableBrl;
        const nextGrossBrl =
          Math.round((nextPayableBrl + ev.creditDeductionBrl) * 100) / 100;
        const nextSavingsBrl = Math.max(
          0,
          Math.round((ev.airlineDirectReferenceBrl - nextGrossBrl) * 100) / 100
        );
        const nextProfitBrl = Math.max(
          0,
          Math.round((nextGrossBrl - ev.recalculatedMilesCostBrl) * 100) / 100
        );

        const auditEntry: CrmAuditLogEntry = {
          at: nowIso,
          actorEmail: session.email.toLowerCase(),
          actorName: session.name || session.email,
          action: "REAJUSTE_MILHEIRO_REENVIO",
          summary: `Valor atualizado pela alta do milheiro (${ev.programLabel}: R$ ${ev.appliedCurrentMileRate.toFixed(
            2
          )}/mil): de R$ ${ev.currentPayableBrl.toFixed(
            2
          )} para R$ ${nextPayableBrl.toFixed(
            2
          )}. Demanda retornada para Solicitação Pendente para reenvio/confirmação do cliente.`,
        };

        const existingAudit = Array.isArray(order.crmAuditLog)
          ? order.crmAuditLog
          : [];
        const nextNotes = [
          order.crmNotes || "",
          `[${new Date().toLocaleDateString("pt-BR")}] Reajuste milheiro (${
            ev.programLabel
          } R$ ${ev.appliedCurrentMileRate.toFixed(
            2
          )}/mil): proposta atualizada de R$ ${ev.currentPayableBrl.toFixed(
            2
          )} para R$ ${nextPayableBrl.toFixed(2)} — aguardando aprovação do cliente.`,
        ]
          .filter(Boolean)
          .join("\n");

        const patch = {
          demandStatus: "SOLICITACAO_PENDENTE" as const,
          status: "EM_EMISSAO" as const,
          milesCostTotal: ev.recalculatedMilesCostBrl,
          milesPurchaseAmountBrl: ev.recalculatedMilesCostBrl,
          singTotalPrice: nextPayableBrl,
          finalAmountBrl: nextPayableBrl,
          savingsAmount: nextSavingsBrl,
          singProfitAmount: nextProfitBrl,
          // Limpa links/QR antigos gerados com o valor defasado para evitar pagamento a menor
          pixCopyPaste: "",
          pixQrCodeBase64: null,
          pixPaymentId: null,
          cardCheckoutUrl: "",
          cardPaymentId: null,
          cardTotalWithFeeBrl: null,
          crmNotes: nextNotes,
          lastUpdatedByEmail: session.email.toLowerCase(),
          crmAuditLog: [auditEntry, ...existingAudit].slice(0, 40),
          updatedAt: nowIso,
        };

        await updateOrderCrmInSupabase(order.id, patch);
        db.orders[orderIdx] = {
          ...order,
          ...patch,
        };
        writeDb(db);

        // Sincroniza também a cotação assistida vinculada, se houver
        if (linkedQuote) {
          await updateAssistedQuoteInSupabase(linkedQuote.id, {
            milesCostTotal: ev.recalculatedMilesCostBrl,
            singTotalPrice: nextGrossBrl,
            savingsAmount: nextSavingsBrl,
          }).catch(() => {});
        }

        const resendWhatsApp = buildUpdatedProposalResendWhatsApp({
          id: order.id,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          origin: order.origin,
          destination: order.destination,
          originCity: order.originCity,
          destinationCity: order.destinationCity,
          departureDate: order.departureDate,
          returnDate: order.returnDate,
          airline: order.airline,
          flightCode: order.flightCode,
          returnAirline: order.returnAirline,
          returnFlightCode: order.returnFlightCode,
          passengersSummary: order.passengersSummary,
          baggageSummary: order.baggageSummary,
          previousPayableBrl: ev.currentPayableBrl,
          updatedGrossBrl: nextGrossBrl,
          creditDeductionBrl: ev.creditDeductionBrl,
          creditDeductionReason: linkedQuote?.creditDeductionReason,
          updatedPayableBrl: nextPayableBrl,
          airlineDirectReferenceBrl: ev.airlineDirectReferenceBrl,
          directActionUrl: order.trackingToken
            ? `${siteUrl}/acompanhar/${order.trackingToken}`
            : undefined,
        });

        const freshQuotes = await listAssistedQuotes();
        const refreshedAudit = evaluateAllOpenRecordsForMileRateDrift({
          orders: db.orders,
          quotes: freshQuotes,
          pricingConfig: db.pricingConfig,
        });

        return NextResponse.json({
          ok: true,
          entityType: "CRM_DEMAND",
          updatedId: order.id,
          returnedToStatus: "SOLICITACAO_PENDENTE",
          newPayableBrl: nextPayableBrl,
          resendWhatsApp,
          audit: refreshedAudit,
        });
      }

      if (entityType === "ASSISTED_QUOTE") {
        const quote = await getAssistedQuoteById(targetId);
        if (!quote) {
          return NextResponse.json(
            { error: "Cotação assistida não encontrada." },
            { status: 404 }
          );
        }
        const ev = evaluateAssistedQuoteMileRateDrift(quote, db.pricingConfig);
        if (!ev) {
          return NextResponse.json(
            {
              error:
                "Esta cotação não está elegível para reajuste de milheiro.",
            },
            { status: 400 }
          );
        }

        const nextPayableBrl = customNewPayable ?? ev.recalculatedPayableBrl;
        const nextGrossBrl =
          Math.round((nextPayableBrl + ev.creditDeductionBrl) * 100) / 100;
        const nextSavingsBrl = Math.max(
          0,
          Math.round((ev.airlineDirectReferenceBrl - nextGrossBrl) * 100) / 100
        );

        const nextInternalNotes = [
          quote.internalNotes || "",
          `[${new Date().toLocaleDateString("pt-BR")}] Reajuste milheiro (${
            ev.programLabel
          } R$ ${ev.appliedCurrentMileRate.toFixed(
            2
          )}/mil): atualizado de R$ ${ev.currentProposedGrossBrl.toFixed(
            2
          )} para R$ ${nextGrossBrl.toFixed(2)} e retornado p/ Cotada (Pronta p/ Reenvio).`,
        ]
          .filter(Boolean)
          .join(" | ");

        // Remove snapshot de mileCostPerThousandApplied defasado das ofertas selecionadas p/ refletir o milheiro novo na próxima auditoria
        const updatedSnapshot = {
          ...(quote.selectedOptionsSnapshot || {}),
          lastMileRateRepriceAt: nowIso,
          lastAppliedMileRate: ev.appliedCurrentMileRate,
        };

        await updateAssistedQuoteInSupabase(quote.id, {
          status: "COTADA",
          milesCostTotal: ev.recalculatedMilesCostBrl,
          singTotalPrice: nextGrossBrl,
          savingsAmount: nextSavingsBrl,
          internalNotes: nextInternalNotes,
          selectedOptionsSnapshot: updatedSnapshot,
        });

        const resendWhatsApp = buildUpdatedProposalResendWhatsApp({
          id: quote.id,
          customerName: quote.customerName,
          customerPhone: quote.customerPhone,
          origin: quote.origin,
          destination: quote.destination,
          originCity: quote.originCity,
          destinationCity: quote.destinationCity,
          departureDate: quote.departureDate,
          returnDate: quote.returnDate,
          airline: quote.airline,
          flightCode: quote.flightCode,
          returnAirline: quote.returnAirline,
          returnFlightCode: quote.returnFlightCode,
          passengersSummary: quote.passengersSummary,
          baggageSummary: quote.baggageSummary,
          cabinClass: quote.cabinClass,
          previousPayableBrl: ev.currentPayableBrl,
          updatedGrossBrl: nextGrossBrl,
          creditDeductionBrl: ev.creditDeductionBrl,
          creditDeductionReason: quote.creditDeductionReason,
          updatedPayableBrl: nextPayableBrl,
          airlineDirectReferenceBrl: ev.airlineDirectReferenceBrl,
          directActionUrl: buildDirectCheckoutUrl(quote.id, siteUrl),
        });

        const freshQuotes = await listAssistedQuotes();
        const refreshedAudit = evaluateAllOpenRecordsForMileRateDrift({
          orders: db.orders,
          quotes: freshQuotes,
          pricingConfig: db.pricingConfig,
        });

        return NextResponse.json({
          ok: true,
          entityType: "ASSISTED_QUOTE",
          updatedId: quote.id,
          returnedToStatus: "COTADA",
          newPayableBrl: nextPayableBrl,
          resendWhatsApp,
          audit: refreshedAudit,
        });
      }

      return NextResponse.json(
        { error: "entityType inválido (use CRM_DEMAND ou ASSISTED_QUOTE)." },
        { status: 400 }
      );
    }

    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    console.error("[API MileRateAudit] Erro:", err);
    return NextResponse.json(
      { error: "Erro interno ao avaliar atualização de milheiros." },
      { status: 500 }
    );
  }
}
