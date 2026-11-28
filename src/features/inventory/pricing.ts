import Decimal from "decimal.js";
import type { ProductPriceTierDTO, ProductUnitDTO } from "@/types/inventory";

/**
 * Mengonversi kuantitas satuan transaksi (misal: 2.5 Dus) ke satuan dasar (misal: 100.000 Pcs).
 */
export function convertToBaseQty(
  qty: string | number,
  factorToBase: string | number,
): Decimal {
  const q = new Decimal(qty);
  const factor = new Decimal(factorToBase);
  return q.mul(factor).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

/**
 * Menentukan harga satuan efektif berdasarkan satuan yang dipilih dan kuantitas pembelian
 * (mendukung harga grosir bertingkat per satuan maupun per produk).
 */
export function resolveEffectiveUnitPrice(params: {
  unit: Pick<ProductUnitDTO, "id" | "sellPrice">;
  qty: string | number;
  priceTiers: readonly ProductPriceTierDTO[];
  storeId?: string;
}): {
  unitPrice: Decimal;
  appliedTierLabel: string | null;
} {
  const purchaseQty = new Decimal(params.qty);
  const baseUnitPrice = new Decimal(params.unit.sellPrice);

  if (purchaseQty.lte(0)) {
    return { unitPrice: baseUnitPrice, appliedTierLabel: null };
  }

  // Filter tier aktif yang cocok dengan satuan & rentang kuantitas
  const eligibleTiers = params.priceTiers.filter((tier) => {
    if (!tier.isActive) return false;
    if (tier.productUnitId && tier.productUnitId !== params.unit.id) {
      return false;
    }
    if (tier.storeId && params.storeId && tier.storeId !== params.storeId) {
      return false;
    }

    const min = new Decimal(tier.minQty);
    if (purchaseQty.lt(min)) return false;

    if (tier.maxQty !== null && tier.maxQty !== "") {
      const max = new Decimal(tier.maxQty);
      if (purchaseQty.gt(max)) return false;
    }

    return true;
  });

  if (eligibleTiers.length === 0) {
    return { unitPrice: baseUnitPrice, appliedTierLabel: null };
  }

  // Prioritaskan tier khusus outlet (jika ada), lalu minQty tertinggi
  eligibleTiers.sort((a, b) => {
    const aStoreWeight = a.storeId ? 1 : 0;
    const bStoreWeight = b.storeId ? 1 : 0;
    if (bStoreWeight !== aStoreWeight) {
      return bStoreWeight - aStoreWeight;
    }
    return new Decimal(b.minQty).comparedTo(new Decimal(a.minQty));
  });

  const bestTier = eligibleTiers[0];
  return {
    unitPrice: new Decimal(bestTier.price).toDecimalPlaces(2),
    appliedTierLabel: bestTier.tierLabel ?? `Grosir >= ${bestTier.minQty}`,
  };
}
