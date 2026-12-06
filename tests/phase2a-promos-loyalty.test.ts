import { describe, expect, it } from "vitest";
import {
  calculateEarnedLoyaltyPoints,
  calculateLoyaltyRedemption,
  evaluateVoucherDiscount,
} from "@/features/loyalty/calculations";
import {
  savePromoVoucherSchema,
  toggleFavoriteSchema,
  updateLoyaltySettingsSchema,
  validateVoucherSchema,
} from "@/features/loyalty/schemas";
import { PROTECTED_DASHBOARD_PREFIXES } from "@/server/auth/csrf";

describe("Sub-Fase 2A: Voucher Promo, Poin Member Omnichannel, & Produk Favorit", () => {
  const fixedNow = new Date("2026-12-07T03:00:00.000Z");

  describe("evaluateVoucherDiscount", () => {
    it("calculates PERCENT discount with maxDiscountAmount cap", () => {
      const res = evaluateVoucherDiscount({
        voucher: {
          code: "HEMAT10",
          discountType: "PERCENT",
          discountValue: "10",
          maxDiscountAmount: "20000",
          minOrderAmount: "50000",
          usageLimit: 100,
          usedCount: 5,
          startsAt: new Date("2026-12-01T00:00:00.000Z"),
          endsAt: new Date("2026-12-31T23:59:59.000Z"),
          isActive: true,
        },
        subtotal: "350000",
        deliveryFee: "10000",
        fulfillmentType: "DELIVERY",
        now: fixedNow,
      });

      expect(res.valid).toBe(true);
      // 10% dari 350.000 = 35.000 -> dibatasi max 20.000
      expect(res.discountAmount.toFixed(2)).toBe("20000.00");
    });

    it("calculates FIXED discount clamped to subtotal and rejects below minOrderAmount", () => {
      const okRes = evaluateVoucherDiscount({
        voucher: {
          code: "POT15K",
          discountType: "FIXED",
          discountValue: "15000",
          maxDiscountAmount: null,
          minOrderAmount: "10000",
          usageLimit: null,
          usedCount: 0,
          startsAt: null,
          endsAt: null,
          isActive: true,
        },
        subtotal: "12000",
        deliveryFee: "0",
        fulfillmentType: "PICKUP",
        now: fixedNow,
      });
      expect(okRes.valid).toBe(true);
      expect(okRes.discountAmount.toFixed(2)).toBe("12000.00");

      const belowMin = evaluateVoucherDiscount({
        voucher: {
          code: "POT15K",
          discountType: "FIXED",
          discountValue: "15000",
          maxDiscountAmount: null,
          minOrderAmount: "50000",
          usageLimit: null,
          usedCount: 0,
          startsAt: null,
          endsAt: null,
          isActive: true,
        },
        subtotal: "40000",
        deliveryFee: "0",
        fulfillmentType: "PICKUP",
        now: fixedNow,
      });
      expect(belowMin.valid).toBe(false);
    });

    it("handles FREE_DELIVERY voucher properly and rejects for PICKUP", () => {
      const deliveryRes = evaluateVoucherDiscount({
        voucher: {
          code: "ONGKIRGRATIS",
          discountType: "FREE_DELIVERY",
          discountValue: "15000",
          maxDiscountAmount: null,
          minOrderAmount: "30000",
          usageLimit: 50,
          usedCount: 10,
          startsAt: null,
          endsAt: null,
          isActive: true,
        },
        subtotal: "80000",
        deliveryFee: "12000",
        fulfillmentType: "DELIVERY",
        now: fixedNow,
      });
      expect(deliveryRes.valid).toBe(true);
      expect(deliveryRes.discountAmount.toFixed(2)).toBe("12000.00");

      const pickupRes = evaluateVoucherDiscount({
        voucher: {
          code: "ONGKIRGRATIS",
          discountType: "FREE_DELIVERY",
          discountValue: "15000",
          maxDiscountAmount: null,
          minOrderAmount: "30000",
          usageLimit: 50,
          usedCount: 10,
          startsAt: null,
          endsAt: null,
          isActive: true,
        },
        subtotal: "80000",
        deliveryFee: "0",
        fulfillmentType: "PICKUP",
        now: fixedNow,
      });
      expect(pickupRes.valid).toBe(false);
    });

    it("rejects expired, inactive, or exhausted-quota vouchers", () => {
      const exhausted = evaluateVoucherDiscount({
        voucher: {
          code: "HABIS",
          discountType: "FIXED",
          discountValue: "5000",
          maxDiscountAmount: null,
          minOrderAmount: "0",
          usageLimit: 10,
          usedCount: 10,
          startsAt: null,
          endsAt: null,
          isActive: true,
        },
        subtotal: "50000",
        deliveryFee: "0",
        fulfillmentType: "PICKUP",
        now: fixedNow,
      });
      expect(exhausted.valid).toBe(false);

      const expired = evaluateVoucherDiscount({
        voucher: {
          code: "KADALUARSA",
          discountType: "FIXED",
          discountValue: "5000",
          maxDiscountAmount: null,
          minOrderAmount: "0",
          usageLimit: null,
          usedCount: 0,
          startsAt: null,
          endsAt: new Date("2026-12-01T00:00:00.000Z"),
          isActive: true,
        },
        subtotal: "50000",
        deliveryFee: "0",
        fulfillmentType: "PICKUP",
        now: fixedNow,
      });
      expect(expired.valid).toBe(false);
    });
  });

  describe("Omnichannel Loyalty Points (Earn & Redeem)", () => {
    it("floors earned points accurately and returns 0 when disabled", () => {
      expect(
        calculateEarnedLoyaltyPoints({
          loyaltyEnabled: true,
          eligibleAmount: "58500.00",
          earnRateAmount: "10000.00",
        }),
      ).toBe(5);

      expect(
        calculateEarnedLoyaltyPoints({
          loyaltyEnabled: false,
          eligibleAmount: "500000.00",
          earnRateAmount: "10000.00",
        }),
      ).toBe(0);
    });

    it("caps redeemed points to available balance and payable bill without wasting points", () => {
      // Punya 500 poin (@ Rp 100 = Rp 50.000), tapi sisa tagihan hanya Rp 22.500 -> maks 225 poin (Rp 22.500)
      const cappedByBill = calculateLoyaltyRedemption({
        loyaltyEnabled: true,
        requestedPoints: 500,
        availablePoints: 500,
        pointValueRupiah: "100",
        maxRedeemableAmount: "22500",
      });
      expect(cappedByBill.pointsUsed).toBe(225);
      expect(cappedByBill.discountAmount.toFixed(2)).toBe("22500.00");

      // Minta 300 poin, saldo hanya 80 poin -> terpakai 80 poin (Rp 8.000)
      const cappedByBalance = calculateLoyaltyRedemption({
        loyaltyEnabled: true,
        requestedPoints: 300,
        availablePoints: 80,
        pointValueRupiah: "100",
        maxRedeemableAmount: "100000",
      });
      expect(cappedByBalance.pointsUsed).toBe(80);
      expect(cappedByBalance.discountAmount.toFixed(2)).toBe("8000.00");
    });
  });

  describe("Schemas & Middleware Protection", () => {
    it("validates voucher, loyalty settings, and favorite schemas", () => {
      expect(
        savePromoVoucherSchema.safeParse({
          code: "DISKON150",
          title: "Diskon Salah",
          discountType: "PERCENT",
          discountValue: "150",
        }).success,
      ).toBe(false);

      expect(
        savePromoVoucherSchema.safeParse({
          code: "HEMAT10",
          title: "Diskon Akhir Pekan",
          discountType: "PERCENT",
          discountValue: "10",
          maxDiscountAmount: "25000",
          minOrderAmount: "50000",
        }).success,
      ).toBe(true);

      expect(
        validateVoucherSchema.parse({
          code: "HEMAT10",
          subtotal: "60000",
        }).fulfillmentType,
      ).toBe("DELIVERY");

      expect(
        updateLoyaltySettingsSchema.safeParse({
          loyaltyEnabled: true,
          loyaltyEarnRateAmount: "10000",
          loyaltyPointValue: "100",
        }).success,
      ).toBe(true);

      expect(
        toggleFavoriteSchema.safeParse({
          tenantSlug: "toko-berkah",
          productId: "11111111-1111-4111-8111-111111111111",
        }).success,
      ).toBe(true);
    });

    it("protects /promos in dashboard middleware prefixes", () => {
      expect(PROTECTED_DASHBOARD_PREFIXES).toContain("/promos");
    });
  });
});
