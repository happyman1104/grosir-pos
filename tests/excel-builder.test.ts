import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildSalesReportExcel } from "@/server/reports/excel-builder";
import type { SalesReportDTO } from "@/types/report";

describe("Native Excel (.xlsx) Sales Report Builder", () => {
  it("generates a valid OOXML .xlsx workbook with all 4 formatted worksheets", async () => {
    const sampleReport: SalesReportDTO = {
      meta: {
        tenantName: "Toko Maju Bersama",
        scope: "CURRENT_STORE",
        storeCode: "PST",
        storeName: "[PST] Cabang Pusat",
        startDate: "2026-11-20",
        endDate: "2026-11-26",
        generatedAtJakarta: "26/11/2026 10:00:00 WIB",
      },
      summary: {
        totalTransactions: 3,
        completedTransactions: 2,
        voidedTransactions: 1,
        totalLineItems: 4,
        grossSales: "520000.00",
        totalDiscounts: "20000.00",
        netRevenue: "500000.00",
        estimatedCogs: "380000.00",
        grossProfit: "120000.00",
        grossMarginPct: "24.00",
        averageOrderValue: "250000.00",
        shortageSalesCount: 0,
      },
      paymentBreakdown: [
        {
          method: "CASH",
          transactionCount: 1,
          totalAmount: "300000.00",
          percentage: "60.0",
        },
        {
          method: "QRIS",
          transactionCount: 1,
          totalAmount: "200000.00",
          percentage: "40.0",
        },
        {
          method: "TRANSFER",
          transactionCount: 0,
          totalAmount: "0.00",
          percentage: "0.0",
        },
      ],
      dailySeries: [
        {
          date: "2026-11-26",
          dateLabel: "26/11/2026",
          transactions: 2,
          revenue: "500000.00",
          cogs: "380000.00",
          profit: "120000.00",
          marginPct: "24.00",
        },
      ],
      topProducts: [
        {
          productId: "p1",
          sku: "BERAS-5KG",
          name: "Beras Premium 5Kg",
          baseUnit: "PCS",
          qtyBaseSold: "5.000",
          transactionsCount: 2,
          revenue: "350000.00",
          cogs: "275000.00",
          profit: "75000.00",
          marginPct: "21.43",
        },
      ],
      cashierPerformance: [
        {
          cashierUserId: "u1",
          cashierName: "Siti Kasir",
          completedTransactions: 2,
          voidedTransactions: 1,
          netRevenue: "500000.00",
          estimatedProfit: "120000.00",
        },
      ],
      transactions: [
        {
          id: "s1",
          receiptNumber: "INV-PST-20261126-POS01-0001",
          soldAt: "2026-11-26T03:00:00.000Z",
          soldAtJakarta: "26/11/2026 10:00:00 WIB",
          storeId: "st1",
          storeCode: "PST",
          storeName: "Cabang Pusat",
          cashierName: "Siti Kasir",
          customerName: "Warung Pak Budi",
          status: "COMPLETED",
          paymentMethods: ["CASH"],
          itemCount: 2,
          subtotal: "320000.00",
          discountTotal: "20000.00",
          grandTotal: "300000.00",
          cogs: "230000.00",
          profit: "70000.00",
          hasStockShortage: false,
        },
      ],
    };

    const bytes = await buildSalesReportExcel(sampleReport);

    // Validasi signature biner ZIP/OOXML ("PK")
    expect(bytes.length).toBeGreaterThan(2000);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);

    // Load kembali dengan ExcelJS untuk memastikan workbook valid penuh
    const wb = new ExcelJS.Workbook();
    const arrayBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    await wb.xlsx.load(arrayBuffer);

    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      "Ringkasan",
      "Tren Harian",
      "Produk Terlaris",
      "Detail Transaksi",
    ]);

    const wsTx = wb.getWorksheet("Detail Transaksi")!;
    expect(wsTx.getRow(2).getCell(1).value).toBe("INV-PST-20261126-POS01-0001");
    expect(wsTx.getRow(2).getCell(11).value).toBe(300000);
  });
});
