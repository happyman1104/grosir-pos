import type { TenantRole } from "@/types/enums";
import type { ProductCatalogItemDTO } from "@/types/inventory";

/** Peran yang boleh melihat harga modal (HPP) produk. */
export function canViewCostPrice(role: TenantRole): boolean {
  return role !== "CASHIER";
}

/**
 * Menyembunyikan harga modal (HPP) dari peran yang tidak berwenang.
 * Nilai diganti "0.00" agar kontrak tipe DTO tetap terjaga;
 * server selalu menghitung ulang HPP dari database saat transaksi disimpan.
 */
export function redactProductCost<T extends Pick<ProductCatalogItemDTO, "costPrice">>(
  product: T,
  role: TenantRole,
): T {
  if (canViewCostPrice(role)) return product;
  return { ...product, costPrice: "0.00" };
}

export function redactProductCostList<
  T extends Pick<ProductCatalogItemDTO, "costPrice">,
>(products: T[], role: TenantRole): T[] {
  if (canViewCostPrice(role)) return products;
  return products.map((p) => ({ ...p, costPrice: "0.00" }));
}
