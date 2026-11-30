import { OfflinePriceDriftError } from "@/features/sync/price-drift";
import type {
  SyncPullQueryInput,
  SyncPushBodyInput,
} from "@/features/sync/schemas";
import { nowUtc } from "@/lib/date";
import { AppError, ForbiddenError } from "@/lib/errors";
import { syncRepository } from "@/server/repositories/sync.repository";
import { saleService } from "@/server/services/sale.service";
import type { VerifiedAuthContext } from "@/types/auth";
import type { SyncPushResponseDTO, SyncPushResultItemDTO } from "@/types/sync";

export const syncService = {
  async pull(auth: VerifiedAuthContext, query: SyncPullQueryInput) {
    return syncRepository.pullChanges({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      storeCode: auth.store.code,
      cursor: query.cursor,
      limit: query.limit,
    });
  },

  async push(
    auth: VerifiedAuthContext,
    input: SyncPushBodyInput,
    ipAddress?: string | null,
  ): Promise<SyncPushResponseDTO> {
    if (!auth.device) {
      throw new ForbiddenError(
        "Perangkat kasir belum terikat. Ikat perangkat terlebih dahulu sebelum sinkronisasi.",
      );
    }

    const results: SyncPushResultItemDTO[] = [];
    let acceptedCount = 0;
    let rejectedCount = 0;

    for (const op of input.operations) {
      try {
        const { sale, isDuplicate, priceDrift } = await saleService.createSale(
          auth,
          {
            ...op.payload,
            operationId: op.operationId,
          },
          ipAddress,
          {
            clientExpectedGrandTotal: op.clientExpectedGrandTotal ?? null,
            clientItemPrices: op.clientItemPrices ?? null,
            resolvePriceDrift: op.resolvePriceDrift ?? "NONE",
          },
        );

        acceptedCount++;
        results.push({
          operationId: op.operationId,
          status: isDuplicate
            ? "DUPLICATE"
            : sale.hasStockShortage || priceDrift?.hasPriceDrift
              ? "NEEDS_REVIEW"
              : "ACK",
          receiptNumber: sale.receiptNumber,
          sale,
          priceDrift: priceDrift?.hasPriceDrift ? priceDrift : null,
        });
      } catch (err) {
        rejectedCount++;
        if (err instanceof OfflinePriceDriftError) {
          results.push({
            operationId: op.operationId,
            status: "REJECTED",
            errorCode: err.code,
            errorMessage: err.message,
            priceDrift: err.priceDrift,
          });
        } else if (err instanceof AppError) {
          results.push({
            operationId: op.operationId,
            status: "REJECTED",
            errorCode: err.code,
            errorMessage: err.message,
          });
        } else {
          results.push({
            operationId: op.operationId,
            status: "REJECTED",
            errorCode: "INTERNAL_ERROR",
            errorMessage: "Terjadi kesalahan internal saat memproses transaksi.",
          });
        }
      }
    }

    return {
      processedCount: input.operations.length,
      acceptedCount,
      rejectedCount,
      serverTimeUtc: nowUtc().toISOString(),
      results,
    };
  },
};
