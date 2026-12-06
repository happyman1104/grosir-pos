import { randomUUID } from "node:crypto";
import type {
  CreateSaleInput,
  ReturnSaleInput,
} from "@/features/pos/schemas";
import type { ClientItemPriceSnapshot } from "@/features/sync/price-drift";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import {
  consumeSupervisorApprovalToken,
  type SupervisorApprovalPayload,
} from "@/server/auth/supervisor-pin";
import { saleRepository } from "@/server/repositories/sale.repository";
import type { VerifiedAuthContext } from "@/types/auth";

export const saleService = {
  async createSale(
    auth: VerifiedAuthContext,
    input: CreateSaleInput,
    ipAddress?: string | null,
    offlineSync?: {
      clientCreatedAt?: string | null;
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

    let supervisorApproval: SupervisorApprovalPayload | null = null;
    if (input.supervisorApprovalToken) {
      supervisorApproval = await consumeSupervisorApprovalToken(
        input.supervisorApprovalToken,
        {
          tenantId: auth.tenant.id,
          storeId: auth.store.id,
          scope: "DISCOUNT",
        },
      );
      if (!supervisorApproval) {
        throw new AppError(
          "Token otorisasi PIN Supervisor tidak valid, sudah digunakan, atau kedaluwarsa. Masukkan PIN kembali.",
          403,
          "SUPERVISOR_PIN_REQUIRED",
        );
      }
    }

    return saleRepository.createSaleAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      storeCode: auth.store.code,
      deviceId: auth.device.id,
      deviceCode: auth.device.deviceCode,
      cashierUserId: auth.user.id,
      actorRole: auth.role,
      stockPolicy: auth.tenant.stockPolicy,
      taxEnabled: auth.tenant.taxEnabled ?? false,
      taxRatePct: auth.tenant.taxRatePct ?? "0.00",
      cashierMaxDiscountPct: auth.tenant.cashierMaxDiscountPct ?? "0.00",
      supervisorApproval,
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
    supervisorApprovalToken?: string,
  ) {
    let supervisorApproval: SupervisorApprovalPayload | null = null;
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      if (auth.role !== "CASHIER") {
        throw new ForbiddenError(
          "Peran Anda tidak diizinkan membatalkan transaksi penjualan.",
        );
      }
      if (!supervisorApprovalToken) {
        throw new AppError(
          "Otorisasi PIN Supervisor (OWNER/ADMIN) diperlukan untuk membatalkan transaksi.",
          403,
          "SUPERVISOR_PIN_REQUIRED",
        );
      }
      supervisorApproval = await consumeSupervisorApprovalToken(
        supervisorApprovalToken,
        {
          tenantId: auth.tenant.id,
          storeId: auth.store.id,
          scope: "VOID",
        },
      );
      if (!supervisorApproval) {
        throw new AppError(
          "Token otorisasi PIN Supervisor tidak valid, sudah digunakan, atau kedaluwarsa.",
          403,
          "SUPERVISOR_PIN_REQUIRED",
        );
      }
    }

    return saleRepository.voidSaleAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      saleId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      reason,
      supervisorApproval,
      ipAddress,
    });
  },

  async returnSaleItems(
    auth: VerifiedAuthContext,
    saleId: string,
    input: ReturnSaleInput,
    ipAddress?: string | null,
  ) {
    let supervisorApproval: SupervisorApprovalPayload | null = null;
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      if (auth.role !== "CASHIER") {
        throw new ForbiddenError(
          "Peran Anda tidak diizinkan memproses retur barang.",
        );
      }
      if (!input.supervisorApprovalToken) {
        throw new AppError(
          "Otorisasi PIN Supervisor (OWNER/ADMIN) diperlukan untuk memproses retur barang.",
          403,
          "SUPERVISOR_PIN_REQUIRED",
        );
      }
      supervisorApproval = await consumeSupervisorApprovalToken(
        input.supervisorApprovalToken,
        {
          tenantId: auth.tenant.id,
          storeId: auth.store.id,
          scope: "RETURN",
        },
      );
      if (!supervisorApproval) {
        throw new AppError(
          "Token otorisasi PIN Supervisor tidak valid, sudah digunakan, atau kedaluwarsa.",
          403,
          "SUPERVISOR_PIN_REQUIRED",
        );
      }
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
      supervisorApproval,
      ipAddress,
    });
  },
};
