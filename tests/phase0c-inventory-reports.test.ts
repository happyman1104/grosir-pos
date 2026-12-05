import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { salesReportQuerySchema } from "@/features/reports/schemas";
import { isValidCalendarDate } from "@/lib/date";
import {
  buildSalesReportExcel,
  sanitizeExcelString,
} from "@/server/reports/excel-builder";
import { normalizeAndValidateUnits } from "@/server/services/product.service";
import type { SalesReportDTO } from "@/types/report";

describe("Phase 0C: Inventory, Products, & Reports Regression Tests", () => {
  describe("Excel Formula Injection Sanitization", () => {
    it("prefixes formula trigger characters with a leading single quote", () => {
      expect(sanitizeExcelString("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)");
      expect(sanitizeExcelString("+1+1")).toBe("'+1+1");
      expect(sanitizeExcelString("-2*5")).toBe("'-2*5");
      expect(sanitizeExcelString("@SUM(1,2)")).toBe("'@SUM(1,2)");
      expect(sanitizeExcelString("   =CMD|' /C calc'!A0")).toBe(
        "'   =CMD|' /C calc'!A0",
      );
      expect(sanitizeExcelString("\t=1+1")).toBe("'\t=1+1");
      expect(sanitizeExcelString("\r+1")).toBe("'\r+1");
    });

    it("preserves safe normal strings and empty strings unchanged", () => {
      expect(sanitizeExcelString("")).toBe("");
      expect(sanitizeExcelString("Toko Maju Bersama")).toBe("Toko Maju Bersama");
      expect(sanitizeExcelString("INV-PST-20261126-POS01-0001")).toBe(
        "INV-PST-20261126-POS01-0001",
      );
      expect(sanitizeExcelString("Beras 5Kg (Grade A+)")).toBe(
        "Beras 5Kg (Grade A+)",
      );
      expect(sanitizeExcelString("12345")).toBe("12345");
    });

    it("sanitizes user-controlled cells across all 4 worksheets and omits legacy em dash", async () => {
      const maliciousReport: SalesReportDTO = {
        meta: {
          tenantName: "=HYPERLINK(\"http://evil.test\",\"Klik\")",
          scope: "CURRENT_STORE",
          storeCode: "+PST",
          storeName: "=Cabang Pusat",
          startDate: "2026-11-20",
          endDate: "2026-11-26",
          generatedAtJakarta: "26/11/2026 10:00:00 WIB",
        },
        summary: {
          totalTransactions: 1,
          completedTransactions: 1,
          voidedTransactions: 0,
          totalLineItems: 1,
          grossSales: "100000.00",
          totalDiscounts: "0.00",
          netRevenue: "100000.00",
          estimatedCogs: "80000.00",
          grossProfit: "20000.00",
          grossMarginPct: "20.00",
          averageOrderValue: "100000.00",
          shortageSalesCount: 0,
        },
        paymentBreakdown: [
          {
            method: "CASH",
            transactionCount: 1,
            totalAmount: "100000.00",
            percentage: "100.0",
          },
        ],
        dailySeries: [
          {
            date: "2026-11-26",
            dateLabel: "26/11/2026",
            transactions: 1,
            revenue: "100000.00",
            cogs: "80000.00",
            profit: "20000.00",
            marginPct: "20.00",
          },
        ],
        topProducts: [
          {
            productId: "p1",
            sku: "-SKU-01",
            name: "+Beras Premium",
            baseUnit: "@KG",
            qtyBaseSold: "2.000",
            transactionsCount: 1,
            revenue: "100000.00",
            cogs: "80000.00",
            profit: "20000.00",
            marginPct: "20.00",
          },
        ],
        cashierPerformance: [
          {
            cashierUserId: "u1",
            cashierName: "=KasirJahat()",
            completedTransactions: 1,
            voidedTransactions: 0,
            netRevenue: "100000.00",
            estimatedProfit: "20000.00",
          },
        ],
        transactions: [
          {
            id: "s1",
            receiptNumber: "=INV-001",
            soldAt: "2026-11-26T03:00:00.000Z",
            soldAtJakarta: "26/11/2026 10:00:00 WIB",
            storeId: "st1",
            storeCode: "+PST",
            storeName: "-Cabang",
            cashierName: "@Siti",
            customerName: "  =Warung",
            status: "COMPLETED",
            paymentMethods: ["CASH"],
            itemCount: 1,
            subtotal: "100000.00",
            discountTotal: "0.00",
            grandTotal: "100000.00",
            cogs: "80000.00",
            profit: "20000.00",
            hasStockShortage: false,
          },
        ],
      };

      const bytes = await buildSalesReportExcel(maliciousReport);
      const wb = new ExcelJS.Workbook();
      const arrayBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      await wb.xlsx.load(arrayBuffer);

      const wsSummary = wb.getWorksheet("Ringkasan")!;
      const titleValue = String(wsSummary.getCell("A1").value);
      expect(titleValue).toContain("LAPORAN PENJUALAN & ESTIMASI LABA - ");
      expect(titleValue).not.toContain("\u2014");
      expect(wsSummary.getRow(2).getCell(2).value).toBe("'=Cabang Pusat");

      // Cari baris kasir di Sheet 1
      let foundCashierCell: unknown = null;
      wsSummary.eachRow((row) => {
        if (row.getCell(1).value === "'=KasirJahat()") {
          foundCashierCell = row.getCell(1).value;
        }
      });
      expect(foundCashierCell).toBe("'=KasirJahat()");

      const wsProducts = wb.getWorksheet("Produk Terlaris")!;
      expect(wsProducts.getRow(2).getCell(2).value).toBe("'-SKU-01");
      expect(wsProducts.getRow(2).getCell(3).value).toBe("'+Beras Premium");
      expect(wsProducts.getRow(2).getCell(4).value).toBe("'@KG");

      const wsTx = wb.getWorksheet("Detail Transaksi")!;
      expect(wsTx.getRow(2).getCell(1).value).toBe("'=INV-001");
      expect(wsTx.getRow(2).getCell(4).value).toBe("'@Siti");
      expect(wsTx.getRow(2).getCell(5).value).toBe("'  =Warung");
    });
  });

  describe("Calendar Date Validation (isValidCalendarDate & salesReportQuerySchema)", () => {
    it("validates real calendar dates accurately including leap days", () => {
      expect(isValidCalendarDate("2024-02-29")).toBe(true);
      expect(isValidCalendarDate("2026-01-31")).toBe(true);
      expect(isValidCalendarDate("2026-12-31")).toBe(true);

      expect(isValidCalendarDate("2026-02-31")).toBe(false);
      expect(isValidCalendarDate("2026-02-29")).toBe(false);
      expect(isValidCalendarDate("2025-02-29")).toBe(false);
      expect(isValidCalendarDate("2026-13-01")).toBe(false);
      expect(isValidCalendarDate("2026-04-31")).toBe(false);
      expect(isValidCalendarDate("2026-00-10")).toBe(false);
      expect(isValidCalendarDate("2026-2-5")).toBe(false);
      expect(isValidCalendarDate("invalid")).toBe(false);
    });

    it("rejects impossible calendar dates in salesReportQuerySchema with clear Indonesian messages", () => {
      const feb31 = salesReportQuerySchema.safeParse({
        startDate: "2026-02-31",
        endDate: "2026-03-05",
      });
      expect(feb31.success).toBe(false);
      if (!feb31.success) {
        expect(feb31.error.issues[0]?.path).toEqual(["startDate"]);
        expect(feb31.error.issues[0]?.message).toContain("valid");
        expect(feb31.error.issues[0]?.message).not.toContain("366");
      }

      const month13 = salesReportQuerySchema.safeParse({
        startDate: "2026-01-01",
        endDate: "2026-13-01",
      });
      expect(month13.success).toBe(false);
      if (!month13.success) {
        expect(month13.error.issues[0]?.path).toEqual(["endDate"]);
        expect(month13.error.issues[0]?.message).toContain("valid");
      }

      const nonLeapFeb29 = salesReportQuerySchema.safeParse({
        startDate: "2025-02-29",
        endDate: "2025-03-01",
      });
      expect(nonLeapFeb29.success).toBe(false);
    });

    it("accepts valid leap-day 2024-02-29 in salesReportQuerySchema", () => {
      const leapResult = salesReportQuerySchema.safeParse({
        startDate: "2024-02-29",
        endDate: "2024-02-29",
        scope: "ALL_STORES",
      });
      expect(leapResult.success).toBe(true);
      if (leapResult.success) {
        expect(leapResult.data.startDate).toBe("2024-02-29");
        expect(leapResult.data.endDate).toBe("2024-02-29");
        expect(leapResult.data.scope).toBe("ALL_STORES");
      }
    });
  });

  describe("Product Base Unit Normalization & Price Sync", () => {
    it("enforces cleanBaseUnit, factorToBase=1.000, and baseSellPrice on existing base unit", () => {
      const normalized = normalizeAndValidateUnits("pcs", "15000", "899001", [
        {
          unitName: "WRONG_NAME",
          barcode: null,
          factorToBase: "10",
          sellPrice: "99999",
          isBaseUnit: true,
          isDefaultSaleUnit: true,
        },
        {
          unitName: "Dus",
          barcode: "899002",
          factorToBase: "40",
          sellPrice: "580000",
          isBaseUnit: false,
          isDefaultSaleUnit: false,
        },
      ]);

      expect(normalized).toHaveLength(2);
      expect(normalized[0].unitName).toBe("PCS");
      expect(normalized[0].factorToBase).toBe("1.000");
      expect(normalized[0].sellPrice).toBe("15000.00");
      expect(normalized[0].isBaseUnit).toBe(true);
      expect(normalized[0].barcode).toBe("899001");

      expect(normalized[1].unitName).toBe("Dus");
      expect(normalized[1].factorToBase).toBe("40.000");
      expect(normalized[1].sellPrice).toBe("580000.00");
      expect(normalized[1].isBaseUnit).toBe(false);
    });
  });
});
