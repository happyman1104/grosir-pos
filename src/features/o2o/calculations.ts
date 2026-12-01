import Decimal from "decimal.js";
import type { FulfillmentType, OnlineOrderStatus } from "@/types/enums";

/**
 * Menghitung stok tersedia online (qtyOnHand - reservedQty, minimal 0).
 */
export function computeAvailableOnlineQty(
  qtyOnHand: string | number,
  reservedQty: string | number,
): Decimal {
  const diff = new Decimal(qtyOnHand).sub(new Decimal(reservedQty));
  return diff.gt(0)
    ? diff.toDecimalPlaces(3, Decimal.ROUND_HALF_UP)
    : new Decimal(0);
}

/**
 * Menghitung tarif ongkos kirim efektif untuk layanan DELIVERY vs PICKUP,
 * termasuk evaluasi gratis ongkir otomatis jika subtotal >= freeDeliveryMinAmount.
 */
export function computeOnlineDeliveryFee(params: {
  fulfillmentType: FulfillmentType;
  subtotal: string | number;
  baseDeliveryFee: string | number;
  freeDeliveryMinAmount: string | number | null | undefined;
}): {
  deliveryFee: Decimal;
  isFreeDeliveryApplied: boolean;
  amountToFreeDelivery: Decimal | null;
} {
  if (params.fulfillmentType === "PICKUP") {
    return {
      deliveryFee: new Decimal(0),
      isFreeDeliveryApplied: false,
      amountToFreeDelivery: null,
    };
  }

  const subtotal = new Decimal(params.subtotal);
  const baseFee = new Decimal(params.baseDeliveryFee || 0).toDecimalPlaces(2);

  if (baseFee.lte(0)) {
    return {
      deliveryFee: new Decimal(0),
      isFreeDeliveryApplied: true,
      amountToFreeDelivery: null,
    };
  }

  if (
    params.freeDeliveryMinAmount !== null &&
    params.freeDeliveryMinAmount !== undefined &&
    String(params.freeDeliveryMinAmount).trim() !== ""
  ) {
    const threshold = new Decimal(params.freeDeliveryMinAmount);
    if (threshold.gt(0)) {
      if (subtotal.gte(threshold)) {
        return {
          deliveryFee: new Decimal(0),
          isFreeDeliveryApplied: true,
          amountToFreeDelivery: new Decimal(0),
        };
      }
      return {
        deliveryFee: baseFee,
        isFreeDeliveryApplied: false,
        amountToFreeDelivery: threshold.sub(subtotal).toDecimalPlaces(2),
      };
    }
  }

  return {
    deliveryFee: baseFee,
    isFreeDeliveryApplied: false,
    amountToFreeDelivery: null,
  };
}

/**
 * Memvalidasi transisi status pesanan O2O yang sah agar tidak melompat atau rusak.
 */
export function isValidOrderStatusTransition(params: {
  currentStatus: OnlineOrderStatus;
  nextStatus: OnlineOrderStatus;
  fulfillmentType: FulfillmentType;
}): boolean {
  const { currentStatus, nextStatus, fulfillmentType } = params;

  if (currentStatus === "COMPLETED" || currentStatus === "CANCELLED") {
    return false;
  }

  if (nextStatus === "CANCELLED") {
    return true;
  }

  switch (currentStatus) {
    case "NEW":
      return nextStatus === "CONFIRMED";
    case "CONFIRMED":
      return (
        nextStatus === "PREPARING" ||
        (fulfillmentType === "DELIVERY" && nextStatus === "OUT_FOR_DELIVERY") ||
        (fulfillmentType === "PICKUP" && nextStatus === "READY_FOR_PICKUP")
      );
    case "PREPARING":
      return (
        (fulfillmentType === "DELIVERY" && nextStatus === "OUT_FOR_DELIVERY") ||
        (fulfillmentType === "PICKUP" && nextStatus === "READY_FOR_PICKUP")
      );
    case "OUT_FOR_DELIVERY":
      return fulfillmentType === "DELIVERY" && nextStatus === "COMPLETED";
    case "READY_FOR_PICKUP":
      return fulfillmentType === "PICKUP" && nextStatus === "COMPLETED";
    default:
      return false;
  }
}

/**
 * Menyamarkan nomor telepon untuk tampilan pelacakan publik tanpa token.
 */
export function maskPhoneNumber(phone: string): string {
  const cleaned = phone.trim();
  if (cleaned.length <= 6) return "****";
  return `${cleaned.slice(0, 4)}****${cleaned.slice(-3)}`;
}

/**
 * Menyamarkan alamat pengiriman untuk tampilan pelacakan publik tanpa token.
 */
export function maskDeliveryAddress(address: string | null): string | null {
  if (!address) return null;
  const trimmed = address.trim();
  if (trimmed.length <= 14) return "*** (Alamat disembunyikan)";
  return `${trimmed.slice(0, 12)}... (Buka tautan pelacakan asli untuk alamat lengkap)`;
}

/**
 * Mengubah nomor WA lokal (08xx) ke format internasional (628xx) untuk tautan wa.me.
 */
export function normalizeWhatsappNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export function getOnlineOrderStatusLabel(status: OnlineOrderStatus): string {
  switch (status) {
    case "NEW":
      return "Pesanan Baru";
    case "CONFIRMED":
      return "Dikonfirmasi Toko";
    case "PREPARING":
      return "Sedang Disiapkan";
    case "OUT_FOR_DELIVERY":
      return "Sedang Diantar Kurir";
    case "READY_FOR_PICKUP":
      return "Siap Diambil di Toko";
    case "COMPLETED":
      return "Selesai";
    case "CANCELLED":
      return "Dibatalkan";
    default:
      return status;
  }
}
