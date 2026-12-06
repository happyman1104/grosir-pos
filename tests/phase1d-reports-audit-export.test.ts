import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { computeInventoryValuationReport } from "@/features/reports/inventory-analytics";
import { inventoryReportQuerySchema } from "@/features/reports/schemas";
import {
  buildAuditLogsExcel,
  buildInventoryReportExcel,
  buildSalesReportExcel,
} from "@/server/reports/excel-builder";
import type { AuditLogItemDTO } from "@/types/audit";
import type { SalesReportDTO } from "@/types/report";

describe("Sub-Fase 1D: Laporan Manajerial, Valuasi Persediaan, & Ekspor Riwayat Aktivitas", () => {
  describe("inventoryReportQuerySchema", () => {
    it("accepts valid scope and deadStockDays 30, 60, 90 with sensible defaults", () => {
      expect(inventoryReportQuerySchema.parse({})).toEqual({
        scope: "CURRENT_STORE",
        deadStockDays: 30,
      });
      expect(
        inventoryReportQuerySchema.parse({
          scope: "ALL_STORES",
          deadStockDays: "60",
        }),
      ).toEqual({
        scope: "ALL_STORES",
        deadStockDays: 60,
      });
      expect(
        inventoryReportQuerySchema.parse({
          scope: "CURRENT_STORE",
          deadStockDays: 90,
        }),
      ).toEqual({
        scope: "CURRENT_STORE",
        deadStockDays: 90,
      });
    });

    it("rejects unsupported deadStockDays values", () => {
      expect(
        inventoryReportQuerySchema.safeParse({ deadStockDays: 45 }).success,
      ).toBe(false);
      expect(
        inventoryReportQuerySchema.safeParse({ deadStockDays: 0 }).success,
      ).toBe(false);
    });
  });

  describe("computeInventoryValuationReport", () => {
    const fixedNow = new Date("2026-12-07T03:00:00.000Z");

    it("computes accurate asset valuation, free vs reserved split, shortages, low stock, and dead stock", () => {
      const report = computeInventoryValuationReport({
        meta: {
          tenantName: "Toko Sembako Jaya",
          scope: "CURRENT_STORE",
          storeCode: "PST",
          storeName: "[PST] Gudang Pusat",
          deadStockDays: 30,
          generatedAtJakarta: "07/12/2026 10:00:00 WIB",
        },
        now: fixedNow,
        items: [
          {
            productId: "p-beras",
            sku: "BERAS-5KG",
            name: "Beras Premium 5Kg",
            category: "Sembako",
            baseUnit: "SAK",
            costPrice: "60000.00",
            baseSellPrice: "70000.00",
            minStockAlert: "5.000",
            qtyOnHand: "10.000",
            reservedQty: "3.000",
            lastSoldAt: new Date("2026-12-05T03:00:00.000Z"), // 2 hari lalu (lancar)
            lastSoldAtJakarta: "05/12/2026 10:00:00 WIB",
          },
          {
            productId: "p-kecap",
            sku: "KECAP-600",
            name: "Kecap Manis 600ml",
            category: "Bumbu",
            baseUnit: "BTL",
            costPrice: "15000.00",
            baseSellPrice: "18500.00",
            minStockAlert: "10.000",
            qtyOnHand: "4.000",
            reservedQty: "0.000",
            lastSoldAt: new Date("2026-10-20T03:00:00.000Z"), // 48 hari lalu (macet & menipis)
            lastSoldAtJakarta: "20/10/2026 10:00:00 WIB",
          },
          {
            productId: "p-saus",
            sku: "SAUS-1L",
            name: "Saus Sambal 1L",
            category: "Bumbu",
            baseUnit: "BTL",
            costPrice: "20000.00",
            baseSellPrice: "25000.00",
            minStockAlert: "2.000",
            qtyOnHand: "5.000",
            reservedQty: "0.000",
            lastSoldAt: null, // belum pernah terjual (macet)
            lastSoldAtJakarta: null,
          },
          {
            productId: "p-gula",
            sku: "GULA-1KG",
            name: "Gula Pasir 1Kg",
            category: "Sembako",
            baseUnit: "KG",
            costPrice: "14000.00",
            baseSellPrice: "16500.00",
            minStockAlert: "5.000",
            qtyOnHand: "-2.000", // stok minus (tidak menambah nilai aset, masuk shortage & lowStock, bukan deadStock)
            reservedQty: "0.000",
            lastSoldAt: new Date("2026-12-06T03:00:00.000Z"),
            lastSoldAtJakarta: "06/12/2026 10:00:00 WIB",
          },
        ],
      });

      // Total aset positif = (10*60000) + (4*15000) + (5*20000) = 600000 + 60000 + 100000 = 760000
      expect(report.summary.totalActiveProducts).toBe(4);
      expect(report.summary.productsWithStockCount).toBe(3);
      expect(report.summary.totalPositiveStockValue).toBe("760000.00");
      expect(report.summary.totalReservedStockValue).toBe("180000.00");
      expect(report.summary.totalFreeStockValue).toBe("580000.00");
      expect(report.summary.shortageCount).toBe(1);
      expect(report.summary.lowStockCount).toBe(2); // p-gula (shortage) + p-kecap (4 <= 10)
      expect(report.summary.deadStockCount).toBe(2); // p-kecap (48d) + p-saus (never sold)
      expect(report.summary.deadStockValue).toBe("160000.00");

      // Urutan lowStock: shortage dulu
      expect(report.lowStockItems.map((i) => i.productId)).toEqual([
        "p-gula",
        "p-kecap",
      ]);

      // Urutan deadStock: nilai modal terbesar dulu
      expect(report.deadStockItems.map((i) => i.productId)).toEqual([
        "p-saus",
        "p-kecap",
      ]);

      // Kategori terurut dari nilai persediaan terbesar (Sembako 600k vs Bumbu 160k)
      expect(report.byCategory.map((c) => c.category)).toEqual([
        "Sembako",
        "Bumbu",
      ]);
      expect(report.byCategory[0].stockValue).toBe("600000.00");
      expect(report.byCategory[1].deadStockValue).toBe("160000.00");
    });

    it("adjusts dead-stock classification cleanly for 60-day threshold", () => {
      const report = computeInventoryValuationReport({
        meta: {
          tenantName: "Toko Sembako Jaya",
          scope: "ALL_STORES",
          storeCode: null,
          storeName: "Semua Cabang (Gabungan)",
          deadStockDays: 60,
          generatedAtJakarta: "07/12/2026 10:00:00 WIB",
        },
        now: fixedNow,
        items: [
          {
            productId: "p-48d",
            sku: "SKU-48D",
            name: "Produk 48 Hari",
            category: "Umum",
            baseUnit: "PCS",
            costPrice: "10000.00",
            baseSellPrice: "12000.00",
            minStockAlert: "0.000",
            qtyOnHand: "3.000",
            reservedQty: "0.000",
            lastSoldAt: new Date("2026-10-20T03:00:00.000Z"), // 48 hari < 60
            lastSoldAtJakarta: "20/10/2026 10:00:00 WIB",
          },
        ],
      });

      expect(report.summary.deadStockCount).toBe(0);
      expect(report.deadStockItems).toHaveLength(0);
    });
  });

  describe("Excel (.xlsx) Builders & Formula Injection Sanitization", () => {
    it("builds Inventory Report Excel with 4 worksheets and sanitizes formula payloads", async () => {
      const report = computeInventoryValuationReport({
        meta: {
          tenantName: "=TokoMalicious",
          scope: "CURRENT_STORE",
          storeCode: "PST",
          storeName: "[PST] Gudang Pusat",
          deadStockDays: 30,
          generatedAtJakarta: "07/12/2026 10:00:00 WIB",
        },
        items: [
          {
            productId: "p1",
            sku: "+SKU01",
            name: "=HYPERLINK(\"http://bad.test\")",
            category: "@Sembako",
            baseUnit: "PCS",
            costPrice: "10000.00",
            baseSellPrice: "12000.00",
            minStockAlert: "5.000",
            qtyOnHand: "2.000",
            reservedQty: "0.000",
            lastSoldAt: null,
            lastSoldAtJakarta: null,
          },
        ],
      });

      const bytes = await buildInventoryReportExcel(report);
      expect(bytes[0]).toBe(0x50);
      expect(bytes[1]).toBe(0x4b);

      const wb = new ExcelJS.Workbook();
      const arrayBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      await wb.xlsx.load(arrayBuffer);

      expect(wb.worksheets.map((ws) => ws.name)).toEqual([
        "Ringkasan & Kategori",
        "Stok Menipis & Minus",
        "Barang Tidak Terjual",
        "Valuasi Semua Produk",
      ]);

      const wsAll = wb.getWorksheet("Valuasi Semua Produk")!;
      expect(wsAll.getRow(2).getCell(1).value).toBe("'+SKU01");
      expect(wsAll.getRow(2).getCell(2).value).toBe(
        "'=HYPERLINK(\"http://bad.test\")",
      );
      expect(wsAll.getRow(2).getCell(3).value).toBe("'@Sembako");
    });

    it("builds Audit Logs Excel with 2 worksheets and sanitizes formula payloads", async () => {
      const sampleLogs: AuditLogItemDTO[] = [
        {
          id: "log-1",
          storeId: "st-1",
          storeCode: "PST",
          storeName: "Pusat",
          actorUserId: "u-1",
          actorName: "=AdminJahat()",
          actorEmail: "admin@toko.test",
          deviceCode: "POS01",
          action: "SALE_VOIDED",
          entityType: "SALE",
          entityId: "sale-123",
          metadata: { reason: "+TestFormula" },
          ipAddress: "127.0.0.1",
          createdAt: "2026-12-07T03:00:00.000Z",
          createdAtJakarta: "07/12/2026 10:00:00 WIB",
        },
      ];

      const bytes = await buildAuditLogsExcel({
        meta: {
          tenantName: "Toko Aman",
          scopeLabel: "Semua Cabang (Gabungan)",
          dateRangeLabel: "2026-12-01 s/d 2026-12-07",
          generatedAtJakarta: "07/12/2026 10:00:00 WIB",
          totalCount: 1,
          exportedCount: 1,
          truncated: false,
        },
        items: sampleLogs,
      });

      expect(bytes[0]).toBe(0x50);
      expect(bytes[1]).toBe(0x4b);

      const wb = new ExcelJS.Workbook();
      const arrayBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      await wb.xlsx.load(arrayBuffer);

      expect(wb.worksheets.map((ws) => ws.name)).toEqual([
        "Ringkasan",
        "Riwayat Aktivitas",
      ]);

      const wsLogs = wb.getWorksheet("Riwayat Aktivitas")!;
      expect(wsLogs.getRow(2).getCell(3).value).toBe("'=AdminJahat()");
      expect(wsLogs.getRow(2).getCell(5).value).toBe("SALE_VOIDED");
    });

    it("includes PPN taxTotal and POS vs ONLINE channelBreakdown on Sales Report Excel Sheet 1", async () => {
      const sampleReport: SalesReportDTO = {
        meta: {
          tenantName: "Toko Hybrid",
          scope: "CURRENT_STORE",
          storeCode: "PST",
          storeName: "[PST] Pusat",
          startDate: "2026-12-01",
          endDate: "2026-12-07",
          generatedAtJakarta: "07/12/2026 10:00:00 WIB",
        },
        summary: {
          totalTransactions: 2,
          completedTransactions: 2,
          voidedTransactions: 0,
          totalLineItems: 3,
          grossSales: "200000.00",
          totalDiscounts: "0.00",
          taxTotal: "22000.00",
          deliveryFeeTotal: "10000.00",
          netRevenue: "200000.00",
          estimatedCogs: "150000.00",
          grossProfit: "50000.00",
          grossMarginPct: "25.00",
          averageOrderValue: "100000.00",
          shortageSalesCount: 0,
        },
        channelBreakdown: [
          {
            channel: "POS",
            transactionCount: 1,
            netRevenue: "120000.00",
            estimatedCogs: "90000.00",
            grossProfit: "30000.00",
            marginPct: "25.00",
            revenuePct: "60.0",
          },
          {
            channel: "ONLINE",
            transactionCount: 1,
            netRevenue: "80000.00",
            estimatedCogs: "60000.00",
            grossProfit: "20000.00",
            marginPct: "25.00",
            revenuePct: "40.0",
          },
        ],
        paymentBreakdown: [
          {
            method: "CASH",
            transactionCount: 2,
            totalAmount: "200000.00",
            percentage: "100.0",
          },
        ],
        dailySeries: [],
        topProducts: [],
        cashierPerformance: [],
        transactions: [],
      };

      const bytes = await buildSalesReportExcel(sampleReport);
      const wb = new ExcelJS.Workbook();
      const arrayBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      await wb.xlsx.load(arrayBuffer);

      const wsSummary = wb.getWorksheet("Ringkasan")!;
      const allCellValues: string[] = [];
      wsSummary.eachRow((row) => {
        row.eachCell((cell) => {
          allCellValues.push(String(cell.value ?? ""));
        });
      });

      expect(
        allCellValues.some((v) => v.includes("PPN Keluaran")),
      ).toBe(true);
      expect(
        allCellValues.some((v) =>
          v.includes("PERBANDINGAN KANAL PENJUALAN"),
        ),
      ).toBe(true);
      expect(allCellValues).toContain("Kasir (POS)");
      expect(allCellValues).toContain("Pesanan Online");
    });
  });
});
