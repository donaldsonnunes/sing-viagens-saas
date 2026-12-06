import test from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
} from "@/lib/authSession";
import {
  isValidCpf,
  validatePassportWithExpiry,
} from "@/lib/documentValidation";
import { searchAndCompareFlights } from "@/lib/flightEngine";
import { DEFAULT_DB, calculateCouponDiscount, type CouponItem } from "@/lib/db";
import {
  mapEconomilhaProgramToAirline,
  normalizeEconomilhaResponseToOffers,
} from "@/lib/economilhaService";
import { slugifyShowTitle } from "@/lib/showsHelper";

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
