import Decimal from "decimal.js";
import type { FulfillmentType, PromoDiscountType } from "@/types/enums";

export interface VoucherEvaluationInput {
  code: string;
  discountType: PromoDiscountType;
  discountValue: string | Decimal;
  maxDiscountAmount: string | Decimal | null;
  minOrderAmount: string | Decimal;
  usageLimit: number | null;
  usedCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  isActive: boolean;
}

export interface VoucherEvaluationResult {
  valid: boolean;
  discountAmount: Decimal;
  reason?: string;
}

/**
 * Mengevaluasi kelayakan voucher dan menghitung nilai potongan secara presisi (decimal.js).
 */
export function evaluateVoucherDiscount(params: {
  voucher: VoucherEvaluationInput;
  subtotal: string | Decimal;
  deliveryFee: string | Decimal;
  fulfillmentType: FulfillmentType;
  now?: Date;
}): VoucherEvaluationResult {
  const now = params.now ?? new Date();
  const v = params.voucher;
  const subtotal = Decimal.max(new Decimal(0), new Decimal(params.subtotal));
  const deliveryFee = Decimal.max(
    new Decimal(0),
    new Decimal(params.deliveryFee),
  );

  if (!v.isActive) {
    return {
      valid: false,
      discountAmount: new Decimal(0),
      reason: `Voucher "${v.code}" sedang tidak aktif.`,
    };
  }

  if (v.startsAt && now.getTime() < v.startsAt.getTime()) {
    return {
      valid: false,
      discountAmount: new Decimal(0),
      reason: `Voucher "${v.code}" belum memasuki masa berlaku.`,
    };
  }

  if (v.endsAt && now.getTime() > v.endsAt.getTime()) {
    return {
      valid: false,
      discountAmount: new Decimal(0),
      reason: `Masa berlaku voucher "${v.code}" telah berakhir.`,
    };
  }

  if (v.usageLimit !== null && v.usedCount >= v.usageLimit) {
    return {
      valid: false,
      discountAmount: new Decimal(0),
      reason: `Kuota pemakaian voucher "${v.code}" sudah habis.`,
    };
  }

  const minOrder = new Decimal(v.minOrderAmount);
  if (subtotal.lt(minOrder)) {
    return {
      valid: false,
      discountAmount: new Decimal(0),
      reason: `Minimal belanja untuk voucher "${v.code}" adalah Rp ${Number(minOrder.toFixed(0)).toLocaleString("id-ID")}.`,
    };
  }

  const valueDec = new Decimal(v.discountValue);

  if (v.discountType === "FREE_DELIVERY") {
    if (params.fulfillmentType !== "DELIVERY" || deliveryFee.lte(0)) {
      return {
        valid: false,
        discountAmount: new Decimal(0),
        reason: `Voucher "${v.code}" hanya berlaku untuk pengiriman kurir berbayar.`,
      };
    }
    const cap = valueDec.gt(0) ? valueDec : deliveryFee;
    const discount = Decimal.min(deliveryFee, cap).toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    return { valid: true, discountAmount: discount };
  }

  if (v.discountType === "PERCENT") {
    const pct = Decimal.min(new Decimal(100), Decimal.max(new Decimal(0), valueDec));
    let discount = subtotal
      .mul(pct)
      .div(100)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    if (v.maxDiscountAmount !== null) {
      const cap = Decimal.max(new Decimal(0), new Decimal(v.maxDiscountAmount));
      discount = Decimal.min(discount, cap);
    }
    discount = Decimal.min(subtotal, discount).toDecimalPlaces(2);
    return { valid: true, discountAmount: discount };
  }

  // FIXED nominal discount
  const discount = Decimal.min(
    subtotal,
    Decimal.max(new Decimal(0), valueDec),
  ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return { valid: true, discountAmount: discount };
}

/**
 * Menghitung jumlah poin member yang diperoleh dari total belanja bersih.
 * Contoh: belanja Rp 58.000 dengan tarif Rp 10.000 / poin -> 5 poin.
 */
export function calculateEarnedLoyaltyPoints(params: {
  loyaltyEnabled: boolean;
  eligibleAmount: string | Decimal;
  earnRateAmount: string | Decimal;
}): number {
  if (!params.loyaltyEnabled) return 0;
  const amount = new Decimal(params.eligibleAmount);
  const rate = new Decimal(params.earnRateAmount);
  if (amount.lte(0) || rate.lte(0)) return 0;
  return amount.div(rate).floor().toNumber();
}

/**
 * Menghitung potongan Rupiah saat pelanggan menukar poin member, sekaligus memastikan
 * poin yang terpakai tidak melebihi saldo maupun melebihi tagihan yang tersisa.
 */
export function calculateLoyaltyRedemption(params: {
  loyaltyEnabled: boolean;
  requestedPoints: number;
  availablePoints: number;
  pointValueRupiah: string | Decimal;
  maxRedeemableAmount: string | Decimal;
}): { pointsUsed: number; discountAmount: Decimal } {
  if (!params.loyaltyEnabled) {
    return { pointsUsed: 0, discountAmount: new Decimal(0) };
  }

  const pointVal = new Decimal(params.pointValueRupiah);
  const maxAmt = Decimal.max(
    new Decimal(0),
    new Decimal(params.maxRedeemableAmount),
  );

  if (
    pointVal.lte(0) ||
    maxAmt.lte(0) ||
    params.requestedPoints <= 0 ||
    params.availablePoints <= 0
  ) {
    return { pointsUsed: 0, discountAmount: new Decimal(0) };
  }

  const maxPointsByAmount = maxAmt.div(pointVal).floor().toNumber();
  const pointsUsed = Math.max(
    0,
    Math.min(
      Math.floor(params.requestedPoints),
      Math.floor(params.availablePoints),
      maxPointsByAmount,
    ),
  );

  if (pointsUsed <= 0) {
    return { pointsUsed: 0, discountAmount: new Decimal(0) };
  }

  const discountAmount = Decimal.min(
    maxAmt,
    pointVal.mul(pointsUsed),
  ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return { pointsUsed, discountAmount };
}
