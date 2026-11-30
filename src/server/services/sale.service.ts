import { randomUUID } from "node:crypto";
import type {
  CreateSaleInput,
  ReturnSaleInput,
} from "@/features/pos/schemas";
import type { ClientItemPriceSnapshot } from "@/features/sync/price-drift";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { saleRepository } from "@/server/repositories/sale.repository";
import type { VerifiedAuthContext } from "@/types/auth";

export const saleService = {
  async createSale(
    auth: VerifiedAuthContext,
    input: CreateSaleInput,
    ipAddress?: string | null,
    offlineSync?: {
      clientExpectedGrandTotal?: string | null;
      clientItemPrices?: ClientItemPriceSnapshot[] | null;
      resolvePriceDrift?: "NONE" | "ADJUST_DISCOUNT";
    },
  ) {
    if (!auth.device) {
      throw new ForbiddenError(
        "Terminal kasir belum terhubung. Silakan ikat perangkat terlebih dahulu di menu Perangkat.",
      );
    }

    return saleRepository.createSaleAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      storeCode: auth.store.code,
      deviceId: auth.device.id,
      deviceCode: auth.device.deviceCode,
      cashierUserId: auth.user.id,
      stockPolicy: auth.tenant.stockPolicy,
      operationId: input.operationId ?? randomUUID(),
      customerId: input.customerId ?? null,
      items: input.items,
      discountTotal: input.discountTotal ?? "0",
      taxTotal: input.taxTotal ?? "0",
      payments: input.payments,
      notes: input.notes ?? null,
      ipAddress,
      offlineSync,
    });
  },

  async listSales(
    auth: VerifiedAuthContext,
    params?: { search?: string; date?: string; limit?: number },
  ) {
    const [sales, summary] = await Promise.all([
      saleRepository.listByStore({
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
        search: params?.search,
        date: params?.date,
        limit: params?.limit,
      }),
      saleRepository.getDailySummary({
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
        date: params?.date,
      }),
    ]);

    return { sales, summary };
  },

  async getSaleDetail(auth: VerifiedAuthContext, saleId: string) {
    const sale = await saleRepository.findById(
      auth.tenant.id,
      auth.store.id,
      saleId,
    );
    if (!sale) {
      throw new NotFoundError("Struk penjualan tidak ditemukan.");
    }
    return sale;
  },

  async voidSale(
    auth: VerifiedAuthContext,
    saleId: string,
    reason: string,
    ipAddress?: string | null,
  ) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat membatalkan transaksi penjualan.",
      );
    }

    return saleRepository.voidSaleAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      saleId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      reason,
      ipAddress,
    });
  },

  async returnSaleItems(
    auth: VerifiedAuthContext,
    saleId: string,
    input: ReturnSaleInput,
    ipAddress?: string | null,
  ) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat memproses retur barang.",
      );
    }

    return saleRepository.returnSaleItemsAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      storeCode: auth.store.code,
      saleId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      items: input.items,
      refundMethod: input.refundMethod,
      reason: input.reason,
      ipAddress,
    });
  },
};
