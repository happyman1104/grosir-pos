import Decimal from "decimal.js";
import type { FulfillmentType } from "@/types/enums";

const EARTH_RADIUS_KM = 6371;

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export function parseCoordinateValue(
  value: string | number | Decimal | null | undefined,
): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(num)) return null;
  return num;
}

export function isValidGeoPoint(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): boolean {
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return false;
  }
  return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}

/**
 * Menghitung jarak lurus (great-circle) dalam kilometer menggunakan rumus Haversine.
 * Hasil dibulatkan hingga 2 angka desimal (presisi ~10 meter).
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (!isValidGeoPoint(lat1, lng1) || !isValidGeoPoint(lat2, lng2)) {
    throw new Error("Koordinat lokasi tidak valid.");
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const radLat1 = toRad(lat1);
  const radLat2 = toRad(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(radLat1) *
      Math.cos(radLat2) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  const km = EARTH_RADIUS_KM * c;

  return Math.round(km * 100) / 100;
}

export interface DistanceDeliveryFeeInput {
  fulfillmentType: FulfillmentType;
  subtotal: string | number | Decimal;
  baseDeliveryFee: string | number | Decimal;
  deliveryFeePerKm?: string | number | Decimal | null;
  maxDeliveryRadiusKm?: string | number | Decimal | null;
  freeDeliveryMinAmount?: string | number | Decimal | null;
  distanceKm?: number | null;
}

export interface DistanceDeliveryFeeResult {
  fee: Decimal;
  distanceKm: number | null;
  isDistanceBased: boolean;
  isFreeDelivery: boolean;
  outOfRange: boolean;
  maxDeliveryRadiusKm: number | null;
}

export function computeDistanceDeliveryFee(
  input: DistanceDeliveryFeeInput,
): DistanceDeliveryFeeResult {
  const normalizedDistance =
    typeof input.distanceKm === "number" &&
    Number.isFinite(input.distanceKm) &&
    input.distanceKm >= 0
      ? Math.round(input.distanceKm * 100) / 100
      : null;

  const maxRadiusNum = parseCoordinateValue(input.maxDeliveryRadiusKm);
  const normalizedMaxRadius =
    maxRadiusNum !== null && maxRadiusNum > 0
      ? Math.round(maxRadiusNum * 100) / 100
      : null;

  if (input.fulfillmentType === "PICKUP") {
    return {
      fee: new Decimal(0),
      distanceKm: normalizedDistance,
      isDistanceBased: false,
      isFreeDelivery: true,
      outOfRange: false,
      maxDeliveryRadiusKm: normalizedMaxRadius,
    };
  }

  const outOfRange =
    normalizedDistance !== null &&
    normalizedMaxRadius !== null &&
    normalizedDistance > normalizedMaxRadius;

  const subtotalDec = new Decimal(input.subtotal || 0);
  const baseFeeDec = Decimal.max(0, new Decimal(input.baseDeliveryFee || 0));
  const perKmDec =
    input.deliveryFeePerKm !== null &&
    input.deliveryFeePerKm !== undefined &&
    input.deliveryFeePerKm !== ""
      ? Decimal.max(0, new Decimal(input.deliveryFeePerKm))
      : new Decimal(0);

  const isDistanceBased = normalizedDistance !== null && perKmDec.gt(0);

  if (
    input.freeDeliveryMinAmount !== null &&
    input.freeDeliveryMinAmount !== undefined &&
    input.freeDeliveryMinAmount !== ""
  ) {
    const freeThreshold = new Decimal(input.freeDeliveryMinAmount);
    if (freeThreshold.gt(0) && subtotalDec.gte(freeThreshold)) {
      return {
        fee: new Decimal(0),
        distanceKm: normalizedDistance,
        isDistanceBased,
        isFreeDelivery: true,
        outOfRange,
        maxDeliveryRadiusKm: normalizedMaxRadius,
      };
    }
  }

  const computedFee = isDistanceBased
    ? baseFeeDec
        .plus(new Decimal(normalizedDistance).mul(perKmDec))
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    : baseFeeDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    fee: computedFee,
    distanceKm: normalizedDistance,
    isDistanceBased,
    isFreeDelivery: computedFee.eq(0),
    outOfRange,
    maxDeliveryRadiusKm: normalizedMaxRadius,
  };
}

export interface StoreWithGeo {
  id: string;
  latitude?: string | number | null;
  longitude?: string | number | null;
}

export interface StoreDistanceEntry<T extends StoreWithGeo> {
  store: T;
  distanceKm: number | null;
}

/**
 * Mengurutkan dan menemukan cabang terdekat dari koordinat pengguna.
 * Cabang tanpa koordinat tetap disertakan dengan distanceKm = null di bagian akhir.
 */
export function rankStoresByDistance<T extends StoreWithGeo>(
  userLat: number,
  userLng: number,
  stores: T[],
): {
  nearest: StoreDistanceEntry<T> | null;
  ranked: StoreDistanceEntry<T>[];
} {
  if (!isValidGeoPoint(userLat, userLng)) {
    return {
      nearest: null,
      ranked: stores.map((store) => ({ store, distanceKm: null })),
    };
  }

  const entries: StoreDistanceEntry<T>[] = stores.map((store) => {
    const lat = parseCoordinateValue(store.latitude);
    const lng = parseCoordinateValue(store.longitude);
    if (isValidGeoPoint(lat, lng)) {
      return {
        store,
        distanceKm: calculateHaversineDistanceKm(
          userLat,
          userLng,
          lat as number,
          lng as number,
        ),
      };
    }
    return { store, distanceKm: null };
  });

  const ranked = [...entries].sort((a, b) => {
    if (a.distanceKm === null && b.distanceKm === null) return 0;
    if (a.distanceKm === null) return 1;
    if (b.distanceKm === null) return -1;
    return a.distanceKm - b.distanceKm;
  });

  const nearest =
    ranked.length > 0 && ranked[0].distanceKm !== null ? ranked[0] : null;

  return { nearest, ranked };
}

export function formatDistanceKm(distanceKm: number | string | null | undefined): string {
  const num = parseCoordinateValue(distanceKm);
  if (num === null) return "";
  if (num < 1) {
    return `${Math.round(num * 1000)} m`;
  }
  return `${num.toFixed(num >= 10 ? 1 : 2).replace(/\.00$/, "")} km`;
}

export function buildOsmEmbedUrl(latitude: number, longitude: number): string {
  const delta = 0.005;
  const minLng = (longitude - delta).toFixed(6);
  const minLat = (latitude - delta).toFixed(6);
  const maxLng = (longitude + delta).toFixed(6);
  const maxLat = (latitude + delta).toFixed(6);
  const latStr = latitude.toFixed(6);
  const lngStr = longitude.toFixed(6);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${minLng}%2C${minLat}%2C${maxLng}%2C${maxLat}&layer=mapnik&marker=${latStr}%2C${lngStr}`;
}

export function buildGoogleMapsUrl(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}
