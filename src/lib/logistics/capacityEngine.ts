/**
 * Motor de Capacidade Logística (Passageiros vs. Bagagens e Instrumentos/Carga) — v5.0.0
 * Avalia lotação de assentos e capacidade de carga SEPARADAMENTE, conforme Seção 7.2.
 */

import type {
  GroundVehicleTypeItem,
  InstrumentEquipmentItem,
  VehicleAllocationResult,
} from "@/lib/logistics/types";

export const STANDARD_CHECKED_BAG_VOLUME_M3 = 0.12;
export const STANDARD_CHECKED_BAG_WEIGHT_KG = 20;
export const SPECIAL_BAG_VOLUME_M3 = 0.30;
export const SPECIAL_BAG_WEIGHT_KG = 25;

export interface CargoRequirements {
  passengersCount: number;
  checkedBagsCount: number;
  specialBagsCount: number;
  instruments: InstrumentEquipmentItem[];
}

export interface ComputedCargoDemand {
  requiredPassengers: number;
  requiredBags: number;
  requiredVolumeM3: number;
  requiredWeightKg: number;
  instrumentsCount: number;
  hasBulkyInstruments: boolean;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function resolveInstrumentUnitVolumeM3(item: InstrumentEquipmentItem): number {
  if (Number(item.unitVolumeM3 || 0) > 0) {
    return Number(item.unitVolumeM3);
  }
  const l = Number(item.lengthCm || 0);
  const w = Number(item.widthCm || 0);
  const h = Number(item.heightCm || 0);
  if (l > 0 && w > 0 && h > 0) {
    return (l * w * h) / 1_000_000;
  }
  // Fallback conservador para instrumento musical em case rígido se dimensões omitidas
  return 0.25;
}

export function computeTotalCargoDemand(req: CargoRequirements): ComputedCargoDemand {
  const pax = Math.max(1, Math.floor(Number(req.passengersCount) || 1));
  const checkedBags = Math.max(0, Math.floor(Number(req.checkedBagsCount) || 0));
  const specialBags = Math.max(0, Math.floor(Number(req.specialBagsCount) || 0));
  const instruments = Array.isArray(req.instruments) ? req.instruments : [];

  let instrumentsVolumeM3 = 0;
  let instrumentsWeightKg = 0;
  let instrumentsCount = 0;

  for (const inst of instruments) {
    const qty = Math.max(0, Math.floor(Number(inst.quantity) || 0));
    if (qty <= 0) continue;
    instrumentsCount += qty;
    instrumentsVolumeM3 += qty * resolveInstrumentUnitVolumeM3(inst);
    instrumentsWeightKg += qty * Math.max(0, Number(inst.unitWeightKg || 15));
  }

  const bagsVolumeM3 =
    checkedBags * STANDARD_CHECKED_BAG_VOLUME_M3 +
    specialBags * SPECIAL_BAG_VOLUME_M3;
  const bagsWeightKg =
    checkedBags * STANDARD_CHECKED_BAG_WEIGHT_KG +
    specialBags * SPECIAL_BAG_WEIGHT_KG;

  const totalVol = round2(bagsVolumeM3 + instrumentsVolumeM3);
  const totalKg = round2(bagsWeightKg + instrumentsWeightKg);
  const hasBulkyInstruments =
    instrumentsCount > 0 && (instrumentsVolumeM3 >= 1.5 || instrumentsWeightKg >= 120);

  return {
    requiredPassengers: pax,
    requiredBags: checkedBags + specialBags,
    requiredVolumeM3: totalVol,
    requiredWeightKg: totalKg,
    instrumentsCount,
    hasBulkyInstruments,
  };
}

/**
 * Calcula a alocação mínima de veículos (único ou múltiplos veículos / apoio de carga — Cenário G)
 * para atender simultaneamente passageiros, bagagens e instrumentos.
 */
export function allocateVehiclesForDemand(params: {
  primaryVehicle: GroundVehicleTypeItem;
  demand: CargoRequirements;
  cargoSupportVehicle?: GroundVehicleTypeItem | null;
  allowMultipleVehicles?: boolean;
  maxVehicles?: number;
}): VehicleAllocationResult {
  const cargo = computeTotalCargoDemand(params.demand);
  const v = params.primaryVehicle;
  const maxVeh = Math.max(1, params.maxVehicles ?? 6);
  const allowMulti = params.allowMultipleVehicles !== false;

  const capPax = Math.max(1, Number(v.passengerCapacity || 1));
  const capBags = Math.max(0, Number(v.checkedBagsCapacity || 0));
  const capVol = Math.max(0, Number(v.cargoVolumeM3 || 0));
  const capKg = Math.max(0, Number(v.cargoWeightKg || 0));

  const neededByPax = Math.ceil(cargo.requiredPassengers / capPax);
  const neededByBags =
    cargo.requiredBags > 0
      ? capBags > 0
        ? Math.ceil(cargo.requiredBags / capBags)
        : 999
      : 1;
  const neededByVol =
    cargo.requiredVolumeM3 > 0
      ? capVol > 0
        ? Math.ceil(cargo.requiredVolumeM3 / capVol)
        : 999
      : 1;
  const neededByKg =
    cargo.requiredWeightKg > 0
      ? capKg > 0
        ? Math.ceil(cargo.requiredWeightKg / capKg)
        : 999
      : 1;

  // Caso 1: apenas o veículo principal (1 ou mais unidades iguais)
  const qtySameVehicle = Math.max(neededByPax, neededByBags, neededByVol, neededByKg);

  // Caso 2 (Cenário G): se o gargalo for carga/instrumentos (e não passageiros) e houver van de carga complementar
  const isCargoBottleneck =
    Math.max(neededByBags, neededByVol, neededByKg) > neededByPax;
  if (
    allowMulti &&
    isCargoBottleneck &&
    params.cargoSupportVehicle &&
    neededByPax <= maxVeh
  ) {
    const support = params.cargoSupportVehicle;
    const remBags = Math.max(0, cargo.requiredBags - neededByPax * capBags);
    const remVol = Math.max(0, cargo.requiredVolumeM3 - neededByPax * capVol);
    const remKg = Math.max(0, cargo.requiredWeightKg - neededByPax * capKg);

    const supByBags =
      remBags > 0
        ? support.checkedBagsCapacity > 0
          ? Math.ceil(remBags / support.checkedBagsCapacity)
          : 999
        : 0;
    const supByVol =
      remVol > 0
        ? support.cargoVolumeM3 > 0
          ? Math.ceil(remVol / support.cargoVolumeM3)
          : 999
        : 0;
    const supByKg =
      remKg > 0
        ? support.cargoWeightKg > 0
          ? Math.ceil(remKg / support.cargoWeightKg)
          : 999
        : 0;

    const supportQty = Math.max(supByBags, supByVol, supByKg);
    if (
      supportQty > 0 &&
      supportQty < 999 &&
      neededByPax + supportQty <= maxVeh &&
      neededByPax + supportQty <= qtySameVehicle
    ) {
      return {
        feasible: true,
        allocations: [
          { vehicle: v, quantity: neededByPax, role: "PASSENGERS_AND_CARGO" },
          { vehicle: support, quantity: supportQty, role: "CARGO_SUPPORT" },
        ],
        totalPassengerCapacity: neededByPax * capPax + supportQty * support.passengerCapacity,
        totalBagsCapacity: neededByPax * capBags + supportQty * support.checkedBagsCapacity,
        totalCargoVolumeM3: round2(neededByPax * capVol + supportQty * support.cargoVolumeM3),
        totalCargoWeightKg: round2(neededByPax * capKg + supportQty * support.cargoWeightKg),
        requiredPassengers: cargo.requiredPassengers,
        requiredBags: cargo.requiredBags,
        requiredVolumeM3: cargo.requiredVolumeM3,
        requiredWeightKg: cargo.requiredWeightKg,
        reasons: [],
      };
    }
  }

  // Validação se 1 ou N unidades do veículo principal atendem
  const reasons: string[] = [];
  if (!allowMulti && qtySameVehicle > 1) {
    if (neededByPax > 1) {
      reasons.push(
        `Lotação excedida: ${cargo.requiredPassengers} passageiros para veículo de ${capPax} lugares.`
      );
    }
    if (neededByBags > 1) {
      reasons.push(
        `Bagagens excedem capacidade: ${cargo.requiredBags} malas para limite de ${capBags}.`
      );
    }
    if (neededByVol > 1) {
      reasons.push(
        `Volume de carga/instrumentos excedido: ${cargo.requiredVolumeM3} m³ para limite de ${capVol} m³.`
      );
    }
    if (neededByKg > 1) {
      reasons.push(
        `Peso de carga/instrumentos excedido: ${cargo.requiredWeightKg} kg para limite de ${capKg} kg.`
      );
    }
    return {
      feasible: false,
      allocations: [{ vehicle: v, quantity: 1, role: "PASSENGERS_AND_CARGO" }],
      totalPassengerCapacity: capPax,
      totalBagsCapacity: capBags,
      totalCargoVolumeM3: capVol,
      totalCargoWeightKg: capKg,
      requiredPassengers: cargo.requiredPassengers,
      requiredBags: cargo.requiredBags,
      requiredVolumeM3: cargo.requiredVolumeM3,
      requiredWeightKg: cargo.requiredWeightKg,
      reasons,
    };
  }

  if (qtySameVehicle > maxVeh || qtySameVehicle >= 999) {
    reasons.push(
      `Veículo "${v.name}" não comporta a carga/lotação exigida mesmo com até ${maxVeh} unidades (volume ${cargo.requiredVolumeM3} m³, peso ${cargo.requiredWeightKg} kg, ${cargo.requiredPassengers} pax).`
    );
    return {
      feasible: false,
      allocations: [{ vehicle: v, quantity: maxVeh, role: "PASSENGERS_AND_CARGO" }],
      totalPassengerCapacity: maxVeh * capPax,
      totalBagsCapacity: maxVeh * capBags,
      totalCargoVolumeM3: round2(maxVeh * capVol),
      totalCargoWeightKg: round2(maxVeh * capKg),
      requiredPassengers: cargo.requiredPassengers,
      requiredBags: cargo.requiredBags,
      requiredVolumeM3: cargo.requiredVolumeM3,
      requiredWeightKg: cargo.requiredWeightKg,
      reasons,
    };
  }

  return {
    feasible: true,
    allocations: [{ vehicle: v, quantity: qtySameVehicle, role: "PASSENGERS_AND_CARGO" }],
    totalPassengerCapacity: qtySameVehicle * capPax,
    totalBagsCapacity: qtySameVehicle * capBags,
    totalCargoVolumeM3: round2(qtySameVehicle * capVol),
    totalCargoWeightKg: round2(qtySameVehicle * capKg),
    requiredPassengers: cargo.requiredPassengers,
    requiredBags: cargo.requiredBags,
    requiredVolumeM3: cargo.requiredVolumeM3,
    requiredWeightKg: cargo.requiredWeightKg,
    reasons: [],
  };
}
