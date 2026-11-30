import { describe, expect, it } from "vitest";
import { calculateMovingAverageCost } from "@/features/inventory/costing";
import { transferStockSchema } from "@/features/inventory/schemas";

describe("Moving Average HPP (calculateMovingAverageCost)", () => {
  it("menghitung rata-rata tertimbang akurat saat stok sebelumnya positif", () => {
    // 100 pcs @ 2.500 + 100 pcs @ 2.900 = 2.700
    const avg1 = calculateMovingAverageCost({
      currentTotalQtyBase: "100.000",
      currentCostPrice: "2500.00",
      incomingQtyBase: "100.000",
      incomingUnitCostBase: "2900.00",
    });
    expect(avg1.toFixed(2)).toBe("2700.00");

    // 40 pcs @ 10.000 + 20 pcs @ 11.500 = (400.000 + 230.000) / 60 = 10.500
    const avg2 = calculateMovingAverageCost({
      currentTotalQtyBase: "40.000",
      currentCostPrice: "10000.00",
      incomingQtyBase: "20.000",
      incomingUnitCostBase: "11500.00",
    });
    expect(avg2.toFixed(2)).toBe("10500.00");
  });

  it("langsung memakai harga beli baru bila stok sebelumnya 0 atau minus (shortage)", () => {
    const fromZero = calculateMovingAverageCost({
      currentTotalQtyBase: "0.000",
      currentCostPrice: "2500.00",
      incomingQtyBase: "40.000",
      incomingUnitCostBase: "2850.00",
    });
    expect(fromZero.toFixed(2)).toBe("2850.00");

    const fromNegative = calculateMovingAverageCost({
      currentTotalQtyBase: "-5.000",
      currentCostPrice: "2500.00",
      incomingQtyBase: "40.000",
      incomingUnitCostBase: "2850.00",
    });
    expect(fromNegative.toFixed(2)).toBe("2850.00");
  });

  it("mempertahankan HPP lama jika incomingQty <= 0", () => {
    const unchanged = calculateMovingAverageCost({
      currentTotalQtyBase: "50.000",
      currentCostPrice: "3200.00",
      incomingQtyBase: "0.000",
      incomingUnitCostBase: "5000.00",
    });
    expect(unchanged.toFixed(2)).toBe("3200.00");
  });
});

describe("Validasi Transfer Stok Antar Cabang (transferStockSchema)", () => {
  it("menerima payload transfer valid dan menolak qty <= 0 atau UUID tidak valid", () => {
    expect(
      transferStockSchema.safeParse({
        productId: "11111111-1111-4111-8111-111111111111",
        productUnitId: "22222222-2222-4222-8222-222222222222",
        targetStoreId: "33333333-3333-4333-8333-333333333333",
        qty: "2",
        notes: "Kiriman mingguan",
      }).success,
    ).toBe(true);

    expect(
      transferStockSchema.safeParse({
        productId: "11111111-1111-4111-8111-111111111111",
        targetStoreId: "33333333-3333-4333-8333-333333333333",
        qty: "0",
      }).success,
    ).toBe(false);

    expect(
      transferStockSchema.safeParse({
        productId: "not-a-uuid",
        targetStoreId: "33333333-3333-4333-8333-333333333333",
        qty: "5",
      }).success,
    ).toBe(false);
  });
});
