import { describe, expect, it } from "vitest";
import {
  calculateCartLine,
  calculateCartTotals,
} from "@/features/pos/calculations";

describe("POS Cart Calculations", () => {
  it("calculates wholesale tier savings, base qty, and line total accurately", () => {
    const line = calculateCartLine({
      product: {
        priceTiers: [
          {
            id: "tier-1",
            storeId: null,
            productId: "p1",
            productUnitId: "u-dus",
            minQty: "5.000",
            maxQty: null,
            price: "115000.00",
            tierLabel: "Partai >= 5 Dus",
            isActive: true,
          },
        ],
      },
      unit: {
        id: "u-dus",
        sellPrice: "120000.00",
        factorToBase: "40.000",
      },
      qty: "6",
      discountAmount: "5000",
    });

    expect(line.qtyBase.toFixed(3)).toBe("240.000");
    expect(line.effectiveUnitPrice.toFixed(2)).toBe("115000.00");
    expect(line.appliedTierLabel).toBe("Partai >= 5 Dus");
    expect(line.grossLineTotal.toFixed(2)).toBe("690000.00");
    expect(line.discountAmount.toFixed(2)).toBe("5000.00");
    expect(line.lineTotal.toFixed(2)).toBe("685000.00");
    expect(line.savingsFromTier.toFixed(2)).toBe("30000.00");
  });

  it("clamps excessive or negative discounts safely", () => {
    const overDiscount = calculateCartLine({
      product: { priceTiers: [] },
      unit: { id: "u1", sellPrice: "10000.00", factorToBase: "1.000" },
      qty: "2",
      discountAmount: "999999",
    });
    expect(overDiscount.discountAmount.toFixed(2)).toBe("20000.00");
    expect(overDiscount.lineTotal.toFixed(2)).toBe("0.00");

    const negDiscount = calculateCartLine({
      product: { priceTiers: [] },
      unit: { id: "u1", sellPrice: "10000.00", factorToBase: "1.000" },
      qty: "2",
      discountAmount: "-500",
    });
    expect(negDiscount.discountAmount.toFixed(2)).toBe("0.00");
    expect(negDiscount.lineTotal.toFixed(2)).toBe("20000.00");
  });

  it("computes cart totals with decimal precision without floating-point errors", () => {
    const totals = calculateCartTotals({
      lineTotals: ["0.10", "0.20", "99999.70"],
      discountTotal: "5000.00",
      taxTotal: "0",
    });

    expect(totals.subtotal.toFixed(2)).toBe("100000.00");
    expect(totals.discountTotal.toFixed(2)).toBe("5000.00");
    expect(totals.grandTotal.toFixed(2)).toBe("95000.00");
  });

  it("clamps order discount when exceeding subtotal", () => {
    const totals = calculateCartTotals({
      lineTotals: ["15000.00"],
      discountTotal: "25000.00",
    });

    expect(totals.discountTotal.toFixed(2)).toBe("15000.00");
    expect(totals.grandTotal.toFixed(2)).toBe("0.00");
  });
});
