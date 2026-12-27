"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { TicketVoucherModal } from "@/components/TicketVoucherModal";
import {
  isValidCpf,
  validatePassportWithExpiry,
} from "@/lib/documentValidation";
import {
  CheckCircle2,
  Calendar,
  Plane,
  Building2,
  Sparkles,
  UserCheck,
  FileText,
  Users,
  UserPlus,
  AlertTriangle,
  X,
} from "lucide-react";

interface PassengerFormRow {
  typeLabel: string;
  frequentPassengerId?: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  cpf: string;
  email: string;
  phone: string;
  passport: string;
  passportExpiry: string;
  saveAsFrequentPassenger: boolean;
  fullName: string;
  documentCpfOrPassport: string;
}

export default function CheckoutPage() {
  const [mode, setMode] = useState<"CHECKOUT_FLIGHT" | "SCHEDULE_CONSULTATION">(
    "CHECKOUT_FLIGHT"
  );
  const [selectedData, setSelectedData] = useState<any>(null);
  const [directQuoteId, setDirectQuoteId] = useState<string>("");
  const [directQuoteError, setDirectQuoteError] = useState<string>("");
  const [loggedUser, setLoggedUser] = useState<any>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [payerCpf, setPayerCpf] = useState("");

  const [frequentPassengers, setFrequentPassengers] = useState<any[]>([]);
  const [savingInstantIdx, setSavingInstantIdx] = useState<number | null>(null);
  const [instantSaveFeedback, setInstantSaveFeedback] = useState<
    Record<number, string>
  >({});

  const [passengersDetails, setPassengersDetails] = useState<PassengerFormRow[]>([
    {
      typeLabel: "Adulto 1 (Titular)",
      frequentPassengerId: "",
      firstName: "",
      lastName: "",
      birthDate: "",
      cpf: "",
      email: "",
      phone: "",
      passport: "",
      passportExpiry: "",
      saveAsFrequentPassenger: true,
      fullName: "",
      documentCpfOrPassport: "",
    },
  ]);

  const [paymentMethod, setPaymentMethod] = useState<"PIX" | "CREDIT_CARD">("PIX");
  const [confirmedOrder, setConfirmedOrder] = useState<any>(null);
  const [paymentIntent, setPaymentIntent] = useState<any>(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [checkingPaymentStatus, setCheckingPaymentStatus] = useState(false);

  const checkOrderPaymentStatus = async (orderId: string) => {
    if (!orderId) return;
    setCheckingPaymentStatus(true);
    try {
      const res = await fetch(
        `/api/payments/status?orderId=${encodeURIComponent(orderId)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data?.status === "CONFIRMADO") {
        setConfirmedOrder((prev: any) =>
          prev ? { ...prev, status: "CONFIRMADO" } : prev
        );
        setPaymentIntent((prev: any) =>
          prev ? { ...prev, status: "APPROVED" } : prev
        );
      } else if (data?.status === "CANCELADO") {
        setConfirmedOrder((prev: any) =>
          prev ? { ...prev, status: "CANCELADO" } : prev
        );
      }
    } catch {
      // falha silenciosa no polling
    } finally {
      setCheckingPaymentStatus(false);
    }
  };

  useEffect(() => {
    if (!confirmedOrder?.id || paymentIntent?.status !== "PENDING") return;
    const interval = setInterval(() => {
      checkOrderPaymentStatus(confirmedOrder.id);
    }, 5000);
    return () => clearInterval(interval);
  }, [confirmedOrder?.id, paymentIntent?.status]);
  const [showVoucherModal, setShowVoucherModal] = useState(false);
  const [scheduleConfirmed, setScheduleConfirmed] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [showAnacConsentModal, setShowAnacConsentModal] = useState(false);
  const [anacConsentChecked, setAnacConsentChecked] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Cupom de desconto (validado server-side)
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    description: string;
    discountAmount: number;
  } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  // Cronômetro regressivo de validade da tarifa (~50 min do offer_id)
  const [offerSecondsLeft, setOfferSecondsLeft] = useState(50 * 60);
  const checkoutHotel = selectedData?.hotelInclusion?.included
    ? selectedData.hotelInclusion
    : null;
  const isOnlyHotelCheckout = Boolean(
    selectedData?.onlyHotel || checkoutHotel?.onlyHotel
  );

  useEffect(() => {
    const expiresAtStr = selectedData?.offer?.offerExpiresAt;
    if (expiresAtStr) {
      const diffSec = Math.max(
        0,
        Math.floor((new Date(expiresAtStr).getTime() - Date.now()) / 1000)
      );
      setOfferSecondsLeft(diffSec > 0 ? diffSec : 50 * 60);
    }
    const timer = setInterval(() => {
      setOfferSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [selectedData?.offer?.offerExpiresAt]);

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setValidatingCoupon(true);
    setCouponError("");
    try {
      const currentTotal =
        selectedData?.offer?.pricingBreakdown?.singFinalSalePriceTotal || 1842.5;
      const res = await fetch(
        `/api/coupons?code=${encodeURIComponent(code)}&amount=${encodeURIComponent(
          String(currentTotal)
        )}`
      );
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setAppliedCoupon(null);
        setCouponError(data.error || "Cupom inválido.");
        return;
      }
      setAppliedCoupon({
        code: data.coupon.code,
        description: data.coupon.description,
        discountAmount: Number(data.discountAmount || 0),
      });
    } catch {
      setCouponError("Erro ao validar cupom.");
    } finally {
      setValidatingCoupon(false);
    }
  };

  const loadFrequentPassengersForEmail = async (
    targetEmail: string,
    initialRows?: PassengerFormRow[],
    preselectedCpfs?: string[],
    travelDateIso?: string
  ) => {
    if (!targetEmail) {
      setFrequentPassengers([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/account?email=${encodeURIComponent(targetEmail)}`
      );
      const data = await res.json();
      const list = Array.isArray(data.frequentPassengers)
        ? data.frequentPassengers
        : [];
      setFrequentPassengers(list);

      if (list.length > 0 && initialRows && initialRows.length > 0) {
        const updatedRows = [...initialRows];

        const mapPaxToRow = (row: PassengerFormRow, saved: any): PassengerFormRow => ({
          ...row,
          frequentPassengerId: saved.id,
          firstName: saved.firstName || "",
          lastName: saved.lastName || "",
          birthDate: saved.birthDate || "",
          cpf: saved.cpf || "",
          email: saved.email || "",
          phone: saved.phone || "",
          passport: saved.passport || "",
          passportExpiry: saved.passportExpiry || "",
          saveAsFrequentPassenger: true,
          fullName: `${saved.firstName || ""} ${saved.lastName || ""}`.trim(),
          documentCpfOrPassport: saved.cpf || saved.passport || "",
        });

        const cleanPreselected = Array.isArray(preselectedCpfs)
          ? preselectedCpfs
              .map((c) => String(c || "").replace(/\D/g, ""))
              .filter((c) => c.length === 11)
          : [];

        if (cleanPreselected.length > 0) {
          const matchedFromApi = cleanPreselected
            .map((digits) =>
              list.find(
                (p: any) => String(p.cpf || "").replace(/\D/g, "") === digits
              )
            )
            .filter(Boolean);

          const calcAge = (birth?: string) => {
            if (!birth || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return 30;
            const ref =
              travelDateIso && /^\d{4}-\d{2}-\d{2}$/.test(travelDateIso)
                ? travelDateIso
                : new Date().toISOString().slice(0, 10);
            const [bY, bM, bD] = birth.split("-").map(Number);
            const [tY, tM, tD] = ref.split("-").map(Number);
            let age = tY - bY;
            if (tM < bM || (tM === bM && tD < bD)) age -= 1;
            return Math.max(0, age);
          };

          const adultsPool = matchedFromApi.filter((p: any) => calcAge(p.birthDate) >= 12);
          const minorsPool = matchedFromApi.filter((p: any) => calcAge(p.birthDate) < 12);
          let aIdx = 0;
          let mIdx = 0;

          for (let rIdx = 0; rIdx < updatedRows.length; rIdx++) {
            const label = updatedRows[rIdx].typeLabel.toLowerCase();
            const isMinorSlot = label.startsWith("criança") || label.startsWith("bebê");
            const chosen = isMinorSlot
              ? minorsPool[mIdx++]
              : adultsPool[aIdx++] || minorsPool[mIdx++];
            if (chosen) {
              updatedRows[rIdx] = mapPaxToRow(updatedRows[rIdx], chosen);
            }
          }
          setPassengersDetails(updatedRows);
          if (adultsPool[0]?.cpf) {
            setPayerCpf(adultsPool[0].cpf);
          }
        } else {
          const firstSaved = list[0];
          updatedRows[0] = mapPaxToRow(updatedRows[0], firstSaved);
          setPassengersDetails(updatedRows);
          if (firstSaved.cpf) {
            setPayerCpf(firstSaved.cpf);
          }
        }
      }
    } catch {
      // fallback silencioso
    }
  };

  useEffect(() => {
    const syncCheckoutAuth = () => {
      const savedUser = localStorage.getItem("sing_user");
      let parsedUser: any = null;
      let defaultName = "";
      let defaultEmail = "";
      let defaultPhone = "";
      let defaultCpf = "";
      let defaultBirthDate = "";
      let defaultFirst = "";
      let defaultLast = "";

      if (savedUser) {
        try {
          parsedUser = JSON.parse(savedUser);
          if (parsedUser?.email) {
            setLoggedUser(parsedUser);
            defaultName = parsedUser.name || "";
            defaultEmail = parsedUser.email || "";
            defaultPhone = parsedUser.phone || "";
            defaultCpf = parsedUser.cpf || "";
            defaultBirthDate = parsedUser.birthDate || "";
            const nameParts = defaultName.trim().split(/\s+/);
            defaultFirst = parsedUser.firstName || nameParts[0] || "";
            defaultLast =
              parsedUser.lastName || nameParts.slice(1).join(" ") || "";

            setCustomerName(defaultName);
            setCustomerEmail(defaultEmail);
            setCustomerPhone(defaultPhone);
            setPayerCpf(defaultCpf);
          } else {
            setLoggedUser(null);
          }
        } catch {
          setLoggedUser(null);
        }
      } else {
        setLoggedUser(null);
        setCustomerName("");
        setCustomerEmail("");
        setCustomerPhone("");
        setPayerCpf("");
        setFrequentPassengers([]);
      }

      let computedRows: PassengerFormRow[] = [
        {
          typeLabel: "Adulto 1 (Titular)",
          frequentPassengerId: "",
          firstName: defaultFirst,
          lastName: defaultLast,
          birthDate: defaultBirthDate,
          cpf: defaultCpf,
          email: defaultEmail,
          phone: defaultPhone,
          passport: "",
          passportExpiry: "",
          saveAsFrequentPassenger: true,
          fullName: `${defaultFirst} ${defaultLast}`.trim(),
          documentCpfOrPassport: defaultCpf,
        },
      ];

      const raw = localStorage.getItem("sing_selected_checkout");
      let preselectedCpfs: string[] = [];
      let travelDateForAges: string | undefined;
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          setSelectedData(parsed);
          if (Array.isArray(parsed?.preselectedPassengerCpfs)) {
            preselectedCpfs = parsed.preselectedPassengerCpfs;
          }
          if (parsed?.searchParams?.departureDate) {
            travelDateForAges = parsed.searchParams.departureDate;
          }

          const adultsCount = Math.max(
            1,
            Number(parsed?.searchParams?.adults) || 1
          );
          const childrenAges: number[] = Array.isArray(
            parsed?.searchParams?.childrenAges
          )
            ? parsed.searchParams.childrenAges
            : [];

          const rows: PassengerFormRow[] = [];
          for (let i = 0; i < adultsCount; i++) {
            rows.push({
              typeLabel: i === 0 ? "Adulto 1 (Titular)" : `Adulto ${i + 1}`,
              frequentPassengerId: "",
              firstName: i === 0 ? defaultFirst : "",
              lastName: i === 0 ? defaultLast : "",
              birthDate: i === 0 ? defaultBirthDate : "",
              cpf: i === 0 ? defaultCpf : "",
              email: i === 0 ? defaultEmail : "",
              phone: i === 0 ? defaultPhone : "",
              passport: "",
              passportExpiry: "",
              saveAsFrequentPassenger: true,
              fullName: i === 0 ? `${defaultFirst} ${defaultLast}`.trim() : "",
              documentCpfOrPassport: i === 0 ? defaultCpf : "",
            });
          }
          childrenAges.forEach((age, idx) => {
            rows.push({
              typeLabel:
                age < 2
                  ? `Bebê ${idx + 1} (${age} ano)`
                  : `Criança ${idx + 1} (${age} anos)`,
              frequentPassengerId: "",
              firstName: "",
              lastName: "",
              birthDate: "",
              cpf: "",
              email: "",
              phone: "",
              passport: "",
              passportExpiry: "",
              saveAsFrequentPassenger: true,
              fullName: "",
              documentCpfOrPassport: "",
            });
          });

          computedRows = rows;
        } catch {
          setSelectedData(null);
        }
      }

      setPassengersDetails(computedRows);
      setAuthChecked(true);

      if (defaultEmail) {
        loadFrequentPassengersForEmail(
          defaultEmail,
          computedRows,
          preselectedCpfs,
          travelDateForAges
        );
      } else {
        setFrequentPassengers([]);
      }
    };

    syncCheckoutAuth();

    // Suporte a Link de Checkout Direto vindo de Cotação Assistida (?quote=COT-...)
    const urlParams = new URLSearchParams(window.location.search);
    const quoteParam = (urlParams.get("quote") || "").trim();
    if (quoteParam) {
      setDirectQuoteId(quoteParam);
      setDirectQuoteError("");
      fetch(`/api/checkout-quote/${encodeURIComponent(quoteParam)}`, {
        cache: "no-store",
      })
        .then(async (res) => {
          const data = await res.json().catch(() => null);
          if (!res.ok || !data?.ok || !data?.checkoutPayload) {
            setDirectQuoteError(
              data?.error ||
                "Não foi possível carregar esta proposta. Verifique com nossa equipe no WhatsApp."
            );
            return;
          }
          localStorage.setItem(
            "sing_selected_checkout",
            JSON.stringify(data.checkoutPayload)
          );
          setSelectedData(data.checkoutPayload);
          if (data.customerPrefill?.name) {
            setCustomerName((prev) => prev || data.customerPrefill.name);
          }
          if (data.customerPrefill?.email) {
            setCustomerEmail((prev) => prev || data.customerPrefill.email);
          }
          if (data.customerPrefill?.phone) {
            setCustomerPhone((prev) => prev || data.customerPrefill.phone);
          }
          if (data.customerPrefill?.cpf) {
            setPayerCpf((prev) => prev || data.customerPrefill.cpf);
          }
          if (
            Array.isArray(data.passengersPrefill) &&
            data.passengersPrefill.length > 0
          ) {
            setPassengersDetails(
              data.passengersPrefill.map((p: any, idx: number) => ({
                typeLabel:
                  p.typeLabel || (idx === 0 ? "Adulto 1 (Titular)" : `Passageiro ${idx + 1}`),
                frequentPassengerId: "",
                firstName: p.firstName || "",
                lastName: p.lastName || "",
                birthDate: p.birthDate || "",
                cpf: p.cpf || "",
                email: p.email || data.customerPrefill?.email || "",
                phone: p.phone || data.customerPrefill?.phone || "",
                passport: p.passport || "",
                passportExpiry: p.passportExpiry || "",
                saveAsFrequentPassenger: true,
                fullName: p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim(),
                documentCpfOrPassport: p.cpf || p.passport || "",
              }))
            );
          } else {
            syncCheckoutAuth();
          }
        })
        .catch(() => {
          setDirectQuoteError("Erro de conexão ao carregar a proposta personalizada.");
        });
    }

    window.addEventListener("sing-auth-change", syncCheckoutAuth);
    return () => window.removeEventListener("sing-auth-change", syncCheckoutAuth);
  }, []);

  const handleSelectFrequentPassenger = (rowIdx: number, selectedId: string) => {
    const copy = [...passengersDetails];
    if (selectedId === "__NEW__") {
      copy[rowIdx] = {
        ...copy[rowIdx],
        frequentPassengerId: "",
        firstName: "",
        lastName: "",
        birthDate: "",
        cpf: "",
        email: "",
        phone: "",
        passport: "",
        passportExpiry: "",
        saveAsFrequentPassenger: true,
        fullName: "",
        documentCpfOrPassport: "",
      };
      setPassengersDetails(copy);
      return;
    }

    const found = frequentPassengers.find((p) => p.id === selectedId);
    if (found) {
      copy[rowIdx] = {
        ...copy[rowIdx],
        frequentPassengerId: found.id,
        firstName: found.firstName || "",
        lastName: found.lastName || "",
        birthDate: found.birthDate || "",
        cpf: found.cpf || "",
        email: found.email || "",
        phone: found.phone || "",
        passport: found.passport || "",
        passportExpiry: found.passportExpiry || "",
        saveAsFrequentPassenger: true,
        fullName: `${found.firstName || ""} ${found.lastName || ""}`.trim(),
        documentCpfOrPassport: found.cpf || found.passport || "",
      };
      setPassengersDetails(copy);
    }
  };

  const updatePassengerField = (
    idx: number,
    field: keyof PassengerFormRow,
    value: string | boolean
  ) => {
    const copy = [...passengersDetails];
    const updated = { ...copy[idx], [field]: value } as PassengerFormRow;
    updated.fullName = `${updated.firstName || ""} ${updated.lastName || ""}`.trim();
    updated.documentCpfOrPassport = updated.cpf || updated.passport || "";
    copy[idx] = updated;
    setPassengersDetails(copy);
  };

  const handleInstantSaveFrequentPassenger = async (idx: number) => {
    const pax = passengersDetails[idx];
    if (
      !pax.firstName.trim() ||
      !pax.lastName.trim() ||
      !pax.birthDate ||
      !pax.cpf.trim()
    ) {
      setInstantSaveFeedback((prev) => ({
        ...prev,
        [idx]: "Preencha Nome, Sobrenome, Data de Nascimento e CPF para salvar.",
      }));
      return;
    }
    if (!isValidCpf(pax.cpf)) {
      setInstantSaveFeedback((prev) => ({
        ...prev,
        [idx]:
          "CPF inválido. Informe um CPF válido (para testes, dígitos repetidos são aceitos).",
      }));
      return;
    }
    const paxPassportCheck = validatePassportWithExpiry(
      pax.passport,
      pax.passportExpiry
    );
    if (!paxPassportCheck.valid) {
      setInstantSaveFeedback((prev) => ({
        ...prev,
        [idx]:
          paxPassportCheck.error || "Informe a data de vencimento do passaporte.",
      }));
      return;
    }

    setSavingInstantIdx(idx);
    try {
      const res = await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE_FREQUENT_PASSENGER",
          id: pax.frequentPassengerId || undefined,
          userEmail: customerEmail,
          firstName: pax.firstName,
          lastName: pax.lastName,
          birthDate: pax.birthDate,
          cpf: pax.cpf,
          email: pax.email,
          phone: pax.phone,
          passport: pax.passport,
          passportExpiry: pax.passport.trim() ? pax.passportExpiry : "",
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setInstantSaveFeedback((prev) => ({
          ...prev,
          [idx]: data.error || "Não foi possível salvar o passageiro.",
        }));
        return;
      }
      if (data.frequentPassengers) {
        setFrequentPassengers(data.frequentPassengers);
      }
      if (data.passenger?.id) {
        const copy = [...passengersDetails];
        copy[idx] = {
          ...copy[idx],
          frequentPassengerId: data.passenger.id,
        };
        setPassengersDetails(copy);
      }
      setInstantSaveFeedback((prev) => ({
        ...prev,
        [idx]: "Passageiro salvo nos seus Passageiros Frequentes!",
      }));
      setTimeout(() => {
        setInstantSaveFeedback((prev) => ({ ...prev, [idx]: "" }));
      }, 3500);
    } finally {
      setSavingInstantIdx(null);
    }
  };

  const handleConfirmPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError("");

    if (!isValidCpf(payerCpf)) {
      setCheckoutError(
        "CPF do pagador inválido. Informe um CPF válido (para testes, dígitos repetidos são aceitos)."
      );
      return;
    }

    for (const pax of passengersDetails) {
      if (!isValidCpf(pax.cpf)) {
        setCheckoutError(
          `CPF inválido para ${pax.firstName || pax.typeLabel}. Informe um CPF válido (para testes, dígitos repetidos são aceitos).`
        );
        return;
      }
      const passportCheck = validatePassportWithExpiry(
        pax.passport,
        pax.passportExpiry
      );
      if (!passportCheck.valid) {
        setCheckoutError(
          `${pax.firstName || pax.typeLabel}: ${passportCheck.error}`
        );
        return;
      }
    }

    setAnacConsentChecked(false);
    setShowAnacConsentModal(true);
  };

  const executeCreateOrder = async () => {
    if (!anacConsentChecked || submittingOrder) return;
    setSubmittingOrder(true);
    setCheckoutError("");
    try {
      const offer = selectedData?.offer;
    const baggageExtraTotal = Number(
      selectedData?.baggageExtras?.baggageExtraTotal || 0
    );
    const hotelPriceBrl = checkoutHotel
      ? Math.max(0, Number(checkoutHotel.singHotelSaleBrl || 0))
      : 0;
    const baseFlightPrice = isOnlyHotelCheckout
      ? 0
      : Number(
          selectedData?.baseFlightPrice ??
            (offer?.pricingBreakdown?.singFinalSalePriceTotal
              ? offer.pricingBreakdown.singFinalSalePriceTotal -
                baggageExtraTotal -
                hotelPriceBrl
              : 1842.5)
        );
    const baseAirlineRef = Number(
      selectedData?.baseAirlineRef ??
        (offer?.airlineDirectComparison?.[0]?.directWebsitePriceTotal
          ? offer.airlineDirectComparison[0].directWebsitePriceTotal -
            baggageExtraTotal
          : 2190)
    );
    const adultsCount = selectedData?.searchParams?.adults || 1;
    const minorsCount = selectedData?.searchParams?.childrenAges?.length || 0;

    const normalizedPassengers = passengersDetails.map((p) => ({
      ...p,
      fullName: `${p.firstName} ${p.lastName}`.trim(),
      documentCpfOrPassport: p.cpf || p.passport,
    }));

    const combinedGrossTotal = baseFlightPrice + hotelPriceBrl + baggageExtraTotal;

    const res = await fetch("/api/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_ORDER",
        onlyHotel: isOnlyHotelCheckout,
        hotelInclusion: checkoutHotel || undefined,
        offerId: isOnlyHotelCheckout ? undefined : offer?.offerId || offer?.id,
        flightOfferId: isOnlyHotelCheckout ? undefined : offer?.id,
        returnOfferId: isOnlyHotelCheckout
          ? undefined
          : selectedData?.returnOffer?.offerId ||
            selectedData?.returnOffer?.id ||
            undefined,
        userEmail: customerEmail,
        customerName,
        customerPhone,
        payerCpf,
        flightCode: isOnlyHotelCheckout
          ? "HOSPEDAGEM"
          : selectedData?.returnOffer?.flightNumber &&
            selectedData.returnOffer.flightNumber !== offer?.flightNumber
          ? `${offer?.flightNumber || "LA3418"} / ${selectedData.returnOffer.flightNumber}`
          : offer?.flightNumber || "LA3418",
        airline: isOnlyHotelCheckout
          ? `Hotel: ${checkoutHotel?.hotelName || "Hospedagem"}`
          : offer?.operatingAirlineName || "LATAM Airlines",
        origin: offer?.originAirport?.iata || "GRU",
        destination: offer?.destinationAirport?.iata || "GIG",
        originCity: offer?.originAirport
          ? `${offer.originAirport.city} (${offer.originAirport.iata})`
          : "São Paulo (GRU)",
        destinationCity: offer?.destinationAirport
          ? `${offer.destinationAirport.city} (${offer.destinationAirport.iata})`
          : "Rio de Janeiro (GIG)",
        departureDate: selectedData?.searchParams?.departureDate || "2026-12-10",
        returnDate:
          selectedData?.searchParams?.tripType === "ONE_WAY" && !isOnlyHotelCheckout
            ? undefined
            : selectedData?.searchParams?.returnDate ||
              checkoutHotel?.checkOutDate ||
              undefined,
        outboundDepartureTime: isOnlyHotelCheckout ? "" : offer?.departureTime || "",
        outboundArrivalTime: isOnlyHotelCheckout ? "" : offer?.arrivalTime || "",
        returnDepartureTime: isOnlyHotelCheckout
          ? ""
          : selectedData?.returnOffer?.departureTime || "",
        returnArrivalTime: isOnlyHotelCheckout
          ? ""
          : selectedData?.returnOffer?.arrivalTime || "",
        returnAirline: isOnlyHotelCheckout
          ? ""
          : selectedData?.returnOffer?.operatingAirlineName || "",
        returnFlightCode: isOnlyHotelCheckout
          ? ""
          : selectedData?.returnOffer?.flightNumber ||
            selectedData?.returnOffer?.returnFlightNumber ||
            "",
        baggageSummary:
          offer?.baggageIncluded || "Mala de mão 10kg + item pessoal",
        outboundStopsLabel: offer?.stopsDescription || "",
        returnStopsLabel: selectedData?.returnOffer?.stopsDescription || "",
        passengersCount: normalizedPassengers.length,
        assistedQuoteId: selectedData?.assistedQuoteId || directQuoteId || undefined,
        totalMilesRequired: isOnlyHotelCheckout
          ? 0
          : Math.round(
              Number(offer?.pricingBreakdown?.totalMilesRequired || 0) +
                (selectedData?.returnOffer &&
                selectedData.returnOffer.id !== offer?.id
                  ? Number(
                      selectedData.returnOffer?.pricingBreakdown
                        ?.totalMilesRequired || 0
                    )
                  : 0)
            ),
        passengersSummary: `${adultsCount} ${
          adultsCount === 1 ? "Adulto" : "Adultos"
        }${
          minorsCount > 0
            ? `, ${minorsCount} ${minorsCount === 1 ? "Criança" : "Crianças"}`
            : ""
        }`,
        passengersDetails: normalizedPassengers,
        singTotalPrice: baseFlightPrice,
        checkoutTotalWithBaggage:
          isOnlyHotelCheckout && combinedGrossTotal === 0
            ? 0
            : Math.max(
                50,
                combinedGrossTotal - (appliedCoupon?.discountAmount || 0)
              ),
        extraCheckedBagsCount: isOnlyHotelCheckout
          ? 0
          : selectedData?.baggageExtras?.extraCheckedBags || 0,
        specialBagsCount: isOnlyHotelCheckout
          ? 0
          : selectedData?.baggageExtras?.specialBags || 0,
        couponCode: appliedCoupon?.code || undefined,
        airlineDirectReferencePrice: baseAirlineRef,
        savingsAmount: isOnlyHotelCheckout
          ? 0
          : offer?.bestSavingsVsOperatingAirline ??
            Math.max(0, baseAirlineRef - baseFlightPrice),
        milesCostTotal: isOnlyHotelCheckout
          ? 0
          : offer?.pricingBreakdown?.totalMilesCostWithTaxes || 1495,
        singProfitAmount: isOnlyHotelCheckout
          ? 0
          : offer?.pricingBreakdown?.singProfitAmount || 347.5,
        paymentMethod,
      }),
    });
      const data = await res.json();
      if (!res.ok || data.error) {
        setCheckoutError(data.error || "Não foi possível confirmar a emissão.");
        setShowAnacConsentModal(false);
        return;
      }
      if (data.frequentPassengers) {
        setFrequentPassengers(data.frequentPassengers);
      }
      if (data.order) {
        if (typeof window !== "undefined") {
          sessionStorage.removeItem("sing_active_search");
          localStorage.removeItem("sing_selected_checkout");
        }
        setPaymentIntent(data.paymentIntent || null);
        setConfirmedOrder(data.order);
        setShowAnacConsentModal(false);
      }
    } finally {
      setSubmittingOrder(false);
    }
  };

  return (
    <div className="bg-[#F5F5F7] text-[#1D1D1F] min-h-screen pb-20">
      <section className="bg-[#172C3B] text-[#E8E2D9] py-12 border-b border-[#BD9472]/30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#BD9472]">
            <Sparkles className="w-4 h-4" />
            <span>Emissão Segura ANAC & Passageiros Frequentes</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-white">
            {isOnlyHotelCheckout
              ? "Identificação dos Hóspedes & Solicitação de Hospedagem"
              : checkoutHotel
              ? "Identificação dos Passageiros & Pacote Voo + Hotel"
              : "Identificação dos Passageiros & Emissão de Passagens"}
          </h1>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => setMode("CHECKOUT_FLIGHT")}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
                mode === "CHECKOUT_FLIGHT"
                  ? "bg-[#BD9472] text-[#0E1B24]"
                  : "bg-white/10 text-white"
              }`}
            >
              {isOnlyHotelCheckout
                ? "1. Solicitar Reserva de Hospedagem"
                : checkoutHotel
                ? "1. Solicitar Pacote Voo + Hotel"
                : "1. Emitir Passagem Aérea Online"}
            </button>
            <button
              type="button"
              onClick={() => setMode("SCHEDULE_CONSULTATION")}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
                mode === "SCHEDULE_CONSULTATION"
                  ? "bg-[#BD9472] text-[#0E1B24]"
                  : "bg-white/10 text-white"
              }`}
            >
              2. Agendar Horário com Especialista na Agenda
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {directQuoteError && (
          <div className="mb-6 rounded-2xl bg-red-50 border border-red-200 p-4 text-xs sm:text-sm font-semibold text-red-700">
            {directQuoteError}
          </div>
        )}
        {directQuoteId && !directQuoteError && selectedData?.assistedQuoteId && (
          <div className="mb-6 rounded-2xl bg-gradient-to-r from-[#0B0F19] to-[#172C3B] text-white border border-emerald-400/30 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="space-y-0.5">
              <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-bold">
                Proposta Personalizada Sing Turismo • Protocolo {directQuoteId}
              </div>
              <div className="text-xs sm:text-sm font-bold text-white">
                Seu itinerário e tarifa exclusiva já foram carregados. Confira os dados dos passageiros e finalize abaixo.
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold">
              Checkout Direto
            </span>
          </div>
        )}
        {mode === "CHECKOUT_FLIGHT" ? (
          authChecked && !loggedUser ? (
            <div className="max-w-xl mx-auto rounded-2xl bg-white border border-gray-200 p-8 shadow-sm text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#172C3B] text-[#BD9472] flex items-center justify-center mx-auto">
                <UserCheck className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-extrabold text-[#172C3B]">
                Entre ou Crie sua Conta para Continuar
              </h2>
              <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                Sua pesquisa e os voos selecionados já estão salvos. Para cadastrar ou selecionar seus passageiros e emitir o bilhete com segurança, acesse sua conta Sing.
              </p>
              <Link
                href={`/conta?redirect=${encodeURIComponent(
                  directQuoteId
                    ? `/checkout?quote=${encodeURIComponent(directQuoteId)}`
                    : "/checkout"
                )}&mode=register`}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#172C3B] text-[#E8E2D9] font-extrabold text-xs sm:text-sm hover:bg-[#BD9472] hover:text-[#0E1B24] transition shadow-md"
              >
                <span>Entrar ou Criar Conta Agora</span>
              </Link>
            </div>
          ) : confirmedOrder ? (
            <div className="rounded-2xl bg-white border-2 border-[#BD9472] p-6 sm:p-8 space-y-6 shadow-lg">
              <div className="text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-xs font-extrabold uppercase tracking-wider">
                  Status: Solicitação Pendente
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#172C3B]">
                  Solicitação de Viagem Registrada com Sucesso!
                </h2>
                <p className="text-xs sm:text-sm text-gray-600 max-w-2xl mx-auto leading-relaxed">
                  Protocolo <strong className="font-mono text-[#172C3B]">{confirmedOrder.id}</strong>.{" "}
                  Nossa equipe já recebeu sua demanda e dará andamento à emissão das passagens com nossas milhas. Assim que o <strong>localizador oficial</strong> for emitido, enviaremos no seu WhatsApp (<strong>{confirmedOrder.customerPhone}</strong>) todos os detalhes da viagem, o localizador e os dados do PIX para pagamento.
                </p>
              </div>

              {/* Etapas do Fluxo */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-bold">
                {[
                  { label: "1. Solicitação Pendente", active: true },
                  { label: "2. Em Andamento", active: false },
                  { label: "3. Pendente Pagamento", active: false },
                  { label: "4. Pagamento Realizado", active: false },
                  { label: "5. Pedido Finalizado", active: false },
                ].map((step) => (
                  <div
                    key={step.label}
                    className={`rounded-xl px-3 py-2.5 text-center border ${
                      step.active
                        ? "bg-[#172C3B] text-[#BD9472] border-[#BD9472]"
                        : "bg-gray-50 text-gray-400 border-gray-200"
                    }`}
                  >
                    {step.label}
                  </div>
                ))}
              </div>

              {/* Resumo Completo da Solicitação */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                <div className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-4 space-y-2 text-xs">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                    Resumo da Viagem Solicitada
                  </div>
                  <div className="text-base font-extrabold text-[#172C3B]">
                    {confirmedOrder.originCity || confirmedOrder.origin} →{" "}
                    {confirmedOrder.destinationCity || confirmedOrder.destination}
                  </div>
                  <div className="text-orange-600 font-bold">
                    {confirmedOrder.airline} • Voo {confirmedOrder.flightCode}
                  </div>
                  <div className="text-gray-700">
                    <strong>Ida:</strong> {confirmedOrder.departureDate}
                    {confirmedOrder.returnDate
                      ? ` | Volta: ${confirmedOrder.returnDate}`
                      : " (Somente Ida)"}
                  </div>
                  <div className="pt-2 border-t border-gray-200 flex items-center justify-between">
                    <span className="text-gray-600">Valor estimado da solicitação:</span>
                    <span className="text-base font-extrabold text-[#172C3B]">
                      R$ {Number(confirmedOrder.singTotalPrice || 0).toLocaleString("pt-BR")}
                    </span>
                  </div>
                  {Number(confirmedOrder.savingsAmount || 0) > 0 && (
                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 flex items-center justify-between text-emerald-800 font-bold">
                      <span>Economia estimada vs. Cia Aérea:</span>
                      <span>
                        R$ {Number(confirmedOrder.savingsAmount).toLocaleString("pt-BR")}
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-[#FAF8F5] border border-gray-200 p-4 space-y-2 text-xs">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#BD9472]">
                    Passageiros Solicitados ({confirmedOrder.passengersDetails?.length || 1})
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {(confirmedOrder.passengersDetails || []).map((p: any, i: number) => (
                      <div
                        key={i}
                        className="rounded-lg bg-white border border-gray-200 px-3 py-2 flex flex-col gap-0.5"
                      >
                        <div className="font-bold text-[#172C3B]">
                          {p.fullName || `${p.firstName || ""} ${p.lastName || ""}`.trim()}
                        </div>
                        <div className="text-[11px] text-gray-500 font-mono">
                          CPF: {p.cpf || "—"} • Nasc: {p.birthDate || "—"}
                          {p.phone ? ` • Zap: ${p.phone}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="pt-1 text-[11px] text-gray-500">
                    Responsável: <strong>{confirmedOrder.customerName}</strong> ({confirmedOrder.userEmail})
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                {confirmedOrder.trackingToken && (
                  <Link
                    href={`/acompanhar/${confirmedOrder.trackingToken}`}
                    className="px-6 py-3 rounded-xl bg-emerald-600 text-white font-extrabold text-xs sm:text-sm hover:bg-emerald-700 transition shadow"
                  >
                    Acompanhar ao Vivo (Timeline & PIX)
                  </Link>
                )}
                <Link
                  href="/conta"
                  className="px-6 py-3 rounded-xl bg-[#172C3B] text-[#E8E2D9] font-extrabold text-xs sm:text-sm hover:bg-[#0E1B24] transition shadow"
                >
                  Acompanhar em Minha Conta
                </Link>
                <Link
                  href="/pesquisa"
                  className="px-6 py-3 rounded-xl border border-gray-300 text-[#172C3B] font-bold text-xs sm:text-sm hover:bg-gray-50 transition"
                >
                  Nova Pesquisa
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-7 rounded-2xl bg-white border border-gray-200 p-7 space-y-6 shadow-xs">
                <form onSubmit={handleConfirmPurchase} className="space-y-6">
                  {/* Seção 1: Seleção ou Cadastro na Hora de Cada Passageiro */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-5 h-5 text-[#BD9472]" />
                        <div>
                          <h2 className="text-lg font-extrabold text-[#172C3B]">
                            1. Dados dos Passageiros para Emissão do Bilhete
                          </h2>
                          <p className="text-xs text-gray-500">
                            Selecione um passageiro frequente cadastrado ou cadastre um novo na hora (sem limites por conta).
                          </p>
                        </div>
                      </div>
                      <Link
                        href="/conta"
                        className="text-xs font-bold text-[#172C3B] hover:text-[#BD9472] underline"
                      >
                        Gerenciar todos ({frequentPassengers.length})
                      </Link>
                    </div>

                    <div className="space-y-5">
                      {passengersDetails.map((pax, idx) => (
                        <div
                          key={idx}
                          className="p-4 sm:p-5 rounded-2xl bg-[#FAF8F5] border border-gray-200 space-y-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="px-2.5 py-1 rounded-lg bg-[#172C3B] text-[#BD9472] font-mono text-xs font-bold">
                              Passageiro #{idx + 1} • {pax.typeLabel}
                            </span>

                            <button
                              type="button"
                              onClick={() =>
                                handleSelectFrequentPassenger(idx, "__NEW__")
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-[#172C3B]/30 text-[#172C3B] hover:bg-[#172C3B] hover:text-white text-xs font-bold transition"
                            >
                              <UserPlus className="w-3.5 h-3.5 text-[#BD9472]" />
                              <span>+ Cadastrar Novo na Hora</span>
                            </button>
                          </div>

                          {/* Seletor de Passageiro Frequente Cadastrado vs Cadastrar na Hora */}
                          <div className="p-3 rounded-xl bg-white border border-[#BD9472]/50 space-y-1.5">
                            <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#172C3B] uppercase tracking-wider">
                              <Users className="w-3.5 h-3.5 text-[#BD9472]" />
                              <span>
                                Selecionar Passageiro Cadastrado ou Cadastrar na Hora:
                              </span>
                            </label>
                            <select
                              value={pax.frequentPassengerId || "__NEW__"}
                              onChange={(e) =>
                                handleSelectFrequentPassenger(idx, e.target.value)
                              }
                              className="w-full rounded-xl border border-gray-300 bg-[#FAF8F5] px-3 py-2 text-xs font-bold text-[#09090B]"
                            >
                              <option value="__NEW__">
                                ➕ Cadastrar novo passageiro na hora (preencher campos abaixo)
                              </option>
                              {frequentPassengers.map((fp) => (
                                <option key={fp.id} value={fp.id}>
                                  👤 {fp.firstName} {fp.lastName} — CPF: {fp.cpf} • Nasc:{" "}
                                  {fp.birthDate}
                                  {fp.passport ? ` • Passaporte: ${fp.passport}` : ""}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Campos Obrigatórios e Opcionais do Passageiro */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-bold text-[#172C3B] mb-1">
                                Nome *
                              </label>
                              <input
                                type="text"
                                required
                                value={pax.firstName}
                                onChange={(e) =>
                                  updatePassengerField(idx, "firstName", e.target.value)
                                }
                                placeholder="Ex: José"
                                className="w-full rounded-xl bg-white border border-gray-300 px-3 py-2 text-xs text-[#09090B]"
                              />
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-bold text-[#172C3B] mb-1">
                                Sobrenome *
                              </label>
                              <input
                                type="text"
                                required
                                value={pax.lastName}
                                onChange={(e) =>
                                  updatePassengerField(idx, "lastName", e.target.value)
                                }
                                placeholder="Ex: Silva"
                                className="w-full rounded-xl bg-white border border-gray-300 px-3 py-2 text-xs text-[#09090B]"
                              />
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-bold text-[#172C3B] mb-1">
                                Data de Nascimento *
                              </label>
                              <input
                                type="date"
                                required
                                value={pax.birthDate}
                                onChange={(e) =>
                                  updatePassengerField(idx, "birthDate", e.target.value)
                                }
                                className="w-full rounded-xl bg-white border border-gray-300 px-2.5 py-2 font-mono text-xs text-[#09090B]"
                              />
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-bold text-[#172C3B] mb-1">
                                CPF *
                              </label>
                              <input
                                type="text"
                                required
                                value={pax.cpf}
                                onChange={(e) =>
                                  updatePassengerField(idx, "cpf", e.target.value)
                                }
                                placeholder="000.000.000-00"
                                className="w-full rounded-xl bg-white border border-gray-300 px-3 py-2 font-mono text-xs text-[#09090B]"
                              />
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-bold text-gray-600 mb-1">
                                E-mail{" "}
                                <span className="font-normal text-gray-400">
                                  (opcional)
                                </span>
                              </label>
                              <input
                                type="email"
                                value={pax.email}
                                onChange={(e) =>
                                  updatePassengerField(idx, "email", e.target.value)
                                }
                                placeholder="passageiro@email.com"
                                className="w-full rounded-xl bg-white border border-gray-300 px-3 py-2 text-xs text-[#09090B]"
                              />
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-bold text-gray-600 mb-1">
                                Celular{" "}
                                <span className="font-normal text-gray-400">
                                  (opcional)
                                </span>
                              </label>
                              <input
                                type="text"
                                value={pax.phone}
                                onChange={(e) =>
                                  updatePassengerField(idx, "phone", e.target.value)
                                }
                                placeholder="(11) 99999-9999"
                                className="w-full rounded-xl bg-white border border-gray-300 px-3 py-2 text-xs text-[#09090B]"
                              />
                            </div>

                            <div className="sm:col-span-6">
                              <label className="block text-[11px] font-bold text-gray-600 mb-1">
                                Passaporte{" "}
                                <span className="font-normal text-gray-400">
                                  (opcional — voos internacionais)
                                </span>
                              </label>
                              <input
                                type="text"
                                value={pax.passport}
                                onChange={(e) => {
                                  const val = e.target.value.toUpperCase();
                                  updatePassengerField(idx, "passport", val);
                                  if (!val.trim()) {
                                    updatePassengerField(idx, "passportExpiry", "");
                                  }
                                }}
                                placeholder="Ex: FP123456"
                                className="w-full rounded-xl bg-white border border-gray-300 px-3 py-2 font-mono text-xs text-[#09090B]"
                              />
                            </div>

                            {pax.passport.trim() !== "" && (
                              <div className="sm:col-span-6">
                                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                                  Data de Vencimento do Passaporte *
                                </label>
                                <input
                                  type="date"
                                  required
                                  value={pax.passportExpiry}
                                  onChange={(e) =>
                                    updatePassengerField(
                                      idx,
                                      "passportExpiry",
                                      e.target.value
                                    )
                                  }
                                  className="w-full rounded-xl bg-white border border-gray-300 px-3 py-2 text-xs text-[#09090B]"
                                />
                              </div>
                            )}

                            <div className="sm:col-span-6 flex items-end">
                              <button
                                type="button"
                                disabled={savingInstantIdx === idx}
                                onClick={() => handleInstantSaveFrequentPassenger(idx)}
                                className="w-full py-2 px-3 rounded-xl bg-[#172C3B] text-[#E8E2D9] font-bold text-xs hover:bg-[#BD9472] hover:text-[#0E1B24] transition"
                              >
                                {savingInstantIdx === idx
                                  ? "Salvando..."
                                  : pax.frequentPassengerId
                                  ? "Atualizar nos Passageiros Frequentes"
                                  : "Salvar nos Passageiros Frequentes Agora"}
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <label className="inline-flex items-center gap-2 text-xs text-[#172C3B] font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pax.saveAsFrequentPassenger}
                                onChange={(e) =>
                                  updatePassengerField(
                                    idx,
                                    "saveAsFrequentPassenger",
                                    e.target.checked
                                  )
                                }
                                className="rounded border-gray-300 text-[#172C3B]"
                              />
                              <span>
                                Salvar/atualizar automaticamente na minha lista de Passageiros Frequentes ao emitir
                              </span>
                            </label>

                            {instantSaveFeedback[idx] && (
                              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                                {instantSaveFeedback[idx]}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Seção 2: Dados do Pagador e Envio do E-Ticket */}
                  <div className="space-y-4 pt-2 border-t border-gray-100">
                    <h2 className="text-lg font-extrabold text-[#172C3B]">
                      2. Contato para Recebimento do Bilhete & Pagador
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-[#172C3B] mb-1">
                          Nome do Responsável Financeiro
                        </label>
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#172C3B] mb-1">
                          CPF do Pagador
                        </label>
                        <input
                          type="text"
                          required
                          value={payerCpf}
                          onChange={(e) => setPayerCpf(e.target.value)}
                          className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#172C3B] mb-1">
                          E-mail (Vinculado ao Seu Dashboard)
                        </label>
                        <input
                          type="email"
                          required
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#172C3B] mb-1">
                          WhatsApp para Receber o E-Ticket
                        </label>
                        <input
                          type="text"
                          required
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Seção 3: Forma de Pagamento Preferida (após emissão do localizador) */}
                  <div className="pt-2 border-t border-gray-100 space-y-2">
                    <label className="block text-xs font-bold text-[#172C3B]">
                      3. Forma de Pagamento Preferida (Cobrança enviada após emissão)
                    </label>
                    <p className="text-[11px] text-gray-500">
                      Nenhum valor é cobrado agora. Nossa equipe gera sua emissão com milhas e envia o localizador oficial junto com os dados para pagamento no seu WhatsApp.
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod("PIX")}
                        className={`p-3.5 rounded-xl border text-left transition ${
                          paymentMethod === "PIX"
                            ? "border-[#BD9472] bg-[#172C3B] text-white"
                            : "border-gray-200 bg-gray-50"
                        }`}
                      >
                        <div className="text-xs font-bold">PIX após Emissão</div>
                        <div className="text-[11px] opacity-80">
                          Enviado no WhatsApp com o Localizador
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod("CREDIT_CARD")}
                        className={`p-3.5 rounded-xl border text-left transition ${
                          paymentMethod === "CREDIT_CARD"
                            ? "border-[#BD9472] bg-[#172C3B] text-white"
                            : "border-gray-200 bg-gray-50"
                        }`}
                      >
                        <div className="text-xs font-bold">Cartão de Crédito</div>
                        <div className="text-[11px] opacity-80">
                          Link enviado após confirmação da tarifa
                        </div>
                      </button>
                    </div>
                  </div>

                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                      {checkoutError}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full py-4 rounded-xl bg-[#BD9472] text-[#0E1B24] font-extrabold text-sm hover:bg-[#D4AF8E] transition shadow-md"
                  >
                    {isOnlyHotelCheckout
                      ? "Enviar Solicitação de Hospedagem →"
                      : checkoutHotel
                      ? "Enviar Solicitação do Pacote (Voo + Hotel) →"
                      : "Enviar Solicitação de Viagem para Emissão →"}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-5 rounded-2xl bg-[#172C3B] text-[#E8E2D9] p-7 border border-[#BD9472]/40 space-y-4 h-fit">
                <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase text-[#BD9472]">
                  <div className="flex items-center gap-2">
                    {isOnlyHotelCheckout ? (
                      <Building2 className="w-4 h-4" />
                    ) : (
                      <Plane className="w-4 h-4" />
                    )}
                    <span>
                      {isOnlyHotelCheckout
                        ? "Resumo da Hospedagem Selecionada"
                        : checkoutHotel
                        ? "Resumo do Pacote (Voo + Hotel)"
                        : "Resumo da Passagem Selecionada"}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[11px] px-2.5 py-1 rounded-lg border ${
                      offerSecondsLeft < 600
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                        : "bg-white/10 border-white/15 text-[#E8E2D9]"
                    }`}
                    title="Validade garantida da oferta para emissão PNR"
                  >
                    Tarifa válida:{" "}
                    {String(Math.floor(offerSecondsLeft / 60)).padStart(2, "0")}:
                    {String(offerSecondsLeft % 60).padStart(2, "0")}
                  </span>
                </div>

                {/* Trecho de Ida (oculto quando Só Hotel) */}
                {!isOnlyHotelCheckout && (
                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono font-bold text-[#BD9472] uppercase">
                      <span>
                        Voo de Ida •{" "}
                        {selectedData?.searchParams?.departureDate || "2026-12-10"}
                      </span>
                      {typeof selectedData?.outboundPrice === "number" && (
                        <span className="text-emerald-300">
                          R$ {selectedData.outboundPrice.toLocaleString("pt-BR")}
                        </span>
                      )}
                    </div>
                    <div className="text-base font-extrabold text-white">
                      {selectedData?.offer
                        ? `${selectedData.offer.originAirport.city} (${selectedData.offer.originAirport.iata}) → ${selectedData.offer.destinationAirport.city} (${selectedData.offer.destinationAirport.iata})`
                        : "São Paulo (GRU) → Rio de Janeiro (GIG)"}
                    </div>
                    <div className="text-xs font-bold text-orange-400">
                      {selectedData?.offer
                        ? `${selectedData.offer.operatingAirlineName} • Voo ${selectedData.offer.flightNumber} • ${selectedData.offer.departureTime} - ${selectedData.offer.arrivalTime}`
                        : "LATAM Airlines (LA3418)"}
                    </div>
                  </div>
                )}

                {/* Trecho de Volta (quando Ida e Volta e não Só Hotel) */}
                {!isOnlyHotelCheckout &&
                  selectedData?.returnOffer &&
                  (() => {
                    const retFrom =
                      selectedData.returnOffer.legDirection === "RETURN"
                        ? selectedData.returnOffer.originAirport
                        : selectedData.returnOffer.destinationAirport;
                    const retTo =
                      selectedData.returnOffer.legDirection === "RETURN"
                        ? selectedData.returnOffer.destinationAirport
                        : selectedData.returnOffer.originAirport;
                    const retFlightCode =
                      selectedData.returnOffer.legDirection === "RETURN"
                        ? selectedData.returnOffer.flightNumber
                        : selectedData.returnOffer.returnFlightNumber ||
                          selectedData.returnOffer.flightNumber;
                    return (
                      <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono font-bold text-[#BD9472] uppercase">
                          <span>
                            Voo de Volta •{" "}
                            {selectedData?.searchParams?.returnDate || ""}
                          </span>
                          {typeof selectedData?.returnPrice === "number" &&
                            selectedData.returnPrice > 0 && (
                              <span className="text-emerald-300">
                                R$ {selectedData.returnPrice.toLocaleString("pt-BR")}
                              </span>
                            )}
                        </div>
                        <div className="text-base font-extrabold text-white">
                          {retFrom.city} ({retFrom.iata}) → {retTo.city} (
                          {retTo.iata})
                        </div>
                        <div className="text-xs font-bold text-orange-400">
                          {selectedData.returnOffer.operatingAirlineName} • Voo{" "}
                          {retFlightCode} •{" "}
                          {selectedData.returnOffer.departureTime} -{" "}
                          {selectedData.returnOffer.arrivalTime}
                        </div>
                      </div>
                    );
                  })()}

                {/* Card de Hospedagem Inclusa / Exclusiva */}
                {checkoutHotel && (
                  <div className="p-3.5 rounded-xl bg-white/10 border border-[#BD9472]/60 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono font-bold text-[#BD9472] uppercase">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5" />
                        <span>
                          {isOnlyHotelCheckout
                            ? "Hospedagem Solicitada"
                            : "Hospedagem no Pacote"}
                        </span>
                      </span>
                      <span className="text-emerald-300">
                        {Number(checkoutHotel.singHotelSaleBrl || 0) > 0
                          ? `R$ ${Number(
                              checkoutHotel.singHotelSaleBrl
                            ).toLocaleString("pt-BR")}`
                          : "Sob cotação B2B"}
                      </span>
                    </div>
                    <div className="text-base font-extrabold text-white">
                      {checkoutHotel.hotelName}
                      {checkoutHotel.stars ? ` (${checkoutHotel.stars}★)` : ""}
                    </div>
                    <div className="text-xs text-[#E8E2D9]/85">
                      Check-in {checkoutHotel.checkInDate} → Check-out{" "}
                      {checkoutHotel.checkOutDate} ({checkoutHotel.nightsCount}{" "}
                      diária{checkoutHotel.nightsCount > 1 ? "s" : ""} •{" "}
                      {checkoutHotel.roomsCount} quarto
                      {checkoutHotel.roomsCount > 1 ? "s" : ""})
                    </div>
                    <div className="text-xs font-semibold text-emerald-300">
                      {checkoutHotel.roomType}
                      {checkoutHotel.breakfastIncluded
                        ? " • ☕ Café incluso"
                        : ""}
                      {checkoutHotel.freeCancellation
                        ? " • ✓ Cancelamento grátis"
                        : ""}
                    </div>
                    {checkoutHotel.notes && (
                      <div className="text-[11px] text-[#E8E2D9]/75 pt-1 border-t border-white/10">
                        Obs.: {checkoutHotel.notes}
                      </div>
                    )}
                  </div>
                )}

                <div className="text-xs text-[#BD9472] font-semibold">
                  {isOnlyHotelCheckout
                    ? `Hóspedes na reserva: ${passengersDetails.length} viajante(s)`
                    : `Passageiros no bilhete: ${passengersDetails.length} viajante(s)`}
                </div>

                {!isOnlyHotelCheckout && (
                  <div className="p-3 rounded-xl bg-white/10 border border-white/15 text-xs space-y-1">
                    <div className="font-extrabold text-[#BD9472] uppercase tracking-wider text-[10px]">
                      🧳 Franquia de Bagagem Inclusa na Tarifa
                    </div>
                    <div className="font-semibold text-white">
                      {selectedData?.baggageSummary ||
                        selectedData?.offer?.baggageIncluded ||
                        "1 item pessoal + 1 mala de mão (até 10kg) — sem mala despachada inclusa"}
                    </div>
                  </div>
                )}

                {selectedData?.baggageExtras &&
                  (selectedData.baggageExtras.extraCheckedBags > 0 ||
                    selectedData.baggageExtras.specialBags > 0) && (
                    <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/50 text-xs space-y-1.5 text-amber-100">
                      <div className="font-extrabold text-amber-300 uppercase tracking-wide text-[10px]">
                        ⚠ Bagagem Avulsa Solicitada (Não Inclusa no Total)
                      </div>
                      {selectedData.baggageExtras.extraCheckedBags > 0 && (
                        <div className="font-semibold text-white">
                          • {selectedData.baggageExtras.extraCheckedBags}x Mala(s) Despachada(s) 23kg
                        </div>
                      )}
                      {selectedData.baggageExtras.specialBags > 0 && (
                        <div className="font-semibold text-white">
                          • {selectedData.baggageExtras.specialBags}x Bagagem(ns) Especial(is)
                        </div>
                      )}
                      <p className="text-[11px] leading-relaxed text-amber-100/95 pt-1 border-t border-amber-400/30">
                        O valor da mala avulsa <strong>não está incluso</strong> neste total. Avaliaremos a disponibilidade junto à companhia aérea para imputar no valor final — <strong>sem possibilidade de desistência após a emissão</strong>. Se preferir, você poderá adquirir posteriormente direto na companhia aérea.
                      </p>
                    </div>
                  )}

                {/* Cupom de Desconto */}
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#BD9472]">
                    Cupom de Desconto (ex.: SINGSHOW50)
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Digite o código"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      className="flex-1 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-xs font-mono text-white placeholder:text-white/50 uppercase focus:outline-none focus:border-[#BD9472]"
                    />
                    <button
                      type="button"
                      disabled={validatingCoupon}
                      onClick={handleApplyCoupon}
                      className="px-3.5 py-2 rounded-xl bg-[#BD9472] text-[#0E1B24] font-extrabold text-xs hover:bg-[#D4AF8E] transition disabled:opacity-50"
                    >
                      {validatingCoupon ? "..." : "Aplicar"}
                    </button>
                  </div>
                  {couponError && (
                    <div className="text-[11px] text-red-300">{couponError}</div>
                  )}
                  {appliedCoupon && (
                    <div className="flex items-center justify-between text-[11px] text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 rounded-lg px-2.5 py-1.5">
                      <span>
                        ✓ <strong>{appliedCoupon.code}</strong> (-R${" "}
                        {appliedCoupon.discountAmount.toLocaleString("pt-BR")})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null);
                          setCouponInput("");
                        }}
                        className="underline text-white/80 hover:text-white"
                      >
                        Remover
                      </button>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-white/10 space-y-2 text-xs">
                  {!isOnlyHotelCheckout && (
                    <div className="flex justify-between">
                      <span>
                        {checkoutHotel
                          ? "Referência Cia Aérea + Hotel:"
                          : "Preço no site oficial da Cia Aérea:"}
                      </span>
                      <span className="line-through text-red-300">
                        R${" "}
                        {(
                          selectedData?.offer?.airlineDirectComparison?.[0]
                            ?.directWebsitePriceTotal || 2190
                        ).toLocaleString("pt-BR")}
                      </span>
                    </div>
                  )}
                  {checkoutHotel && !isOnlyHotelCheckout && (
                    <>
                      <div className="flex justify-between text-[#E8E2D9]/85">
                        <span>Passagens Aéreas Sing:</span>
                        <span className="font-mono font-bold">
                          R${" "}
                          {Number(
                            selectedData?.baseFlightPrice || 0
                          ).toLocaleString("pt-BR")}
                        </span>
                      </div>
                      <div className="flex justify-between text-emerald-300">
                        <span>
                          Hospedagem ({checkoutHotel.nightsCount} diária
                          {checkoutHotel.nightsCount > 1 ? "s" : ""}):
                        </span>
                        <span className="font-mono font-bold">
                          {Number(checkoutHotel.singHotelSaleBrl || 0) > 0
                            ? `R$ ${Number(
                                checkoutHotel.singHotelSaleBrl
                              ).toLocaleString("pt-BR")}`
                            : "Sob cotação B2B"}
                        </span>
                      </div>
                    </>
                  )}
                  {appliedCoupon && (
                    <div className="flex justify-between text-emerald-300 font-semibold">
                      <span>Desconto Cupom ({appliedCoupon.code}):</span>
                      <span>
                        -R$ {appliedCoupon.discountAmount.toLocaleString("pt-BR")}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-extrabold text-[#BD9472]">
                    <span>Total Final Sing Viagens:</span>
                    <span>
                      {isOnlyHotelCheckout &&
                      Number(
                        selectedData?.offer?.pricingBreakdown
                          ?.singFinalSalePriceTotal || 0
                      ) === 0
                        ? "Sob cotação B2B"
                        : `R$ ${Math.max(
                            50,
                            (selectedData?.offer?.pricingBreakdown
                              ?.singFinalSalePriceTotal || 1842.5) -
                              (appliedCoupon?.discountAmount || 0)
                          ).toLocaleString("pt-BR")}`}
                    </span>
                  </div>
                  {(() => {
                    const ciaTotal = Number(
                      selectedData?.offer?.airlineDirectComparison?.[0]
                        ?.directWebsitePriceTotal || 0
                    );
                    const finalSing = Math.max(
                      50,
                      (selectedData?.offer?.pricingBreakdown?.singFinalSalePriceTotal ||
                        1842.5) - (appliedCoupon?.discountAmount || 0)
                    );
                    const eco = Math.max(0, Math.round(ciaTotal - finalSing));
                    const pct = ciaTotal > 0 ? Math.round((eco / ciaTotal) * 100) : 0;
                    if (eco <= 0) return null;
                    return (
                      <div className="mt-2 p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/45 flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-emerald-300 uppercase">
                          Sua Economia na Sing:
                        </span>
                        <span className="font-mono text-sm font-extrabold text-emerald-300">
                          R$ {eco.toLocaleString("pt-BR")}
                          {pct > 0 && (
                            <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-200">
                              -{pct}%
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          )
        ) : (
          <div className="rounded-2xl bg-white border border-gray-200 p-8 max-w-3xl mx-auto space-y-6">
            <h2 className="text-xl font-extrabold text-[#172C3B] flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#BD9472]" />
              <span>Agendar Atendimento Online com Especialista Sing</span>
            </h2>
            {scheduleConfirmed ? (
              <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
                <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
                <div className="font-bold text-[#172C3B]">
                  Horário Reservado na Agenda Sing!
                </div>
                <p className="text-xs text-gray-600">
                  Enviamos o link da videochamada / confirmação de WhatsApp para o seu e-mail.
                </p>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setScheduleConfirmed(true);
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#172C3B] mb-1">
                      Escolha a Data
                    </label>
                    <input
                      type="date"
                      defaultValue="2026-11-18"
                      required
                      className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#172C3B] mb-1">
                      Escolha o Horário Disponível
                    </label>
                    <select className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm">
                      <option>10:00 — Consultoria Passagens para Shows & Eventos</option>
                      <option>14:30 — Emissão Internacional & Executiva</option>
                      <option>16:00 — Passagens para Grupos & Equipes</option>
                      <option>19:00 — Horário Especial Noturno</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-3.5 rounded-xl bg-[#172C3B] text-[#E8E2D9] font-bold text-sm hover:bg-[#BD9472] hover:text-[#0E1B24] transition"
                >
                  Confirmar Agendamento Online
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Modal de Ciência e Consentimento ANAC antes da Emissão */}
      {showAnacConsentModal && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border-2 border-[#BD9472] shadow-2xl overflow-hidden animate-fade-up">
            <div className="bg-[#172C3B] text-white px-6 py-4 flex items-center justify-between border-b border-[#BD9472]/40">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-widest text-[#BD9472] font-bold">
                    Termo de Ciência Obrigatório
                  </div>
                  <h3 className="text-base font-extrabold text-white">
                    {isOnlyHotelCheckout
                      ? "ATENÇÃO — Condições de Reserva de Hospedagem"
                      : "ATENÇÃO — Normas da ANAC e Regras Tarifárias"}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAnacConsentModal(false)}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs sm:text-sm text-zinc-700 leading-relaxed">
              {isOnlyHotelCheckout ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-2.5">
                  <p>
                    Nenhum valor é cobrado neste momento. Nossa equipe validará a{" "}
                    <strong>disponibilidade imediata do quarto</strong> e as{" "}
                    <strong>condições de cancelamento</strong> da tarifa junto ao
                    hotel/consolidadora antes de enviar o link ou PIX de pagamento
                    no seu WhatsApp.
                  </p>
                  <p>
                    Após a confirmação e pagamento da reserva, eventuais
                    alterações ou cancelamentos seguirão estritamente a{" "}
                    <strong>política da tarifa escolhida na hospedagem</strong>.
                  </p>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-2.5">
                  <p>
                    De acordo com as <strong>resoluções e normas da ANAC</strong>{" "}
                    (Agência Nacional de Aviação Civil), a compra da passagem
                    aérea só poderá ser{" "}
                    <strong>cancelada sem nenhum custo</strong> em até{" "}
                    <strong>24 (vinte e quatro) horas</strong> a partir do
                    recebimento do comprovante da emissão, inclusive em caso de{" "}
                    <strong>informações incorretas fornecidas</strong> no
                    preenchimento dos dados dos passageiros.
                  </p>
                  <p>
                    <strong>Após este prazo de 24 horas</strong>, serão seguidas
                    integralmente as regras da{" "}
                    <strong>
                      classe tarifária e do tipo de passagem adquirida
                    </strong>{" "}
                    fornecidas pela companhia aérea emissora (sujeitas a multas,
                    diferenças tarifárias ou restrições de reembolso),{" "}
                    <strong>não sendo mais possível reverter a emissão</strong>.
                  </p>
                  {checkoutHotel && (
                    <p>
                      Para a <strong>hospedagem inclusa no pacote</strong>, a
                      política de cancelamento e disponibilidade será confirmada
                      com você antes do pagamento.
                    </p>
                  )}
                </div>
              )}

              <div className="text-xs text-zinc-500">
                Antes de concluir, certifique-se de que nome, sobrenome, data de
                nascimento, CPF e eventual passaporte/validade conferem
                exatamente com os documentos oficiais dos viajantes.
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAF8F5] border border-gray-200 hover:border-[#BD9472] cursor-pointer transition">
                <input
                  type="checkbox"
                  checked={anacConsentChecked}
                  onChange={(e) => setAnacConsentChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#172C3B] rounded cursor-pointer shrink-0"
                />
                <span className="text-xs font-semibold text-[#172C3B]">
                  {isOnlyHotelCheckout
                    ? "Li e concordo com as condições da solicitação de hospedagem e confirmo que os dados dos hóspedes estão corretos."
                    : "Li, compreendi e concordo com as normas da ANAC, assumindo ciência do prazo de 24 horas para cancelamento sem custos e das regras da tarifa após esse período."}
                </span>
              </label>

              <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAnacConsentModal(false)}
                  className="flex-1 py-3 px-4 rounded-xl border border-gray-300 text-zinc-700 font-bold text-xs hover:bg-gray-50 transition"
                >
                  Revisar Dados
                </button>
                <button
                  type="button"
                  disabled={!anacConsentChecked || submittingOrder}
                  onClick={executeCreateOrder}
                  className={`flex-1 py-3 px-4 rounded-xl font-extrabold text-xs transition shadow-md ${
                    anacConsentChecked && !submittingOrder
                      ? "bg-[#BD9472] text-[#0E1B24] hover:bg-[#D4AF8E] cursor-pointer"
                      : "bg-gray-200 text-gray-400 cursor-not-allowed shadow-none"
                  }`}
                >
                  {submittingOrder
                    ? "Registrando Solicitação..."
                    : "Concordar e Enviar Solicitação"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showVoucherModal && confirmedOrder && (
        <TicketVoucherModal
          order={confirmedOrder}
          onClose={() => setShowVoucherModal(false)}
        />
      )}
    </div>
  );
}
