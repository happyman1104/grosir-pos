import Decimal from "decimal.js";
import type {
  FulfillmentType,
  OnlineOrderStatus,
  PaymentMethod,
} from "@/types/enums";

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
 * Menyamarkan nama pelanggan untuk tampilan pelacakan publik tanpa token.
 */
export function maskCustomerName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "***";
  return words
    .map((word) => {
      if (word.length <= 1) return "*";
      return `${word[0]}${"*".repeat(Math.min(4, word.length - 1))}`;
    })
    .join(" ");
}

/**
 * Menyamarkan nomor telepon untuk tampilan pelacakan publik tanpa token.
 */
export function maskPhoneNumber(phone: string): string {
  const cleaned = phone.trim();
  if (cleaned.length <= 4) return "****";
  return `*****${cleaned.slice(-3)}`;
}

/**
 * Menyamarkan alamat pengiriman untuk tampilan pelacakan publik tanpa token.
 */
export function maskDeliveryAddress(address: string | null): string | null {
  if (!address || !address.trim()) return null;
  return "Alamat disembunyikan (buka tautan pelacakan asli atau masuk akun)";
}

/**
 * Memformat angka stok untuk pesan error/informasi agar pecahan timbangan
 * tidak membulat menyesatkan ke bilangan bulat lebih besar.
 */
export function formatStockQtyDisplay(
  qty: Decimal | string | number,
  isWeighable = false,
): string {
  const dec = qty instanceof Decimal ? qty : new Decimal(qty);
  if (!isWeighable) {
    return dec.floor().toFixed(0);
  }
  const fixed = dec.toDecimalPlaces(3, Decimal.ROUND_DOWN).toFixed(3);
  return fixed.replace(/\.?0+$/, "");
}

/**
 * Mengubah nomor WA lokal (08xx) ke format internasional (628xx) untuk tautan wa.me.
 * Menolak nomor telepon kabel Indonesia (non-08/628) dan panjang di luar rentang E.164.
 */
export function normalizeWhatsappNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;

  let normalized = digits;
  if (digits.startsWith("0")) {
    normalized = `62${digits.slice(1)}`;
  } else if (digits.startsWith("8")) {
    normalized = `62${digits}`;
  }

  if (normalized.startsWith("62") && !normalized.startsWith("628")) {
    return null;
  }
  if (normalized.length < 10 || normalized.length > 15) {
    return null;
  }
  return normalized;
}

export type StoreWhatsappSource =
  | "STORE_ONLINE_WA"
  | "STORE_PHONE"
  | "TENANT_PHONE"
  | "NONE";

export interface ResolvedStoreWhatsapp {
  raw: string | null;
  normalized: string | null;
  source: StoreWhatsappSource;
}

/**
 * Memilih nomor WA aktif untuk etalase online secara berurutan:
 * WA khusus cabang -> telepon cabang (jika nomor seluler) -> telepon Profil Usaha.
 */
export function resolveStoreWhatsapp(params: {
  storeOnlineWhatsapp?: string | null;
  storePhone?: string | null;
  tenantPhone?: string | null;
}): ResolvedStoreWhatsapp {
  const candidates: Array<{
    value: string | null | undefined;
    source: Exclude<StoreWhatsappSource, "NONE">;
  }> = [
    { value: params.storeOnlineWhatsapp, source: "STORE_ONLINE_WA" },
    { value: params.storePhone, source: "STORE_PHONE" },
    { value: params.tenantPhone, source: "TENANT_PHONE" },
  ];

  for (const candidate of candidates) {
    const raw = candidate.value?.trim();
    if (!raw) continue;
    const normalized = normalizeWhatsappNumber(raw);
    if (normalized) {
      return { raw, normalized, source: candidate.source };
    }
  }

  return { raw: null, normalized: null, source: "NONE" };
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

export function getPaymentMethodLabel(
  paymentMethod: PaymentMethod,
  fulfillmentType?: FulfillmentType,
): string {
  switch (paymentMethod) {
    case "CASH":
      return fulfillmentType === "PICKUP" ? "Bayar di Toko" : "COD (Tunai)";
    case "QRIS":
      return "QRIS";
    case "TRANSFER":
      return "Transfer Bank";
    default:
      return paymentMethod;
  }
}
