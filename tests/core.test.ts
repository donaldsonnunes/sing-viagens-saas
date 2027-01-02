import test from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import {
  buildMetaTemplatePayload,
  detectQuoteApprovalIntent,
  normalizeBrazilianPhoneForMeta,
  normalizeBrPhoneCanonicalKey,
  parseMetaWebhookPayload,
  verifyMetaWebhookSignature,
} from "@/lib/whatsappCloudApi";
import {
  calculateLeadScore,
  extractVercelGeoFromHeaders,
  parseUserAgentContext,
  suggestOriginIataFromGeo,
} from "@/lib/leadIntelligence";
import { parseAirlineConfirmationText } from "@/lib/ticketConfirmationParser";
import {
  computeAdjustedOrderFinancials,
  findEligiblePostTripNpsOrders,
  recalculateOrderPostSaleTotals,
} from "@/lib/postSaleAdjustments";
import {
  buildAssistedQuotePrefillUrl,
  buildDirectCheckoutUrl,
} from "@/lib/assistedQuotes";
import {
  buildSupabaseOAuthAuthorizeUrl,
  hashPassword,
  verifyPassword,
  signSessionToken,
  validateEmailVerificationCode,
  verifySessionToken,
} from "@/lib/authSession";
import {
  isValidCpf,
  validatePassportWithExpiry,
} from "@/lib/documentValidation";
import {
  filterOffersBySeatAvailability,
  getRequiredSeatsCount,
  searchAndCompareFlights,
} from "@/lib/flightEngine";
import { DEFAULT_DB, calculateCouponDiscount, type CouponItem } from "@/lib/db";
import {
  mapEconomilhaProgramToAirline,
  normalizeEconomilhaResponseToOffers,
  normalizeEconomilhaResponseToSplitOffers,
  parseEconomilhaHistoryPayloadToSummary,
  repriceOfferWithRealAirlineCash,
} from "@/lib/economilhaService";
import { selectCostOptimizedEconomilhaPrograms } from "@/lib/flightGateway";
import {
  determineRequiredLeg2Dates,
  pairSelfTransferCombinations,
  selectSmartSelfTransferHubs,
} from "@/lib/selfTransferEngine";
import type { FlightOfferResult } from "@/lib/flightEngine";
import { slugifyShowTitle } from "@/lib/showsHelper";
import {
  filterProvidersUsingRouteIntelligence,
  recordRouteSearchOutcome,
  resetRouteIntelligence,
} from "@/lib/routeIntelligence";
import { extractNearby7DaysAndMonthHighlights } from "@/lib/monthlyCrawlerService";
import { parseMcpJsonRpcPayload } from "@/lib/economilhaAlertsService";
import {
  calculateAgeOnDate,
  generatePartnerApiKey,
  hashApiKey,
  generateOnboardingToken,
  isValidWhatsAppPhone,
  normalizeWhatsAppDigits,
} from "@/lib/partnerApiAuth";
import { buildSingOpenApiSpec } from "@/lib/openApiSpec";
import {
  buildAdminPaymentWhatsAppMessage,
  buildPassengerTicketWhatsAppMessage,
  buildTelegramSupplierShareMessage,
  computeDemandSlaStatus,
  computeFinanceSummary,
  normalizeDemandStatus,
} from "@/lib/travelDemandCrm";
import { normalizeTelegramUsername } from "@/lib/milesSuppliers";
import {
  buildAssistedQuoteClientWhatsApp,
  buildPassengersSummaryFromCounts,
  computeAssistedQuoteStats,
  normalizeAssistedQuoteHotelInclusion,
} from "@/lib/assistedQuotes";
import {
  buildHotelSearchQueryForDestination,
  computeHotelNightsCount,
  normalizeSerpGoogleHotelsPayload,
} from "@/lib/googleHotelsSerpService";
import { computePixCrc16, generateBacenPixPayload } from "@/lib/pixEmv";
import {
  buildCheckinReminderWhatsAppMessage,
  findUpcomingCheckinCandidates,
  getAirlineCheckinUrl,
} from "@/lib/checkinReminders";
import {
  AIRPORTS,
  METRO_CITY_GROUPS,
  isSameCityAirports,
  searchAirports,
} from "@/data/airports";
import {
  findGlobalAirportByIata,
  getGlobalAirportsStats,
  searchGlobalAirports,
} from "@/lib/worldAirportsSearch";
import {
  buildCardInstallmentTable,
  buildCardPaymentWhatsAppMessage,
  calculateCardInstallmentOption,
} from "@/lib/cardInstallments";
import {
  resolveAsaasBaseUrl,
  verifyAsaasWebhookToken,
} from "@/lib/asaasGateway";
import {
  applyLcmUpdatesToPricingConfig,
  parseLcmBulletinText,
} from "@/lib/lcmMilesParser";
import {
  hasAdminModule,
  resolveEffectiveAdminAccess,
} from "@/lib/adminRbac";

test("Auth: hashPassword gera hash scrypt e verifyPassword valida corretamente", () => {
  const hashed = hashPassword("SingTeste#2026");
  assert.ok(hashed.startsWith("scrypt:"));
  const ok = verifyPassword("SingTeste#2026", hashed);
  assert.equal(ok.valid, true);
  assert.equal(ok.needsRehash, false);

  const wrong = verifyPassword("SenhaErrada", hashed);
  assert.equal(wrong.valid, false);

  // Migração transparente de senha legada em texto puro
  const legacy = verifyPassword("sing2026", "sing2026");
  assert.equal(legacy.valid, true);
  assert.equal(legacy.needsRehash, true);
});

test("Auth: signSessionToken e verifySessionToken validam sessão e rejeitam adulteração", () => {
  const token = signSessionToken({
    userId: "usr-1",
    email: "DONALDSON.NUNES@GMAIL.COM",
    name: "Donaldson Nunes",
    role: "ADMIN",
  });
  const payload = verifySessionToken(token);
  assert.ok(payload);
  assert.equal(payload?.email, "donaldson.nunes@gmail.com");
  assert.equal(payload?.role, "ADMIN");

  // Token adulterado deve falhar
  const tampered = `${token.slice(0, -3)}xxx`;
  assert.equal(verifySessionToken(tampered), null);
});

test("Documentos: isValidCpf e validatePassportWithExpiry", () => {
  assert.equal(isValidCpf("52998224725"), true);
  assert.equal(isValidCpf("12345678900"), false);
  assert.equal(isValidCpf("111.111.111-11", false), false);

  const okEmpty = validatePassportWithExpiry("", "");
  assert.equal(okEmpty.valid, true);

  const expired = validatePassportWithExpiry("FP123456", "2020-01-01");
  assert.equal(expired.valid, false);

  const validFuture = validatePassportWithExpiry("FP123456", "2032-10-10");
  assert.equal(validFuture.valid, true);
});

test("Precificação Sing: aplica milheiro + spread e calcula economia vs. Cia Aérea", () => {
  const offers = searchAndCompareFlights(
    {
      origin: "GRU",
      destination: "GIG",
      departureDate: "2026-12-10",
      returnDate: "2026-12-15",
      tripType: "ROUND_TRIP",
      adults: 2,
      childrenAges: [8, 1],
      cabinClass: "ECONOMY",
    },
    DEFAULT_DB.pricingConfig
  );

  assert.ok(offers.length >= 3);
  for (const offer of offers) {
    const p = offer.pricingBreakdown;
    assert.equal(offer.passengerBreakdown.adultsCount, 2);
    assert.equal(offer.passengerBreakdown.childrenCount, 1);
    assert.equal(offer.passengerBreakdown.infantsCount, 1);
    assert.equal(
      p.singFinalSalePriceTotal,
      p.totalMilesCostWithTaxes + p.singProfitAmount
    );
    assert.ok(p.singFinalSalePriceTotal < p.airlineDirectCashPriceTotal);
    assert.ok(offer.bestSavingsVsOperatingAirline > 0);
  }
});

test("Cupons: valida valor fixo, percentual, teto de 30% e pedido mínimo", () => {
  const fixedCoupon: CouponItem = {
    id: "c1",
    code: "SINGSHOW50",
    description: "50 reais off",
    discountType: "FIXED",
    discountValue: 50,
    minOrderBrl: 500,
    maxUses: 10,
    currentUses: 0,
    active: true,
    createdAt: new Date().toISOString(),
  };

  const resOk = calculateCouponDiscount(fixedCoupon, 1000);
  assert.equal(resOk.valid, true);
  assert.equal(resOk.discountAmount, 50);

  const resLow = calculateCouponDiscount(fixedCoupon, 300);
  assert.equal(resLow.valid, false);

  const pctCoupon: CouponItem = {
    ...fixedCoupon,
    id: "c2",
    code: "VIP10",
    discountType: "PERCENT",
    discountValue: 10,
  };
  const resPct = calculateCouponDiscount(pctCoupon, 2000);
  assert.equal(resPct.valid, true);
  assert.equal(resPct.discountAmount, 200);
});

test("EconoMilha: mapeia programas e normaliza resposta JSON em FlightOfferResult", () => {
  assert.equal(mapEconomilhaProgramToAirline("smiles").code, "GOL");
  assert.equal(mapEconomilhaProgramToAirline("latam_pass").code, "LATAM");
  assert.equal(mapEconomilhaProgramToAirline("tap").code, "TAP");

  const offers = normalizeEconomilhaResponseToOffers(
    {
      route: "GRU → LIS",
      date: "2027-03-12",
      results: [
        {
          program: "smiles",
          miles: 68400,
          taxes: 412.3,
          stops: 0,
          cabin: "economy",
        },
        {
          program: "tap",
          miles: 72000,
          taxes: 389.9,
          stops: 0,
          cabin: "economy",
        },
      ],
    },
    {
      origin: "GRU",
      destination: "LIS",
      departureDate: "2027-03-12",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    DEFAULT_DB.pricingConfig,
    "ECONOMILHA_LIVE"
  );

  assert.equal(offers.length, 2);
  assert.equal(offers[0].sourceGateway, "ECONOMILHA");
  assert.equal(offers[0].operatingAirlineCode, "GOL");
  assert.equal(offers[1].operatingAirlineCode, "TAP");
  assert.ok(offers[0].pricingBreakdown.singFinalSalePriceTotal > 0);
});

test("EconoMilha PARSED oficial (OpenAPI 3.1): desempacota results[].flights[] com legs[] e fares[]", () => {
  const officialParsedPayload = {
    results: [
      {
        airline: "LATAM",
        success: true,
        flights: [
          {
            id: "ba2b7811-9117-4825-a0aa-3d7ea50997a0",
            airlineLoyalty: "LATAM",
            origin: "POA",
            destination: "MAD",
            departureDate: "2026-11-22T19:40:00",
            arrivalDate: "2026-11-23T13:35:00",
            cabinType: "ECONOMY",
            tripType: "ONE_WAY",
            direction: "OUTBOUND",
            stops: 1,
            durationMinutes: 835,
            flightCode: "LA3987",
            fares: [
              {
                fareType: "LATAM_LIGHT",
                miles: 82104,
                money: 0.0,
                taxes: 111.67,
                fees: 0.0,
                totalMoney: 111.67,
              },
            ],
            legs: [
              {
                airlineCode: "LA",
                flightNumber: "3987",
                departureAirport: "POA",
                arrivalAirport: "GRU",
                departureDate: "2026-11-22T19:40:00",
                arrivalDate: "2026-11-22T21:30:00",
                durationMinutes: 110,
                isConnection: false,
              },
              {
                airlineCode: "LA",
                flightNumber: "8066",
                departureAirport: "GRU",
                arrivalAirport: "MAD",
                departureDate: "2026-11-22T23:35:00",
                arrivalDate: "2026-11-23T13:35:00",
                durationMinutes: 600,
                isConnection: true,
              },
            ],
          },
        ],
      },
    ],
  };

  const offers = normalizeEconomilhaResponseToOffers(
    officialParsedPayload,
    {
      origin: "POA",
      destination: "MAD",
      departureDate: "2026-11-22",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    DEFAULT_DB.pricingConfig,
    "ECONOMILHA_LIVE"
  );

  assert.equal(offers.length, 1);
  assert.equal(offers[0].flightNumber, "LA3987");
  assert.equal(offers[0].departureTime, "19:40");
  assert.equal(offers[0].arrivalTime, "13:35 (+1)");
  assert.equal(offers[0].duration, "13h 55m");
  assert.equal(offers[0].stops, 1);
  assert.equal(offers[0].connections.length, 1);
  assert.equal(offers[0].connections[0].airportCode, "GRU");
  assert.equal(offers[0].connections[0].layoverDuration, "02h 05m");
  assert.equal(offers[0].pricingBreakdown.totalMilesRequired, 82104);
});

test("EconoMilha: balanceia LATAM + Smiles, soma Ida+Volta e aplica margem parametrizada (50%) sobre Cia real", () => {
  const latamOutbounds = Array.from({ length: 20 }, (_, i) => ({
    id: `latam-out-${i}`,
    airlineLoyalty: "LATAM",
    origin: "FLN",
    destination: "CNF",
    departureDate: `2026-12-10T${String(7 + (i % 12)).padStart(2, "0")}:00:00`,
    arrivalDate: `2026-12-10T${String(9 + (i % 12)).padStart(2, "0")}:00:00`,
    direction: "OUTBOUND",
    stops: 0,
    durationMinutes: 120,
    flightCode: `LA30${i}`,
    fares: [{ miles: 20000 + i * 500, taxes: 55 }],
    legs: [],
  }));
  const latamReturns = [
    {
      id: "latam-ret-1",
      airlineLoyalty: "LATAM",
      origin: "CNF",
      destination: "FLN",
      departureDate: "2026-12-15T18:00:00",
      arrivalDate: "2026-12-15T20:00:00",
      direction: "RETURN",
      stops: 0,
      durationMinutes: 120,
      flightCode: "LA3999",
      fares: [{ miles: 16000, taxes: 55 }],
      legs: [],
    },
  ];
  const smilesFlights = [
    {
      id: "smiles-out-1",
      airlineLoyalty: "SMILES",
      origin: "FLN",
      destination: "CNF",
      departureDate: "2026-12-10T10:30:00",
      arrivalDate: "2026-12-10T12:20:00",
      direction: "OUTBOUND",
      stops: 0,
      durationMinutes: 110,
      flightCode: "G31500",
      fares: [{ miles: 18000, taxes: 55 }],
      legs: [],
    },
    {
      id: "smiles-ret-1",
      airlineLoyalty: "SMILES",
      origin: "CNF",
      destination: "FLN",
      departureDate: "2026-12-15T19:00:00",
      arrivalDate: "2026-12-15T20:55:00",
      direction: "RETURN",
      stops: 0,
      durationMinutes: 115,
      flightCode: "G31501",
      fares: [{ miles: 17000, taxes: 55 }],
      legs: [],
    },
  ];

  const offers = normalizeEconomilhaResponseToOffers(
    {
      results: [
        { airline: "LATAM", success: true, flights: [...latamOutbounds, ...latamReturns] },
        { airline: "SMILES", success: true, flights: smilesFlights },
      ],
    },
    {
      origin: "FLN",
      destination: "CNF",
      departureDate: "2026-12-10",
      returnDate: "2026-12-15",
      tripType: "ROUND_TRIP",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    DEFAULT_DB.pricingConfig,
    "ECONOMILHA_LIVE"
  );

  // Deve conter tanto LATAM (top 5) quanto SMILES (1) — Smiles não foi cortada!
  const latamOffers = offers.filter((o) => o.operatingAirlineCode === "LATAM");
  const smilesOffers = offers.filter((o) => o.operatingAirlineCode === "GOL");
  assert.equal(latamOffers.length, 5);
  assert.equal(smilesOffers.length, 1);

  // Soma real Ida (20.000) + Volta (16.000) = 36.000 milhas, com código real LA3999
  assert.equal(latamOffers[0].pricingBreakdown.totalMilesRequired, 36000);
  assert.equal(latamOffers[0].returnFlightNumber, "LA3999");

  // Re-precificação com preço comercial REAL da Cia Aérea + margem exata de 50%
  // Custo LATAM: (36.000 / 1000) * 24,50 = R$ 882 + taxas R$ 110 = R$ 992
  // Se o preço real na Cia for R$ 1.492 -> diferença = R$ 500 -> 50% = R$ 250 lucro -> Sing = R$ 1.242
  const repriced = repriceOfferWithRealAirlineCash(
    latamOffers[0],
    1492,
    { ...DEFAULT_DB.pricingConfig, profitShareOnSavingsPercent: 50, fixedEmissionFeePerPassenger: 0 },
    { LATAM: 1492, GOL: 1580 }
  );
  assert.equal(repriced.pricingBreakdown.totalMilesCostWithTaxes, 992);
  assert.equal(repriced.pricingBreakdown.airlineDirectCashPriceTotal, 1492);
  assert.equal(repriced.pricingBreakdown.grossSpreadDifference, 500);
  assert.equal(repriced.pricingBreakdown.singProfitAmount, 250);
  assert.equal(repriced.pricingBreakdown.singFinalSalePriceTotal, 1242);
  assert.equal(repriced.bestSavingsVsOperatingAirline, 250);
});

test("SEO Shows: slugifyShowTitle gera slugs limpos sem acentos", () => {
  assert.equal(
    slugifyShowTitle("Rock in Rio — Edição Especial"),
    "rock-in-rio-edicao-especial"
  );
  assert.equal(
    slugifyShowTitle("The Town & Grandes Turnês SP"),
    "the-town-grandes-turnes-sp"
  );
});

test("Inteligência de Rotas: aprende quais Cias retornam no trecho e filtra provedores vazios nas próximas buscas", async () => {
  await resetRouteIntelligence("FLN", "POA");
  await recordRouteSearchOutcome({
    origin: "FLN",
    destination: "POA",
    gateway: "ECONOMILHA",
    providersWithResults: [
      { provider: "LATAM", flightsCount: 24 },
      { provider: "SMILES", flightsCount: 12 },
    ],
    providersEmpty: ["AZUL"],
    airlinesObserved: ["LATAM", "GOL"],
  });

  const ecoFilter = filterProvidersUsingRouteIntelligence({
    origin: "FLN",
    destination: "POA",
    candidateProviders: ["LATAM", "SMILES", "AZUL"],
    gateway: "ECONOMILHA",
  });

  assert.equal(ecoFilter.intelligenceApplied, true);
  assert.deepEqual(ecoFilter.selected, ["LATAM", "SMILES"]);
  assert.equal(ecoFilter.skippedByIntelligence.length, 1);
  assert.equal(ecoFilter.skippedByIntelligence[0].provider, "AZUL");

  const apiVFilter = filterProvidersUsingRouteIntelligence({
    origin: "FLN",
    destination: "POA",
    candidateProviders: ["tarifado", "latam", "smiles", "azul"],
    gateway: "APIVIAGENS",
    alwaysInclude: ["tarifado"],
  });
  assert.equal(apiVFilter.intelligenceApplied, true);
  assert.deepEqual(apiVFilter.selected, ["tarifado", "latam", "smiles"]);
});

test("Calendário Mensal: extrai janela de 7 dias próximos e top 3 datas mais baratas do mês", () => {
  const days = Array.from({ length: 30 }, (_, idx) => {
    const day = String(idx + 1).padStart(2, "0");
    return {
      date: `2026-12-${day}`,
      dayOfWeekLabel: "Seg",
      estimatedLowestSingBRL: 600 + ((idx * 37) % 250),
      estimatedLowestMiles: 14000,
      bestProviderHint: "latam" as const,
      isCheapestInWindow: false,
      isSelectedDate: false,
      source: "CACHE_REAL" as const,
    };
  });
  // Define explicitamente 3 dias mais baratos do mês
  days[2].estimatedLowestSingBRL = 410;
  days[10].estimatedLowestSingBRL = 430;
  days[24].estimatedLowestSingBRL = 450;

  const { nearby7Days, cheapestMonthDays } = extractNearby7DaysAndMonthHighlights(
    days,
    "2026-12-12"
  );

  assert.equal(nearby7Days.length, 7);
  assert.equal(nearby7Days[3].date, "2026-12-12");
  assert.equal(nearby7Days[3].isSelectedDate, true);
  assert.equal(cheapestMonthDays.length, 3);
  assert.equal(cheapestMonthDays[0].date, "2026-12-03");
  assert.equal(cheapestMonthDays[0].estimatedLowestSingBRL, 410);
});

test("EconoMilha Smiles & Money: soma fare.money no custo real e escolhe menor custo total em R$", () => {
  const pricing = {
    ...DEFAULT_DB.pricingConfig,
    mileCostPerThousand: { ...DEFAULT_DB.pricingConfig.mileCostPerThousand, GOL: 17 },
    profitShareOnSavingsPercent: 50,
  };

  // Voo 1 tem SMILES (18.000 mi + R$ 0 = R$ 306 + 55 = R$ 361) e SMILES_AND_MONEY (2.600 mi + R$ 290 = R$ 334 + 55 = R$ 389)
  // Deve escolher SMILES (R$ 361) e NÃO SMILES_AND_MONEY!
  // Voo 2 só tem SMILES_AND_MONEY (2.600 mi + R$ 290 + 55 taxas = R$ 389) — deve somar os R$ 290!
  const offers = normalizeEconomilhaResponseToOffers(
    {
      results: [
        {
          airline: "SMILES",
          success: true,
          flights: [
            {
              id: "g3-1",
              airlineLoyalty: "SMILES",
              origin: "FLN",
              destination: "CNF",
              departureDate: "2027-02-17T09:50:00",
              arrivalDate: "2027-02-17T13:50:00",
              direction: "OUTBOUND",
              stops: 1,
              durationMinutes: 240,
              flightCode: "G31311",
              fares: [
                { fareType: "SMILES", miles: 18000, money: 0, taxes: 55, fees: 0 },
                { fareType: "SMILES_AND_MONEY", miles: 2600, money: 290, taxes: 55, fees: 0 },
              ],
              legs: [],
            },
            {
              id: "g3-2",
              airlineLoyalty: "SMILES",
              origin: "FLN",
              destination: "CNF",
              departureDate: "2027-02-17T14:00:00",
              arrivalDate: "2027-02-17T18:00:00",
              direction: "OUTBOUND",
              stops: 1,
              durationMinutes: 240,
              flightCode: "G31312",
              fares: [
                { fareType: "SMILES_AND_MONEY", miles: 2600, money: 290, taxes: 55, fees: 0 },
              ],
              legs: [],
            },
          ],
        },
      ],
    },
    {
      origin: "FLN",
      destination: "CNF",
      departureDate: "2027-02-17",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricing,
    "ECONOMILHA_LIVE"
  );

  assert.equal(offers.length, 2);
  // Voo 1 (mais barato) escolheu SMILES: 18k * 17 = 306 + 55 = R$ 361
  assert.equal(offers[0].flightNumber, "G31311");
  assert.equal(offers[0].pricingBreakdown.totalMilesRequired, 18000);
  assert.equal(offers[0].pricingBreakdown.totalMilesCostWithTaxes, 361);

  // Voo 2 somou os R$ 290 do Smiles & Money: 2.6k * 17 = 44.2 + 290 = 334 + 55 = R$ 389
  assert.equal(offers[1].flightNumber, "G31312");
  assert.equal(offers[1].pricingBreakdown.totalMilesCostWithTaxes, 389);
});

test("Ida e Volta separadas: precifica por trecho/passageiro, compara Mesmo Voo exato e soma na lateral", () => {
  const pricing = {
    ...DEFAULT_DB.pricingConfig,
    profitShareOnSavingsPercent: 50,
    fixedEmissionFeePerPassenger: 0,
    mileCostPerThousand: {
      ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
      GOL: 17,
      LATAM: 24,
    },
  };

  const split = normalizeEconomilhaResponseToSplitOffers(
    {
      results: [
        {
          airline: "SMILES",
          success: true,
          flights: [
            {
              id: "out-g3",
              airlineLoyalty: "SMILES",
              origin: "FLN",
              destination: "CNF",
              departureDate: "2027-02-17T12:15:00",
              arrivalDate: "2027-02-17T17:20:00",
              direction: "OUTBOUND",
              stops: 1,
              durationMinutes: 305,
              flightCode: "G31259",
              fares: [{ fareType: "SMILES", miles: 10000, money: 0, taxes: 50, fees: 0 }],
              legs: [],
            },
            {
              id: "ret-g3",
              airlineLoyalty: "SMILES",
              origin: "CNF",
              destination: "FLN",
              departureDate: "2027-02-22T09:50:00",
              arrivalDate: "2027-02-22T13:50:00",
              direction: "RETURN",
              stops: 1,
              durationMinutes: 240,
              flightCode: "G31311",
              fares: [{ fareType: "SMILES", miles: 12000, money: 0, taxes: 50, fees: 0 }],
              legs: [],
            },
          ],
        },
      ],
    },
    {
      origin: "FLN",
      destination: "CNF",
      departureDate: "2027-02-17",
      returnDate: "2027-02-22",
      tripType: "ROUND_TRIP",
      adults: 2,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricing,
    "ECONOMILHA_LIVE"
  );

  assert.equal(split.outboundOffers.length, 1);
  assert.equal(split.returnOffers.length, 1);

  const outOffer = split.outboundOffers[0];
  const retOffer = split.returnOffers[0];

  assert.equal(outOffer.legDirection, "OUTBOUND");
  assert.equal(outOffer.priceScope, "PER_LEG");
  assert.equal(outOffer.originAirport.iata, "FLN");
  assert.equal(outOffer.destinationAirport.iata, "CNF");
  assert.equal(outOffer.flightNumber, "G31259");
  assert.equal(outOffer.departureTime, "12:15");
  // 2 adultos: (20k * 17) + (50 * 2) = 340 + 100 = R$ 440 custo do trecho de ida
  assert.equal(outOffer.pricingBreakdown.totalMilesCostWithTaxes, 440);

  assert.equal(retOffer.legDirection, "RETURN");
  assert.equal(retOffer.priceScope, "PER_LEG");
  assert.equal(retOffer.originAirport.iata, "CNF");
  assert.equal(retOffer.destinationAirport.iata, "FLN");
  assert.equal(retOffer.flightNumber, "G31311");
  assert.equal(retOffer.departureTime, "09:50");
  // 2 adultos: (24k * 17) + (50 * 2) = 408 + 100 = R$ 508 custo do trecho de volta
  assert.equal(retOffer.pricingBreakdown.totalMilesCostWithTaxes, 508);

  // Re-precifica a volta com preço comercial real do trecho de volta (R$ 708 para 2 pax -> spread 200 -> lucro 100 -> venda 608 / 304 por pax)
  const repricedRet = repriceOfferWithRealAirlineCash(
    retOffer,
    708,
    pricing,
    { GOL: 708, LATAM: 740 },
    { LATAM: "LA3410" }
  );
  assert.equal(repricedRet.pricingBreakdown.singFinalSalePriceTotal, 608);
  assert.equal(repricedRet.pricingBreakdown.singPricePerPersonAvg, 304);
  assert.equal(repricedRet.airlineDirectComparison[0].flightNumber, "G31311");
  assert.equal(repricedRet.airlineDirectComparison[0].isSameOperatedFlight, true);
  assert.equal(repricedRet.airlineDirectComparison[1].flightNumber, "LA3410");
  assert.ok(
    !repricedRet.airlineDirectComparison.some((c) => c.flightNumber.endsWith("—"))
  );
});

test("Disponibilidade de assentos: filtra trechos sem vagas suficientes para o grupo (bebê de colo não ocupa assento)", () => {
  assert.equal(getRequiredSeatsCount(3, [1]), 3);
  assert.equal(getRequiredSeatsCount(2, [5, 8, 1]), 4);

  const split = normalizeEconomilhaResponseToSplitOffers(
    {
      results: [
        {
          airline: "SMILES",
          success: true,
          flights: [
            {
              id: "too-few-seats",
              airlineLoyalty: "SMILES",
              origin: "FLN",
              destination: "CNF",
              departureDate: "2027-02-17T08:00:00",
              arrivalDate: "2027-02-17T10:00:00",
              direction: "OUTBOUND",
              stops: 0,
              durationMinutes: 120,
              flightCode: "G31001",
              availableSeats: 2,
              fares: [{ fareType: "SMILES", miles: 9000, money: 0, taxes: 55, fees: 0 }],
              legs: [],
            },
            {
              id: "exact-seats",
              airlineLoyalty: "SMILES",
              origin: "FLN",
              destination: "CNF",
              departureDate: "2027-02-17T11:00:00",
              arrivalDate: "2027-02-17T13:00:00",
              direction: "OUTBOUND",
              stops: 0,
              durationMinutes: 120,
              flightCode: "G31002",
              availableSeats: 3,
              fares: [{ fareType: "SMILES", miles: 12000, money: 0, taxes: 55, fees: 0 }],
              legs: [],
            },
            {
              id: "null-seats",
              airlineLoyalty: "LATAM",
              origin: "FLN",
              destination: "CNF",
              departureDate: "2027-02-17T14:00:00",
              arrivalDate: "2027-02-17T16:00:00",
              direction: "OUTBOUND",
              stops: 0,
              durationMinutes: 120,
              flightCode: "LA3003",
              availableSeats: null,
              fares: [{ fareType: "LATAM_LIGHT", miles: 13000, money: 0, taxes: 55, fees: 0 }],
              legs: [],
            },
          ],
        },
      ],
    },
    {
      origin: "FLN",
      destination: "CNF",
      departureDate: "2027-02-17",
      tripType: "ONE_WAY",
      adults: 3,
      childrenAges: [1], // bebê de colo não ocupa assento
      cabinClass: "ECONOMY",
    },
    DEFAULT_DB.pricingConfig,
    "ECONOMILHA_LIVE"
  );

  // G31001 (2 assentos) deve ser descartado; G31002 (3 assentos) e LA3003 (null) permanecem
  assert.equal(split.outboundOffers.length, 2);
  assert.ok(!split.outboundOffers.some((o) => o.flightNumber === "G31001"));
  const g3 = split.outboundOffers.find((o) => o.flightNumber === "G31002");
  const la = split.outboundOffers.find((o) => o.flightNumber === "LA3003");
  assert.equal(g3?.availableSeats, 3);
  assert.equal(la?.availableSeats, null);

  // Se precisar de 4 assentos, G31002 (3 assentos) também é filtrado
  const for4Seats = filterOffersBySeatAvailability(split.outboundOffers, 4);
  assert.equal(for4Seats.length, 1);
  assert.equal(for4Seats[0].flightNumber, "LA3003");
});

test("Histórico de Voos (/radar): agrupa datas mais baratas, filtra por mês e ranqueia por Companhia", () => {
  const pricing = {
    ...DEFAULT_DB.pricingConfig,
    mileCostPerThousand: {
      ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
      GOL: 17,
      LATAM: 24,
    },
  };

  const parsed = parseEconomilhaHistoryPayloadToSummary(
    {
      total: 3,
      lookbackDays: 30,
      flights: [
        {
          id: "h1",
          airlineLoyalty: "SMILES_GOL",
          departureDate: "2027-03-10T10:30:00",
          flightCode: "G3-8001",
          basePrice: 45000,
          milesClubPrice: 38000,
          availableSeats: 3,
          createdAt: "2026-12-05T14:22:00Z",
          fares: [{ miles: 38000, money: 0, taxes: 195, fees: 0 }],
          legs: [{ airlineCode: "G3" }],
        },
        {
          id: "h2",
          airlineLoyalty: "LATAM",
          departureDate: "2027-03-10T22:00:00",
          flightCode: "LA8100",
          basePrice: 35000,
          milesClubPrice: 35000,
          availableSeats: 5,
          createdAt: "2026-12-06T10:00:00Z",
          fares: [{ miles: 35000, money: 0, taxes: 195, fees: 0 }],
          legs: [{ airlineCode: "LA" }],
        },
        {
          id: "h3",
          airlineLoyalty: "SMILES_GOL",
          departureDate: "2027-04-12T08:15:00",
          flightCode: "G3-8002",
          basePrice: 30000,
          milesClubPrice: 30000,
          availableSeats: 4,
          createdAt: "2026-12-06T12:00:00Z",
          fares: [{ miles: 30000, money: 0, taxes: 195, fees: 0 }],
          legs: [{ airlineCode: "G3" }],
        },
      ],
    },
    {
      origin: "GRU",
      destination: "MIA",
      cabinType: "ECONOMY",
      lookbackDays: 30,
      isInternational: true,
      pricingConfig: pricing,
    }
  );

  assert.ok(parsed);
  assert.equal(parsed.totalSamples, 3);
  assert.deepEqual(parsed.availableMonths, ["2027-03", "2027-04"]);
  // 2 datas únicas: 2027-03-10 (menor foi GOL 38k*17+195 = 841 vs LATAM 35k*24+195 = 1035) e 2027-04-12 (30k*17+195 = 705)
  assert.equal(parsed.cheapestByDate.length, 2);
  assert.equal(parsed.cheapestByDate[0].departureDate, "2027-03-10");
  assert.equal(parsed.cheapestByDate[0].airlineCode, "GOL");
  assert.equal(parsed.cheapestByDate[0].estimatedBrl, 841);
  assert.equal(parsed.cheapestByDate[1].departureDate, "2027-04-12");
  assert.equal(parsed.cheapestByDate[1].estimatedBrl, 705);
  assert.equal(parsed.cheapestByDate[1].isCheapestOverall, true);
  assert.equal(parsed.byAirline[0].airlineCode, "GOL");
  assert.equal(parsed.byAirline[1].airlineCode, "LATAM");
});

test("Alertas EconoMilha MCP: parseia resposta Streamable HTTP (SSE data: e JSON direto)", () => {
  const sseText =
    'event: message\ndata: {"jsonrpc":"2.0","id":3,"result":{"isError":false,"structuredContent":{"alerts":[],"used":0,"limit":10}}}\n\n';
  const parsedSse = parseMcpJsonRpcPayload(sseText);
  assert.equal(parsedSse.result.structuredContent.used, 0);
  assert.equal(parsedSse.result.structuredContent.limit, 10);

  const plainJson = '{"jsonrpc":"2.0","id":4,"result":{"structuredContent":{"used":2,"limit":10}}}';
  const parsedJson = parseMcpJsonRpcPayload(plainJson);
  assert.equal(parsedJson.result.structuredContent.used, 2);
});

test("Partner API v1: gera chave sk_sing_ com hash SHA-256, token 72h e valida/normaliza WhatsApp obrigatório", () => {
  const { rawKey, keyPrefix, keyHash } = generatePartnerApiKey();
  assert.ok(rawKey.startsWith("sk_sing_"));
  assert.equal(keyPrefix, rawKey.slice(0, 16));
  assert.equal(keyHash, hashApiKey(rawKey));
  assert.equal(keyHash.length, 64);

  const onboarding = generateOnboardingToken();
  assert.ok(onboarding.token.length >= 24);
  assert.ok(new Date(onboarding.expiresAtIso).getTime() > Date.now() + 70 * 60 * 60 * 1000);

  assert.equal(isValidWhatsAppPhone("(11) 98888-7777"), true);
  assert.equal(isValidWhatsAppPhone("+55 48 99123-4567"), true);
  assert.equal(isValidWhatsAppPhone("12345"), false);
  assert.equal(isValidWhatsAppPhone(""), false);

  assert.equal(normalizeWhatsAppDigits("(11) 98888-7777"), "5511988887777");
  assert.equal(normalizeWhatsAppDigits("+55 48 99123-4567"), "5548991234567");
});

test("Partner API v1: especificação OpenAPI 3.1 documenta segurança, lote de usuários, passageiros e busca", () => {
  const spec = buildSingOpenApiSpec("https://www.singviagens.com.br");
  assert.equal(spec.openapi, "3.1.0");
  assert.ok(spec.components.securitySchemes.ApiKeyAuth);
  assert.ok(spec.components.securitySchemes.BearerAuth);
  assert.ok(spec.paths["/api/v1/health"]?.get);
  assert.ok(spec.paths["/api/v1/users/batch"]?.post);
  assert.ok(spec.paths["/api/v1/users/{email}/passengers"]?.get);
  assert.ok(spec.paths["/api/v1/users/{email}/passengers"]?.post);
  assert.ok(spec.paths["/api/v1/flights/search"]?.post);
  assert.ok(
    spec.components.schemas.BatchMemberInput.required.includes("phone"),
    "Campo phone deve estar marcado como obrigatório no schema Swagger"
  );
  assert.ok(
    spec.components.schemas.FlightSearchRequest.required.includes("adminEmail"),
    "Campo adminEmail deve ser obrigatório na busca via API"
  );
  assert.ok(
    spec.components.schemas.FlightSearchRequest.required.includes("passengerCpfs"),
    "Campo passengerCpfs deve ser obrigatório na busca via API"
  );

  // Idade na data do voo (adulto, criança e bebê de colo)
  assert.equal(calculateAgeOnDate("1988-05-14", "2027-02-17"), 38);
  assert.equal(calculateAgeOnDate("2020-03-01", "2027-02-17"), 6);
  assert.equal(calculateAgeOnDate("2026-06-10", "2027-02-17"), 0);
});

test("CRM de Demandas: normaliza status e gera mensagens WhatsApp (Cobrança PIX + Bilhete Passageiro)", () => {
  assert.equal(normalizeDemandStatus(undefined, "EM_EMISSAO"), "SOLICITACAO_PENDENTE");
  assert.equal(normalizeDemandStatus("PENDENTE_PAGAMENTO", "EM_EMISSAO"), "PENDENTE_PAGAMENTO");
  assert.equal(normalizeDemandStatus(undefined, "CANCELADO"), "CANCELADO");

  const chargeMsg = buildAdminPaymentWhatsAppMessage({
    id: "DEM-123",
    pnr: "X9K4LP",
    customerName: "Carlos Mendes",
    customerPhone: "(11) 98888-7777",
    airline: "GOL Linhas Aéreas",
    flightCode: "G3 1817 / G3 1311",
    origin: "FLN",
    destination: "CNF",
    originCity: "Florianópolis (FLN)",
    destinationCity: "Belo Horizonte (CNF)",
    departureDate: "2027-02-17",
    returnDate: "2027-02-22",
    outboundDepartureTime: "10:40",
    outboundArrivalTime: "19:00",
    returnDepartureTime: "12:10",
    returnArrivalTime: "16:20",
    passengersSummary: "2 Adultos",
    passengersDetails: [
      {
        typeLabel: "Adulto 1",
        fullName: "Carlos Mendes",
        cpf: "529.982.247-25",
        documentCpfOrPassport: "529.982.247-25",
        birthDate: "1988-05-14",
        phone: "11988887777",
      },
    ],
    finalAmountBrl: 578,
    airlineDirectReferencePrice: 890,
    pixKey: "financeiro@singviagens.com.br",
    pixBeneficiary: "Sing Viagens e Turismo Ltda",
  });

  assert.equal(chargeMsg.targetPhone, "5511988887777");
  assert.ok(chargeMsg.formattedMessage.includes("X9K4LP"));
  assert.ok(chargeMsg.formattedMessage.includes("10:40 → 19:00"));
  assert.ok(chargeMsg.formattedMessage.includes("12:10 → 16:20"));
  assert.ok(chargeMsg.formattedMessage.includes("financeiro@singviagens.com.br"));
  assert.ok(chargeMsg.whatsappDeepLink.startsWith("https://wa.me/5511988887777"));
  assert.equal(chargeMsg.pnrOnlyText, "X9K4LP");
  assert.equal(chargeMsg.pnrOnlyDeepLink, "https://wa.me/5511988887777?text=X9K4LP");

  const paxMsg = buildPassengerTicketWhatsAppMessage(
    {
      pnr: "X9K4LP",
      airline: "GOL Linhas Aéreas",
      flightCode: "G3 1817",
      origin: "FLN",
      destination: "CNF",
      departureDate: "2027-02-17",
      returnDate: "2027-02-22",
      outboundDepartureTime: "10:40",
      outboundArrivalTime: "19:00",
      returnDepartureTime: "12:10",
      returnArrivalTime: "16:20",
    },
    {
      typeLabel: "Adulto 2",
      fullName: "Ana Oliveira",
      documentCpfOrPassport: "111.444.777-35",
      birthDate: "1991-09-22",
      phone: "(11) 97777-6666",
    }
  );
  assert.equal(paxMsg.targetPhone, "5511977776666");
  assert.ok(paxMsg.formattedMessage.includes("X9K4LP"));
  assert.ok(paxMsg.formattedMessage.includes("10:40 → 19:00"));
  assert.ok(paxMsg.formattedMessage.includes("12:10 → 16:20"));
  assert.ok(paxMsg.formattedMessage.includes("Ana Oliveira"));
  assert.equal(paxMsg.pnrOnlyDeepLink, "https://wa.me/5511977776666?text=X9K4LP");

  const tgMsg = buildTelegramSupplierShareMessage({
    id: "DEM-123",
    airline: "GOL Linhas Aéreas",
    flightCode: "G3 1817 / G3 1311",
    origin: "FLN",
    destination: "CNF",
    originCity: "Florianópolis (FLN)",
    destinationCity: "Belo Horizonte (CNF)",
    departureDate: "2027-02-17",
    returnDate: "2027-02-22",
    passengersSummary: "2 Adultos",
    passengersCount: 2,
    totalMilesRequired: 34000,
    milesPurchaseAmountBrl: 782.5,
    passengersDetails: [
      {
        typeLabel: "Adulto 1",
        fullName: "Carlos Mendes",
        cpf: "529.982.247-25",
        documentCpfOrPassport: "529.982.247-25",
        birthDate: "1988-05-14",
        phone: "11988887777",
      },
    ],
  });
  assert.ok(tgMsg.telegramShareUrl.startsWith("https://t.me/share/url?"));
  assert.ok(tgMsg.formattedMessage.includes("34.000 milhas"));
  assert.ok(tgMsg.formattedMessage.includes("782,50"));
  assert.ok(tgMsg.formattedMessage.includes("CARLOS MENDES"));
  assert.ok(tgMsg.formattedMessage.includes("17/02/2027"));
  assert.ok(!tgMsg.formattedMessage.includes("PIX"), "Não deve expor dados de PIX/margem para o vendedor");
});

test("Importador LCM ALERTAS / Bot Telegram: extrai médias reais e aplica +R$ 0,50 com trava de segurança", () => {
  const realLcmSample = `📊 Balcão de Milhas, últimas 24 horas (06/12/2026)

🔴 Latam: R$ 25,01 o milheiro · 13,7 milhões de milhas · acima de 300k paga R$ 23,77
🟠 Smiles: R$ 16,61 o milheiro · 21,1 milhões de milhas · acima de 300k paga R$ 22,93
🔵 Azul: R$ 13,58 o milheiro · 17,4 milhões de milhas · acima de 300k paga R$ 13,25
🇵🇹 Tap: R$ 46,30 o milheiro · 4 milhões de milhas · acima de 300k paga R$ 47,83
🇪🇸 Ibéria: R$ 50,50 o milheiro · 292,5k milhas · só 7 pedidos
🌐 Outras: R$ 64,14 o milheiro · 9,1 milhões de milhas · 8 milhões a R$ 12,50

Total: 65,5 milhões de milhas pedidas.`;

  const parsed = parseLcmBulletinText(realLcmSample);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.bulletinDate, "06/12/2026");
  assert.equal(parsed.safetyBufferBrl, 0.5);
  assert.equal(parsed.updates.LATAM?.rawAverageBrl, 25.01);
  assert.equal(parsed.updates.LATAM?.finalRateBrl, 25.51);
  assert.equal(parsed.updates.GOL?.rawAverageBrl, 16.61);
  assert.equal(parsed.updates.GOL?.finalRateBrl, 17.11);
  assert.equal(parsed.updates.AZUL?.rawAverageBrl, 13.58);
  assert.equal(parsed.updates.AZUL?.finalRateBrl, 14.08);
  assert.equal(parsed.updates.TAP?.rawAverageBrl, 46.3);
  assert.equal(parsed.updates.TAP?.finalRateBrl, 46.8);
  assert.equal(parsed.updates.IBERIA?.rawAverageBrl, 50.5);
  assert.equal(parsed.updates.IBERIA?.finalRateBrl, 51.0);
  assert.equal(parsed.extraPrograms.length, 1);

  const updated = applyLcmUpdatesToPricingConfig(DEFAULT_DB.pricingConfig, parsed);
  assert.equal(updated.mileCostPerThousand.LATAM, 25.51);
  assert.equal(updated.mileCostPerThousand.GOL, 17.11);
  assert.equal(updated.mileCostPerThousand.AZUL, 14.08);
  assert.equal(updated.mileCostPerThousand.TAP, 46.8);
  assert.equal(updated.mileCostPerThousand.IBERIA, 51.0);
  // Preserva companhias que não vêm no boletim
  assert.equal(
    updated.mileCostPerThousand.AMERICAN,
    DEFAULT_DB.pricingConfig.mileCostPerThousand.AMERICAN
  );
});

test("RBAC Admin: resolve perfis e bloqueia módulos não autorizados (CRM, Gerenciamento e Operação)", () => {
  const master = resolveEffectiveAdminAccess({
    email: "donaldson.nunes@gmail.com",
    role: "CUSTOMER",
  });
  assert.equal(master.isSuperAdmin, true);
  assert.deepEqual(master.adminModules, ["crm", "gerenciamento", "operacao"]);

  const crmOnly = {
    email: "atendente@singviagens.com.br",
    role: "ADMIN",
    adminProfile: "ATENDENTE_CRM",
    adminModules: ["crm"],
  };
  assert.equal(hasAdminModule(crmOnly, "crm"), true);
  assert.equal(hasAdminModule(crmOnly, "gerenciamento"), false);
  assert.equal(hasAdminModule(crmOnly, "operacao"), false);

  const operador = {
    email: "ops@singviagens.com.br",
    role: "ADMIN",
    adminProfile: "OPERADOR",
    adminModules: ["operacao", "crm"],
  };
  assert.equal(hasAdminModule(operador, "operacao"), true);
  assert.equal(hasAdminModule(operador, "crm"), true);
  assert.equal(hasAdminModule(operador, "gerenciamento"), false);

  // JWT carrega adminProfile + adminModules
  const token = signSessionToken({
    userId: "usr-staff-1",
    email: "atendente@singviagens.com.br",
    name: "Atendente CRM",
    role: "ADMIN",
    adminProfile: "ATENDENTE_CRM",
    adminModules: ["crm"],
  });
  const decoded = verifySessionToken(token);
  assert.equal(decoded?.adminProfile, "ATENDENTE_CRM");
  assert.deepEqual(decoded?.adminModules, ["crm"]);
});

test("Onda 1 (v3.8): SLA visual de demandas, Financeiro Real (Contas a Receber/Pagar) e normalização Telegram", () => {
  const now = new Date("2026-12-07T12:00:00Z").getTime();

  // < 15 min -> OK
  const slaOk = computeDemandSlaStatus(
    "2026-12-07T11:55:00Z",
    "SOLICITACAO_PENDENTE",
    now
  );
  assert.equal(slaOk.level, "OK");
  assert.equal(slaOk.elapsedMinutes, 5);

  // 15..29 min -> WARNING (amarelo)
  const slaWarn = computeDemandSlaStatus(
    "2026-12-07T11:42:00Z",
    "SOLICITACAO_PENDENTE",
    now
  );
  assert.equal(slaWarn.level, "WARNING");
  assert.equal(slaWarn.elapsedMinutes, 18);

  // >= 30 min -> CRITICAL (vermelho urgente)
  const slaCrit = computeDemandSlaStatus(
    "2026-12-07T11:18:00Z",
    "SOLICITACAO_EM_ANDAMENTO",
    now
  );
  assert.equal(slaCrit.level, "CRITICAL");
  assert.equal(slaCrit.elapsedMinutes, 42);

  // Pedido finalizado -> NONE (sem alerta SLA)
  const slaDone = computeDemandSlaStatus(
    "2026-12-07T08:00:00Z",
    "PEDIDO_FINALIZADO",
    now
  );
  assert.equal(slaDone.level, "NONE");

  // Financeiro Real: Contas a Receber vs Recebido vs Contas a Pagar Vendedores vs Lucro Líquido Real
  const fin = computeFinanceSummary([
    {
      demandStatus: "PENDENTE_PAGAMENTO",
      finalAmountBrl: 1800,
      milesPurchaseAmountBrl: 1100,
      milesSellerName: "João Milhas",
      milesSellerPaid: false,
    },
    {
      demandStatus: "PAGAMENTO_REALIZADO",
      finalAmountBrl: 2500,
      milesPurchaseAmountBrl: 1650,
      milesSellerName: "Maria Balcão",
      milesSellerPaid: true,
    },
    {
      demandStatus: "PEDIDO_FINALIZADO",
      finalAmountBrl: 1200,
      milesPurchaseAmountBrl: 800,
      milesSellerName: "João Milhas",
      milesSellerPaid: false,
    },
    {
      demandStatus: "CANCELADO",
      finalAmountBrl: 9999,
      milesPurchaseAmountBrl: 5000,
      milesSellerName: "Ignorar",
      milesSellerPaid: false,
    },
  ]);

  assert.equal(fin.receivableFromClientsBrl, 1800);
  assert.equal(fin.receivableCount, 1);
  assert.equal(fin.receivedFromClientsBrl, 3700);
  assert.equal(fin.receivedCount, 2);
  assert.equal(fin.payableToSuppliersBrl, 1900); // 1100 + 800 ainda em aberto
  assert.equal(fin.payableCount, 2);
  assert.equal(fin.paidToSuppliersBrl, 1650);
  assert.equal(fin.realClosedNetProfitBrl, 1250); // 3700 recebido - (1650 + 800) custo fechado

  // Normalização de @username do Telegram
  assert.equal(
    normalizeTelegramUsername("https://t.me/@Joao_Milhas"),
    "Joao_Milhas"
  );
  assert.equal(normalizeTelegramUsername("@balcao_vip"), "balcao_vip");
});

test("Cotação Assistida via Atendente (v3.9): resumo pax, proposta WhatsApp sem expor margem e ranking por Admin", () => {
  assert.equal(buildPassengersSummaryFromCounts(2, [7, 1]), "2 Adultos, 1 Criança, 1 Bebê");
  assert.equal(buildPassengersSummaryFromCounts(1, []), "1 Adulto");

  const proposal = buildAssistedQuoteClientWhatsApp({
    id: "COT-9A2B1C",
    customerName: "Mariana Souza",
    customerPhone: "(48) 99988-7766",
    originatedByAdminName: "Donaldson Nunes",
    originatedByAdminEmail: "donaldson.nunes@gmail.com",
    origin: "FLN",
    destination: "GRU",
    originCity: "Florianópolis (FLN)",
    destinationCity: "São Paulo (GRU)",
    tripType: "ROUND_TRIP",
    departureDate: "2027-03-10",
    returnDate: "2027-03-15",
    airline: "LATAM Airlines",
    flightCode: "LA3410",
    outboundDepartureTime: "08:30",
    outboundArrivalTime: "09:45",
    returnAirline: "LATAM Airlines",
    returnFlightCode: "LA3419",
    returnDepartureTime: "19:10",
    returnArrivalTime: "20:25",
    passengersSummary: "2 Adultos",
    singTotalPrice: 1450,
    airlineDirectReferencePrice: 2150,
    savingsAmount: 700,
    cabinClass: "ECONOMY",
  });

  assert.equal(proposal.targetPhone, "5548999887766");
  assert.ok(proposal.whatsappDeepLink.startsWith("https://wa.me/5548999887766?text="));
  assert.ok(proposal.formattedMessage.includes("COT-9A2B1C"));
  assert.ok(proposal.formattedMessage.includes("08:30 → 09:45"));
  assert.ok(proposal.formattedMessage.includes("19:10 → 20:25"));
  assert.ok(proposal.formattedMessage.includes("1.450,00"));
  assert.ok(proposal.formattedMessage.includes("700,00"));
  assert.ok(proposal.formattedMessage.includes("Donaldson Nunes"));
  assert.ok(!proposal.formattedMessage.includes("milheiro"), "Não deve expor custo interno ao cliente");

  const stats = computeAssistedQuoteStats([
    {
      status: "CONVERTIDA_DEMANDA",
      originatedByAdminEmail: "donaldson.nunes@gmail.com",
      originatedByAdminName: "Donaldson Nunes",
      singTotalPrice: 2400,
    },
    {
      status: "ENVIADA_CLIENTE",
      originatedByAdminEmail: "donaldson.nunes@gmail.com",
      originatedByAdminName: "Donaldson Nunes",
      singTotalPrice: 1600,
    },
    {
      status: "COTADA",
      originatedByAdminEmail: "atendente@singviagens.com.br",
      originatedByAdminName: "Atendente CRM",
      singTotalPrice: 1100,
    },
  ]);

  assert.equal(stats.totalQuotes, 3);
  assert.equal(stats.openQuotes, 2);
  assert.equal(stats.convertedQuotes, 1);
  assert.equal(stats.conversionRatePercent, 33.3);
  assert.equal(stats.convertedVolumeBrl, 2400);
  assert.equal(stats.byOriginAdmin.length, 2);
  assert.equal(stats.byOriginAdmin[0].adminEmail, "donaldson.nunes@gmail.com");
  assert.equal(stats.byOriginAdmin[0].converted, 1);
});

test("Onda 2 (v4.0): gerador PIX BACEN EMV (CRC-16/CCITT) e link VIP /acompanhar/[token] no WhatsApp", () => {
  const brcode = generateBacenPixPayload({
    pixKey: "financeiro@singviagens.com.br",
    merchantName: "Sing Viagens e Turismo",
    merchantCity: "São Paulo",
    amount: 1450.75,
    txid: "DEM-7A8B9C",
  });

  assert.ok(brcode.startsWith("000201"));
  assert.ok(brcode.includes("br.gov.bcb.pix"));
  assert.ok(brcode.includes("financeiro@singviagens.com.br"));
  assert.ok(brcode.includes("5303986"));
  assert.ok(brcode.includes("54071450.75"));
  assert.ok(brcode.includes("5802BR"));
  assert.ok(brcode.includes("DEM7A8B9C"));

  // Verifica integridade do CRC-16 nos 4 dígitos finais
  const withoutCrc = brcode.slice(0, -4);
  const crcInPayload = brcode.slice(-4);
  assert.equal(crcInPayload, computePixCrc16(withoutCrc));

  const wa = buildAdminPaymentWhatsAppMessage({
    id: "DEM-7A8B9C",
    pnr: "Q7M2KP",
    customerName: "João Cliente",
    customerPhone: "11999887766",
    airline: "LATAM Airlines",
    flightCode: "LA3410",
    origin: "GRU",
    destination: "REC",
    departureDate: "2027-03-10",
    passengersSummary: "1 Adulto",
    finalAmountBrl: 1450.75,
    pixKey: "financeiro@singviagens.com.br",
    pixCopyPaste: brcode,
    trackingUrl: "https://www.singviagens.com.br/acompanhar/trk_abc1234567890000",
  });

  assert.ok(
    wa.formattedMessage.includes(
      "https://www.singviagens.com.br/acompanhar/trk_abc1234567890000"
    )
  );
  assert.ok(wa.formattedMessage.includes(brcode));
});

test("Onda 3 (v4.1): lembretes automáticos de check-in (48h/24h), URLs de check-in por Cia e mensagem WhatsApp VIP", () => {
  assert.ok(getAirlineCheckinUrl("LATAM Airlines").includes("latamairlines"));
  assert.ok(getAirlineCheckinUrl("GOL Smiles").includes("voegol"));
  assert.ok(getAirlineCheckinUrl("Ibéria").includes("iberia"));

  const nowMs = new Date("2026-12-10T10:00:00-03:00").getTime();
  const candidates = findUpcomingCheckinCandidates(
    [
      {
        id: "DEM-URGENT",
        pnr: "LAT99X",
        demandStatus: "PEDIDO_FINALIZADO",
        customerName: "Carlos Silva",
        customerPhone: "11988887777",
        airline: "LATAM Airlines",
        flightCode: "LA3410",
        origin: "GRU",
        destination: "REC",
        departureDate: "2026-12-11",
        outboundDepartureTime: "08:00",
        outboundArrivalTime: "11:15",
        baggageSummary: "1 Mala despachada 23kg + mão 10kg",
        outboundStopsLabel: "Voo Direto",
        trackingToken: "trk_1234567890abcdef",
      },
      {
        id: "DEM-PENDING-SKIP",
        pnr: "GOL11Z",
        demandStatus: "PENDENTE_PAGAMENTO",
        customerName: "Não deve aparecer",
        customerPhone: "11977776666",
        airline: "GOL",
        flightCode: "G31200",
        origin: "GRU",
        destination: "GIG",
        departureDate: "2026-12-11",
        outboundDepartureTime: "09:00",
      },
      {
        id: "DEM-FAR-SKIP",
        pnr: "AZU22K",
        demandStatus: "PEDIDO_FINALIZADO",
        customerName: "Voo distante",
        customerPhone: "11966665555",
        airline: "Azul",
        flightCode: "AD4010",
        origin: "VCP",
        destination: "SSA",
        departureDate: "2026-12-25",
        outboundDepartureTime: "14:00",
      },
    ],
    nowMs,
    72
  );

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].orderId, "DEM-URGENT");
  assert.equal(candidates[0].urgency, "URGENT_24H");
  assert.equal(candidates[0].hoursUntilFlight, 22);

  const msg = buildCheckinReminderWhatsAppMessage({
    passengerName: "Carlos Silva",
    passengerPhone: "11988887777",
    pnr: "LAT99X",
    legLabel: "Voo de Ida",
    airline: "LATAM Airlines",
    flightCode: "LA3410",
    originCity: "São Paulo (GRU)",
    destinationCity: "Recife (REC)",
    flightDate: "2026-12-11",
    departureTime: "08:00",
    arrivalTime: "11:15",
    baggageSummary: "1 Mala despachada 23kg + mão 10kg",
    stopsLabel: "Voo Direto",
    hoursUntilFlight: 22,
    trackingUrl: "https://www.singviagens.com.br/acompanhar/trk_1234567890abcdef",
  });

  assert.equal(msg.targetPhone, "5511988887777");
  assert.ok(msg.formattedMessage.includes("LAT99X"));
  assert.ok(msg.formattedMessage.includes("08:00 → 11:15"));
  assert.ok(msg.formattedMessage.includes("1 Mala despachada 23kg"));
  assert.ok(msg.formattedMessage.includes("latamairlines.com"));
  assert.ok(msg.pnrOnlyDeepLink.endsWith("text=LAT99X"));
});

test("Cartão Parcelado com Repasse de Taxa (v4.2): fórmula gross-up protege 100% da margem Sing e gera WhatsApp", () => {
  // Se Sing precisa receber R$ 1.500,00 líquido e taxa em 10x é 10% -> bruto = 1500 / 0.90 = 1666.67
  const calc10 = calculateCardInstallmentOption(1500, 10, 10);
  assert.equal(calc10.netAmountToSingBrl, 1500);
  assert.equal(calc10.grossTotalWithFeeBrl, 1666.67);
  assert.equal(calc10.installmentValueBrl, 166.67);
  assert.equal(calc10.feeAmountBrl, 166.67);
  // Verificação reversa: descontando 10% do bruto sobra exatamente ~R$ 1.500,00 para a Sing
  const netReceived = Math.round(calc10.grossTotalWithFeeBrl * 0.9 * 100) / 100;
  assert.equal(netReceived, 1500);

  const table = buildCardInstallmentTable(2000, 12);
  assert.equal(table.length, 12);
  assert.ok(table[0].grossTotalWithFeeBrl > 2000);
  assert.ok(table[11].grossTotalWithFeeBrl > table[5].grossTotalWithFeeBrl);

  const wa = buildCardPaymentWhatsAppMessage({
    id: "DEM-CARD1",
    pnr: "CRD99K",
    customerName: "Fernanda Costa",
    customerPhone: "(11) 98877-6655",
    originCity: "São Paulo (GRU)",
    destinationCity: "Lisboa (LIS)",
    netPixAmountBrl: 1500,
    installments: 10,
    grossTotalWithFeeBrl: 1666.67,
    installmentValueBrl: 166.67,
    cardCheckoutUrl: "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=123",
    trackingUrl: "https://www.singviagens.com.br/acompanhar/trk_xyz",
  });
  assert.equal(wa.targetPhone, "5511988776655");
  assert.ok(wa.formattedMessage.includes("10x de R$"));
  assert.ok(wa.formattedMessage.includes("1.500,00"));
  assert.ok(wa.formattedMessage.includes("pref_id=123"));
  assert.ok(wa.formattedMessage.includes("/acompanhar/trk_xyz"));
});

test("Gateway Asaas API v3 (v4.3): detecta produção vs sandbox e valida asaas-access-token em tempo constante", () => {
  assert.equal(
    resolveAsaasBaseUrl("$aact_prod_abc123", ""),
    "https://api.asaas.com/v3"
  );
  assert.equal(
    resolveAsaasBaseUrl("$aact_hmlg_xyz987", ""),
    "https://api-sandbox.asaas.com/v3"
  );
  assert.equal(
    resolveAsaasBaseUrl("$aact_prod_abc123", "sandbox"),
    "https://api-sandbox.asaas.com/v3"
  );

  assert.equal(verifyAsaasWebhookToken("meu-segredo-32-chars", "meu-segredo-32-chars"), true);
  assert.equal(verifyAsaasWebhookToken("token-errado", "meu-segredo-32-chars"), false);
  assert.equal(verifyAsaasWebhookToken("", "meu-segredo-32-chars"), false);
});

test("Catálogo Global de Aeroportos e Bloqueio de Mesma Cidade (v4.3.1)", () => {
  // Base completa de aeroportos comerciais do Brasil + hubs internacionais
  assert.ok(AIRPORTS.length >= 180, `Esperado >= 180 aeroportos, obtido ${AIRPORTS.length}`);

  // Sem códigos IATA duplicados
  const uniqueIatas = new Set(AIRPORTS.map((a) => a.iata));
  assert.equal(uniqueIatas.size, AIRPORTS.length);

  // Mesma cidade mesmo em aeroportos diferentes (BR e Internacional)
  assert.equal(isSameCityAirports("GRU", "CGH"), true);
  assert.equal(isSameCityAirports("GRU", "VCP"), true);
  assert.equal(isSameCityAirports("GIG", "SDU"), true);
  assert.equal(isSameCityAirports("CNF", "PLU"), true);
  assert.equal(isSameCityAirports("EZE", "AEP"), true);
  assert.equal(isSameCityAirports("JFK", "EWR"), true);
  assert.equal(isSameCityAirports("JFK", "LGA"), true);
  assert.equal(isSameCityAirports("LHR", "LGW"), true);
  assert.equal(isSameCityAirports("CDG", "ORY"), true);
  assert.equal(isSameCityAirports("HND", "NRT"), true);
  assert.equal(isSameCityAirports("FCO", "CIA"), true);
  assert.equal(isSameCityAirports("IST", "SAW"), true);

  // Cidades distintas devem ser permitidas
  assert.equal(isSameCityAirports("GRU", "GIG"), false);
  assert.equal(isSameCityAirports("CGH", "SDU"), false);
  assert.equal(isSameCityAirports("FLN", "NVT"), false);
  assert.equal(isSameCityAirports("GRU", "LIS"), false);

  // Busca sem acento encontra capitais e regionais
  assert.ok(searchAirports("maceio").some((a) => a.iata === "MCZ"));
  assert.ok(searchAirports("florianopolis").some((a) => a.iata === "FLN"));
  assert.ok(searchAirports("navegantes").some((a) => a.iata === "NVT"));
  assert.ok(searchAirports("juazeiro").some((a) => a.iata === "JDO"));
  assert.ok(searchAirports("toquio").some((a) => a.iata === "HND" || a.iata === "NRT"));

  // Ao excluir mesma cidade de GRU (São Paulo), nenhum aeroporto de SP pode aparecer no destino
  const spExcluded = searchAirports("sao paulo", { excludeSameCityAsIata: "GRU" });
  assert.equal(spExcluded.length, 0);
  const cghExcluded = searchAirports("CGH", { excludeSameCityAsIata: "GRU" });
  assert.equal(cghExcluded.length, 0);
  const rioExcluded = searchAirports("rio de janeiro", { excludeSameCityAsIata: "SDU" });
  assert.equal(rioExcluded.length, 0);
});

test("Autocomplete Padrão Cia Aérea (v4.4): 5.500+ aeroportos mundiais, 'Todos os aeroportos' (SAO/RIO) e destinos turísticos", () => {
  const stats = getGlobalAirportsStats();
  assert.ok(stats.totalAirports >= 5000, `Esperado >= 5000 aeroportos globais, obtido ${stats.totalAirports}`);
  assert.ok(stats.brazilAirports >= 300, `Esperado >= 300 aeroportos no Brasil, obtido ${stats.brazilAirports}`);
  assert.ok(METRO_CITY_GROUPS.length >= 15);

  // Busca em árvore: "sao paulo" coloca SAO (Todos os aeroportos) no topo seguido por GRU, CGH e VCP
  const spTree = searchGlobalAirports("sao paulo");
  assert.equal(spTree.results[0].iata, "SAO");
  assert.equal(spTree.results[0].isMetroGroup, true);
  assert.ok(spTree.results.slice(1, 4).some((a) => a.iata === "GRU"));
  assert.ok(spTree.results.slice(1, 4).some((a) => a.iata === "CGH"));

  // Bloqueio de mesma cidade também vale para código metropolitano SAO / RIO
  assert.equal(isSameCityAirports("SAO", "GRU"), true);
  assert.equal(isSameCityAirports("SAO", "CGH"), true);
  assert.equal(isSameCityAirports("SAO", "VCP"), true);
  assert.equal(isSameCityAirports("RIO", "GIG"), true);
  assert.equal(isSameCityAirports("RIO", "SDU"), true);
  assert.equal(isSameCityAirports("SAO", "RIO"), false);

  const blockedCgh = searchGlobalAirports("congonhas", { excludeSameCityAsIata: "SAO" });
  assert.equal(blockedCgh.results.length, 0);
  assert.equal(blockedCgh.blockedBySameCity, true);

  // Destinos turísticos / apelidos encontram o aeroporto mais próximo
  const gramado = searchGlobalAirports("gramado");
  assert.ok(gramado.results.some((a) => a.iata === "POA" || a.iata === "CXJ"));
  const disney = searchGlobalAirports("disney");
  assert.ok(disney.results.some((a) => a.iata === "MCO"));
  const betoCarrero = searchGlobalAirports("beto carrero");
  assert.ok(betoCarrero.results.some((a) => a.iata === "NVT"));

  // Aeroportos regionais menores do Brasil presentes na base global (5.515+)
  assert.ok(findGlobalAirportByIata("CAC")); // Cascavel
  assert.ok(findGlobalAirportByIata("LEC")); // Lençóis / Chapada Diamantina
  const bauru = searchGlobalAirports("bauru");
  assert.ok(bauru.results.some((a) => a.iata === "JTC"));
});

test("Segurança Auth (v4.4.1): VERIFY_EMAIL bloqueia conta já verificada/código vazio e OAuth Google exige prompt=select_account", () => {
  // Conta já verificada (ex.: admin) NÃO pode jamais autenticar via VERIFY_EMAIL
  assert.equal(
    validateEmailVerificationCode({ emailVerified: true, verificationCode: "" }, "123456").valid,
    false
  );
  assert.equal(
    validateEmailVerificationCode({ emailVerified: undefined, verificationCode: "" }, "123456").valid,
    false
  );
  // Conta não verificada sem código gerado também deve falhar
  assert.equal(
    validateEmailVerificationCode({ emailVerified: false, verificationCode: "" }, "123456").valid,
    false
  );
  // Código incorreto falha
  assert.equal(
    validateEmailVerificationCode({ emailVerified: false, verificationCode: "654321" }, "123456").valid,
    false
  );
  // Somente conta não verificada + código exato de 6 dígitos passa
  assert.equal(
    validateEmailVerificationCode({ emailVerified: false, verificationCode: "654321" }, "654321").valid,
    true
  );

  // URL oficial OAuth Google deve sempre incluir prompt=select_account
  const googleUrl = buildSupabaseOAuthAuthorizeUrl(
    "https://lbbjgxvbjbsoaglsccun.supabase.co",
    "google",
    "https://www.singviagens.com.br"
  );
  assert.ok(googleUrl.includes("provider=google"));
  assert.ok(googleUrl.includes("prompt=select_account"));
  assert.ok(googleUrl.includes(encodeURIComponent("https://www.singviagens.com.br/conta")));
});

test("WhatsApp Cloud API Oficial Meta (v4.6): normaliza E.164 BR e monta payload de template Utility", () => {
  assert.equal(normalizeBrazilianPhoneForMeta("(11) 99800-7464"), "5511998007464");
  assert.equal(normalizeBrazilianPhoneForMeta("+55 48 99123-4567"), "5548991234567");
  assert.equal(normalizeBrazilianPhoneForMeta("11998007464"), "5511998007464");
  assert.equal(normalizeBrazilianPhoneForMeta(""), "");

  const payload = buildMetaTemplatePayload({
    toPhone: "(11) 99800-7464",
    templateName: "alerta_tarifa_sing",
    languageCode: "pt_BR",
    bodyParameters: [
      "Donaldson",
      "GRU → GIG",
      "18/09/2026 a 21/09/2026",
      "R$ 1.190",
      "Rock in Rio",
    ],
  });

  assert.equal(payload.messaging_product, "whatsapp");
  assert.equal(payload.to, "5511998007464");
  assert.equal(payload.type, "template");
  assert.equal(payload.template.name, "alerta_tarifa_sing");
  assert.equal(payload.template.language.code, "pt_BR");
  assert.equal(payload.template.components?.[0]?.parameters.length, 5);
  assert.equal(payload.template.components?.[0]?.parameters[3].text, "R$ 1.190");
});

test("Inteligência de Leads First-Party (v4.7): GeoIP Vercel, sugestão IATA, dispositivo e Lead Score VIP", () => {
  // Vercel URL-encoda cidades com acento nos headers
  const spHeaders = new Headers({
    "x-vercel-ip-city": "S%C3%A3o%20Paulo",
    "x-vercel-ip-country-region": "SP",
    "x-vercel-ip-country": "BR",
  });
  const spGeo = extractVercelGeoFromHeaders(spHeaders);
  assert.equal(spGeo.city, "São Paulo");
  assert.equal(spGeo.region, "SP");
  assert.equal(spGeo.suggestedOriginIata, "SAO");

  assert.equal(suggestOriginIataFromGeo("Belo Horizonte", "MG", "BR"), "CNF");
  assert.equal(suggestOriginIataFromGeo("Campinas", "SP", "BR"), "VCP");
  assert.equal(suggestOriginIataFromGeo("", "RS", "BR"), "POA");

  const iphoneCtx = parseUserAgentContext(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
  );
  assert.equal(iphoneCtx.deviceType, "mobile");
  assert.equal(iphoneCtx.osFamily, "iOS");

  const cold = calculateLeadScore({ totalPageviews: 1, totalSearches: 0 });
  assert.equal(cold.tier, "FRIO");

  const vip = calculateLeadScore({
    customerWhatsapp: "(11) 99800-7464",
    totalAlerts: 1,
    totalSearches: 3,
    searchedBusinessClass: true,
    maxPassengersSearched: 4,
    lastEventInterest: "Rock in Rio",
  });
  assert.equal(vip.tier, "VIP");
  assert.ok(vip.score >= 85);
});

test("Operação Rápida (v4.8): Extrator de Localizador/Bilhete e Ponte 1-Clique Lead → Cotação → Checkout Direto", () => {
  const sampleEmail = `
    LATAM Airlines — Confirmação da sua viagem
    Código da reserva: K9X4MP
    Ida: Voo LA3418 São Paulo (GRU) -> Rio de Janeiro (GIG)
    Saída 10:40 • Chegada 12:05 • Voo Direto
    Volta: Voo LA3419 Rio de Janeiro (GIG) -> São Paulo (GRU)
    Saída 18:30 • Chegada 19:55 • 1 conexão BSB
    Franquia: 1 mala despachada 23kg + mala de mão 10kg
  `;
  const parsed = parseAirlineConfirmationText(sampleEmail);
  assert.equal(parsed.pnr, "K9X4MP");
  assert.equal(parsed.airline, "LATAM Airlines");
  assert.equal(parsed.outboundFlightCode, "LA3418");
  assert.equal(parsed.returnFlightCode, "LA3419");
  assert.equal(parsed.outboundDepartureTime, "10:40");
  assert.equal(parsed.outboundArrivalTime, "12:05");
  assert.equal(parsed.returnDepartureTime, "18:30");
  assert.equal(parsed.returnArrivalTime, "19:55");
  assert.equal(parsed.outboundStopsLabel, "Voo Direto");
  assert.equal(parsed.returnStopsLabel, "1 conexão (BSB)");
  assert.ok(parsed.baggageSummary.includes("1 mala despachada 23kg"));
  assert.equal(parsed.originIata, "GRU");
  assert.equal(parsed.destinationIata, "GIG");

  const prefillUrl = buildAssistedQuotePrefillUrl({
    origin: "gru",
    destination: "mia",
    departureDate: "2027-03-12",
    returnDate: "2027-03-18",
    customerName: "Ana Paula",
    customerPhone: "(11) 99800-7464",
    adults: 2,
    cabinClass: "BUSINESS",
    sourceLabel: "CRM Leads",
  });
  assert.ok(prefillUrl.startsWith("/admin/cotacoes?"));
  assert.ok(prefillUrl.includes("origin=GRU"));
  assert.ok(prefillUrl.includes("destination=MIA"));
  assert.ok(prefillUrl.includes("cabinClass=BUSINESS"));

  const checkoutUrl = buildDirectCheckoutUrl("COT-2026-0099");
  assert.equal(
    checkoutUrl,
    "https://www.singviagens.com.br/checkout?quote=COT-2026-0099"
  );
});

test("Pós-Venda Automático & Pós-Emissão (v4.9): remarcação/reembolso parcial recalcula Lucro Líquido Real e filtra NPS +2 dias", () => {
  const events = [
    {
      id: "pse-1",
      type: "REMARCACAO" as const,
      at: "2026-12-08T10:00:00Z",
      actorEmail: "admin@singviagens.com.br",
      actorName: "Admin",
      description: "Remarcação de voo com diferença tarifária",
      clientExtraFeeBrl: 320,
      clientRefundBrl: 0,
      supplierAdjustmentBrl: 180,
    },
    {
      id: "pse-2",
      type: "REEMBOLSO_PARCIAL" as const,
      at: "2026-12-08T11:00:00Z",
      actorEmail: "admin@singviagens.com.br",
      actorName: "Admin",
      description: "Estorno parcial de trecho + devolução de milhas",
      clientExtraFeeBrl: 0,
      clientRefundBrl: 500,
      supplierAdjustmentBrl: -400,
    },
  ];
  const totals = recalculateOrderPostSaleTotals(events);
  assert.equal(totals.clientExtraFeeBrl, 320);
  assert.equal(totals.clientRefundBrl, 500);
  assert.equal(totals.supplierAdjustmentBrl, -220);

  // Venda base 2000 + 320 - 500 = 1820; Custo milhas base 1200 - 220 = 980; Lucro real = 840
  const adjusted = computeAdjustedOrderFinancials({
    finalAmountBrl: 2000,
    milesPurchaseAmountBrl: 1200,
    postSaleEvents: events,
  });
  assert.equal(adjusted.netRevenueBrl, 1820);
  assert.equal(adjusted.netMilesCostBrl, 980);
  assert.equal(adjusted.netProfitBrl, 840);

  // computeFinanceSummary deve refletir automaticamente o Lucro Líquido Real ajustado
  const fin = computeFinanceSummary([
    {
      demandStatus: "PEDIDO_FINALIZADO",
      finalAmountBrl: 2000,
      milesPurchaseAmountBrl: 1200,
      milesSellerName: "Fornecedor A",
      milesSellerPaid: true,
      clientExtraFeeBrl: totals.clientExtraFeeBrl,
      clientRefundBrl: totals.clientRefundBrl,
      supplierAdjustmentBrl: totals.supplierAdjustmentBrl,
    },
  ]);
  assert.equal(fin.receivedFromClientsBrl, 1820);
  assert.equal(fin.realClosedNetProfitBrl, 840);

  // Elegibilidade Pós-Viagem NPS (+2 a +14 dias após a volta)
  const nowMs = new Date("2026-12-10T12:00:00-03:00").getTime();
  const eligible = findEligiblePostTripNpsOrders(
    [
      {
        id: "ord-ok",
        demandStatus: "PEDIDO_FINALIZADO",
        departureDate: "2026-12-05",
        returnDate: "2026-12-07", // 3 dias atrás -> elegível!
        customerPhone: "(11) 99800-7464",
        postTripNpsSentAt: null,
      },
      {
        id: "ord-already-sent",
        demandStatus: "PEDIDO_FINALIZADO",
        departureDate: "2026-12-05",
        returnDate: "2026-12-07",
        customerPhone: "(11) 99800-7464",
        postTripNpsSentAt: "2026-12-09T13:00:00Z",
      },
      {
        id: "ord-future",
        demandStatus: "PEDIDO_FINALIZADO",
        departureDate: "2026-12-20",
        returnDate: "2026-12-25",
        customerPhone: "(11) 99800-7464",
        postTripNpsSentAt: null,
      },
    ],
    nowMs
  );
  assert.equal(eligible.length, 1);
  assert.equal(eligible[0].id, "ord-ok");
});

import { buildCrmDemandNotificationEmail } from "@/lib/crmEmailNotifier";

test("CRM E-mail Automático: monta notificação completa para contato@singviagens.com.br com total de milhas e custos", () => {
  const mail = buildCrmDemandNotificationEmail(
    {
      id: "ORD-TEST-555",
      customerName: "João Atleta",
      customerPhone: "31988955409",
      userEmail: "joao@atleta.com.br",
      customerCpf: "12345678901",
      origin: "CNF",
      originCity: "Belo Horizonte",
      destination: "MIA",
      destinationCity: "Miami",
      tripType: "ROUND_TRIP",
      departureDate: "2027-03-13",
      returnDate: "2027-03-29",
      airline: "LATAM",
      flightCode: "LA8190",
      outboundDepartureTime: "21:30",
      outboundArrivalTime: "05:45",
      passengersCount: 2,
      passengersSummary: "2 Adultos",
      totalMilesRequired: 148000,
      milesCostTotal: 3626,
      singTotalPrice: 5490,
      airlineDirectReferencePrice: 6890,
      singProfit: 1864,
      paymentMethod: "PIX",
      crmNotes: "Solicitou avaliação de mala extra 23kg.",
    },
    "Checkout do Site"
  );

  assert.equal(mail.to, "contato@singviagens.com.br");
  assert.equal(mail.subject, "[Sing] Nova solicitação de passagem - João");
  assert.match(mail.text, /ORD-TEST-555/);
  assert.match(mail.text, /148\.000 milhas/);
  assert.match(mail.text, /\/admin\/crm\?demandId=ORD-TEST-555/);
  assert.match(mail.html, /\/admin\/crm\?demandId=ORD-TEST-555/);
  assert.match(mail.text, /LATAM Pass \(LATAM\)/);
  assert.match(mail.html, /LATAM Pass \(LATAM\)/);
  assert.match(mail.html, /LA8190/);
});

import {
  isAutomatedOrBotTraffic,
  isLikelyBotVisitorProfile,
} from "@/lib/leadIntelligence";

test("Filtro Anti-Bot & Preview: bloqueia HeadlessChrome, Vercel screenshot, bots e localhost/preview", () => {
  const realChrome =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  const prodHeaders = new Headers({ host: "www.singviagens.com.br" });
  assert.equal(isAutomatedOrBotTraffic(realChrome, prodHeaders).isAutomated, false);

  // HeadlessChrome (ex.: screenshot pós-deploy da Vercel em San Jose/CA)
  const headlessUa =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/130.0.0.0 Safari/537.36";
  assert.equal(isAutomatedOrBotTraffic(headlessUa, prodHeaders).isAutomated, true);

  // Preview *.vercel.app e localhost
  assert.equal(
    isAutomatedOrBotTraffic(realChrome, new Headers({ host: "sing-viagens-git-main.vercel.app" }))
      .isAutomated,
    true
  );
  assert.equal(
    isAutomatedOrBotTraffic(realChrome, new Headers({ host: "localhost:3000" })).isAutomated,
    true
  );

  // Bots conhecidos
  assert.equal(
    isAutomatedOrBotTraffic("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", prodHeaders)
      .isAutomated,
    true
  );

  // Indexadores furtivos camuflados de Chrome Windows vindos de ASNs de Cloud/Datacenter
  // (Council Bluffs IA = Google ASN 15169, Glenview IL = Microsoft ASN 8075, Boardman OR = AWS ASN 16509)
  const googleWrsHeaders = new Headers({
    host: "www.singviagens.com.br",
    "x-vercel-ip-as-number": "15169",
    "x-vercel-ip-city": "Council%20Bluffs",
    "x-vercel-ip-country": "US",
  });
  assert.equal(
    isAutomatedOrBotTraffic(realChrome, googleWrsHeaders).isAutomated,
    true
  );

  const bingPreviewHeaders = new Headers({
    host: "www.singviagens.com.br",
    "x-vercel-ip-as-number": "8075",
    "x-vercel-ip-city": "Glenview",
    "x-vercel-ip-country": "US",
  });
  assert.equal(
    isAutomatedOrBotTraffic(realChrome, bingPreviewHeaders).isAutomated,
    true
  );

  // Cliente humano real usando VPN corporativa (ex.: Cloudflare WARP ASN 13335) que pesquisa um voo NÃO é bloqueado
  const humanVpnHeaders = new Headers({
    host: "www.singviagens.com.br",
    "x-vercel-ip-as-number": "13335",
    "x-vercel-ip-city": "Florian%C3%B3polis",
    "x-vercel-ip-country": "BR",
  });
  assert.equal(
    isAutomatedOrBotTraffic(realChrome, humanVpnHeaders, { isHumanIntentEvent: true })
      .isAutomated,
    false
  );

  // Filtro defensivo de perfis de visitantes (descarta robôs de Council Bluffs, Glenview, Boardman, Santa Clara, mas preserva humanos)
  assert.equal(
    isLikelyBotVisitorProfile({
      geo_city: "Council Bluffs",
      geo_country: "US",
      os_family: "Windows",
      total_pageviews: 1,
      total_searches: 0,
    }),
    true
  );
  assert.equal(
    isLikelyBotVisitorProfile({
      geo_city: "Glenview",
      geo_country: "US",
      os_family: "iOS",
      total_pageviews: 1,
      total_searches: 0,
    }),
    true
  );
  assert.equal(
    isLikelyBotVisitorProfile({
      geo_city: "Boardman",
      geo_country: "US",
      os_family: "Windows",
      total_pageviews: 1,
      total_searches: 0,
    }),
    true
  );
  assert.equal(
    isLikelyBotVisitorProfile({
      geo_city: "Florianópolis",
      geo_country: "BR",
      os_family: "Windows",
      total_pageviews: 1,
      total_searches: 0,
    }),
    false
  );
  assert.equal(
    isLikelyBotVisitorProfile({
      geo_city: "San Jose",
      geo_country: "US",
      os_family: "iOS",
      total_pageviews: 2,
      total_searches: 1,
    }),
    false
  );
});

import {
  resolveMileCostPerThousandForProgram,
  selectProgramsForRoute,
} from "@/lib/economilhaService";
import { findAirportByIata } from "@/data/airports";

test("Voos Internacionais: inclui Azul Pelo Mundo (AZUL_INTERLINE), cias internacionais e milheiro R$ 80,00 para OUTRAS", () => {
  const gru = findAirportByIata("GRU")!;
  const mia = findAirportByIata("MIA")!;
  const lis = findAirportByIata("LIS")!;

  const usaPrograms = selectProgramsForRoute(gru, mia);
  assert.ok(usaPrograms.includes("AZUL_INTERLINE"));
  assert.ok(usaPrograms.includes("AADVANTAGE"));
  assert.ok(usaPrograms.includes("COPA"));

  const eurPrograms = selectProgramsForRoute(gru, lis);
  assert.ok(eurPrograms.includes("AZUL_INTERLINE"));
  assert.ok(eurPrograms.includes("TAP"));
  assert.ok(eurPrograms.includes("IBERIA"));

  // Azul Pelo Mundo usa milheiro próprio (separado da Azul doméstica); outras cias internacionais sem tabela usam média R$ 80,00
  assert.equal(
    resolveMileCostPerThousandForProgram("AZUL_INTERLINE", DEFAULT_DB.pricingConfig),
    DEFAULT_DB.pricingConfig.mileCostPerThousand.AZUL_PELO_MUNDO
  );
  assert.equal(
    resolveMileCostPerThousandForProgram("AZUL", DEFAULT_DB.pricingConfig),
    DEFAULT_DB.pricingConfig.mileCostPerThousand.AZUL
  );
  assert.notEqual(
    DEFAULT_DB.pricingConfig.mileCostPerThousand.AZUL_PELO_MUNDO,
    DEFAULT_DB.pricingConfig.mileCostPerThousand.AZUL
  );
  assert.equal(
    resolveMileCostPerThousandForProgram("COPA", DEFAULT_DB.pricingConfig),
    80.0
  );
  // Qatar compartilha a moeda Avios 1:1 com Iberia/British/Finnair; Turkish (sem tabela própria) usa OUTRAS R$ 80,00
  assert.equal(
    resolveMileCostPerThousandForProgram("QATAR", DEFAULT_DB.pricingConfig),
    DEFAULT_DB.pricingConfig.mileCostPerThousand.IBERIA
  );
  assert.equal(
    resolveMileCostPerThousandForProgram("TURKISH", DEFAULT_DB.pricingConfig),
    80.0
  );
  assert.equal(
    resolveMileCostPerThousandForProgram("DELTA", DEFAULT_DB.pricingConfig),
    80.0
  );
});

import {
  buildClientPaymentConfirmedEmail,
  buildClientRequestReceivedEmail,
  buildClientTicketIssuedEmail,
} from "@/lib/clientEmailNotifier";

test("E-mails Transacionais ao Cliente: monta Solicitação Recebida, Pagamento Confirmado e Bilhete com PNR", () => {
  const base = {
    orderId: "ORD-CLI-901",
    customerName: "Mariana Tenista",
    customerEmail: "mariana@tenis.com.br",
    origin: "CNF",
    originCity: "Belo Horizonte",
    destination: "MIA",
    destinationCity: "Miami",
    departureDate: "2027-03-14",
    returnDate: "2027-03-28",
    airline: "LATAM",
    flightCode: "LA8194",
    pnr: "SING7X",
    amountBrl: 4850,
    trackingToken: "trk_abc123456",
  };

  const reqMail = buildClientRequestReceivedEmail(base);
  assert.equal(reqMail.to, "mariana@tenis.com.br");
  assert.match(reqMail.subject, /Recebemos sua solicitação/);
  assert.match(reqMail.html, /\/acompanhar\/trk_abc123456/);

  const payMail = buildClientPaymentConfirmedEmail(base);
  assert.match(payMail.subject, /Pagamento confirmado/);
  assert.match(payMail.text, /4\.850,00/);

  const ticketMail = buildClientTicketIssuedEmail(base);
  assert.match(ticketMail.subject, /Localizador SING7X/);
  assert.match(ticketMail.html, /SING7X/);
  assert.match(ticketMail.html, /99180-7905/);
});

import {
  extractRecebeAquiWebhookEvent,
  verifyRecebeAquiWebhookToken,
} from "@/lib/recebeAquiGateway";

test("Gateway RecebeAqui API v2: valida token webhook em tempo constante e extrai evento PIX/Cartão", () => {
  assert.equal(verifyRecebeAquiWebhookToken("Bearer sec_123", "sec_123"), true);
  assert.equal(verifyRecebeAquiWebhookToken("sec_123", "sec_123"), true);
  assert.equal(verifyRecebeAquiWebhookToken("errado", "sec_123"), false);

  const parsed = extractRecebeAquiWebhookEvent({
    event: "payment.approved",
    data: {
      id: "pay_987",
      checkout_id: "chk_456",
      reference_id: "ORD-RAQ-100",
      status: "APPROVED",
      billing_type: "PIX",
      value: 1490.5,
    },
  });
  assert.equal(parsed.isPaid, true);
  assert.equal(parsed.orderId, "ORD-RAQ-100");
  assert.equal(parsed.billingType, "PIX");
  assert.equal(parsed.amountBrl, 1490.5);
});

import { computeAssistedQuotePayableAmount } from "@/lib/assistedQuotes";

test("Cotação Assistida v5.5: abate crédito/reembolso anterior e cobra apenas a diferença no WhatsApp e CRM", () => {
  assert.equal(computeAssistedQuotePayableAmount(6533.99, 4200), 2333.99);
  assert.equal(computeAssistedQuotePayableAmount(1000, 1500), 0);

  const wa = buildAssistedQuoteClientWhatsApp({
    id: "COT-335CD8",
    customerName: "Francisco Olimpio",
    customerPhone: "31988955409",
    origin: "JAX",
    destination: "CNF",
    tripType: "ONE_WAY",
    departureDate: "2027-01-26",
    passengersSummary: "2 Adultos",
    singTotalPrice: 6533.99,
    creditDeductionBrl: 4200,
    creditDeductionReason: "Reembolso passagem MCO → CNF",
    airlineDirectReferencePrice: 7507,
  });
  assert.match(wa.formattedMessage, /6\.533,99/);
  assert.match(wa.formattedMessage, /4\.200,00/);
  assert.match(wa.formattedMessage, /2\.333,99/);
  assert.match(wa.formattedMessage, /Reembolso passagem MCO → CNF/);
});

import {
  classifyAwardRouteZone,
  evaluateFixedAwardOpportunities,
} from "@/lib/fixedAwardTable";

test("Tabelas Fixas & Sweet Spots v5.6: detecta AAdvantage GOL 7.500 mi (doméstico) e Iberia Avios 50.500 (Executiva Europa)", () => {
  assert.equal(classifyAwardRouteZone("GRU", "REC"), "BR_DOMESTIC");
  assert.equal(classifyAwardRouteZone("GRU", "MAD"), "EUROPE");
  assert.equal(classifyAwardRouteZone("CNF", "MIA"), "NORTH_AMERICA");

  const domOpps = evaluateFixedAwardOpportunities({
    origin: "GRU",
    destination: "REC",
    cabinClass: "ECONOMY",
    tripType: "ONE_WAY",
    paidSeatsCount: 1,
    bestDynamicCostBrl: 1150,
    pricingConfig: DEFAULT_DB.pricingConfig,
  });
  assert.equal(domOpps.length, 1);
  assert.equal(domOpps[0].rule.id, "aa-gol-br-dom-eco");
  assert.equal(domOpps[0].totalMilesRequired, 7500);
  assert.equal(domOpps[0].isSweetSpot, true);
  assert.ok(domOpps[0].potentialSavingsBrl > 400);

  const eurBizOpps = evaluateFixedAwardOpportunities({
    origin: "GRU",
    destination: "MAD",
    cabinClass: "BUSINESS",
    tripType: "ONE_WAY",
    paidSeatsCount: 1,
    bestDynamicCostBrl: 6500,
    pricingConfig: DEFAULT_DB.pricingConfig,
  });
  assert.ok(eurBizOpps.some((o) => o.rule.id === "iberia-eur-offpeak-biz" && o.isSweetSpot));
  assert.equal(eurBizOpps[0].rule.id, "iberia-eur-offpeak-biz");
});

import { normalizeSerpGoogleFlightsPayload } from "@/lib/googleFlightsSerpService";

test("Google Flights SerpApi v5.7: normaliza malha multi-cias estilo Skyscanner e detecta Escala não vinculada", () => {
  const sampleSerp = {
    best_flights: [
      {
        flights: [
          {
            departure_airport: { name: "Jacksonville", id: "JAX", time: "2027-01-26 14:50" },
            arrival_airport: { name: "Fort Lauderdale", id: "FLL", time: "2027-01-26 16:15" },
            duration: 85,
            airline: "Breeze Airways",
            flight_number: "MX 412",
          },
          {
            departure_airport: { name: "Fort Lauderdale", id: "FLL", time: "2027-01-27 11:20" },
            arrival_airport: { name: "Panama City", id: "PTY", time: "2027-01-27 14:30" },
            duration: 190,
            airline: "Copa Airlines",
            flight_number: "CM 227",
          },
          {
            departure_airport: { name: "Panama City", id: "PTY", time: "2027-01-28 15:33" },
            arrival_airport: { name: "Belo Horizonte", id: "CNF", time: "2027-01-29 00:30" },
            duration: 417,
            airline: "Copa Airlines",
            flight_number: "CM 761",
          },
        ],
        layovers: [
          { duration: 1145, name: "Fort Lauderdale", id: "FLL" },
          { duration: 1503, name: "Panama City", id: "PTY" },
        ],
        total_duration: 3340,
        price: 5041,
        extensions: ["Separate tickets booked together"],
      },
      {
        flights: [
          {
            departure_airport: { name: "Jacksonville", id: "JAX", time: "2027-01-26 16:06" },
            arrival_airport: { name: "Atlanta", id: "ATL", time: "2027-01-26 17:23" },
            duration: 77,
            airline: "LATAM Airlines",
            flight_number: "LA 6541",
          },
          {
            departure_airport: { name: "Atlanta", id: "ATL", time: "2027-01-26 18:10" },
            arrival_airport: { name: "São Paulo", id: "GRU", time: "2027-01-27 05:40" },
            duration: 570,
            airline: "LATAM Airlines",
            flight_number: "LA 8133",
          },
          {
            departure_airport: { name: "São Paulo", id: "GRU", time: "2027-01-27 08:45" },
            arrival_airport: { name: "Belo Horizonte", id: "CNF", time: "2027-01-27 10:00" },
            duration: 75,
            airline: "LATAM Airlines",
            flight_number: "LA 3210",
          },
        ],
        layovers: [
          { duration: 47, name: "Atlanta", id: "ATL" },
          { duration: 185, name: "São Paulo", id: "GRU" },
        ],
        total_duration: 954,
        price: 11263,
      },
    ],
  };

  const normalized = normalizeSerpGoogleFlightsPayload({
    payload: sampleSerp,
    searchParams: {
      origin: "JAX",
      destination: "CNF",
      departureDate: "2027-01-26",
      tripType: "ONE_WAY",
      adults: 2,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    legDirection: "OUTBOUND",
    pricingConfig: DEFAULT_DB.pricingConfig,
  });

  assert.equal(normalized.length, 2);
  const breezeCopa = normalized[0];
  assert.equal(breezeCopa.operatingAirlineName, "Breeze Airways + Copa Airlines");
  assert.equal(breezeCopa.isSeparateTickets, true);
  assert.match(breezeCopa.stopsDescription, /Escala não vinculada/);
  assert.equal(breezeCopa.arrivalTime, "00:30 (+3)");
  assert.equal(breezeCopa.pricingBreakdown.singFinalSalePriceTotal, 5041);
  assert.equal(breezeCopa.pricingBreakdown.singPricePerPersonAvg, 2521);

  const latam = normalized[1];
  assert.equal(latam.operatingAirlineName, "LATAM Airlines");
  assert.equal(latam.isSeparateTickets, false);
  assert.equal(latam.pricingBreakdown.airlineDirectCashPriceTotal, 11263);
  assert.equal(latam.pricingBreakdown.airlineCashPriceSource, "REAL_GOOGLE_FLIGHTS");
});

test("Funil Econômico + Tabelas Fixas: seleciona Top 2 cias emissíveis em R$, ignora low-costs e SEMPRE inclui Tabelas Fixas competitivas", () => {
  const makeMockCashOffer = (
    airlineName: string,
    flightNumber: string,
    cashTotalBrl: number
  ): FlightOfferResult =>
    ({
      id: `mock-${flightNumber}`,
      operatingAirlineCode: "LATAM",
      operatingAirlineName: airlineName,
      flightNumber,
      departureTime: "10:00",
      arrivalTime: "12:00",
      duration: "02h 00m",
      stops: 0,
      stopsDescription: "Voo Direto",
      legDirection: "OUTBOUND",
      pricingBreakdown: {
        totalMilesRequired: 0,
        mileCostPerThousandApplied: 0,
        milesMonetaryCost: 0,
        boardingTaxesTotal: 0,
        totalMilesCostWithTaxes: cashTotalBrl,
        airlineDirectCashPriceTotal: cashTotalBrl,
        airlineCashPriceSource: "REAL_GOOGLE_FLIGHTS",
        grossSpreadDifference: 0,
        profitSharePercentApplied: 0,
        singProfitAmount: 0,
        singFinalSalePriceTotal: cashTotalBrl,
        singPricePerPersonAvg: cashTotalBrl,
      },
      airlineDirectComparison: [],
      bestSavingsVsOperatingAirline: 0,
    }) as unknown as FlightOfferResult;

  // 1) Doméstico barato (R$ 320): seleciona apenas LATAM + SMILES (2 chamadas em vez de 6 -> poupa 4 créditos OW)
  const domCheap = selectCostOptimizedEconomilhaPrograms({
    searchParams: {
      origin: "GRU",
      destination: "GIG",
      departureDate: "2027-02-10",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricingConfig: DEFAULT_DB.pricingConfig,
    cashOffers: [
      makeMockCashOffer("LATAM Airlines", "LA3010", 320),
      makeMockCashOffer("GOL Linhas Aéreas", "G31020", 355),
      makeMockCashOffer("Azul Linhas Aéreas", "AD4010", 590),
    ],
  });
  assert.deepEqual(domCheap.selectedPrograms, ["LATAM", "SMILES"]);
  assert.equal(domCheap.fixedAwardProgramsIncluded.length, 0);
  assert.equal(domCheap.estimatedCreditsSaved, 4); // Antes: 3 MILES + 3 CASH = 6; Agora: 2 MILES = 2 -> 4 poupados!

  // 2) Doméstico caro com GOL em 3º lugar (R$ 1.650): Top 2 R$ = LATAM + AZUL, MAS inclui AADVANTAGE (Tabela Fixa 7.500 mi GOL)!
  const domExpensiveGol = selectCostOptimizedEconomilhaPrograms({
    searchParams: {
      origin: "GRU",
      destination: "REC",
      departureDate: "2027-02-10",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricingConfig: DEFAULT_DB.pricingConfig,
    cashOffers: [
      makeMockCashOffer("LATAM Airlines", "LA3410", 1350),
      makeMockCashOffer("Azul Linhas Aéreas", "AD4110", 1480),
      makeMockCashOffer("GOL Linhas Aéreas", "G31820", 1650),
    ],
  });
  assert.deepEqual(domExpensiveGol.topCashPrograms, ["LATAM", "AZUL"]);
  assert.ok(
    domExpensiveGol.fixedAwardProgramsIncluded.includes("AADVANTAGE"),
    "Deve incluir AADVANTAGE automaticamente pela Tabela Fixa 7.500 mi quando GOL opera rota cara"
  );
  assert.ok(domExpensiveGol.selectedPrograms.includes("AADVANTAGE"));

  // 3) Internacional EUA com Low-Cost Spirit (NK) em 1º lugar: ignora NK da vaga de milhas,
  //    avalia parceiras de United (Azul Pelo Mundo + Copa), Delta (LATAM) e cia local EUA + Tabela Fixa (AAdvantage)!
  const intlUsa = selectCostOptimizedEconomilhaPrograms({
    searchParams: {
      origin: "JAX",
      destination: "CNF",
      departureDate: "2027-01-26",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricingConfig: DEFAULT_DB.pricingConfig,
    cashOffers: [
      makeMockCashOffer("Spirit Airlines", "NK412", 1900),
      makeMockCashOffer("United Airlines", "UA2011", 4900),
      makeMockCashOffer("Delta Air Lines", "DL2990", 5300),
      makeMockCashOffer("American Airlines", "AA950", 6100),
    ],
  });
  assert.deepEqual(intlUsa.topCashPrograms, ["AZUL_INTERLINE", "LATAM"]);
  assert.ok(
    intlUsa.fixedAwardProgramsIncluded.includes("AADVANTAGE"),
    "Deve incluir AADVANTAGE automaticamente como Cia Local EUA + Tabela Fixa (30.000 mi)"
  );
  assert.ok(intlUsa.selectedPrograms.includes("AADVANTAGE"));
  assert.ok(intlUsa.selectedPrograms.includes("COPA"));
  assert.ok(intlUsa.estimatedCreditsSaved >= 5);

  // 4) Internacional Europa: TAP + Air France são Top 2 em dinheiro -> avalia cia local TAP, parceira GOL Smiles (emite TAP e AF) e cia local Europa IBERIA (Avios)!
  const intlEur = selectCostOptimizedEconomilhaPrograms({
    searchParams: {
      origin: "GRU",
      destination: "LIS",
      departureDate: "2027-03-15",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricingConfig: DEFAULT_DB.pricingConfig,
    cashOffers: [
      makeMockCashOffer("TAP Air Portugal", "TP88", 4500),
      makeMockCashOffer("Air France", "AF457", 4800),
      makeMockCashOffer("Iberia", "IB6824", 5900),
    ],
  });
  assert.deepEqual(intlEur.topCashPrograms, ["TAP", "SMILES"]);
  assert.ok(
    intlEur.regionalLocalProgramsIncluded.includes("IBERIA"),
    "Deve reconhecer IBERIA como cia aérea local de milhas na Europa"
  );
  assert.ok(intlEur.selectedPrograms.includes("IBERIA"));
  assert.ok(intlEur.selectedPrograms.includes("SMILES"));

  // 5) Exemplo Parceria GOL + Qatar Airways: trecho operado pela Qatar (QR) DEVE avaliar SMILES e LATAM automaticamente!
  const qatarRoute = selectCostOptimizedEconomilhaPrograms({
    searchParams: {
      origin: "GRU",
      destination: "DOH",
      departureDate: "2027-04-10",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricingConfig: DEFAULT_DB.pricingConfig,
    cashOffers: [makeMockCashOffer("Qatar Airways", "QR774", 6200)],
  });
  assert.ok(
    qatarRoute.selectedPrograms.includes("SMILES"),
    "Quando a Qatar faz o trecho, deve avaliar SMILES pela parceria GOL + Qatar"
  );
  assert.ok(
    qatarRoute.selectedPrograms.includes("LATAM"),
    "Quando a Qatar faz o trecho, deve avaliar LATAM pela parceria bilateral LATAM + Qatar"
  );
  assert.match(qatarRoute.programReasons.SMILES || "", /Qatar/i);

  // 6) EUA com American Airlines operando no topo (MIA->GRU): avalia cia local AADVANTAGE + parceira brasileira SMILES!
  const miaRoute = selectCostOptimizedEconomilhaPrograms({
    searchParams: {
      origin: "MIA",
      destination: "GRU",
      departureDate: "2027-04-12",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricingConfig: DEFAULT_DB.pricingConfig,
    cashOffers: [
      makeMockCashOffer("American Airlines", "AA905", 3700),
      makeMockCashOffer("LATAM Airlines", "LA8191", 4050),
    ],
  });
  assert.ok(miaRoute.selectedPrograms.includes("AADVANTAGE"));
  assert.ok(miaRoute.selectedPrograms.includes("LATAM"));
  assert.ok(
    miaRoute.selectedPrograms.includes("SMILES"),
    "Quando American opera o trecho, deve avaliar também SMILES pela parceria GOL + American"
  );
});

test("Motor Inteligente de Conexão por Conta (Self-Transfer >= 3h): seleciona hubs, trata virada +1 dia, bloqueia < 3h e destaca economia", () => {
  const hubsDom = selectSmartSelfTransferHubs({
    originIata: "FLN",
    destinationIata: "REC",
  });
  assert.equal(hubsDom.length, 2);
  assert.equal(hubsDom[0].iata, "GRU");
  assert.equal(hubsDom[1].iata, "BSB");

  const hubsUsa = selectSmartSelfTransferHubs({
    originIata: "JAX",
    destinationIata: "CNF",
  });
  assert.deepEqual(
    hubsUsa.map((h) => h.iata),
    ["MIA", "GRU"]
  );

  // Quando origem já é GRU (ex.: GRU->FCO), exclui GRU/CGH/VCP da mesma cidade/região de SP e escolhe gateways europeus MAD e LIS
  const hubsEur = selectSmartSelfTransferHubs({
    originIata: "GRU",
    destinationIata: "FCO",
  });
  assert.deepEqual(
    hubsEur.map((h) => h.iata),
    ["MAD", "LIS"]
  );

  const mkOffer = (params: {
    airline: string;
    flight: string;
    dep: string;
    arr: string;
    miles: number;
    costBrl: number;
    singBrl: number;
    directBrl: number;
  }): FlightOfferResult =>
    ({
      id: `st-${params.flight}-${params.dep}`,
      operatingAirlineCode: "LATAM",
      operatingAirlineName: params.airline,
      flightNumber: params.flight,
      departureTime: params.dep,
      arrivalTime: params.arr,
      duration: "08h 00m",
      stops: 0,
      stopsDescription: "Voo Direto",
      legDirection: "OUTBOUND",
      pricingBreakdown: {
        totalMilesRequired: params.miles,
        mileCostPerThousandApplied: 25,
        milesMonetaryCost: params.costBrl,
        boardingTaxesTotal: 0,
        totalMilesCostWithTaxes: params.costBrl,
        airlineDirectCashPriceTotal: params.directBrl,
        airlineCashPriceSource: "REAL_GOOGLE_FLIGHTS",
        grossSpreadDifference: params.directBrl - params.costBrl,
        profitSharePercentApplied: 50,
        singProfitAmount: params.singBrl - params.costBrl,
        singFinalSalePriceTotal: params.singBrl,
        singPricePerPersonAvg: params.singBrl,
      },
      airlineDirectComparison: [],
      bestSavingsVsOperatingAirline: params.directBrl - params.singBrl,
    }) as unknown as FlightOfferResult;

  // Voo internacional JAX -> GRU saindo 2027-01-26 às 20:15 e pousando em GRU às 06:40 (+1) de 2027-01-27
  const leg1Overnight = mkOffer({
    airline: "American Airlines",
    flight: "AA950",
    dep: "20:15",
    arr: "06:40 (+1)",
    miles: 60000,
    costBrl: 3600,
    singBrl: 4500,
    directBrl: 6200,
  });

  const leg2Dates = determineRequiredLeg2Dates({
    leg1Offers: [leg1Overnight],
    leg1DateIso: "2027-01-26",
    minLayoverMinutes: 180,
  });
  assert.deepEqual(leg2Dates, ["2027-01-27"]);

  // Em 2027-01-27 em GRU:
  // - Voo às 09:00 tem apenas 2h 20m de conexão (< 3h -> DEVE SER BLOQUEADO!)
  // - Voo às 10:25 tem 3h 45m de conexão (>= 3h -> VÁLIDO e mais barato que o bilhete único de R$ 9.810!)
  // - Voo caro às 11:30 custa R$ 6.000 (total R$ 10.500 > R$ 9.810 -> isCheaperThanBaseline = false)
  const leg2TooTight = mkOffer({
    airline: "LATAM Airlines",
    flight: "LA3100",
    dep: "09:00",
    arr: "10:15",
    miles: 12000,
    costBrl: 350,
    singBrl: 480,
    directBrl: 650,
  });
  const leg2SafeAndCheap = mkOffer({
    airline: "Azul Linhas Aéreas",
    flight: "AD4120",
    dep: "10:25",
    arr: "11:40",
    miles: 18000,
    costBrl: 520,
    singBrl: 790,
    directBrl: 1120,
  });
  const leg2Expensive = mkOffer({
    airline: "GOL Linhas Aéreas",
    flight: "G31999",
    dep: "11:30",
    arr: "12:45",
    miles: 0,
    costBrl: 5500,
    singBrl: 6000,
    directBrl: 6000,
  });

  const combos = pairSelfTransferCombinations({
    direction: "OUTBOUND",
    hubIata: "GRU",
    hubCity: "São Paulo",
    leg1DateIso: "2027-01-26",
    leg1Offers: [leg1Overnight],
    leg2OffersByDate: {
      "2027-01-27": [leg2TooTight, leg2SafeAndCheap, leg2Expensive],
    },
    paidSeatsCount: 2,
    baselineSingleTicketSingBrl: 9810,
    minLayoverMinutes: 180,
  });

  // LA3100 (2h20m) foi bloqueado; sobram AD4120 (3h45m, R$ 5.290) e G31999 (4h50m, R$ 10.500)
  assert.ok(
    !combos.some((c) => c.leg2.flightNumber === "LA3100"),
    "Jamais deve permitir conexão por conta com menos de 3h (180 min)"
  );
  assert.equal(combos[0].leg2.flightNumber, "AD4120");
  assert.equal(combos[0].layoverMinutes, 225); // 03h 45m
  assert.equal(combos[0].layoverFormatted, "03h 45m");
  assert.equal(combos[0].totalSingPriceBrl, 5290);
  assert.equal(combos[0].totalMilesRequired, 78000);
  assert.equal(combos[0].isCheaperThanBaseline, true);
  assert.equal(combos[0].savingsVsBaselineBrl, 4520);
  assert.equal(combos[0].finalArrivalTimeLabel, "11:40 (+1)");

  const expensiveCombo = combos.find((c) => c.leg2.flightNumber === "G31999")!;
  assert.equal(expensiveCombo.isCheaperThanBaseline, false);

  // Verifica nota automática transparente na proposta WhatsApp quando há Conexão por Conta
  const waSelfTransfer = buildAssistedQuoteClientWhatsApp({
    id: "COT-ST01",
    customerName: "Donaldson Nunes",
    customerPhone: "48991807905",
    origin: "JAX",
    destination: "CNF",
    tripType: "ONE_WAY",
    departureDate: "2027-01-26",
    airline: combos[0].combinedAirlineLabel,
    flightCode: combos[0].combinedFlightCodeLabel,
    outboundDepartureTime: combos[0].departureTimeLabel,
    outboundArrivalTime: combos[0].finalArrivalTimeLabel,
    passengersSummary: "2 Adultos",
    singTotalPrice: combos[0].totalSingPriceBrl,
    airlineDirectReferencePrice: 9810,
  });
  assert.match(waSelfTransfer.formattedMessage, /Conexão Inteligente por Conta/);
  assert.match(waSelfTransfer.formattedMessage, /mín\. 3h/);
});

import {
  normalizeSerpCalendarPricesPayload,
  resolveSerpLocationId,
} from "@/lib/googleFlightsSerpService";
import {
  buildFlexibleMonthCandidatePairs,
  rankFlexibleDatePairsFromPriceGrid,
} from "@/lib/flexibleMonthSearch";

test("Cotação via Atendente — Data Flexível por Mês (Mês Ida + Mês Volta + Dias no Destino): valida janelas, virada de mês e ranking mais barato", () => {
  // Códigos metropolitanos (SAO/RIO) são expandidos para lista de aeroportos reais na SerpApi
  assert.equal(resolveSerpLocationId("SAO"), "GRU,CGH,VCP");
  assert.equal(resolveSerpLocationId("RIO"), "GIG,SDU");
  assert.equal(resolveSerpLocationId("JAX"), "JAX");

  // 1) Mesmo mês: Ida Março/2027 + Volta Março/2027 + 7 dias no destino -> 01/03..24/03 (24 pares válidos)
  const sameMonth = buildFlexibleMonthCandidatePairs({
    outboundMonth: "2027-03",
    returnMonth: "2027-03",
    tripType: "ROUND_TRIP",
    stayDays: 7,
    flexToleranceDays: 0,
    todayIso: "2026-12-22",
  });
  assert.equal(sameMonth.valid, true);
  assert.equal(sameMonth.candidatePairs.length, 24);
  assert.equal(sameMonth.candidatePairs[0].outboundDate, "2027-03-01");
  assert.equal(sameMonth.candidatePairs[0].returnDate, "2027-03-08");
  assert.equal(sameMonth.candidatePairs[23].outboundDate, "2027-03-24");
  assert.equal(sameMonth.candidatePairs[23].returnDate, "2027-03-31");

  // 2) Virada de mês: Ida Janeiro/2027 + Volta Fevereiro/2027 + 10 dias no destino -> 22/01..31/01 (10 pares válidos)
  const crossMonth = buildFlexibleMonthCandidatePairs({
    outboundMonth: "2027-01",
    returnMonth: "2027-02",
    tripType: "ROUND_TRIP",
    stayDays: 10,
    flexToleranceDays: 0,
    todayIso: "2026-12-22",
  });
  assert.equal(crossMonth.valid, true);
  assert.equal(crossMonth.candidatePairs.length, 10);
  assert.equal(crossMonth.candidatePairs[0].outboundDate, "2027-01-22");
  assert.equal(crossMonth.candidatePairs[0].returnDate, "2027-02-01");
  assert.equal(crossMonth.candidatePairs[9].outboundDate, "2027-01-31");
  assert.equal(crossMonth.candidatePairs[9].returnDate, "2027-02-10");

  // 3) Combinação matematicamente impossível (Ida Jan/2027 + Volta Mar/2027 com apenas 7 dias no destino)
  const impossible = buildFlexibleMonthCandidatePairs({
    outboundMonth: "2027-01",
    returnMonth: "2027-03",
    tripType: "ROUND_TRIP",
    stayDays: 7,
    flexToleranceDays: 0,
    todayIso: "2026-12-22",
  });
  assert.equal(impossible.valid, false);
  assert.match(impossible.errorMessage || "", /Ajuste o Mês de Volta/);

  // 4) Normalização do calendário SerpApi + Ranking identificando a melhor data campeã do mês
  const serpCalPoints = normalizeSerpCalendarPricesPayload({
    prices: [
      { outbound_date: "2027-03-04", return_date: "2027-03-11", price: 5400, low_price: false },
      { outbound_date: "2027-03-10", return_date: "2027-03-17", price: 3820, low_price: true },
      { outbound_date: "2027-03-18", return_date: "2027-03-25", price: 4680, low_price: false },
      { outbound_date: "2027-03-24", return_date: "2027-03-31", price: 6100, low_price: false },
    ],
  });
  assert.equal(serpCalPoints.length, 4);

  const ranked = rankFlexibleDatePairsFromPriceGrid({
    candidatePairs: sameMonth.candidatePairs,
    calendarPoints: serpCalPoints,
    targetStayDays: 7,
    paidSeatsCount: 2,
    priceSource: "GOOGLE_FLIGHTS_CALENDAR",
  });

  assert.ok(ranked.bestPair);
  assert.equal(ranked.bestPair!.outboundDate, "2027-03-10");
  assert.equal(ranked.bestPair!.returnDate, "2027-03-17");
  assert.equal(ranked.bestPair!.cashReferencePriceBrl, 3820);
  assert.equal(ranked.bestPair!.pricePerPersonBrl, 1910);
  assert.equal(ranked.bestPair!.isCheapestInMonth, true);
  assert.equal(ranked.monthHighestBrl, 6100);
  assert.equal(ranked.bestPair!.savingsVsMonthHighestBrl, 2280);
});

test("Google Flights Ida e Volta (type=1): captura tarifa promocional Round-Trip (ex.: TAP CNF<->MAD) e unifica nome das Cias", () => {
  const tapRoundTripOutPayload = {
    best_flights: [
      {
        flights: [
          {
            departure_airport: { id: "CNF", name: "Confins", time: "2027-04-08 17:20" },
            arrival_airport: { id: "LIS", name: "Lisboa", time: "2027-04-09 06:30" },
            duration: 550,
            airline: "Tap Air Portugal",
            flight_number: "TP 104",
          },
          {
            departure_airport: { id: "LIS", name: "Lisboa", time: "2027-04-09 08:15" },
            arrival_airport: { id: "MAD", name: "Madrid", time: "2027-04-09 10:35" },
            duration: 80,
            airline: "Tap Air Portugal",
            flight_number: "TP 1012",
          },
        ],
        layovers: [{ id: "LIS", name: "Lisboa", duration: 105 }],
        total_duration: 735,
        price: 4751, // Preço total Ida + Volta no site da TAP (flytap.com)
        departure_token: "tok_tap_104",
      },
    ],
  };

  const tapRoundTripRetPayload = {
    best_flights: [
      {
        flights: [
          {
            departure_airport: { id: "MAD", name: "Madrid", time: "2027-04-15 11:25" },
            arrival_airport: { id: "LIS", name: "Lisboa", time: "2027-04-15 11:45" },
            duration: 80,
            airline: "Tap Air Portugal",
            flight_number: "TP 1013",
          },
          {
            departure_airport: { id: "LIS", name: "Lisboa", time: "2027-04-15 14:00" },
            arrival_airport: { id: "CNF", name: "Confins", time: "2027-04-15 19:45" },
            duration: 585,
            airline: "Tap Air Portugal",
            flight_number: "TP 103",
          },
        ],
        layovers: [{ id: "LIS", name: "Lisboa", duration: 135 }],
        total_duration: 800,
        price: 4751,
      },
    ],
  };

  const rtParams = {
    origin: "CNF",
    destination: "MAD",
    departureDate: "2027-04-08",
    returnDate: "2027-04-15",
    tripType: "ROUND_TRIP" as const,
    adults: 1,
    childrenAges: [],
    cabinClass: "ECONOMY" as const,
  };

  const outOffers = normalizeSerpGoogleFlightsPayload({
    payload: tapRoundTripOutPayload,
    searchParams: rtParams,
    legDirection: "OUTBOUND",
    pricingConfig: DEFAULT_DB.pricingConfig,
    roundTripPriceTransform: { mode: "HALF_ROUND_TRIP" },
  });
  assert.equal(outOffers.length, 1);
  // Padroniza "Tap Air Portugal" -> "TAP Air Portugal" para deduplicar com EconoMilha!
  assert.equal(outOffers[0].operatingAirlineName, "TAP Air Portugal");
  assert.equal(outOffers[0].pricingBreakdown.singFinalSalePriceTotal, 2376);

  const retOffers = normalizeSerpGoogleFlightsPayload({
    payload: tapRoundTripRetPayload,
    searchParams: rtParams,
    legDirection: "RETURN",
    pricingConfig: DEFAULT_DB.pricingConfig,
    roundTripPriceTransform: {
      mode: "SUBTRACT_OUTBOUND_ANCHOR",
      anchorOutboundLegBrl: outOffers[0].pricingBreakdown.singFinalSalePriceTotal,
    },
  });
  assert.equal(retOffers.length, 1);
  assert.equal(retOffers[0].operatingAirlineName, "TAP Air Portugal");
  assert.equal(retOffers[0].pricingBreakdown.singFinalSalePriceTotal, 2375);

  // Soma Ida + Volta bate EXATAMENTE com o valor total Ida+Volta do site da TAP (R$ 4.751)!
  assert.equal(
    outOffers[0].pricingBreakdown.singFinalSalePriceTotal +
      retOffers[0].pricingBreakdown.singFinalSalePriceTotal,
    4751
  );
});

import { parseSerpBookingOptionsPayload } from "@/lib/googleFlightsSerpService";
import { resolveOperatingCarrierFromFlightCode } from "@/lib/economilhaService";

test("Bagagem Despachada nas APIs + Cia Operadora Real: extrai LATAM_STANDARD c/ mala 23kg, famílias Google Flights e resolve TP1023 -> TAP Air Portugal", () => {
  // 1) Voo parceiro TP1023 emitido via Smiles deve exibir TAP Air Portugal como operadora física, mantendo loyaltyProgram = smiles
  const resolvedTap = resolveOperatingCarrierFromFlightCode("TP1023", {
    code: "GOL",
    name: "GOL Linhas Aéreas",
  });
  assert.equal(resolvedTap.code, "TAP");
  assert.equal(resolvedTap.name, "TAP Air Portugal");

  // 2) EconoMilha LATAM: extrai LATAM_LIGHT como base (sem despachada) + LATAM_STANDARD como checkedBagOption (1 mala 23kg), ignorando LATAM_PREMIUM_BUSINESS em busca Econômica
  const ecoSplit = normalizeEconomilhaResponseToSplitOffers(
    {
      results: [
        {
          airline: "LATAM",
          flights: [
            {
              id: "latam-cnf-mad-1",
              airlineLoyalty: "LATAM",
              direction: "OUTBOUND",
              flightCode: "LA3553",
              departureDate: "2027-04-11T19:10:00",
              arrivalDate: "2027-04-12T11:25:00",
              stops: 1,
              fares: [
                {
                  fareType: "LATAM_LIGHT",
                  miles: 102481,
                  money: 0,
                  taxes: 103.76,
                  fees: 0,
                  totalMoney: 103.76,
                },
                {
                  fareType: "LATAM_STANDARD",
                  miles: 112335,
                  money: 0,
                  taxes: 103.76,
                  fees: 0,
                  totalMoney: 103.76,
                },
                {
                  fareType: "LATAM_FULL",
                  miles: 131846,
                  money: 0,
                  taxes: 103.76,
                  fees: 0,
                  totalMoney: 103.76,
                },
                {
                  fareType: "LATAM_PREMIUM_BUSINESS",
                  miles: 509451,
                  money: 0,
                  taxes: 103.76,
                  fees: 0,
                  totalMoney: 103.76,
                },
              ],
            },
          ],
        },
        {
          airline: "SMILES",
          flights: [
            {
              id: "smiles-mad-cnf-1",
              airlineLoyalty: "SMILES",
              direction: "RETURN",
              flightCode: "TP1023",
              departureDate: "2027-04-18T06:35:00",
              arrivalDate: "2027-04-18T15:50:00",
              stops: 1,
              fares: [
                {
                  fareType: "SMILES_CLUB",
                  miles: 98000,
                  money: 0,
                  taxes: 240,
                  fees: 0,
                  totalMoney: 240,
                },
              ],
            },
          ],
        },
      ],
    },
    {
      origin: "CNF",
      destination: "MAD",
      departureDate: "2027-04-11",
      returnDate: "2027-04-18",
      tripType: "ROUND_TRIP",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    DEFAULT_DB.pricingConfig,
    "ECONOMILHA_LIVE"
  );

  assert.equal(ecoSplit.outboundOffers.length, 1);
  const latamOffer = ecoSplit.outboundOffers[0];
  assert.equal(latamOffer.baggagePolicy?.checkedBagsIncluded, 0);
  assert.equal(latamOffer.pricingBreakdown.totalMilesRequired, 102481);
  assert.ok(latamOffer.checkedBagOption, "Deve extrair opção LATAM_STANDARD c/ 1 mala 23kg");
  assert.equal(latamOffer.checkedBagOption!.fareType, "LATAM_STANDARD");
  assert.equal(latamOffer.checkedBagOption!.checkedBagsIncluded, 1);
  assert.equal(latamOffer.checkedBagOption!.totalMilesRequired, 112335);
  assert.ok(
    latamOffer.checkedBagOption!.singFinalSalePriceTotal >
      latamOffer.pricingBreakdown.singFinalSalePriceTotal
  );

  // Ao reprecificar com preço real da cia aérea, o diferencial da mala despachada permanece consistente
  const repriced = repriceOfferWithRealAirlineCash(
    latamOffer,
    3400,
    DEFAULT_DB.pricingConfig
  );
  assert.ok(repriced.checkedBagOption);
  assert.equal(
    repriced.checkedBagOption!.extraSingPriceTotal,
    repriced.checkedBagOption!.singFinalSalePriceTotal -
      repriced.pricingBreakdown.singFinalSalePriceTotal
  );
  assert.ok(repriced.checkedBagOption!.extraSingPriceTotal > 0);

  // Volta TP1023 emitida via Smiles: operadora TAP Air Portugal, programa smiles
  assert.equal(ecoSplit.returnOffers.length, 1);
  assert.equal(ecoSplit.returnOffers[0].operatingAirlineName, "TAP Air Portugal");
  assert.equal(ecoSplit.returnOffers[0].loyaltyProgram, "smiles");

  // 3) Google Flights booking_options: identifica família tarifária Classic c/ mala despachada vs Discount s/ mala
  const parsedGfBag = parseSerpBookingOptionsPayload({
    baggage_prices: {
      together: ["1 bagagem de mão gratuita", "1ª bagagem despachada: R$ 365-620"],
    },
    booking_options: [
      {
        together: {
          book_with: "Tap Air Portugal",
          airline: true,
          price: 4751,
          option_title: "Discount",
          baggage_prices: ["1 bagagem de mão gratuita", "1ª bagagem despachada: R$ 365"],
        },
      },
      {
        together: {
          book_with: "Tap Air Portugal",
          airline: true,
          price: 5390,
          option_title: "Classic",
          baggage_prices: ["1 bagagem de mão gratuita", "1ª bagagem despachada gratuita"],
        },
      },
    ],
  });

  assert.equal(parsedGfBag.ok, true);
  assert.equal(parsedGfBag.basePriceTotalBrl, 4751);
  assert.ok(parsedGfBag.lowestCheckedBagOption);
  assert.equal(parsedGfBag.lowestCheckedBagOption!.bookWith, "TAP Air Portugal");
  assert.equal(parsedGfBag.lowestCheckedBagOption!.optionTitle, "Classic");
  assert.equal(parsedGfBag.lowestCheckedBagOption!.priceTotalBrl, 5390);
  assert.equal(parsedGfBag.extraPriceForCheckedBagBrl, 639);
});

test("Comunicados Sing Viagens: todos os WhatsApps e E-mails informam explicitamente a franquia de bagagem", () => {
  // 1) Proposta WhatsApp da Cotação Assistida (padrão sem mala despachada)
  const quoteWaLight = buildAssistedQuoteClientWhatsApp({
    id: "COT-3612B6",
    customerName: "Delcimar Araujo Nunes",
    customerPhone: "31988955409",
    origin: "CNF",
    destination: "MAD",
    originCity: "Belo Horizonte",
    destinationCity: "Madri",
    tripType: "ROUND_TRIP",
    departureDate: "2027-04-11",
    returnDate: "2027-04-18",
    passengersSummary: "1 Adulto",
    singTotalPrice: 4518,
    airlineDirectReferencePrice: 5220,
  });
  assert.match(quoteWaLight.formattedMessage, /Franquia de Bagagem:/);
  assert.match(quoteWaLight.formattedMessage, /sem mala despachada/i);

  // 2) Proposta WhatsApp quando contratada com 1 mala despachada 23kg
  const checkedBagLabel =
    "1 item pessoal + 1 mala de mão (10kg) + 1 mala despachada (23kg) por passageiro";
  const quoteWaChecked = buildAssistedQuoteClientWhatsApp({
    id: "COT-3612B6",
    customerName: "Delcimar Araujo Nunes",
    origin: "CNF",
    destination: "MAD",
    tripType: "ROUND_TRIP",
    departureDate: "2027-04-11",
    returnDate: "2027-04-18",
    passengersSummary: "1 Adulto",
    baggageSummary: checkedBagLabel,
    singTotalPrice: 5157,
  });
  assert.match(quoteWaChecked.formattedMessage, /1 mala despachada \(23kg\)/);

  // 3) WhatsApp de Cobrança PIX/Cartão + WhatsApp Individual do Passageiro + WhatsApp Link de Cartão
  const adminChargeWa = buildAdminPaymentWhatsAppMessage({
    id: "DEM-771",
    pnr: "TAP99K",
    customerName: "Delcimar Araujo Nunes",
    customerPhone: "31988955409",
    airline: "TAP Air Portugal",
    flightCode: "TP104",
    origin: "CNF",
    destination: "MAD",
    departureDate: "2027-04-11",
    passengersSummary: "1 Adulto",
    finalAmountBrl: 4518,
    pixKey: "00.000.000/0001-00",
  });
  assert.match(adminChargeWa.formattedMessage, /Franquia de Bagagem:/);
  assert.match(adminChargeWa.formattedMessage, /sem mala despachada/i);

  const paxTicketWa = buildPassengerTicketWhatsAppMessage(
    {
      pnr: "TAP99K",
      airline: "TAP Air Portugal",
      flightCode: "TP104",
      origin: "CNF",
      destination: "MAD",
      departureDate: "2027-04-11",
      baggageSummary: checkedBagLabel,
    },
    {
      typeLabel: "Adulto 1",
      fullName: "Delcimar Araujo Nunes",
      documentCpfOrPassport: "12345678901",
      birthDate: "1980-05-10",
      phone: "31988955409",
    }
  );
  assert.match(paxTicketWa.formattedMessage, /Franquia de Bagagem:/);
  assert.match(paxTicketWa.formattedMessage, /1 mala despachada \(23kg\)/);

  const cardWa = buildCardPaymentWhatsAppMessage({
    id: "DEM-771",
    pnr: "TAP99K",
    customerName: "Delcimar",
    customerPhone: "31988955409",
    originCity: "Belo Horizonte",
    destinationCity: "Madri",
    netPixAmountBrl: 4518,
    installments: 10,
    grossTotalWithFeeBrl: 5482.34,
    installmentValueBrl: 548.23,
    cardCheckoutUrl: "https://app.recebeaqui.com.br/Pagar/abc",
  });
  assert.match(cardWa.formattedMessage, /Franquia de Bagagem:/);

  // 4) Todos os 3 E-mails Transacionais ao Cliente + E-mail Interno do CRM
  const emailInput = {
    orderId: "DEM-771",
    customerName: "Delcimar Araujo Nunes",
    customerEmail: "delcimar@cliente.com",
    origin: "CNF",
    originCity: "Belo Horizonte",
    destination: "MAD",
    destinationCity: "Madri",
    departureDate: "2027-04-11",
    airline: "TAP Air Portugal",
    flightCode: "TP104",
    pnr: "TAP99K",
    amountBrl: 4518,
  };
  const m1 = buildClientRequestReceivedEmail(emailInput);
  const m2 = buildClientPaymentConfirmedEmail(emailInput);
  const m3 = buildClientTicketIssuedEmail(emailInput);
  assert.match(m1.html, /Franquia de bagagem:/);
  assert.match(m1.text, /Franquia de bagagem:/);
  assert.match(m2.html, /Franquia de bagagem:/);
  assert.match(m2.text, /Franquia de bagagem:/);
  assert.match(m3.html, /Franquia de bagagem:/);
  assert.match(m3.text, /Franquia de bagagem:/);

  const crmMail = buildCrmDemandNotificationEmail({
    id: "DEM-771",
    customerName: "Delcimar Araujo Nunes",
    origin: "CNF",
    destination: "MAD",
    departureDate: "2027-04-11",
    airline: "TAP Air Portugal",
    flightCode: "TP104",
    singTotalPrice: 4518,
  });
  assert.match(crmMail.html, /Franquia de Bagagem:/);
  assert.match(crmMail.text, /Franquia de Bagagem:/);
});

import { buildUnifiedCustomerDirectory } from "@/lib/assistedQuotes";

test("Diretório Unificado de Clientes (/admin/cotacoes): inclui clientes de cotações pendentes sem conta no site, deduplica e mescla passageiros", () => {
  const pendingQuoteClient = {
    id: "COT-3612B6",
    originatedByAdminEmail: "don@singviagens.com.br",
    originatedByAdminName: "Don Nunes",
    createdByAdminEmail: "don@singviagens.com.br",
    status: "COTADA" as const,
    customerUserId: null,
    customerName: "Delcimar Araujo Nunes",
    customerEmail: "",
    customerPhone: "(31) 98895-5409",
    customerCpf: "123.456.789-01",
    contactChannel: "WHATSAPP",
    clientRequestNotes: "Pediu cotação para Madri e agora pediu outra para Lisboa",
    origin: "CNF",
    destination: "MAD",
    originCity: "Belo Horizonte",
    destinationCity: "Madri",
    tripType: "ROUND_TRIP" as const,
    departureDate: "2027-04-11",
    returnDate: "2027-04-18",
    cabinClass: "ECONOMY" as const,
    adults: 2,
    childrenAges: [],
    passengersSummary: "2 Adultos",
    passengersDetails: [
      {
        typeLabel: "Adulto 1",
        fullName: "Delcimar Araujo Nunes",
        cpf: "123.456.789-01",
        phone: "31988955409",
      },
      {
        typeLabel: "Adulto 2",
        fullName: "Maria Araujo Nunes",
        cpf: "987.654.321-00",
      },
    ],
    airline: "TAP Air Portugal",
    flightCode: "TP104",
    outboundDepartureTime: "17:20",
    outboundArrivalTime: "12:40 (+1)",
    returnAirline: "TAP Air Portugal",
    returnFlightCode: "TP1023",
    returnDepartureTime: "06:35",
    returnArrivalTime: "15:50",
    totalMilesRequired: 136000,
    milesCostTotal: 3800,
    singTotalPrice: 4518,
    airlineDirectReferencePrice: 5220,
    savingsAmount: 702,
    internalNotes: "",
    createdAt: "2026-12-23T12:00:00.000Z",
    updatedAt: "2026-12-23T12:05:00.000Z",
  };

  const directory = buildUnifiedCustomerDirectory({
    users: [
      {
        id: "usr-1",
        name: "Ana Cliente Site",
        email: "ana@cliente.com",
        phone: "11977776666",
        cpf: "",
        role: "CUSTOMER",
        createdAt: "2026-12-01T10:00:00.000Z",
      },
    ],
    quotes: [pendingQuoteClient],
    orders: [],
    frequentPassengers: [],
    adminEmails: ["don@singviagens.com.br"],
  });

  // Delcimar (cotação pendente) aparece IMEDIATAMENTE e no topo da lista antes mesmo de ter conta ou pedido no CRM!
  assert.equal(directory.length, 2);
  assert.equal(directory[0].name, "Delcimar Araujo Nunes");
  assert.equal(directory[0].sourceType, "PENDING_QUOTE");
  assert.equal(directory[0].openQuotesCount, 1);
  assert.equal(directory[0].userId, null);
  assert.equal(directory[0].lastQuoteId, "COT-3612B6");
  assert.equal(directory[0].frequentPassengers.length, 2);
  assert.equal(directory[0].frequentPassengers[1].fullName, "Maria Araujo Nunes");

  // Se o mesmo cliente criar conta depois ou tiver outra cotação com o mesmo WhatsApp, não duplica
  const directoryDedup = buildUnifiedCustomerDirectory({
    users: [
      {
        id: "usr-delcimar",
        name: "Delcimar A. Nunes",
        email: "delcimar@email.com",
        phone: "5531988955409",
        cpf: "",
        role: "CUSTOMER",
      },
    ],
    quotes: [pendingQuoteClient],
    orders: [],
    frequentPassengers: [],
    adminEmails: ["don@singviagens.com.br"],
  });
  assert.equal(directoryDedup.length, 1);
  assert.equal(directoryDedup[0].userId, "usr-delcimar");
  assert.equal(directoryDedup[0].cpf, "123.456.789-01");
  assert.equal(directoryDedup[0].email, "delcimar@email.com");
  assert.equal(directoryDedup[0].openQuotesCount, 1);
});

import {
  buildUpdatedProposalResendWhatsApp,
  evaluateAllOpenRecordsForMileRateDrift,
  evaluateAssistedQuoteMileRateDrift,
  evaluateCrmDemandMileRateDrift,
} from "@/lib/mileRateAudit";

test("Auditoria de Milheiros no Kanban: detecta proposta defasada quando milheiro sobe, ignora pagas e monta WhatsApp de reenvio", () => {
  // Cotação original feita com 100.000 milhas LATAM quando milheiro era R$ 24,00 (custo milhas R$ 2.400 + R$ 108 taxas = R$ 2.508)
  // Cia referência = R$ 3.508 -> Proposta Sing (50% spread) = R$ 3.008
  const baseQuote = {
    id: "COT-MIL100",
    originatedByAdminEmail: "don@singviagens.com.br",
    originatedByAdminName: "Don Nunes",
    createdByAdminEmail: "don@singviagens.com.br",
    status: "ENVIADA_CLIENTE" as const,
    customerUserId: null,
    customerName: "Carlos Evento",
    customerEmail: "carlos@evento.com",
    customerPhone: "(48) 99123-4567",
    customerCpf: "",
    contactChannel: "WHATSAPP",
    clientRequestNotes: "",
    origin: "GRU",
    destination: "REC",
    originCity: "São Paulo",
    destinationCity: "Recife",
    tripType: "ROUND_TRIP" as const,
    departureDate: "2027-05-10",
    returnDate: "2027-05-15",
    cabinClass: "ECONOMY" as const,
    adults: 1,
    childrenAges: [],
    passengersSummary: "1 Adulto",
    passengersDetails: [],
    airline: "LATAM Airlines",
    flightCode: "LA3410",
    outboundDepartureTime: "09:00",
    outboundArrivalTime: "12:05",
    returnAirline: "LATAM Airlines",
    returnFlightCode: "LA3415",
    returnDepartureTime: "16:00",
    returnArrivalTime: "19:10",
    totalMilesRequired: 100000,
    milesCostTotal: 2508,
    singTotalPrice: 3008,
    airlineDirectReferencePrice: 3508,
    savingsAmount: 500,
    internalNotes: "",
    createdAt: "2026-12-23T10:00:00.000Z",
    updatedAt: "2026-12-23T10:00:00.000Z",
  };

  // 1) Se o milheiro atual ainda for R$ 24,00 (ou menor, ex.: R$ 23,50), NÃO sinaliza como desatualizada
  const pricingSame = {
    ...DEFAULT_DB.pricingConfig,
    mileCostPerThousand: {
      ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
      LATAM: 24.0,
    },
  };
  const evalOk = evaluateAssistedQuoteMileRateDrift(baseQuote, pricingSame);
  assert.ok(evalOk);
  assert.equal(evalOk!.isOutdated, false);
  assert.equal(evalOk!.severity, "OK");

  // 2) Se o milheiro LATAM subir de R$ 24,00 para R$ 28,00 -> custo sobe p/ R$ 2.908 (+R$ 400) e proposta recalculada sobe p/ R$ 3.208 (+R$ 200)
  const pricingHigher = {
    ...DEFAULT_DB.pricingConfig,
    mileCostPerThousand: {
      ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
      LATAM: 28.0,
    },
  };
  const evalDrift = evaluateAssistedQuoteMileRateDrift(baseQuote, pricingHigher);
  assert.ok(evalDrift);
  assert.equal(evalDrift!.isOutdated, true);
  assert.equal(evalDrift!.severity, "OUTDATED_PROPOSAL");
  assert.equal(evalDrift!.recalculatedMilesCostBrl, 2908);
  assert.equal(evalDrift!.recalculatedSingGrossBrl, 3208);
  assert.equal(evalDrift!.proposalShortfallBrl, 200);
  assert.equal(evalDrift!.returnToStatusOnUpdate, "COTADA");

  // 3) Se o milheiro disparar p/ R$ 31,00 -> custo milhas+taxas (R$ 3.208) já supera a própria proposta enviada (R$ 3.008) -> CRITICAL_BELOW_COST!
  const pricingCritical = {
    ...DEFAULT_DB.pricingConfig,
    mileCostPerThousand: {
      ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
      LATAM: 31.0,
    },
  };
  const evalCrit = evaluateAssistedQuoteMileRateDrift(baseQuote, pricingCritical);
  assert.ok(evalCrit);
  assert.equal(evalCrit!.isOutdated, true);
  assert.equal(evalCrit!.severity, "CRITICAL_BELOW_COST");

  // 4) Demandas do Kanban CRM: sinaliza aberta (EM_ANDAMENTO / PENDENTE), mas ignora PAGAMENTO_REALIZADO ou fornecedor já pago
  const openDemand = {
    id: "DEM-OPEN-1",
    pnr: "AGUARDANDO",
    userId: "u1",
    userEmail: "carlos@evento.com",
    customerName: "Carlos Evento",
    customerPhone: "(48) 99123-4567",
    flightCode: "LA3410",
    airline: "LATAM Airlines",
    origin: "GRU",
    destination: "REC",
    departureDate: "2027-05-10",
    returnDate: "2027-05-15",
    passengersSummary: "1 Adulto",
    passengersCount: 1,
    totalMilesRequired: 100000,
    milesCostTotal: 2508,
    milesPurchaseAmountBrl: 2508,
    singTotalPrice: 3008,
    finalAmountBrl: 3008,
    airlineDirectReferencePrice: 3508,
    savingsAmount: 500,
    paymentMethod: "PIX" as const,
    status: "EM_EMISSAO" as const,
    demandStatus: "SOLICITACAO_EM_ANDAMENTO" as const,
    createdAt: "2026-12-23T10:00:00.000Z",
  };
  const paidDemand = {
    ...openDemand,
    id: "DEM-PAID-2",
    demandStatus: "PAGAMENTO_REALIZADO" as const,
    status: "CONFIRMADO" as const,
  };

  const summary = evaluateAllOpenRecordsForMileRateDrift({
    orders: [openDemand, paidDemand],
    quotes: [baseQuote],
    pricingConfig: pricingHigher,
  });
  assert.equal(summary.outdatedDemandsCount, 1);
  assert.equal(summary.outdatedQuotesCount, 1);
  assert.equal(summary.totalOutdatedCount, 2);
  assert.equal(
    evaluateCrmDemandMileRateDrift(paidDemand, pricingHigher),
    null
  );

  // 5) Mensagem WhatsApp de reenvio não vaza milheiro nem custo interno
  const resendWa = buildUpdatedProposalResendWhatsApp({
    id: "COT-MIL100",
    customerName: "Carlos Evento",
    customerPhone: "(48) 99123-4567",
    origin: "GRU",
    destination: "REC",
    originCity: "São Paulo",
    destinationCity: "Recife",
    departureDate: "2027-05-10",
    returnDate: "2027-05-15",
    airline: "LATAM Airlines",
    flightCode: "LA3410",
    passengersSummary: "1 Adulto",
    previousPayableBrl: 3008,
    updatedGrossBrl: 3208,
    updatedPayableBrl: 3208,
    airlineDirectReferenceBrl: 3508,
  });
  assert.match(resendWa.formattedMessage, /ATUALIZAÇÃO DE TARIFA/);
  assert.match(resendWa.formattedMessage, /3\.208,00/);
  assert.match(resendWa.formattedMessage, /Franquia de Bagagem:/);
  assert.doesNotMatch(resendWa.formattedMessage, /28,00/);
  assert.doesNotMatch(resendWa.formattedMessage, /2\.908/);
});

test("Cotação de Hotéis Ao Vivo (Google Hotels) & Pacote Voo + Hotel: normaliza tarifas reais e monta proposta consolidada", () => {
  const qMad = buildHotelSearchQueryForDestination("MAD");
  assert.match(qMad.queryUsed, /Hotéis em Madri/i);

  const qArena = buildHotelSearchQueryForDestination("GRU", "perto do Allianz Parque");
  assert.match(qArena.queryUsed, /Hotéis perto do Allianz Parque, São Paulo/i);

  assert.equal(computeHotelNightsCount("2027-04-11", "2027-04-18"), 7);

  const mockSerpHotelsPayload = {
    properties: [
      {
        property_token: "tok_riu_madrid",
        name: "Hotel Riu Plaza España",
        type: "hotel",
        extracted_hotel_class: 4,
        overall_rating: 4.7,
        reviews: 9420,
        neighborhood: "Centro / Gran Vía",
        free_cancellation: true,
        amenities: ["Free Wi-Fi", "Café da manhã gratuito", "Piscina"],
        rate_per_night: {
          lowest: "R$ 950",
          extracted_lowest: 950,
          extracted_before_taxes_fees: 860,
        },
        total_rate: {
          lowest: "R$ 6.650",
          extracted_lowest: 6650,
          extracted_before_taxes_fees: 6020,
        },
        prices: [{ source: "Booking.com" }],
        images: [{ thumbnail: "https://example.com/riu.jpg" }],
      },
      {
        property_token: "tok_no_price",
        name: "Hotel Sem Tarifa",
        overall_rating: 4.1,
      },
    ],
  };

  const normalized = normalizeSerpGoogleHotelsPayload(mockSerpHotelsPayload, {
    nightsCount: 7,
    roomsCount: 2,
  });
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].name, "Hotel Riu Plaza España");
  assert.equal(normalized[0].stars, 4);
  assert.equal(normalized[0].breakfastIncluded, true);
  assert.equal(normalized[0].freeCancellation, true);
  assert.equal(normalized[0].nightlyRatePerRoomBrl, 950);
  assert.equal(normalized[0].totalStaySingleRoomBrl, 6650);
  assert.equal(normalized[0].totalStayAllRoomsBrl, 13300);
  assert.equal(normalized[0].sourceProvider, "Booking.com");

  const hotelInc = normalizeAssistedQuoteHotelInclusion({
    included: true,
    onlyHotel: false,
    hotelName: "Hotel Riu Plaza España",
    stars: 4,
    rating: 4.7,
    locationLabel: "Gran Vía, Madri",
    checkInDate: "2027-04-11",
    checkOutDate: "2027-04-18",
    nightsCount: 7,
    roomsCount: 1,
    roomType: "Standard Duplo",
    breakfastIncluded: true,
    freeCancellation: true,
    marketReferenceTotalBrl: 6650,
    netCostBrl: 5400,
    singHotelSaleBrl: 6025,
    flightSingPriceBrl: 4518,
    flightReferencePriceBrl: 5220,
  });
  assert.ok(hotelInc);

  const waPkg = buildAssistedQuoteClientWhatsApp({
    id: "COT-PKG777",
    customerName: "Delcimar Araujo Nunes",
    customerPhone: "(31) 99988-7766",
    origin: "CNF",
    destination: "MAD",
    originCity: "Belo Horizonte",
    destinationCity: "Madri",
    tripType: "ROUND_TRIP",
    departureDate: "2027-04-11",
    returnDate: "2027-04-18",
    airline: "TAP Air Portugal",
    flightCode: "TP104",
    returnAirline: "TAP Air Portugal",
    returnFlightCode: "TP1023",
    passengersSummary: "1 Adulto",
    singTotalPrice: 10543,
    airlineDirectReferencePrice: 11870,
    hotelInclusion: hotelInc,
  });

  assert.match(waPkg.formattedMessage, /PACOTE VOO \+ HOSPEDAGEM/);
  assert.match(waPkg.formattedMessage, /Hotel Riu Plaza España/);
  assert.match(waPkg.formattedMessage, /Café da manhã incluso/);
  assert.match(waPkg.formattedMessage, /10\.543,00/);
  assert.doesNotMatch(waPkg.formattedMessage, /5\.400/);

  // Cotação Somente Hotel (sem trecho aéreo)
  const waHotelOnly = buildAssistedQuoteClientWhatsApp({
    id: "COT-HTL999",
    customerName: "Mariana Costa",
    customerPhone: "(11) 98877-6655",
    origin: "GRU",
    destination: "GRU",
    destinationCity: "São Paulo",
    tripType: "ROUND_TRIP",
    departureDate: "2027-09-10",
    returnDate: "2027-09-13",
    passengersSummary: "2 Adultos",
    singTotalPrice: 1890,
    airlineDirectReferencePrice: 2280,
    hotelInclusion: {
      ...hotelInc!,
      onlyHotel: true,
      hotelName: "Radisson Paulista",
      nightsCount: 3,
      singHotelSaleBrl: 1890,
      marketReferenceTotalBrl: 2280,
    },
  });
  assert.match(waHotelOnly.formattedMessage, /COTAÇÃO DE HOSPEDAGEM/);
  assert.match(waHotelOnly.formattedMessage, /Radisson Paulista/);
  assert.doesNotMatch(waHotelOnly.formattedMessage, /RESUMO DO ITINERÁRIO AÉREO/);
});

test("WhatsApp Oficial Meta + Coexistência (v5.5): parseia mensagens recebidas, espelhos do celular (smb_message_echoes), status, 9º dígito BR e HMAC", () => {
  // Casamento canônico de números brasileiros com e sem nono dígito
  assert.equal(
    normalizeBrPhoneCanonicalKey("(48) 99180-7905"),
    normalizeBrPhoneCanonicalKey("554891807905")
  );

  // Detecção de intenção de aprovação da cotação pelo cliente
  assert.equal(
    detectQuoteApprovalIntent("Olá! QUERO EMITIR essa passagem, segue CPF"),
    true
  );
  assert.equal(detectQuoteApprovalIntent("Pode reservar o hotel!"), true);
  assert.equal(
    detectQuoteApprovalIntent("Vou verificar com minha esposa e te aviso"),
    false
  );

  // Validação HMAC X-Hub-Signature-256 em tempo constante
  const rawBody = JSON.stringify({ object: "whatsapp_business_account" });
  const secret = "meta_secret_sing_2026";
  const validSig =
    "sha256=" +
    crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  assert.equal(verifyMetaWebhookSignature(rawBody, validSig, secret), true);
  assert.equal(
    verifyMetaWebhookSignature(
      rawBody,
      "sha256=0000000000000000000000000000000000000000000000000000000000000000",
      secret
    ),
    false
  );

  // Webhook combinado: mensagem recebida + espelho de mensagem enviada pelo celular (Coexistência) + leitura (read)
  const webhookPayload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA-1",
        changes: [
          {
            field: "messages",
            value: {
              contacts: [
                {
                  wa_id: "5531999887766",
                  profile: { name: "Delcimar Nunes" },
                },
              ],
              messages: [
                {
                  from: "5531999887766",
                  id: "wamid.INBOUND123",
                  timestamp: "1766650000",
                  type: "text",
                  text: { body: "QUERO EMITIR! Seguem os dados." },
                },
              ],
              statuses: [
                {
                  id: "wamid.OUTBOUND999",
                  status: "read",
                  timestamp: "1766650060",
                  recipient_id: "5531999887766",
                },
              ],
            },
          },
          {
            field: "smb_message_echoes",
            value: {
              message_echoes: [
                {
                  from: "5548991807905",
                  to: "5531999887766",
                  id: "wamid.ECHO_PHONE_777",
                  timestamp: "1766650120",
                  type: "text",
                  text: {
                    body: "Perfeito, Delcimar! Já iniciei sua emissão por aqui.",
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const parsed = parseMetaWebhookPayload(webhookPayload);
  assert.equal(parsed.inboundMessages.length, 1);
  assert.equal(parsed.inboundMessages[0].metaMessageId, "wamid.INBOUND123");
  assert.equal(parsed.inboundMessages[0].contactName, "Delcimar Nunes");
  assert.match(parsed.inboundMessages[0].bodyText, /QUERO EMITIR/);

  assert.equal(parsed.coexistenceEchoes.length, 1);
  assert.equal(
    parsed.coexistenceEchoes[0].metaMessageId,
    "wamid.ECHO_PHONE_777"
  );
  assert.equal(parsed.coexistenceEchoes[0].toPhoneDigits, "5531999887766");
  assert.match(parsed.coexistenceEchoes[0].bodyText, /iniciei sua emissão/);

  assert.equal(parsed.statusUpdates.length, 1);
  assert.equal(parsed.statusUpdates[0].status, "READ");
});

import { buildCustomerOrderHotelSummary } from "@/lib/assistedQuotes";

test("Checkout Público com Hotel (Voo + Hotel, Só Hotel e Link Direto COT): consolida preços sem dupla soma e gera nota CRM", () => {
  // 1. Pacote Voo + Hotel montado pelo cliente no buscador público
  const flightPlusHotel = buildCustomerOrderHotelSummary({
    hotelInclusion: normalizeAssistedQuoteHotelInclusion({
      included: true,
      onlyHotel: false,
      hotelName: "Windsor Barra Hotel",
      stars: 5,
      locationLabel: "Barra da Tijuca, Rio de Janeiro",
      checkInDate: "2027-09-18",
      checkOutDate: "2027-09-21",
      nightsCount: 3,
      roomsCount: 1,
      roomType: "Superior Casal",
      breakfastIncluded: true,
      freeCancellation: true,
      marketReferenceTotalBrl: 2450,
      netCostBrl: 2450,
      singHotelSaleBrl: 2450,
      sourceProvider: "Google Hotels",
      notes: "Perto da Cidade do Rock",
    }),
    fromLinkedAssistedQuote: false,
    flightSingPrice: 1620,
    flightReferencePrice: 2100,
    flightSavings: 480,
    flightProfit: 340,
    baseAirlineLabel: "LATAM Airlines",
    baseFlightCode: "LA3418",
  });

  assert.equal(flightPlusHotel.hasHotel, true);
  assert.equal(flightPlusHotel.isOnlyHotel, false);
  assert.equal(flightPlusHotel.singTotalPrice, 4070); // 1620 + 2450
  assert.equal(flightPlusHotel.referenceTotalPrice, 4550); // 2100 + 2450
  assert.equal(flightPlusHotel.savingsAmount, 480);
  assert.equal(flightPlusHotel.airlineLabel, "LATAM Airlines + 🏨 Windsor Barra Hotel");
  assert.match(flightPlusHotel.hotelCrmNote, /Windsor Barra Hotel \(5★\)/);
  assert.match(flightPlusHotel.hotelCrmNote, /Perto da Cidade do Rock/);

  // 2. Cotação Só Hotel montada pelo cliente (com tarifa online)
  const onlyHotelLive = buildCustomerOrderHotelSummary({
    hotelInclusion: normalizeAssistedQuoteHotelInclusion({
      included: true,
      onlyHotel: true,
      hotelName: "Ibis Styles Anhembi",
      stars: 3,
      checkInDate: "2027-11-20",
      checkOutDate: "2027-11-22",
      nightsCount: 2,
      roomsCount: 2,
      roomType: "Duplo Solteiro",
      breakfastIncluded: true,
      freeCancellation: false,
      marketReferenceTotalBrl: 1380,
      netCostBrl: 1380,
      singHotelSaleBrl: 1380,
      sourceProvider: "Google Hotels",
    }),
    fromLinkedAssistedQuote: false,
    flightSingPrice: 0,
    flightReferencePrice: 0,
    flightSavings: 0,
    flightProfit: 0,
    baseAirlineLabel: "",
    baseFlightCode: "HOSPEDAGEM",
  });

  assert.equal(onlyHotelLive.isOnlyHotel, true);
  assert.equal(onlyHotelLive.singTotalPrice, 1380);
  assert.equal(onlyHotelLive.flightCodeLabel, "HOSPEDAGEM");
  assert.equal(onlyHotelLive.airlineLabel, "Hotel: Ibis Styles Anhembi");

  // 3. Link Direto de Cotação Assistida (?quote=COT-...) já consolidada: não soma hotel duas vezes
  const fromAssistedQuote = buildCustomerOrderHotelSummary({
    hotelInclusion: normalizeAssistedQuoteHotelInclusion({
      included: true,
      onlyHotel: false,
      hotelName: "Windsor Barra Hotel",
      checkInDate: "2027-09-18",
      checkOutDate: "2027-09-21",
      nightsCount: 3,
      roomsCount: 1,
      roomType: "Superior Casal",
      singHotelSaleBrl: 2200,
      marketReferenceTotalBrl: 2450,
    }),
    fromLinkedAssistedQuote: true,
    flightSingPrice: 3820, // já consolidado na COT
    flightReferencePrice: 4550,
    flightSavings: 730,
    flightProfit: 590,
    baseAirlineLabel: "LATAM Airlines",
    baseFlightCode: "LA3418",
  });

  assert.equal(fromAssistedQuote.singTotalPrice, 3820);
  assert.equal(fromAssistedQuote.referenceTotalPrice, 4550);
  assert.equal(fromAssistedQuote.savingsAmount, 730);
});

import {
  buildDirectGoogleAuthorizeUrl,
  createGoogleOAuthPkceHandshake,
  resolveGoogleOAuthOrigin,
  sanitizeInternalRedirectPath,
  verifyGoogleOAuthHandshake,
} from "@/lib/googleOAuthDirect";

test("Google OAuth 2.0 Direto (singviagens.com.br): PKCE S256, state assinado anti-CSRF, bloqueio de open-redirect e origem canônica", () => {
  assert.equal(sanitizeInternalRedirectPath("/checkout?quote=COT-1"), "/checkout?quote=COT-1");
  assert.equal(sanitizeInternalRedirectPath("https://evil.com"), "/conta");
  assert.equal(sanitizeInternalRedirectPath("//evil.com/phish"), "/conta");

  const handshake = createGoogleOAuthPkceHandshake("/pesquisa?scope=FLIGHT_AND_HOTEL");
  assert.ok(handshake.state.includes("."));
  assert.ok(handshake.codeChallenge.length >= 40);

  const okCheck = verifyGoogleOAuthHandshake(handshake.state, handshake.cookieValue);
  assert.equal(okCheck.valid, true);
  assert.equal(okCheck.codeVerifier, handshake.codeVerifier);
  assert.equal(okCheck.redirectPath, "/pesquisa?scope=FLIGHT_AND_HOTEL");

  // Rejeita cookie/nonce trocado (anti-CSRF) ou assinatura adulterada
  const badNonce = verifyGoogleOAuthHandshake(
    handshake.state,
    `00000000000000000000000000000000:${handshake.codeVerifier}`
  );
  assert.equal(badNonce.valid, false);
  const tampered = verifyGoogleOAuthHandshake(
    `${handshake.state}x`,
    handshake.cookieValue
  );
  assert.equal(tampered.valid, false);

  // Origem canônica normaliza singviagens.com.br -> https://www.singviagens.com.br
  const prodReq = new Request("https://singviagens.com.br/api/auth/google", {
    headers: { host: "singviagens.com.br" },
  });
  assert.equal(resolveGoogleOAuthOrigin(prodReq), "https://www.singviagens.com.br");

  const authUrl = buildDirectGoogleAuthorizeUrl({
    clientId: "123456-abc.apps.googleusercontent.com",
    callbackUrl: "https://www.singviagens.com.br/api/auth/google/callback",
    state: handshake.state,
    codeChallenge: handshake.codeChallenge,
  });
  assert.ok(authUrl.startsWith("https://accounts.google.com/o/oauth2/v2/auth?"));
  assert.ok(
    authUrl.includes(
      encodeURIComponent("https://www.singviagens.com.br/api/auth/google/callback")
    )
  );
  assert.ok(authUrl.includes("prompt=select_account"));
  assert.ok(authUrl.includes("code_challenge_method=S256"));
});

import { rankHotelsBySmartValue } from "@/lib/googleHotelsSerpService";
import {
  cleanAirportCityNameForHotel,
  resolveHotelTownHintFromAirportSelection,
} from "@/data/airports";

test("Google Hotels Universal (5.500+ aeroportos + destino real digitado + custo-benefício sem outliers)", () => {
  // 1. Quando o usuário busca direto por CUZ / Cusco, consulta Cusco, Peru (sem "(Machu Picchu)")
  const qCuz = buildHotelSearchQueryForDestination("CUZ");
  assert.equal(qCuz.queryUsed, "Hotéis em Cusco, Peru");
  assert.equal(qCuz.resolvedCityLabel, "Cusco, Peru");

  // 2. Mas se o usuário digitou "Machu Picchu" no campo de destino, preserva "Machu Picchu" como destino sugerido do hotel!
  const cuzAp = AIRPORTS.find((a) => a.iata === "CUZ")!;
  const machuHint = resolveHotelTownHintFromAirportSelection(cuzAp, "Machu Picchu");
  assert.equal(machuHint, "Machu Picchu");
  const qMachu = buildHotelSearchQueryForDestination("CUZ", machuHint);
  assert.equal(qMachu.queryUsed, "Hotéis em Machu Picchu, Peru");

  // 3. Base global de 5.500+ aeroportos (ex.: LDB Londrina, RAO Ribeirão Preto + Barretos)
  const qLdb = buildHotelSearchQueryForDestination("LDB");
  assert.match(qLdb.queryUsed, /Hotéis em Londrina/i);

  const barretosResults = searchAirports("Barretos");
  assert.ok(barretosResults.length > 0);
  const barretosHint = resolveHotelTownHintFromAirportSelection(
    barretosResults[0],
    "Barretos"
  );
  assert.equal(barretosHint, "Barretos");
  const qBarretos = buildHotelSearchQueryForDestination("RAO", barretosHint);
  assert.match(qBarretos.queryUsed, /Hotéis em Barretos/i);

  // 4. Arenas/eventos dentro da cidade (ex.: Allianz Parque em SP -> "Hotéis Allianz Parque, São Paulo...")
  const allianzResults = searchAirports("Allianz Parque");
  const allianzHint = resolveHotelTownHintFromAirportSelection(
    allianzResults[0],
    "Allianz Parque"
  );
  assert.equal(allianzHint, "Allianz Parque");
  const qAllianz = buildHotelSearchQueryForDestination("GRU", allianzHint);
  assert.match(qAllianz.queryUsed, /Hotéis Allianz Parque, São Paulo/i);

  // 5. EWR / LGA ("Nova York (Newark)") e CJC ("Calama (Atacama)")
  const qEwr = buildHotelSearchQueryForDestination("EWR");
  assert.equal(qEwr.queryUsed, "Hotéis em Nova York, Estados Unidos");
  const qCjc = buildHotelSearchQueryForDestination("CJC");
  assert.equal(qCjc.queryUsed, "Hotéis em San Pedro de Atacama, Chile");

  // 6. Gramado -> POA busca "Hotéis em Gramado, RS, Brasil"
  const poaResults = searchAirports("Gramado");
  assert.ok(poaResults.length > 0);
  const gramadoHint = resolveHotelTownHintFromAirportSelection(
    poaResults[0],
    "Gramado"
  );
  assert.equal(gramadoHint, "Gramado");
  const qGramado = buildHotelSearchQueryForDestination("POA", gramadoHint);
  assert.equal(qGramado.queryUsed, "Hotéis em Gramado, RS, Brasil");

  // 7. Cidade livre sem aeroporto editada pelo cliente (ex.: "Monte Verde, MG")
  const qLivre = buildHotelSearchQueryForDestination("Monte Verde, MG");
  assert.equal(qLivre.queryUsed, "Hotéis em Monte Verde, MG");

  assert.equal(cleanAirportCityNameForHotel("Cusco (Machu Picchu)"), "Cusco");

  // 5. rankHotelsBySmartValue: rebaixa lodges de ultra-luxo (R$ 14.375/noite = R$ 100.625) para o fim da lista
  const sampleOffers = normalizeSerpGoogleHotelsPayload(
    {
      properties: [
        {
          name: "Hotel Vista Cusco",
          extracted_hotel_class: 3,
          overall_rating: 4.1,
          reviews: 451,
          rate_per_night: { extracted_lowest: 241 },
          total_rate: { extracted_lowest: 1690 },
        },
        {
          name: "Belmond Sanctuary Lodge",
          extracted_hotel_class: 5,
          overall_rating: 4.6,
          reviews: 1056,
          rate_per_night: { extracted_lowest: 14375 },
          total_rate: { extracted_lowest: 100627 },
        },
        {
          name: "Sumaq Luxury Hotel",
          extracted_hotel_class: 5,
          overall_rating: 4.6,
          reviews: 977,
          rate_per_night: { extracted_lowest: 7217 },
          total_rate: { extracted_lowest: 50518 },
        },
        {
          name: "Novotel Cusco Centro Histórico",
          extracted_hotel_class: 4,
          overall_rating: 4.6,
          reviews: 2150,
          free_cancellation: true,
          amenities: ["Café da manhã gratuito"],
          rate_per_night: { extracted_lowest: 520 },
          total_rate: { extracted_lowest: 3640 },
        },
        {
          name: "Costa del Sol Wyndham Cusco",
          extracted_hotel_class: 4,
          overall_rating: 4.5,
          reviews: 1640,
          rate_per_night: { extracted_lowest: 460 },
          total_rate: { extracted_lowest: 3220 },
        },
      ],
    },
    { nightsCount: 7, roomsCount: 1 }
  );

  const ranked = rankHotelsBySmartValue(sampleOffers);
  assert.equal(ranked.length, 5);
  // Os 3 primeiros cards DEVEM ser os hotéis realistas (R$ 241 a R$ 520/noite), nunca os de R$ 50k/100k!
  assert.ok(ranked[0].nightlyRatePerRoomBrl <= 600);
  assert.ok(ranked[1].nightlyRatePerRoomBrl <= 600);
  assert.ok(ranked[2].nightlyRatePerRoomBrl <= 600);
  // Os 2 outliers de ultra-luxo ficam nas últimas posições
  assert.equal(ranked[3].name, "Sumaq Luxury Hotel");
  assert.equal(ranked[4].name, "Belmond Sanctuary Lodge");
});

import {
  computeFilteredAnalyticsView,
  type AnalyticsActivityRecord,
} from "@/lib/leadAnalyticsFilter";

test("Gráficos Interativos de Leads & Cotações: clicar em um dia ou tipo filtra Cidades, UTMs, Rotas e Visitantes abaixo", () => {
  const sampleRecords: AnalyticsActivityRecord[] = [
    {
      id: "ev-1",
      date: "2026-12-27",
      dateLabel: "27/12",
      timeLabel: "14:20",
      category: "SEARCH",
      cityLabel: "Belo Horizonte (MG)",
      sourceLabel: "Direto / Orgânico",
      routeKey: "CNF-MAD",
      actorLabel: "Delcimar",
      visitorId: "vis-bh-1",
    },
    {
      id: "ev-2",
      date: "2026-12-28",
      dateLabel: "28/12",
      timeLabel: "19:35",
      category: "SEARCH",
      cityLabel: "Florianópolis (SC)",
      sourceLabel: "google_ads",
      routeKey: "FLN-CUZ",
      actorLabel: "Donaldson",
      visitorId: "vis-fln-1",
    },
    {
      id: "ev-3",
      date: "2026-12-28",
      dateLabel: "28/12",
      timeLabel: "19:38",
      category: "CHECKOUT",
      cityLabel: "Florianópolis (SC)",
      sourceLabel: "google_ads",
      routeKey: "FLN-CUZ",
      actorLabel: "Donaldson",
      visitorId: "vis-fln-1",
    },
    {
      id: "aq-1",
      date: "2026-12-28",
      dateLabel: "28/12",
      timeLabel: "20:10",
      category: "ASSISTED_QUOTE",
      cityLabel: "",
      sourceLabel: "Atendente (WHATSAPP)",
      routeKey: "GRU-LIS",
      actorLabel: "Cliente VIP • COT-123",
      quoteId: "COT-123",
    },
  ];

  const fallbackOverall = {
    topCities: [
      { label: "Belo Horizonte (MG)", count: 6 },
      { label: "Florianópolis (SC)", count: 2 },
    ],
    topSources: [{ label: "Direto / Orgânico", count: 7 }],
    topRoutes: [{ label: "FLN-CUZ", count: 3 }],
  };

  // Sem filtro: retorna exatamente os totais gerais de 14 dias
  const allView = computeFilteredAnalyticsView(sampleRecords, {}, fallbackOverall);
  assert.equal(allView.hasActiveFilter, false);
  assert.equal(allView.topCities[0].label, "Belo Horizonte (MG)");

  // Clicando no dia 28/12: filtra cidades (só Florianópolis, deduplicada por visitante = 1), UTMs e rotas do dia 28/12!
  const day28 = computeFilteredAnalyticsView(
    sampleRecords,
    { date: "2026-12-28" },
    fallbackOverall
  );
  assert.equal(day28.hasActiveFilter, true);
  assert.equal(day28.topCities.length, 1);
  assert.equal(day28.topCities[0].label, "Florianópolis (SC)");
  assert.equal(day28.topCities[0].count, 1); // mesmo visitante fez busca + checkout
  assert.equal(day28.topRoutes[0].label, "FLN-CUZ");
  assert.equal(day28.topRoutes[0].count, 2);
  assert.equal(day28.topRoutes[1].label, "GRU-LIS");
  assert.deepEqual(day28.matchingVisitorIds, ["vis-fln-1"]);

  // Cruzando dia 28/12 + Cotações Atendente: mostra somente GRU-LIS / COT-123
  const day28Quotes = computeFilteredAnalyticsView(
    sampleRecords,
    { date: "2026-12-28", category: "ASSISTED_QUOTE" },
    fallbackOverall
  );
  assert.equal(day28Quotes.topRoutes.length, 1);
  assert.equal(day28Quotes.topRoutes[0].label, "GRU-LIS");
  assert.equal(day28Quotes.matchingRecords.length, 1);
  assert.equal(day28Quotes.matchingRecords[0].quoteId, "COT-123");
});

import {
  filterAndSortMilesOnlyOffers,
  getMilesProgramLabel,
  mapMilesProgramsToApiViagensFallback,
  MILES_PROGRAMS_CATALOG,
  normalizeSelectedMilesPrograms,
} from "@/lib/milesProgramsCatalog";
import { searchFlightsUnifiedGateway } from "@/lib/flightGateway";

test("Modo Somente em Milhas (Milhas Próprias do Cliente): valida catálogo de cias, descarta tarifados e ordena pelo menor consumo de milhas + taxas", () => {
  assert.ok(MILES_PROGRAMS_CATALOG.length >= 20);

  // Normaliza, remove duplicatas e ignora códigos inválidos
  const normalized = normalizeSelectedMilesPrograms([
    "latam",
    " TAP ",
    "SMILES",
    "latam",
    "TARIFADO_INVALIDO",
    "",
    null,
  ]);
  assert.deepEqual(normalized, ["LATAM", "TAP", "SMILES"]);

  // Fallback APIVIAGENS nunca inclui "tarifado"
  assert.deepEqual(mapMilesProgramsToApiViagensFallback(["SMILES"]), [
    "smiles",
  ]);
  assert.deepEqual(mapMilesProgramsToApiViagensFallback(["TAP"]), [
    "latam",
    "smiles",
    "azul",
  ]);

  assert.equal(getMilesProgramLabel("LATAM"), "LATAM Pass");
  assert.equal(getMilesProgramLabel("AADVANTAGE"), "AAdvantage");

  // Filtra ofertas em dinheiro/tarifado e ordena por menor milhagem (desempate: menor taxa)
  const sampleOffers = [
    {
      id: "cash-1",
      loyaltyProgram: "tarifado",
      pricingBreakdown: {
        totalMilesRequired: 0,
        boardingTaxesTotal: 95,
        singFinalSalePriceTotal: 650,
      },
    },
    {
      id: "miles-expensive-brl-but-low-miles",
      loyaltyProgram: "TAP",
      pricingBreakdown: {
        totalMilesRequired: 35000,
        boardingTaxesTotal: 420,
        singFinalSalePriceTotal: 2900,
      },
    },
    {
      id: "miles-higher",
      loyaltyProgram: "LATAM",
      pricingBreakdown: {
        totalMilesRequired: 48000,
        boardingTaxesTotal: 310,
        singFinalSalePriceTotal: 1950,
      },
    },
    {
      id: "miles-tie-lower-tax",
      loyaltyProgram: "IBERIA",
      pricingBreakdown: {
        totalMilesRequired: 35000,
        boardingTaxesTotal: 280,
        singFinalSalePriceTotal: 2400,
      },
    },
  ];

  const sortedMilesOnly = filterAndSortMilesOnlyOffers(sampleOffers);
  assert.equal(sortedMilesOnly.length, 3);
  assert.deepEqual(
    sortedMilesOnly.map((o) => o.id),
    [
      "miles-tie-lower-tax",
      "miles-expensive-brl-but-low-miles",
      "miles-higher",
    ]
  );
});

test("searchFlightsUnifiedGateway em milesOnlyMode: consulta exclusivamente programas selecionados e retorna apenas emissões em milhas ordenadas por milhagem", async () => {
  const res = await searchFlightsUnifiedGateway({
    searchParams: {
      origin: "GRU",
      destination: "REC",
      departureDate: "2027-05-12",
      returnDate: "2027-05-18",
      tripType: "ROUND_TRIP",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricingConfig: DEFAULT_DB.pricingConfig,
    allowLiveCreditSpend: false,
    milesOnlyMode: true,
    selectedMilesPrograms: ["LATAM", "SMILES"],
  });

  assert.equal(res.gatewaySummary.milesOnlyMode, true);
  assert.deepEqual(res.gatewaySummary.queriedMilesPrograms, [
    "LATAM",
    "SMILES",
  ]);
  assert.equal(res.gatewaySummary.apiViagensOffersCount, 0);
  assert.equal(res.gatewaySummary.googleFlightsOffersCount, 0);
  assert.ok(res.offers.length > 0);

  for (let i = 0; i < res.offers.length; i++) {
    const offer = res.offers[i];
    assert.ok(offer.pricingBreakdown.totalMilesRequired > 0);
    assert.notEqual(String(offer.loyaltyProgram || "").toLowerCase(), "tarifado");
    if (i > 0) {
      assert.ok(
        offer.pricingBreakdown.totalMilesRequired >=
          res.offers[i - 1].pricingBreakdown.totalMilesRequired
      );
    }
  }
});

test("Famílias Tarifárias (Light/Standard/Full) & Inteligência Melhor Custo (Milhas + Dinheiro vs. Só Milhas vs. Só Dinheiro)", () => {
  const pricing = {
    ...DEFAULT_DB.pricingConfig,
    mileCostPerThousand: {
      ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
      LATAM: 25,
      AZUL_PELO_MUNDO: 15,
    },
    profitShareOnSavingsPercent: 50,
  };

  const splitRes = normalizeEconomilhaResponseToSplitOffers(
    {
      results: [
        {
          airline: "LATAM",
          flights: [
            {
              flightCode: "LA3555",
              direction: "OUTBOUND",
              departureDate: "2027-04-05T14:55:00",
              arrivalDate: "2027-04-06T09:40:00",
              stops: 1,
              fares: [
                { fareType: "LATAM_LIGHT", miles: 92445, money: 0, taxes: 103.76, fees: 0 },
                { fareType: "LATAM_STANDARD", miles: 102300, money: 0, taxes: 103.76, fees: 0 },
                { fareType: "LATAM_FULL", miles: 117084, money: 0, taxes: 103.76, fees: 0 },
                { fareType: "LATAM_PREMIUM_BUSINESS", miles: 326613, money: 0, taxes: 103.76, fees: 0 },
              ],
            },
          ],
        },
        {
          airline: "AZUL_INTERLINE",
          flights: [
            {
              flightCode: "UX7708",
              direction: "RETURN",
              departureDate: "2027-04-12T20:30:00",
              arrivalDate: "2027-04-13T07:00:00",
              stops: 2,
              fares: [
                // 100% Milhas: 182.000 * R$ 15/mil (R$ 2.730) + R$ 536 = R$ 3.266
                { fareType: "AZUL_INTERLINE_PUBLIC", miles: 182000, money: 0, taxes: 0, fees: 536.38 },
                // Milhas + Dinheiro: 18.500 * R$ 15/mil (R$ 278) + R$ 2.215 + R$ 536 = R$ 3.029 (Economiza R$ 237 vs. só milhas!)
                { fareType: "AZUL_INTERLINE_PUBLIC_POINTS_MONEY", miles: 18500, money: 2215, taxes: 0, fees: 536.38 },
                // Faixa intermediária mais cara do mesmo slider deve ser deduplicada
                { fareType: "AZUL_INTERLINE_PUBLIC_POINTS_MONEY", miles: 109500, money: 1110, taxes: 0, fees: 536.38 },
              ],
            },
          ],
        },
      ],
    },
    {
      origin: "CNF",
      destination: "BCN",
      departureDate: "2027-04-05",
      returnDate: "2027-04-12",
      tripType: "ROUND_TRIP",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricing,
    "ECONOMILHA_LIVE"
  );

  // 1) LATAM LA3555: extrai exatamente as 3 famílias Econômicas (Light, Standard, Full) sem misturar Executiva
  const laOffer = splitRes.outboundOffers[0];
  assert.ok(laOffer);
  assert.ok(Array.isArray(laOffer.fareOptions));
  assert.equal(laOffer.fareOptions!.length, 3);
  assert.deepEqual(
    laOffer.fareOptions!.map((f) => ({
      label: f.displayLabel,
      miles: f.totalMilesRequired,
      bags: f.checkedBagsIncluded,
    })),
    [
      { label: "Light", miles: 92445, bags: 0 },
      { label: "Standard", miles: 102300, bags: 1 },
      { label: "Full (Flex)", miles: 117084, bags: 1 },
    ]
  );

  // 2) Azul Pelo Mundo UX7708: detecta que Milhas + Dinheiro (18.500 mi + R$ 2.215) é MAIS VANTAJOSO que 100% Milhas (182.000 mi)
  const uxOffer = splitRes.returnOffers[0];
  assert.ok(uxOffer);
  assert.equal(uxOffer.fareOptions!.length, 2);
  assert.ok(uxOffer.milesAndMoneyAdvantage);
  assert.equal(uxOffer.milesAndMoneyAdvantage!.isBestOverallCost, true);
  assert.equal(uxOffer.milesAndMoneyAdvantage!.milesRequired, 18500);
  assert.equal(uxOffer.milesAndMoneyAdvantage!.cashCoPayTotalBrl, 2215);
  assert.ok(uxOffer.milesAndMoneyAdvantage!.savingsVsPureMilesBrl > 200);

  // 3) Cruzando com preço real em dinheiro da Cia (R$ 4.200 > R$ 3.029): continua sinalizado como Melhor Custo e calcula economia vs. Dinheiro!
  const repricedCheaperThanCash = repriceOfferWithRealAirlineCash(
    uxOffer,
    4200,
    pricing
  );
  assert.equal(
    repricedCheaperThanCash.milesAndMoneyAdvantage?.isBestOverallCost,
    true
  );
  assert.ok(
    (repricedCheaperThanCash.milesAndMoneyAdvantage?.savingsVsPureCashBrl || 0) >
      1100
  );

  // 4) Se a Cia fizer promoção relâmpago em 100% dinheiro (R$ 2.500 < R$ 3.029), deixa de sinalizar Milhas+Dinheiro como melhor custo!
  const repricedWhenCashWins = repriceOfferWithRealAirlineCash(
    uxOffer,
    2500,
    pricing
  );
  assert.equal(
    repricedWhenCashWins.milesAndMoneyAdvantage?.isBestOverallCost,
    false
  );
  assert.equal(
    repricedWhenCashWins.milesAndMoneyAdvantage?.bestPaymentKind,
    "PURE_CASH"
  );
});

import {
  BRAZILIAN_BILATERAL_PARTNER_PREFIXES,
  getSharedCurrencyEcosystemForProgram,
  resolvePartnerProgramsForOperatingCarrier,
} from "@/lib/airlinePartnerMatrix";
import {
  getLearnedCheapestPathsSync,
  recordRouteEconomicPricingOutcome,
} from "@/lib/routeIntelligence";

test("Ecossistemas de Milhas (Moeda Avios 1:1, Alianças e Bilaterais LATAM/Smiles/Azul) + Inteligência Evolutiva de Melhor Caminho por Rota", async () => {
  const customPricing = {
    ...DEFAULT_DB.pricingConfig,
    mileCostPerThousand: {
      ...DEFAULT_DB.pricingConfig.mileCostPerThousand,
      LATAM: 25.33,
      GOL: 16.1,
      AZUL_PELO_MUNDO: 13.5,
      IBERIA: 53.0,
      OUTRAS: 80.0,
    },
  };

  // 1) Moeda Compartilhada Avios 1:1 (Iberia, British, Qatar, Finnair): todas compartilham o mesmo milheiro Avios (R$ 53,00), nunca R$ 80,00!
  for (const aviosProg of ["IBERIA", "BRITISH", "QATAR", "FINNAIR"]) {
    assert.equal(
      resolveMileCostPerThousandForProgram(aviosProg, customPricing),
      53.0,
      `${aviosProg} compartilha Avios 1:1 e deve usar o milheiro Avios`
    );
    const eco = getSharedCurrencyEcosystemForProgram(aviosProg);
    assert.equal(eco?.id, "AVIOS");
    assert.equal(eco?.transferRatio, "1:1_FREE");
  }

  // 2) Acordos Bilaterais LATAM Pass: Qantas (QF), JAL (JL), Cathay (CX), Lufthansa (LH), SWISS (LX), Delta (DL), Qatar (QR), Iberia (IB) e British (BA)
  for (const pref of ["QF", "JL", "CX", "LH", "LX", "DL", "QR", "IB", "BA"]) {
    assert.ok(BRAZILIAN_BILATERAL_PARTNER_PREFIXES.LATAM.includes(pref));
    const recs = resolvePartnerProgramsForOperatingCarrier({
      prefix: pref,
      airlineName: "",
      isInternational: true,
    });
    assert.ok(
      recs.some((r) => r.program === "LATAM"),
      `Voo operado por ${pref} deve recomendar precificação via LATAM Pass`
    );
  }

  // 3) Aprendizado Evolutivo de Melhor Caminho na Rota (ex.: CNF -> ZRH):
  // Descobre que emitir SWISS (LX) via acordo bilateral LATAM Pass custou R$ 1.880/pax (vs R$ 2.690/pax TAP e R$ 5.200 em dinheiro)
  await resetRouteIntelligence("CNF", "ZRH");
  await recordRouteEconomicPricingOutcome({
    origin: "CNF",
    destination: "ZRH",
    paidSeatsCount: 1,
    lowestRealCashTotalBrl: 5200,
    evaluatedOffers: [
      {
        sourceGateway: "ECONOMILHA",
        loyaltyProgram: "LATAM",
        operatingAirlineCode: "AIRFRANCE",
        operatingAirlineName: "SWISS",
        flightNumber: "LX93",
        pricingBreakdown: {
          totalMilesRequired: 68000,
          totalMilesCostWithTaxes: 1880,
          airlineDirectCashPriceTotal: 5200,
        },
      },
      {
        sourceGateway: "ECONOMILHA",
        loyaltyProgram: "TAP_STAR_ALLIANCE",
        operatingAirlineCode: "AIRFRANCE",
        operatingAirlineName: "SWISS",
        flightNumber: "LX93",
        pricingBreakdown: {
          totalMilesRequired: 52000,
          totalMilesCostWithTaxes: 2690,
          airlineDirectCashPriceTotal: 5200,
        },
      },
    ],
  });

  const learnedZrh = getLearnedCheapestPathsSync("CNF", "ZRH");
  assert.equal(learnedZrh.length, 2);
  assert.equal(learnedZrh[0].program, "LATAM");
  assert.equal(learnedZrh[0].winsAsCheapestCount, 1);
  assert.equal(learnedZrh[0].avgCostPerPaxBrl, 1880);
  assert.equal(learnedZrh[0].bestOperatingCarrier, "SWISS");
  assert.ok(learnedZrh[0].avgSavingsVsCashPct >= 60);

  // 4) Na próxima busca em CNF -> ZRH (mesmo que o Google Flights mostre TAP + Air France mais baratas no dia),
  // a memória aprendida GARANTE que o campeão histórico (LATAM) seja incluído na consulta!
  const nextPlan = selectCostOptimizedEconomilhaPrograms({
    searchParams: {
      origin: "CNF",
      destination: "ZRH",
      departureDate: "2027-06-15",
      tripType: "ONE_WAY",
      adults: 1,
      childrenAges: [],
      cabinClass: "ECONOMY",
    },
    pricingConfig: customPricing,
    cashOffers: [
      {
        id: "gf-1",
        operatingAirlineCode: "TAP",
        operatingAirlineName: "TAP Air Portugal",
        flightNumber: "TP104",
        departureTime: "17:20",
        arrivalTime: "11:10 (+1)",
        duration: "12h 50m",
        stops: 1,
        stopsDescription: "1 conexão",
        connections: [],
        originAirport: AIRPORTS[0],
        destinationAirport: AIRPORTS[1],
        baggageIncluded: "Mão 10kg",
        passengerBreakdown: {
          adultsCount: 1,
          childrenCount: 0,
          infantsCount: 0,
          equivalentAdultMultiplier: 1,
        },
        pricingBreakdown: {
          totalMilesRequired: 0,
          mileCostPerThousandApplied: 0,
          milesMonetaryCost: 0,
          boardingTaxesTotal: 0,
          totalMilesCostWithTaxes: 4600,
          airlineDirectCashPriceTotal: 4600,
          airlineCashPriceSource: "REAL_GOOGLE_FLIGHTS",
          grossSpreadDifference: 0,
          profitSharePercentApplied: 50,
          singProfitAmount: 0,
          singFinalSalePriceTotal: 4600,
          singPricePerPersonAvg: 4600,
        },
        airlineDirectComparison: [],
        bestSavingsVsOperatingAirline: 0,
      },
      {
        id: "gf-2",
        operatingAirlineCode: "AIRFRANCE",
        operatingAirlineName: "Air France",
        flightNumber: "AF457",
        departureTime: "19:00",
        arrivalTime: "14:00 (+1)",
        duration: "14h 00m",
        stops: 1,
        stopsDescription: "1 conexão",
        connections: [],
        originAirport: AIRPORTS[0],
        destinationAirport: AIRPORTS[1],
        baggageIncluded: "Mão 10kg",
        passengerBreakdown: {
          adultsCount: 1,
          childrenCount: 0,
          infantsCount: 0,
          equivalentAdultMultiplier: 1,
        },
        pricingBreakdown: {
          totalMilesRequired: 0,
          mileCostPerThousandApplied: 0,
          milesMonetaryCost: 0,
          boardingTaxesTotal: 0,
          totalMilesCostWithTaxes: 4850,
          airlineDirectCashPriceTotal: 4850,
          airlineCashPriceSource: "REAL_GOOGLE_FLIGHTS",
          grossSpreadDifference: 0,
          profitSharePercentApplied: 50,
          singProfitAmount: 0,
          singFinalSalePriceTotal: 4850,
          singPricePerPersonAvg: 4850,
        },
        airlineDirectComparison: [],
        bestSavingsVsOperatingAirline: 0,
      },
    ],
  });

  assert.ok(
    nextPlan.selectedPrograms.includes("LATAM"),
    "Deve lembrar e consultar o campeão aprendido LATAM Pass no trecho CNF->ZRH"
  );
  assert.ok(nextPlan.learnedChampionProgramsIncluded?.includes("LATAM"));
  assert.match(nextPlan.programReasons.LATAM || "", /Campeão aprendido/i);
});

import {
  applyBalcaoUpdatesToPricingConfig,
  parseBalcaoCotacaoHtml,
} from "@/lib/balcaoMilhasSync";

test("Balcão de Milhas Auto-Sync: extrai payload RSC + cards SSR, aplica buffer +R$ 0,50, Avios 1:1 e Copa ConnectMiles", () => {
  const sampleHtml = `
    <main>
      <p>Último dia com negociações: 02/01/2027.</p>
      <a href="/cotacao/latam-pass"><h2>Milheiro <!-- -->LATAM Pass</h2><p>R$&nbsp;25,00</p><p>▲ 1,5%</p></a>
      <a href="/cotacao/smiles"><h2>Milheiro Smiles</h2><p>R$ 16,25</p><p>▼ 2,4%</p></a>
      <script>self.__next_f.push([1,"24:[\\"$\\",\\"$L2a\\",null,{\\"opcoes\\":[{\\"slug\\":\\"latam-pass\\",\\"nome\\":\\"LATAM Pass\\",\\"preco\\":25},{\\"slug\\":\\"smiles\\",\\"nome\\":\\"Smiles\\",\\"preco\\":16.25},{\\"slug\\":\\"azul\\",\\"nome\\":\\"Azul\\",\\"preco\\":15.5},{\\"slug\\":\\"tap-miles-and-go\\",\\"nome\\":\\"TAP Miles\\\\u0026Go\\",\\"preco\\":50.14},{\\"slug\\":\\"iberia-avios\\",\\"nome\\":\\"Iberia Plus (Avios)\\",\\"preco\\":57.2},{\\"slug\\":\\"aadvantage\\",\\"nome\\":\\"AAdvantage\\",\\"preco\\":90},{\\"slug\\":\\"qatar\\",\\"nome\\":\\"Qatar Privilege Club\\",\\"preco\\":62.4},{\\"slug\\":\\"copa-connectmiles\\",\\"nome\\":\\"Copa ConnectMiles\\",\\"preco\\":60.32},{\\"slug\\":\\"flying-blue\\",\\"nome\\":\\"Flying Blue\\",\\"preco\\":80.64}]}]"])</script>
    </main>
  `;

  const parsed = parseBalcaoCotacaoHtml(sampleHtml, {
    safetyBufferBrl: 0.5,
    syncAzulPeloMundo: true,
    syncCopa: true,
  });

  assert.equal(parsed.ok, true);
  assert.equal(parsed.referenceDate, "02/01/2027");
  assert.equal(parsed.rawQuotes.length, 9);

  const { updatedConfig, changedCount } = applyBalcaoUpdatesToPricingConfig(
    DEFAULT_DB.pricingConfig,
    parsed,
    "2027-01-02T16:00:00.000Z"
  );

  assert.ok(changedCount >= 7);
  assert.equal(updatedConfig.mileCostPerThousand.LATAM, 25.5);
  assert.equal(updatedConfig.mileCostPerThousand.GOL, 16.75);
  assert.equal(updatedConfig.mileCostPerThousand.AZUL, 16.0);
  assert.equal(updatedConfig.mileCostPerThousand.AZUL_PELO_MUNDO, 16.0);
  assert.equal(updatedConfig.mileCostPerThousand.TAP, 50.64);
  // Avios 1:1 usa menor custo entre Iberia (57.20) e Qatar (62.40) + 0.50 = 57.70
  assert.equal(updatedConfig.mileCostPerThousand.IBERIA, 57.7);
  assert.equal(updatedConfig.mileCostPerThousand.AMERICAN, 90.5);
  assert.equal(updatedConfig.mileCostPerThousand.AIRFRANCE, 81.14);
  assert.equal(updatedConfig.mileCostPerThousand.COPA, 60.82);

  // Copa ConnectMiles passa a usar o milheiro real sincronizado em vez do fallback R$ 80,00
  assert.equal(
    resolveMileCostPerThousandForProgram("COPA", updatedConfig),
    60.82
  );

  // Fallback puro via HTML SSR (sem script RSC) + bloqueio de valor fora da faixa segura
  const pureHtmlFallback = `
    <p>Último dia com negociações: 03/01/2027.</p>
    <a href="/cotacao/smiles"><h2>Milheiro Smiles</h2><p>R$ 17,10</p><p>estável</p></a>
    <a href="/cotacao/latam-pass"><h2>Milheiro LATAM Pass</h2><p>R$ 999,00</p></a>
  `;
  const fallbackParsed = parseBalcaoCotacaoHtml(pureHtmlFallback, {
    safetyBufferBrl: 0.5,
  });
  assert.equal(fallbackParsed.ok, true);
  assert.equal(fallbackParsed.matchedUpdates.length, 1);
  assert.equal(fallbackParsed.matchedUpdates[0].targetKey, "GOL");
  assert.equal(fallbackParsed.matchedUpdates[0].finalRateBrl, 17.6);
  assert.equal(fallbackParsed.warnings.length, 1);
});
