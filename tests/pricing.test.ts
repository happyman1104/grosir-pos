import { describe, expect, it } from "vitest";
import {
  convertToBaseQty,
  resolveEffectiveUnitPrice,
} from "@/features/inventory/pricing";
import type { ProductPriceTierDTO } from "@/types/inventory";

describe("Inventory Pricing & Unit Conversion", () => {
  it("converts multi-unit and weighable quantities to base units accurately", () => {
    expect(convertToBaseQty("2", "40.000").toFixed(3)).toBe("80.000");
    expect(convertToBaseQty("2.5", "40.000").toFixed(3)).toBe("100.000");
    expect(convertToBaseQty("0.3335", "1.000").toFixed(3)).toBe("0.334");
  });

  it("returns normal unit sellPrice when qty does not reach any tier", () => {
    const tiers: ProductPriceTierDTO[] = [
      {
        id: "t1",
        storeId: null,
        productId: "p1",
        productUnitId: "u-pcs",
        minQty: "10.000",
        maxQty: null,
        price: "3200.00",
        tierLabel: "Grosir >= 10",
        isActive: true,
      },
    ];

    const res = resolveEffectiveUnitPrice({
      unit: { id: "u-pcs", sellPrice: "3500.00" },
      qty: "5",
      priceTiers: tiers,
    });

    expect(res.unitPrice.toFixed(2)).toBe("3500.00");
    expect(res.appliedTierLabel).toBeNull();
  });

  it("picks the highest eligible minQty tier and respects maxQty bounds", () => {
    const tiers: ProductPriceTierDTO[] = [
      {
        id: "t1",
        storeId: null,
        productId: "p1",
        productUnitId: "u-pcs",
        minQty: "5.000",
        maxQty: "9.000",
        price: "3300.00",
        tierLabel: "Semi Grosir",
        isActive: true,
      },
      {
        id: "t2",
        storeId: null,
        productId: "p1",
        productUnitId: "u-pcs",
        minQty: "10.000",
        maxQty: null,
        price: "3100.00",
        tierLabel: "Grosir >= 10",
        isActive: true,
      },
      {
        id: "t-inactive",
        storeId: null,
        productId: "p1",
        productUnitId: "u-pcs",
        minQty: "10.000",
        maxQty: null,
        price: "1000.00",
        tierLabel: "Nonaktif",
        isActive: false,
      },
    ];

    const mid = resolveEffectiveUnitPrice({
      unit: { id: "u-pcs", sellPrice: "3500.00" },
      qty: "7",
      priceTiers: tiers,
    });
    expect(mid.unitPrice.toFixed(2)).toBe("3300.00");
    expect(mid.appliedTierLabel).toBe("Semi Grosir");

    const high = resolveEffectiveUnitPrice({
      unit: { id: "u-pcs", sellPrice: "3500.00" },
      qty: "12",
      priceTiers: tiers,
    });
    expect(high.unitPrice.toFixed(2)).toBe("3100.00");
    expect(high.appliedTierLabel).toBe("Grosir >= 10");
  });

  it("prioritizes store-specific tiers over global tenant tiers", () => {
    const tiers: ProductPriceTierDTO[] = [
      {
        id: "t-global",
        storeId: null,
        productId: "p1",
        productUnitId: "u-dus",
        minQty: "3.000",
        maxQty: null,
        price: "120000.00",
        tierLabel: "Grosir Pusat",
        isActive: true,
      },
      {
        id: "t-store",
        storeId: "store-2",
        productId: "p1",
        productUnitId: "u-dus",
        minQty: "3.000",
        maxQty: null,
        price: "118000.00",
        tierLabel: "Promo Cabang 2",
        isActive: true,
      },
    ];

    const store2 = resolveEffectiveUnitPrice({
      unit: { id: "u-dus", sellPrice: "125000.00" },
      qty: "4",
      priceTiers: tiers,
      storeId: "store-2",
    });
    expect(store2.unitPrice.toFixed(2)).toBe("118000.00");
    expect(store2.appliedTierLabel).toBe("Promo Cabang 2");

    const store1 = resolveEffectiveUnitPrice({
      unit: { id: "u-dus", sellPrice: "125000.00" },
      qty: "4",
      priceTiers: tiers,
      storeId: "store-1",
    });
    expect(store1.unitPrice.toFixed(2)).toBe("120000.00");
    expect(store1.appliedTierLabel).toBe("Grosir Pusat");
  });
});
