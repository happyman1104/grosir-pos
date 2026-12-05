import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { NextResponse, type NextRequest } from "next/server";
import {
  MAX_PRODUCT_IMPORT_BYTES,
  MAX_PRODUCT_IMPORT_ROWS,
  parseProductsExcelBuffer,
} from "@/features/inventory/product-excel";
import { prisma } from "@/infrastructure/database/prisma";
import { nowUtc } from "@/lib/date";
import { AppError, handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import {
  catalogExcelLimiter,
  extractClientIpOrNull,
} from "@/server/auth/rate-limit";
import { productRepository } from "@/server/repositories/product.repository";
import type { ProductExcelImportSummaryDTO } from "@/types/inventory";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const rateStatus = catalogExcelLimiter.consume(`import:${auth.user.id}`);
    if (!rateStatus.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: `Terlalu banyak permintaan impor katalog. Coba lagi dalam ${rateStatus.retryAfterSeconds} detik.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateStatus.retryAfterSeconds) },
        },
      );
    }

    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number.parseInt(contentLengthHeader, 10);
      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_PRODUCT_IMPORT_BYTES + 1024 * 64
      ) {
        throw new AppError(
          "Ukuran file Excel terlalu besar (maksimal 5 MB).",
          413,
        );
      }
    }

    const formData = await request.formData();
    const modeRaw = String(formData.get("mode") ?? "preview")
      .trim()
      .toLowerCase();
    const mode: "preview" | "commit" =
      modeRaw === "commit" ? "commit" : "preview";

    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError("File Excel (.xlsx) wajib diunggah.", 400);
    }

    if (file.size === 0) {
      throw new AppError("File Excel yang diunggah kosong.", 400);
    }
    if (file.size > MAX_PRODUCT_IMPORT_BYTES) {
      throw new AppError(
        "Ukuran file Excel maksimal 5 MB.",
        413,
      );
    }
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      throw new AppError(
        "Format file tidak didukung. Gunakan file Excel berekstensi .xlsx.",
        400,
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    const existingRecords = await prisma.product.findMany({
      where: { tenantId: auth.tenant.id },
      select: {
        id: true,
        sku: true,
        barcode: true,
        baseUnit: true,
        units: {
          where: { isActive: true },
          select: { barcode: true, isBaseUnit: true },
        },
      },
    });

    const existingProducts = existingRecords.map((p) => ({
      id: p.id,
      sku: p.sku,
      barcode: p.barcode,
      baseUnit: p.baseUnit,
      unitBarcodes: p.units
        .map((u) => u.barcode)
        .filter((b): b is string => Boolean(b)),
      secondaryUnitBarcodes: p.units
        .filter((u) => !u.isBaseUnit)
        .map((u) => u.barcode)
        .filter((b): b is string => Boolean(b)),
    }));

    let parsed;
    try {
      parsed = await parseProductsExcelBuffer({
        buffer,
        existingProducts,
        maxRows: MAX_PRODUCT_IMPORT_ROWS,
      });
    } catch (err) {
      throw new AppError(
        err instanceof Error
          ? err.message
          : "File Excel gagal dibaca. Pastikan memakai format template .xlsx GrosirPOS.",
        400,
      );
    }

    const summary: ProductExcelImportSummaryDTO = {
      mode,
      totalRows: parsed.totalRows,
      createCount: parsed.createCount,
      updateCount: parsed.updateCount,
      errorCount: parsed.errorCount,
      rows: parsed.rows,
    };

    if (mode === "preview") {
      return NextResponse.json({
        success: true,
        message:
          parsed.errorCount > 0
            ? `Pratinjau selesai: ditemukan ${parsed.errorCount} baris perlu diperbaiki dari ${parsed.totalRows} baris.`
            : `Pratinjau valid: ${parsed.createCount} produk baru dan ${parsed.updateCount} pembaruan siap diimpor.`,
        data: summary,
      });
    }

    if (parsed.errorCount > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Impor dibatalkan karena masih ada ${parsed.errorCount} baris tidak valid. Perbaiki file lalu unggah ulang.`,
          data: summary,
        },
        { status: 400 },
      );
    }

    // Validasi tambahan sebelum commit: cek baseUnit lock & deactivation blocker untuk UPDATE
    for (const row of parsed.validRows) {
      if (row.action === "UPDATE" && row.existingProductId) {
        const existing = existingProducts.find(
          (p) => p.id === row.existingProductId,
        );
        if (
          existing &&
          existing.baseUnit.toUpperCase().trim() !== row.baseUnit
        ) {
          const locked = await productRepository.hasBaseUnitLockHistory(
            auth.tenant.id,
            existing.id,
          );
          if (locked) {
            throw new AppError(
              `Baris ${row.rowNumber} (SKU ${row.sku}): satuan dasar tidak dapat diubah dari "${existing.baseUnit}" ke "${row.baseUnit}" karena sudah memiliki riwayat stok atau transaksi.`,
              400,
            );
          }
        }
        if (!row.isActive) {
          const blocked = await productRepository.hasActiveDeactivationBlocker(
            auth.tenant.id,
            row.existingProductId,
          );
          if (blocked) {
            throw new AppError(
              `Baris ${row.rowNumber} (SKU ${row.sku}): produk tidak dapat diarsipkan karena masih memiliki stok dipesan atau pesanan online aktif.`,
              400,
            );
          }
        }
      }
    }

    const ipAddress = extractClientIpOrNull(request.headers);
    let createdCount = 0;
    let updatedCount = 0;

    await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const now = nowUtc();

        for (const row of parsed.validRows) {
          if (row.action === "CREATE") {
            const createdProduct = await tx.product.create({
              data: {
                tenantId: auth.tenant.id,
                sku: row.sku,
                barcode: row.barcode,
                name: row.name,
                category: row.category,
                baseUnit: row.baseUnit,
                isWeighable: row.isWeighable,
                costPrice: row.costPrice,
                baseSellPrice: row.baseSellPrice,
                minStockAlert: row.minStockAlert,
                isOnlineVisible: row.isOnlineVisible,
                isActive: row.isActive,
              },
            });

            const baseUnitRow = await tx.productUnit.create({
              data: {
                tenantId: auth.tenant.id,
                productId: createdProduct.id,
                unitName: row.baseUnit,
                barcode: row.barcode,
                factorToBase: "1.000",
                sellPrice: row.baseSellPrice,
                isBaseUnit: true,
                isDefaultSaleUnit: true,
                isActive: true,
              },
            });

            const initQty = new Decimal(row.initialStockQty);
            const balance = await tx.stockBalance.create({
              data: {
                tenantId: auth.tenant.id,
                storeId: auth.store.id,
                productId: createdProduct.id,
                qtyOnHand: initQty.toFixed(3),
                reservedQty: "0.000",
                hasShortage: false,
                version: 1,
              },
            });

            if (initQty.gt(0)) {
              await tx.stockMovement.create({
                data: {
                  tenantId: auth.tenant.id,
                  storeId: auth.store.id,
                  productId: createdProduct.id,
                  movementType: "OPENING_STOCK",
                  qtyDeltaBase: initQty.toFixed(3),
                  qtyBeforeBase: "0.000",
                  qtyAfterBase: initQty.toFixed(3),
                  unitCost: row.costPrice,
                  referenceType: "INITIAL",
                  deviceId: auth.device?.id ?? null,
                  createdByUserId: auth.user.id,
                  notes: `Stok awal impor Excel (${file.name})`,
                  occurredAt: now,
                },
              });
            }

            await tx.syncChange.createMany({
              data: [
                {
                  tenantId: auth.tenant.id,
                  storeId: null,
                  entityType: "PRODUCT",
                  entityId: createdProduct.id,
                  changeType: "UPSERT",
                  payload: JSON.stringify(createdProduct),
                  changedAt: now,
                },
                {
                  tenantId: auth.tenant.id,
                  storeId: null,
                  entityType: "PRODUCT_UNIT",
                  entityId: baseUnitRow.id,
                  changeType: "UPSERT",
                  payload: JSON.stringify(baseUnitRow),
                  changedAt: now,
                },
                {
                  tenantId: auth.tenant.id,
                  storeId: auth.store.id,
                  entityType: "STOCK_BALANCE",
                  entityId: balance.id,
                  changeType: "UPSERT",
                  payload: JSON.stringify(balance),
                  changedAt: now,
                },
              ],
            });

            createdCount++;
          } else if (row.existingProductId) {
            const updatedProduct = await tx.product.update({
              where: { id: row.existingProductId },
              data: {
                barcode: row.barcode,
                name: row.name,
                category: row.category,
                baseUnit: row.baseUnit,
                isWeighable: row.isWeighable,
                costPrice: row.costPrice,
                baseSellPrice: row.baseSellPrice,
                minStockAlert: row.minStockAlert,
                isOnlineVisible: row.isOnlineVisible,
                isActive: row.isActive,
                version: { increment: 1 },
              },
            });

            const existingBaseUnit = await tx.productUnit.findFirst({
              where: {
                tenantId: auth.tenant.id,
                productId: updatedProduct.id,
                isBaseUnit: true,
              },
            });

            if (existingBaseUnit) {
              const updatedUnit = await tx.productUnit.update({
                where: { id: existingBaseUnit.id },
                data: {
                  unitName: row.baseUnit,
                  barcode: row.barcode,
                  sellPrice: row.baseSellPrice,
                  isActive: true,
                },
              });

              await tx.syncChange.create({
                data: {
                  tenantId: auth.tenant.id,
                  storeId: null,
                  entityType: "PRODUCT_UNIT",
                  entityId: updatedUnit.id,
                  changeType: "UPSERT",
                  payload: JSON.stringify(updatedUnit),
                  changedAt: now,
                },
              });
            }

            await tx.syncChange.create({
              data: {
                tenantId: auth.tenant.id,
                storeId: null,
                entityType: "PRODUCT",
                entityId: updatedProduct.id,
                changeType: "UPSERT",
                payload: JSON.stringify(updatedProduct),
                changedAt: now,
              },
            });

            updatedCount++;
          }
        }

        await tx.auditLog.create({
          data: {
            tenantId: auth.tenant.id,
            storeId: auth.store.id,
            actorUserId: auth.user.id,
            deviceId: auth.device?.id ?? null,
            action: "PRODUCTS_IMPORTED_EXCEL",
            entityType: "PRODUCT",
            entityId: auth.store.id,
            metadata: JSON.stringify({
              fileName: file.name,
              totalRows: parsed.totalRows,
              createdCount,
              updatedCount,
            }),
            ipAddress,
          },
        });
      },
      { timeout: 30000 },
    );

    return NextResponse.json({
      success: true,
      message: `Impor selesai: ${createdCount} produk baru ditambahkan dan ${updatedCount} produk diperbarui.`,
      data: {
        ...summary,
        createdCount,
        updatedCount,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
