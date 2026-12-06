import { describe, expect, it } from "vitest";
import { calculateMovingAverageCost } from "@/features/inventory/costing";
import {
  calculatePurchaseOrderTotals,
  computeBaseUnitCostFromPurchaseUnit,
  resolvePurchaseReceiveStatus,
  resolveTransferReceiveStatus,
} from "@/features/procurement/calculations";
import {
  cancelPurchaseOrderSchema,
  cancelStockTransferSchema,
  createPurchaseOrderSchema,
  createStockTransferSchema,
  receivePurchaseOrderSchema,
  receiveStockTransferSchema,
  saveSupplierSchema,
} from "@/features/procurement/schemas";
import { PROTECTED_DASHBOARD_PREFIXES } from "@/server/auth/csrf";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";

describe("Sub-Fase 1C: Transfer Stok 2 Tahap (IN_TRANSIT) & Supplier / Purchase Order (PO)", () => {
  describe("Purchase Order Calculations & Moving Average HPP Conversion", () => {
    it("converts purchase unit cost (e.g. Dus isi 40 Pcs) accurately to base unit cost", () => {
      // 1 Dus = 40 Pcs, harga beli Rp 120.000 / Dus -> Rp 3.000 / Pcs
      const baseCost = computeBaseUnitCostFromPurchaseUnit("120000", "40");
      expect(baseCost.toFixed(2)).toBe("3000.00");

      // Integrasi dengan Moving Average HPP: stok lama 60 Pcs @ Rp 2.500 + masuk 40 Pcs @ Rp 3.000
      // = (150.000 + 120.000) / 100 = Rp 2.700,00 / Pcs
      const nextHpp = calculateMovingAverageCost({
        currentTotalQtyBase: "60",
        currentCostPrice: "2500",
        incomingQtyBase: "40",
        incomingUnitCostBase: baseCost.toFixed(2),
      });
      expect(nextHpp.toFixed(2)).toBe("2700.00");
    });

    it("rejects negative purchase unit cost or non-positive factor", () => {
      expect(() => computeBaseUnitCostFromPurchaseUnit("-100", "1")).toThrow();
      expect(() => computeBaseUnitCostFromPurchaseUnit("10000", "0")).toThrow();
    });

    it("computes PO subtotal, clamped discount, tax, and grandTotal with decimal precision", () => {
      const result = calculatePurchaseOrderTotals({
        items: [
          { orderedQty: "5", factorToBase: "40", unitCost: "120000" }, // 600.000
          { orderedQty: "2.5", factorToBase: "1", unitCost: "14500" }, // 36.250
        ],
        discountTotal: "16250",
        taxTotal: "68200",
      });

      expect(result.subtotal.toFixed(2)).toBe("636250.00");
      expect(result.discountTotal.toFixed(2)).toBe("16250.00");
      expect(result.taxTotal.toFixed(2)).toBe("68200.00");
      expect(result.grandTotal.toFixed(2)).toBe("688200.00");
      expect(result.lineTotals.map((d) => d.toFixed(2))).toEqual([
        "600000.00",
        "36250.00",
      ]);
    });

    it("clamps discount so grandTotal never goes below zero", () => {
      const result = calculatePurchaseOrderTotals({
        items: [{ orderedQty: "1", factorToBase: "1", unitCost: "50000" }],
        discountTotal: "999999",
        taxTotal: "0",
      });
      expect(result.discountTotal.toFixed(2)).toBe("50000.00");
      expect(result.grandTotal.toFixed(2)).toBe("0.00");
    });
  });

  describe("Receive Status Resolution (Full vs Partial)", () => {
    it("resolves Transfer status as RECEIVED when all items match sentQty, otherwise PARTIAL_RECEIVED", () => {
      expect(
        resolveTransferReceiveStatus([
          { sentQty: "10", receivedQty: "10" },
          { sentQty: "5.5", receivedQty: "5.5" },
        ]),
      ).toBe("RECEIVED");

      expect(
        resolveTransferReceiveStatus([
          { sentQty: "10", receivedQty: "10" },
          { sentQty: "5", receivedQty: "4" },
        ]),
      ).toBe("PARTIAL_RECEIVED");
    });

    it("resolves Purchase Order status as RECEIVED when cumulative received covers orderedQty", () => {
      expect(
        resolvePurchaseReceiveStatus([
          { orderedQty: "20", totalReceivedQty: "20" },
          { orderedQty: "10", totalReceivedQty: "10" },
        ]),
      ).toBe("RECEIVED");

      expect(
        resolvePurchaseReceiveStatus([
          { orderedQty: "20", totalReceivedQty: "12" },
          { orderedQty: "10", totalReceivedQty: "10" },
        ]),
      ).toBe("PARTIAL_RECEIVED");
    });
  });

  describe("Zod Schema Validation & Route Protection", () => {
    it("validates supplier, transfer, and purchase order schemas cleanly", () => {
      expect(
        saveSupplierSchema.parse({
          name: "  PT Grosir Nusantara  ",
          code: "SUP-01",
          phoneWhatsapp: "08123456789",
          email: "",
        }).name,
      ).toBe("PT Grosir Nusantara");

      expect(
        createStockTransferSchema.safeParse({
          targetStoreId: UUID_1,
          items: [{ productId: UUID_2, qty: "0" }],
        }).success,
      ).toBe(false);

      expect(
        receiveStockTransferSchema.safeParse({
          items: [{ transferItemId: UUID_1, receivedQty: "0" }],
        }).success,
      ).toBe(true);

      expect(
        cancelStockTransferSchema.safeParse({ reason: "ab" }).success,
      ).toBe(false);

      expect(
        createPurchaseOrderSchema.parse({
          supplierId: UUID_1,
          items: [{ productId: UUID_2, orderedQty: "5", unitCost: "15000" }],
        }).submitImmediately,
      ).toBe(true);

      expect(
        receivePurchaseOrderSchema.safeParse({
          items: [{ poItemId: UUID_1, receiveQty: "-1" }],
        }).success,
      ).toBe(false);

      expect(
        cancelPurchaseOrderSchema.safeParse({ reason: "Stok kosong di pemasok" })
          .success,
      ).toBe(true);
    });

    it("protects /transfers, /suppliers, and /purchases in dashboard middleware prefixes", () => {
      expect(PROTECTED_DASHBOARD_PREFIXES).toContain("/transfers");
      expect(PROTECTED_DASHBOARD_PREFIXES).toContain("/suppliers");
      expect(PROTECTED_DASHBOARD_PREFIXES).toContain("/purchases");
    });
  });
});
