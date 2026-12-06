import ExcelJS from "exceljs";
import type { AuditLogItemDTO } from "@/types/audit";
import type { InventoryReportDTO, SalesReportDTO } from "@/types/report";

const CURRENCY_FMT = '"Rp "#,##0;-"Rp "#,##0;"Rp "0';
const QTY_FMT = "#,##0.###";
const PCT_FMT = '0.00"%"';

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF065F46" }, // Emerald 800
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFECFDF5" }, // Emerald 50
};

const ZEBRA_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF8FAFC" }, // Slate 50
};

const TOTAL_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFE2E8F0" }, // Slate 200
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

const PAYMENT_LABELS: Record<string, string> = {
  CASH: "Tunai",
  QRIS: "QRIS",
  TRANSFER: "Transfer Bank",
};

const CHANNEL_LABELS: Record<string, string> = {
  POS: "Kasir (POS)",
  ONLINE: "Pesanan Online",
};

function styleHeaderRow(row: ExcelJS.Row, colCount: number) {
  row.height = 24;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = THIN_BORDER;
  }
}

function styleDataRow(row: ExcelJS.Row, colCount: number, isEven: boolean) {
  row.height = 20;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    if (isEven) {
      cell.fill = ZEBRA_FILL;
    }
    cell.font = { size: 10, color: { argb: "FF0F172A" } };
    cell.alignment = { vertical: "middle" };
    cell.border = THIN_BORDER;
  }
}

function styleTotalRow(row: ExcelJS.Row, colCount: number) {
  row.height = 22;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.fill = TOTAL_FILL;
    cell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
    cell.alignment = { vertical: "middle" };
    cell.border = THIN_BORDER;
  }
}

function toNum(value: string): number {
  const n = Number(value);
  return Number.isNaN(n) ? 0 : n;
}

const EXCEL_FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;

/**
 * Mencegah spreadsheet formula injection (CSV/Excel injection) pada sel teks
 * yang berasal dari input pengguna atau data eksternal.
 */
export function sanitizeExcelString(value: string): string {
  if (!value) return value;
  return EXCEL_FORMULA_PREFIX_REGEX.test(value) ? `'${value}` : value;
}

/**
 * Menghasilkan file Excel murni (.xlsx) berisi 4 worksheet terformat rapi:
 * 1. Ringkasan (KPI, Metode Pembayaran, Performa Kasir)
 * 2. Tren Harian
 * 3. Produk Terlaris
 * 4. Detail Transaksi
 */
export async function buildSalesReportExcel(
  report: SalesReportDTO,
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "GrosirPOS";
  workbook.created = new Date();

  // ==========================================================================
  // SHEET 1: RINGKASAN
  // ==========================================================================
  const wsSummary = workbook.addWorksheet("Ringkasan", {
    views: [{ showGridLines: true }],
  });
  wsSummary.columns = [
    { width: 32 },
    { width: 22 },
    { width: 22 },
    { width: 22 },
    { width: 22 },
  ];

  wsSummary.mergeCells("A1:E1");
  const titleCell = wsSummary.getCell("A1");
  const safeTenantTitle = sanitizeExcelString(report.meta.tenantName.toUpperCase());
  titleCell.value = sanitizeExcelString(
    `LAPORAN PENJUALAN & ESTIMASI LABA - ${safeTenantTitle}`,
  );
  titleCell.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
  titleCell.fill = HEADER_FILL;
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(1).height = 30;

  const metaRows: Array<[string, string]> = [
    ["Cakupan Cabang", sanitizeExcelString(report.meta.storeName)],
    [
      "Periode Laporan (WIB)",
      sanitizeExcelString(`${report.meta.startDate} s/d ${report.meta.endDate}`),
    ],
    ["Dibuat Pada", sanitizeExcelString(report.meta.generatedAtJakarta)],
    ...(report.transactionsTruncated && report.transactionsTotal
      ? [
          [
            "Catatan Detail Transaksi",
            `Sheet Detail Transaksi dibatasi ${report.transactions.length.toLocaleString("id-ID")} dari ${report.transactionsTotal.toLocaleString("id-ID")} transaksi terbaru (KPI ringkasan tetap dihitung penuh).`,
          ] as [string, string],
        ]
      : []),
  ];

  metaRows.forEach(([label, val], i) => {
    const row = wsSummary.getRow(2 + i);
    row.getCell(1).value = label;
    row.getCell(1).font = { bold: true, size: 10, color: { argb: "FF334155" } };
    row.getCell(2).value = val;
    row.getCell(2).font = { size: 10, color: { argb: "FF0F172A" } };
    wsSummary.mergeCells(2 + i, 2, 2 + i, 5);
    row.height = 20;
  });

  // Bagian A: Ringkasan Keuangan
  let rowCursor = 3 + metaRows.length;
  wsSummary.mergeCells(rowCursor, 1, rowCursor, 2);
  const secA = wsSummary.getCell(rowCursor, 1);
  secA.value = "A. RINGKASAN KEUANGAN & TRANSAKSI";
  secA.font = { bold: true, size: 11, color: { argb: "FF065F46" } };
  secA.fill = SUBHEADER_FILL;
  wsSummary.getRow(rowCursor).height = 24;
  rowCursor++;

  const kpiHeader = wsSummary.getRow(rowCursor);
  kpiHeader.getCell(1).value = "Metrik";
  kpiHeader.getCell(2).value = "Nilai";
  styleHeaderRow(kpiHeader, 2);
  rowCursor++;

  const kpiRows: Array<{ label: string; value: number; fmt: string; bold?: boolean }> = [
    { label: "Omzet Kotor (Sebelum Diskon)", value: toNum(report.summary.grossSales), fmt: CURRENCY_FMT },
    { label: "Total Diskon (Item + Transaksi)", value: toNum(report.summary.totalDiscounts), fmt: CURRENCY_FMT },
    ...(report.summary.returnsTotal !== undefined
      ? [{ label: "Total Retur Periode (Berdasarkan Tanggal Retur)", value: toNum(report.summary.returnsTotal), fmt: CURRENCY_FMT }]
      : []),
    ...(report.summary.taxTotal !== undefined && toNum(report.summary.taxTotal) > 0
      ? [{ label: "Total Pajak (PPN Keluaran - Terpisah dari Laba Barang)", value: toNum(report.summary.taxTotal), fmt: CURRENCY_FMT }]
      : []),
    ...(report.summary.deliveryFeeTotal !== undefined && toNum(report.summary.deliveryFeeTotal) > 0
      ? [{ label: "Pendapatan Ongkos Kirim Online (Terpisah dari Laba Barang)", value: toNum(report.summary.deliveryFeeTotal), fmt: CURRENCY_FMT }]
      : []),
    { label: "Omzet Bersih (Penjualan Selesai)", value: toNum(report.summary.netRevenue), fmt: CURRENCY_FMT, bold: true },
    { label: "Estimasi HPP (Modal Barang)", value: toNum(report.summary.estimatedCogs), fmt: CURRENCY_FMT },
    { label: "Estimasi Laba Kotor", value: toNum(report.summary.grossProfit), fmt: CURRENCY_FMT, bold: true },
    { label: "Margin Laba Kotor (%)", value: toNum(report.summary.grossMarginPct), fmt: PCT_FMT, bold: true },
    { label: "Rata-rata Nilai Struk", value: toNum(report.summary.averageOrderValue), fmt: CURRENCY_FMT },
    { label: "Jumlah Transaksi Selesai", value: report.summary.completedTransactions, fmt: "#,##0" },
    { label: "Jumlah Transaksi Dibatalkan (Void)", value: report.summary.voidedTransactions, fmt: "#,##0" },
    { label: "Transaksi Dengan Stok Minus", value: report.summary.shortageSalesCount, fmt: "#,##0" },
  ];

  kpiRows.forEach((item, idx) => {
    const r = wsSummary.getRow(rowCursor);
    r.getCell(1).value = item.label;
    r.getCell(2).value = item.value;
    styleDataRow(r, 2, idx % 2 === 1);
    r.getCell(2).numFmt = item.fmt;
    r.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
    if (item.bold) {
      r.getCell(1).font = { bold: true, size: 10, color: { argb: "FF065F46" } };
      r.getCell(2).font = { bold: true, size: 10, color: { argb: "FF065F46" } };
    }
    rowCursor++;
  });

  // Bagian B: Rincian Metode Pembayaran
  rowCursor += 1;
  wsSummary.mergeCells(rowCursor, 1, rowCursor, 4);
  const secB = wsSummary.getCell(rowCursor, 1);
  secB.value = "B. RINCIAN METODE PEMBAYARAN (TRANSAKSI SELESAI)";
  secB.font = { bold: true, size: 11, color: { argb: "FF065F46" } };
  secB.fill = SUBHEADER_FILL;
  wsSummary.getRow(rowCursor).height = 24;
  rowCursor++;

  const payHeader = wsSummary.getRow(rowCursor);
  payHeader.getCell(1).value = "Metode Pembayaran";
  payHeader.getCell(2).value = "Jumlah Struk";
  payHeader.getCell(3).value = "Total Nominal";
  payHeader.getCell(4).value = "Proporsi (%)";
  styleHeaderRow(payHeader, 4);
  rowCursor++;

  report.paymentBreakdown.forEach((p, idx) => {
    const r = wsSummary.getRow(rowCursor);
    r.getCell(1).value = sanitizeExcelString(PAYMENT_LABELS[p.method] ?? p.method);
    r.getCell(2).value = p.transactionCount;
    r.getCell(3).value = toNum(p.totalAmount);
    r.getCell(4).value = toNum(p.percentage);
    styleDataRow(r, 4, idx % 2 === 1);
    r.getCell(2).numFmt = "#,##0";
    r.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(3).numFmt = CURRENCY_FMT;
    r.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(4).numFmt = '0.0"%"';
    r.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
    rowCursor++;
  });

  // Bagian C: Performa Kasir
  rowCursor += 1;
  wsSummary.mergeCells(rowCursor, 1, rowCursor, 5);
  const secC = wsSummary.getCell(rowCursor, 1);
  secC.value = "C. PERFORMA KASIR";
  secC.font = { bold: true, size: 11, color: { argb: "FF065F46" } };
  secC.fill = SUBHEADER_FILL;
  wsSummary.getRow(rowCursor).height = 24;
  rowCursor++;

  const cashierHeader = wsSummary.getRow(rowCursor);
  cashierHeader.getCell(1).value = "Nama Kasir";
  cashierHeader.getCell(2).value = "Transaksi Selesai";
  cashierHeader.getCell(3).value = "Transaksi Void";
  cashierHeader.getCell(4).value = "Omzet Bersih";
  cashierHeader.getCell(5).value = "Estimasi Laba";
  styleHeaderRow(cashierHeader, 5);
  rowCursor++;

  report.cashierPerformance.forEach((c, idx) => {
    const r = wsSummary.getRow(rowCursor);
    r.getCell(1).value = sanitizeExcelString(c.cashierName);
    r.getCell(2).value = c.completedTransactions;
    r.getCell(3).value = c.voidedTransactions;
    r.getCell(4).value = toNum(c.netRevenue);
    r.getCell(5).value = toNum(c.estimatedProfit);
    styleDataRow(r, 5, idx % 2 === 1);
    r.getCell(2).numFmt = "#,##0";
    r.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(3).numFmt = "#,##0";
    r.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(4).numFmt = CURRENCY_FMT;
    r.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(5).numFmt = CURRENCY_FMT;
    r.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
    rowCursor++;
  });

  // Bagian D: Perbandingan Kanal Penjualan (Kasir POS vs Pesanan Online)
  if (report.channelBreakdown && report.channelBreakdown.length > 0) {
    rowCursor += 1;
    wsSummary.mergeCells(rowCursor, 1, rowCursor, 5);
    const secD = wsSummary.getCell(rowCursor, 1);
    secD.value = "D. PERBANDINGAN KANAL PENJUALAN (KASIR VS ONLINE)";
    secD.font = { bold: true, size: 11, color: { argb: "FF065F46" } };
    secD.fill = SUBHEADER_FILL;
    wsSummary.getRow(rowCursor).height = 24;
    rowCursor++;

    const chHeader = wsSummary.getRow(rowCursor);
    chHeader.getCell(1).value = "Kanal Penjualan";
    chHeader.getCell(2).value = "Transaksi";
    chHeader.getCell(3).value = "Omzet Bersih";
    chHeader.getCell(4).value = "Estimasi Laba";
    chHeader.getCell(5).value = "Proporsi (%)";
    styleHeaderRow(chHeader, 5);
    rowCursor++;

    report.channelBreakdown.forEach((ch, idx) => {
      const r = wsSummary.getRow(rowCursor);
      r.getCell(1).value = sanitizeExcelString(
        CHANNEL_LABELS[ch.channel] ?? ch.channel,
      );
      r.getCell(2).value = ch.transactionCount;
      r.getCell(3).value = toNum(ch.netRevenue);
      r.getCell(4).value = toNum(ch.grossProfit);
      r.getCell(5).value = toNum(ch.revenuePct);
      styleDataRow(r, 5, idx % 2 === 1);
      r.getCell(2).numFmt = "#,##0";
      r.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
      r.getCell(3).numFmt = CURRENCY_FMT;
      r.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
      r.getCell(4).numFmt = CURRENCY_FMT;
      r.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
      r.getCell(5).numFmt = '0.0"%"';
      r.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
      rowCursor++;
    });
  }

  // ==========================================================================
  // SHEET 2: TREN HARIAN
  // ==========================================================================
  const wsDaily = workbook.addWorksheet("Tren Harian", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsDaily.columns = [
    { header: "Tanggal (WIB)", width: 16 },
    { header: "Transaksi Selesai", width: 18 },
    { header: "Omzet Bersih", width: 22 },
    { header: "Estimasi HPP", width: 22 },
    { header: "Estimasi Laba Kotor", width: 22 },
    { header: "Margin (%)", width: 14 },
  ];
  styleHeaderRow(wsDaily.getRow(1), 6);

  report.dailySeries.forEach((d, idx) => {
    const r = wsDaily.addRow([
      sanitizeExcelString(d.dateLabel),
      d.transactions,
      toNum(d.revenue),
      toNum(d.cogs),
      toNum(d.profit),
      toNum(d.marginPct),
    ]);
    styleDataRow(r, 6, idx % 2 === 1);
    r.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
    r.getCell(2).numFmt = "#,##0";
    r.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(3).numFmt = CURRENCY_FMT;
    r.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(4).numFmt = CURRENCY_FMT;
    r.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(5).numFmt = CURRENCY_FMT;
    r.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(6).numFmt = PCT_FMT;
    r.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
  });

  const dailyTotalRow = wsDaily.addRow([
    "TOTAL",
    report.summary.completedTransactions,
    toNum(report.summary.netRevenue),
    toNum(report.summary.estimatedCogs),
    toNum(report.summary.grossProfit),
    toNum(report.summary.grossMarginPct),
  ]);
  styleTotalRow(dailyTotalRow, 6);
  dailyTotalRow.getCell(2).numFmt = "#,##0";
  dailyTotalRow.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
  dailyTotalRow.getCell(3).numFmt = CURRENCY_FMT;
  dailyTotalRow.getCell(3).alignment = { horizontal: "right", vertical: "middle" };
  dailyTotalRow.getCell(4).numFmt = CURRENCY_FMT;
  dailyTotalRow.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
  dailyTotalRow.getCell(5).numFmt = CURRENCY_FMT;
  dailyTotalRow.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
  dailyTotalRow.getCell(6).numFmt = PCT_FMT;
  dailyTotalRow.getCell(6).alignment = { horizontal: "right", vertical: "middle" };

  // ==========================================================================
  // SHEET 3: PRODUK TERLARIS
  // ==========================================================================
  const wsProducts = workbook.addWorksheet("Produk Terlaris", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsProducts.columns = [
    { header: "No", width: 6 },
    { header: "SKU", width: 18 },
    { header: "Nama Produk", width: 34 },
    { header: "Satuan Dasar", width: 14 },
    { header: "Qty Terjual (Dasar)", width: 18 },
    { header: "Jml Struk", width: 12 },
    { header: "Omzet", width: 20 },
    { header: "Estimasi HPP", width: 20 },
    { header: "Laba Kotor", width: 20 },
    { header: "Margin (%)", width: 13 },
  ];
  styleHeaderRow(wsProducts.getRow(1), 10);

  report.topProducts.forEach((p, idx) => {
    const r = wsProducts.addRow([
      idx + 1,
      sanitizeExcelString(p.sku),
      sanitizeExcelString(p.name),
      sanitizeExcelString(p.baseUnit),
      toNum(p.qtyBaseSold),
      p.transactionsCount,
      toNum(p.revenue),
      toNum(p.cogs),
      toNum(p.profit),
      toNum(p.marginPct),
    ]);
    styleDataRow(r, 10, idx % 2 === 1);
    r.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
    r.getCell(4).alignment = { horizontal: "center", vertical: "middle" };
    r.getCell(5).numFmt = QTY_FMT;
    r.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(6).numFmt = "#,##0";
    r.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(7).numFmt = CURRENCY_FMT;
    r.getCell(7).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(8).numFmt = CURRENCY_FMT;
    r.getCell(8).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(9).numFmt = CURRENCY_FMT;
    r.getCell(9).alignment = { horizontal: "right", vertical: "middle" };
    r.getCell(10).numFmt = PCT_FMT;
    r.getCell(10).alignment = { horizontal: "right", vertical: "middle" };
  });

  wsProducts.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, report.topProducts.length + 1), column: 10 },
  };

  // ==========================================================================
  // SHEET 4: DETAIL TRANSAKSI
  // ==========================================================================
  const wsTx = workbook.addWorksheet("Detail Transaksi", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsTx.columns = [
    { header: "No. Struk", width: 28 },
    { header: "Tanggal (WIB)", width: 22 },
    { header: "Cabang", width: 22 },
    { header: "Kasir", width: 20 },
    { header: "Pelanggan", width: 22 },
    { header: "Status", width: 13 },
    { header: "Metode Bayar", width: 18 },
    { header: "Jml Item", width: 10 },
    { header: "Subtotal", width: 18 },
    { header: "Diskon", width: 16 },
    { header: "Total Bersih", width: 18 },
    { header: "Estimasi HPP", width: 18 },
    { header: "Estimasi Laba", width: 18 },
    { header: "Catatan Stok", width: 16 },
  ];
  styleHeaderRow(wsTx.getRow(1), 14);

  report.transactions.forEach((tx, idx) => {
    const safeStoreLabel = sanitizeExcelString(
      `[${sanitizeExcelString(tx.storeCode)}] ${sanitizeExcelString(tx.storeName)}`,
    );
    const r = wsTx.addRow([
      sanitizeExcelString(tx.receiptNumber),
      sanitizeExcelString(tx.soldAtJakarta),
      safeStoreLabel,
      sanitizeExcelString(tx.cashierName),
      sanitizeExcelString(tx.customerName ?? "Umum"),
      sanitizeExcelString(tx.status),
      sanitizeExcelString(
        tx.paymentMethods.map((m) => PAYMENT_LABELS[m] ?? m).join(" + "),
      ),
      tx.itemCount,
      toNum(tx.subtotal),
      toNum(tx.discountTotal),
      toNum(tx.grandTotal),
      toNum(tx.cogs),
      toNum(tx.profit),
      tx.hasStockShortage ? "Stok Minus" : "Normal",
    ]);
    styleDataRow(r, 14, idx % 2 === 1);
    r.getCell(6).alignment = { horizontal: "center", vertical: "middle" };
    r.getCell(8).numFmt = "#,##0";
    r.getCell(8).alignment = { horizontal: "right", vertical: "middle" };
    for (const colIdx of [9, 10, 11, 12, 13]) {
      r.getCell(colIdx).numFmt = CURRENCY_FMT;
      r.getCell(colIdx).alignment = { horizontal: "right", vertical: "middle" };
    }
    if (tx.status === "VOIDED") {
      r.getCell(6).font = { bold: true, size: 10, color: { argb: "FFB91C1C" } };
    } else if (tx.status === "PARTIAL_RETURN") {
      r.getCell(6).font = { bold: true, size: 10, color: { argb: "FFB45309" } };
    }
    if (tx.hasStockShortage) {
      r.getCell(14).font = { bold: true, size: 10, color: { argb: "FFB45309" } };
    }
  });

  wsTx.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, report.transactions.length + 1), column: 14 },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

/**
 * Menghasilkan file Excel murni (.xlsx) laporan valuasi persediaan & barang tidak terjual:
 * 1. Ringkasan & Kategori
 * 2. Stok Menipis & Minus
 * 3. Barang Tidak Terjual
 * 4. Valuasi Semua Produk
 */
export async function buildInventoryReportExcel(
  report: InventoryReportDTO,
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "GrosirPOS";
  workbook.created = new Date();

  // ==========================================================================
  // SHEET 1: RINGKASAN & KATEGORI
  // ==========================================================================
  const wsSummary = workbook.addWorksheet("Ringkasan & Kategori", {
    views: [{ showGridLines: true }],
  });
  wsSummary.columns = [
    { width: 32 },
    { width: 16 },
    { width: 22 },
    { width: 22 },
    { width: 22 },
    { width: 14 },
  ];

  wsSummary.mergeCells("A1:F1");
  const titleCell = wsSummary.getCell("A1");
  const safeTenantTitle = sanitizeExcelString(
    report.meta.tenantName.toUpperCase(),
  );
  titleCell.value = sanitizeExcelString(
    `LAPORAN VALUASI PERSEDIAAN & STOK - ${safeTenantTitle}`,
  );
  titleCell.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
  titleCell.fill = HEADER_FILL;
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(1).height = 30;

  const metaRows: Array<[string, string]> = [
    ["Cakupan Cabang", sanitizeExcelString(report.meta.storeName)],
    [
      "Batas Barang Tidak Terjual",
      `${report.meta.deadStockDays} hari tanpa transaksi`,
    ],
    ["Dibuat Pada", sanitizeExcelString(report.meta.generatedAtJakarta)],
  ];

  metaRows.forEach(([label, val], i) => {
    const row = wsSummary.getRow(2 + i);
    row.getCell(1).value = label;
    row.getCell(1).font = { bold: true, size: 10, color: { argb: "FF334155" } };
    row.getCell(2).value = val;
    row.getCell(2).font = { size: 10, color: { argb: "FF0F172A" } };
    wsSummary.mergeCells(2 + i, 2, 2 + i, 6);
    row.height = 20;
  });

  let rowCursor = 6;
  wsSummary.mergeCells(rowCursor, 1, rowCursor, 3);
  const secA = wsSummary.getCell(rowCursor, 1);
  secA.value = "A. RINGKASAN NILAI PERSEDIAAN (BERDASARKAN HARGA MODAL)";
  secA.font = { bold: true, size: 11, color: { argb: "FF065F46" } };
  secA.fill = SUBHEADER_FILL;
  wsSummary.getRow(rowCursor).height = 24;
  rowCursor++;

  const kpiHeader = wsSummary.getRow(rowCursor);
  kpiHeader.getCell(1).value = "Metrik";
  kpiHeader.getCell(2).value = "Nilai";
  kpiHeader.getCell(3).value = "Keterangan";
  styleHeaderRow(kpiHeader, 3);
  rowCursor++;

  const kpiRows: Array<{
    label: string;
    value: number;
    fmt: string;
    note: string;
    bold?: boolean;
  }> = [
    {
      label: "Total Nilai Persediaan",
      value: toNum(report.summary.totalPositiveStockValue),
      fmt: CURRENCY_FMT,
      note: "Total stok positif x harga modal",
      bold: true,
    },
    {
      label: "Nilai Stok Bebas (Siap Jual)",
      value: toNum(report.summary.totalFreeStockValue),
      fmt: CURRENCY_FMT,
      note: "Stok tersedia di luar pesanan online",
    },
    {
      label: "Nilai Stok Dipesan (Online)",
      value: toNum(report.summary.totalReservedStockValue),
      fmt: CURRENCY_FMT,
      note: "Stok sedang dikunci pesanan online aktif",
    },
    {
      label: "Produk Aktif / Berstok Positif",
      value: report.summary.totalActiveProducts,
      fmt: "#,##0",
      note: `${report.summary.productsWithStockCount} produk memiliki stok > 0`,
    },
    {
      label: "Produk Stok Menipis & Minus",
      value: report.summary.lowStockCount,
      fmt: "#,##0",
      note: `${report.summary.shortageCount} produk berstatus stok minus`,
    },
    {
      label: `Barang Tidak Terjual (>= ${report.meta.deadStockDays} Hari)`,
      value: report.summary.deadStockCount,
      fmt: "#,##0",
      note: "Produk berstok yang belum terjual",
    },
    {
      label: "Modal Tertahan di Barang Tidak Terjual",
      value: toNum(report.summary.deadStockValue),
      fmt: CURRENCY_FMT,
      note: "Nilai modal persediaan barang tidak bergerak",
      bold: true,
    },
  ];

  kpiRows.forEach((item, idx) => {
    const r = wsSummary.getRow(rowCursor);
    r.getCell(1).value = item.label;
    r.getCell(2).value = item.value;
    r.getCell(3).value = item.note;
    styleDataRow(r, 3, idx % 2 === 1);
    r.getCell(2).numFmt = item.fmt;
    r.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
    if (item.bold) {
      r.getCell(1).font = { bold: true, size: 10, color: { argb: "FF065F46" } };
      r.getCell(2).font = { bold: true, size: 10, color: { argb: "FF065F46" } };
    }
    rowCursor++;
  });

  // Bagian B: Valuasi per Kategori
  rowCursor += 1;
  wsSummary.mergeCells(rowCursor, 1, rowCursor, 6);
  const secB = wsSummary.getCell(rowCursor, 1);
  secB.value = "B. VALUASI PERSEDIAAN PER KATEGORI";
  secB.font = { bold: true, size: 11, color: { argb: "FF065F46" } };
  secB.fill = SUBHEADER_FILL;
  wsSummary.getRow(rowCursor).height = 24;
  rowCursor++;

  const catHeader = wsSummary.getRow(rowCursor);
  catHeader.getCell(1).value = "Kategori";
  catHeader.getCell(2).value = "Jml Produk";
  catHeader.getCell(3).value = "Nilai Persediaan";
  catHeader.getCell(4).value = "Nilai Stok Bebas";
  catHeader.getCell(5).value = "Nilai Barang Macet";
  catHeader.getCell(6).value = "Porsi (%)";
  styleHeaderRow(catHeader, 6);
  rowCursor++;

  report.byCategory.forEach((cat, idx) => {
    const r = wsSummary.getRow(rowCursor);
    r.getCell(1).value = sanitizeExcelString(cat.category);
    r.getCell(2).value = cat.productCount;
    r.getCell(3).value = toNum(cat.stockValue);
    r.getCell(4).value = toNum(cat.freeStockValue);
    r.getCell(5).value = toNum(cat.deadStockValue);
    r.getCell(6).value = toNum(cat.valuePct);
    styleDataRow(r, 6, idx % 2 === 1);
    r.getCell(2).numFmt = "#,##0";
    r.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
    for (const colIdx of [3, 4, 5]) {
      r.getCell(colIdx).numFmt = CURRENCY_FMT;
      r.getCell(colIdx).alignment = { horizontal: "right", vertical: "middle" };
    }
    r.getCell(6).numFmt = '0.0"%"';
    r.getCell(6).alignment = { horizontal: "right", vertical: "middle" };
    rowCursor++;
  });

  // Helper builder untuk 3 sheet daftar produk persediaan
  function addInventoryProductSheet(
    name: string,
    rows: InventoryReportDTO["products"],
  ) {
    const ws = workbook.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    ws.columns = [
      { header: "SKU", width: 18 },
      { header: "Nama Produk", width: 32 },
      { header: "Kategori", width: 18 },
      { header: "Satuan", width: 10 },
      { header: "Stok Fisik", width: 14 },
      { header: "Dipesan", width: 12 },
      { header: "Tersedia", width: 14 },
      { header: "Min. Stok", width: 12 },
      { header: "Harga Modal", width: 18 },
      { header: "Nilai Persediaan", width: 20 },
      { header: "Terakhir Terjual (WIB)", width: 22 },
      { header: "Hari Tanpa Jual", width: 15 },
      { header: "Status", width: 18 },
    ];
    styleHeaderRow(ws.getRow(1), 13);

    rows.forEach((p, idx) => {
      const statusLabel = p.isShortage
        ? "Stok Minus"
        : p.isLowStock
          ? "Stok Menipis"
          : p.isDeadStock
            ? "Tidak Terjual"
            : "Normal";
      const r = ws.addRow([
        sanitizeExcelString(p.sku),
        sanitizeExcelString(p.name),
        sanitizeExcelString(p.category),
        sanitizeExcelString(p.baseUnit),
        toNum(p.qtyOnHand),
        toNum(p.reservedQty),
        toNum(p.availableQty),
        toNum(p.minStockAlert),
        toNum(p.costPrice),
        toNum(p.stockValue),
        sanitizeExcelString(p.lastSoldAtJakarta ?? "Belum Pernah Terjual"),
        p.daysSinceLastSale !== null ? p.daysSinceLastSale : "Belum Terjual",
        statusLabel,
      ]);
      styleDataRow(r, 13, idx % 2 === 1);
      r.getCell(4).alignment = { horizontal: "center", vertical: "middle" };
      for (const colIdx of [5, 6, 7, 8]) {
        r.getCell(colIdx).numFmt = QTY_FMT;
        r.getCell(colIdx).alignment = { horizontal: "right", vertical: "middle" };
      }
      for (const colIdx of [9, 10]) {
        r.getCell(colIdx).numFmt = CURRENCY_FMT;
        r.getCell(colIdx).alignment = { horizontal: "right", vertical: "middle" };
      }
      r.getCell(12).alignment = { horizontal: "right", vertical: "middle" };
      r.getCell(13).alignment = { horizontal: "center", vertical: "middle" };
      if (p.isShortage) {
        r.getCell(13).font = { bold: true, size: 10, color: { argb: "FFB91C1C" } };
      } else if (p.isLowStock || p.isDeadStock) {
        r.getCell(13).font = { bold: true, size: 10, color: { argb: "FFB45309" } };
      }
    });

    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, rows.length + 1), column: 13 },
    };
  }

  addInventoryProductSheet("Stok Menipis & Minus", report.lowStockItems);
  addInventoryProductSheet("Barang Tidak Terjual", report.deadStockItems);
  addInventoryProductSheet("Valuasi Semua Produk", report.products);

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

function formatAuditMetadataSummary(
  metadata: Record<string, unknown> | null,
): string {
  if (!metadata) return "-";
  const entries = Object.entries(metadata).map(([k, v]) => {
    const valStr =
      v === null || v === undefined
        ? "-"
        : typeof v === "object"
          ? JSON.stringify(v)
          : String(v);
    return `${k}: ${valStr}`;
  });
  const combined = entries.join(" | ") || "-";
  return combined.length > 500 ? `${combined.slice(0, 497)}...` : combined;
}

/**
 * Menghasilkan file Excel murni (.xlsx) untuk ekspor Riwayat Aktivitas (maks 5.000 baris).
 */
export async function buildAuditLogsExcel(params: {
  meta: {
    tenantName: string;
    scopeLabel: string;
    dateRangeLabel: string;
    generatedAtJakarta: string;
    totalCount: number;
    exportedCount: number;
    truncated: boolean;
  };
  items: AuditLogItemDTO[];
}): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "GrosirPOS";
  workbook.created = new Date();

  const wsSummary = workbook.addWorksheet("Ringkasan", {
    views: [{ showGridLines: true }],
  });
  wsSummary.columns = [{ width: 28 }, { width: 46 }];

  wsSummary.mergeCells("A1:B1");
  const titleCell = wsSummary.getCell("A1");
  titleCell.value = sanitizeExcelString(
    `RIWAYAT AKTIVITAS - ${sanitizeExcelString(params.meta.tenantName.toUpperCase())}`,
  );
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.fill = HEADER_FILL;
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(1).height = 28;

  const infoRows: Array<[string, string]> = [
    ["Cakupan Cabang", sanitizeExcelString(params.meta.scopeLabel)],
    ["Periode Filter (WIB)", sanitizeExcelString(params.meta.dateRangeLabel)],
    ["Total Data Sesuai Filter", params.meta.totalCount.toLocaleString("id-ID")],
    [
      "Jumlah Baris Diekspor",
      params.meta.truncated
        ? `${params.meta.exportedCount.toLocaleString("id-ID")} (dibatasi maks 5.000 baris terbaru)`
        : params.meta.exportedCount.toLocaleString("id-ID"),
    ],
    ["Dibuat Pada", sanitizeExcelString(params.meta.generatedAtJakarta)],
  ];

  infoRows.forEach(([label, val], idx) => {
    const r = wsSummary.getRow(3 + idx);
    r.getCell(1).value = label;
    r.getCell(2).value = val;
    styleDataRow(r, 2, idx % 2 === 1);
    r.getCell(1).font = { bold: true, size: 10, color: { argb: "FF334155" } };
  });

  const wsLogs = workbook.addWorksheet("Riwayat Aktivitas", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsLogs.columns = [
    { header: "Waktu (WIB)", width: 22 },
    { header: "Cabang", width: 22 },
    { header: "Pelaku", width: 22 },
    { header: "Email Pelaku", width: 24 },
    { header: "Aksi", width: 28 },
    { header: "Entitas", width: 18 },
    { header: "ID Entitas", width: 36 },
    { header: "Terminal", width: 14 },
    { header: "Alamat IP", width: 16 },
    { header: "Ringkasan Detail", width: 52 },
  ];
  styleHeaderRow(wsLogs.getRow(1), 10);

  params.items.forEach((log, idx) => {
    const storeLabel = log.storeCode
      ? `[${sanitizeExcelString(log.storeCode)}] ${sanitizeExcelString(log.storeName ?? "")}`
      : "Level Toko";
    const r = wsLogs.addRow([
      sanitizeExcelString(log.createdAtJakarta),
      sanitizeExcelString(storeLabel),
      sanitizeExcelString(log.actorName ?? "Sistem"),
      sanitizeExcelString(log.actorEmail ?? "-"),
      sanitizeExcelString(log.action),
      sanitizeExcelString(log.entityType),
      sanitizeExcelString(log.entityId ?? "-"),
      sanitizeExcelString(log.deviceCode ?? "-"),
      sanitizeExcelString(log.ipAddress ?? "-"),
      sanitizeExcelString(formatAuditMetadataSummary(log.metadata)),
    ]);
    styleDataRow(r, 10, idx % 2 === 1);
    r.getCell(5).font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
  });

  wsLogs.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, params.items.length + 1), column: 10 },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}
