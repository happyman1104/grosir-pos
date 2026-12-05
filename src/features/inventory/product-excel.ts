import Decimal from "decimal.js";
import ExcelJS from "exceljs";
import type {
  ProductCatalogItemDTO,
  ProductExcelImportRowResult,
} from "@/types/inventory";

export const MAX_PRODUCT_IMPORT_ROWS = 1000;
export const MAX_PRODUCT_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB

const EXCEL_FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;

export const PRODUCT_EXCEL_HEADERS = [
  "SKU",
  "Barcode",
  "Nama Produk",
  "Kategori",
  "Satuan Dasar",
  "Timbangan (YA/TIDAK)",
  "Harga Modal (HPP)",
  "Harga Jual Dasar",
  "Stok Minimum",
  "Stok Awal (Produk Baru)",
  "Tampil Online (YA/TIDAK)",
  "Status (AKTIF/ARSIP)",
] as const;

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF065F46" },
};

const ZEBRA_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF8FAFC" },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

const CURRENCY_FMT = '"Rp "#,##0;-"Rp "#,##0;"Rp "0';
const QTY_FMT = "#,##0.###";

export function sanitizeProductExcelText(
  value: string | null | undefined,
): string {
  if (!value) return "";
  if (EXCEL_FORMULA_PREFIX_REGEX.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function hasExcelFormulaPrefix(value: string): boolean {
  return EXCEL_FORMULA_PREFIX_REGEX.test(value);
}

export async function buildProductsExcelBuffer(params: {
  products: ProductCatalogItemDTO[];
  tenantName: string;
  storeCode: string;
  storeName: string;
  includeCostPrice: boolean;
  mode: "catalog" | "template";
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "GrosirPOS";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Katalog Produk", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: PRODUCT_EXCEL_HEADERS[0], key: "sku", width: 18 },
    { header: PRODUCT_EXCEL_HEADERS[1], key: "barcode", width: 20 },
    { header: PRODUCT_EXCEL_HEADERS[2], key: "name", width: 34 },
    { header: PRODUCT_EXCEL_HEADERS[3], key: "category", width: 18 },
    { header: PRODUCT_EXCEL_HEADERS[4], key: "baseUnit", width: 14 },
    { header: PRODUCT_EXCEL_HEADERS[5], key: "isWeighable", width: 20 },
    { header: PRODUCT_EXCEL_HEADERS[6], key: "costPrice", width: 18 },
    { header: PRODUCT_EXCEL_HEADERS[7], key: "baseSellPrice", width: 18 },
    { header: PRODUCT_EXCEL_HEADERS[8], key: "minStockAlert", width: 14 },
    { header: PRODUCT_EXCEL_HEADERS[9], key: "stockQty", width: 22 },
    { header: PRODUCT_EXCEL_HEADERS[10], key: "isOnlineVisible", width: 22 },
    { header: PRODUCT_EXCEL_HEADERS[11], key: "status", width: 20 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 26;
  for (let c = 1; c <= PRODUCT_EXCEL_HEADERS.length; c++) {
    const cell = headerRow.getCell(c);
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  }

  const rowsData =
    params.mode === "template"
      ? [
          {
            sku: "IND-GRG-01",
            barcode: "8991002101012",
            name: "Indomie Mi Goreng Spesial 85g",
            category: "Mie Instan",
            baseUnit: "PCS",
            isWeighable: "TIDAK",
            costPrice: 2800,
            baseSellPrice: 3500,
            minStockAlert: 40,
            stockQty: 120,
            isOnlineVisible: "YA",
            status: "AKTIF",
          },
          {
            sku: "BRS-PND-KG",
            barcode: "",
            name: "Beras Pandan Wangi Curah",
            category: "Sembako",
            baseUnit: "KG",
            isWeighable: "YA",
            costPrice: 13500,
            baseSellPrice: 15500,
            minStockAlert: 25,
            stockQty: 100.5,
            isOnlineVisible: "YA",
            status: "AKTIF",
          },
        ]
      : params.products.map((p) => ({
          sku: sanitizeProductExcelText(p.sku),
          barcode: sanitizeProductExcelText(p.barcode),
          name: sanitizeProductExcelText(p.name),
          category: sanitizeProductExcelText(p.category),
          baseUnit: sanitizeProductExcelText(p.baseUnit),
          isWeighable: p.isWeighable ? "YA" : "TIDAK",
          costPrice: params.includeCostPrice ? Number(p.costPrice) || 0 : 0,
          baseSellPrice: Number(p.baseSellPrice) || 0,
          minStockAlert: Number(p.minStockAlert) || 0,
          stockQty: Number(p.stockBalance?.qtyOnHand ?? "0") || 0,
          isOnlineVisible: p.isOnlineVisible ? "YA" : "TIDAK",
          status: p.isActive ? "AKTIF" : "ARSIP",
        }));

  rowsData.forEach((item, index) => {
    const row = sheet.addRow(item);
    row.height = 20;
    const isEven = index % 2 === 1;
    for (let c = 1; c <= PRODUCT_EXCEL_HEADERS.length; c++) {
      const cell = row.getCell(c);
      if (isEven) cell.fill = ZEBRA_FILL;
      cell.font = { size: 10, color: { argb: "FF0F172A" } };
      cell.alignment = { vertical: "middle" };
      cell.border = THIN_BORDER;
    }
    row.getCell(7).numFmt = CURRENCY_FMT;
    row.getCell(8).numFmt = CURRENCY_FMT;
    row.getCell(9).numFmt = QTY_FMT;
    row.getCell(10).numFmt = QTY_FMT;
  });

  // Sheet 2: Panduan Impor
  const guideSheet = workbook.addWorksheet("Panduan Impor");
  guideSheet.columns = [
    { header: "Kolom / Aturan", key: "field", width: 28 },
    { header: "Penjelasan", key: "desc", width: 72 },
  ];
  const guideHeader = guideSheet.getRow(1);
  guideHeader.height = 24;
  for (let c = 1; c <= 2; c++) {
    const cell = guideHeader.getCell(c);
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = THIN_BORDER;
  }

  const guideRows = [
    ["Toko / Cabang", `${params.tenantName} - [${params.storeCode}] ${params.storeName}`],
    ["Batas Baris", `Maksimal ${MAX_PRODUCT_IMPORT_ROWS} baris produk per unggahan (.xlsx, maks. 5 MB).`],
    ["SKU", "Wajib diisi, 2-64 karakter, huruf besar otomatis. Jika SKU sudah ada, data produk diperbarui (UPDATE); jika belum ada, dibuat produk baru (CREATE)."],
    ["Barcode", "Opsional, unik per toko. Kosongkan jika tidak memakai barcode."],
    ["Nama Produk", "Wajib diisi, 2-200 karakter. Jangan diawali simbol rumus (=, +, -, @)."],
    ["Kategori", "Opsional (default: UMUM)."],
    ["Satuan Dasar", "Wajib diisi, contoh: PCS, KG, LITER, GRAM. Satuan dasar produk eksisting yang sudah memiliki riwayat stok/penjualan tidak dapat diubah."],
    ["Timbangan (YA/TIDAK)", "Isi YA untuk produk curah/desimal (misal KG/GRAM), atau TIDAK untuk produk satuan bulat."],
    ["Harga Modal (HPP) & Harga Jual", "Angka >= 0 (maksimal 2 angka desimal), tanpa simbol mata uang atau titik pemisah ribuan."],
    ["Stok Awal (Produk Baru)", "Hanya digunakan untuk menambahkan stok awal pada SKU BARU di cabang aktif. Untuk produk yang sudah ada, perubahan stok tetap harus lewat Restok atau Stock Opname agar kartu stok akurat."],
    ["Tampil Online (YA/TIDAK)", "Isi YA agar tampil di etalase pesan online (/shop), atau TIDAK untuk hanya dijual di kasir POS."],
    ["Status (AKTIF/ARSIP)", "Isi AKTIF atau ARSIP."],
  ];

  guideRows.forEach(([field, desc], idx) => {
    const row = guideSheet.addRow({ field, desc });
    row.height = 24;
    for (let c = 1; c <= 2; c++) {
      const cell = row.getCell(c);
      if (idx % 2 === 1) cell.fill = ZEBRA_FILL;
      cell.font = { size: 10, bold: c === 1, color: { argb: "FF0F172A" } };
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.border = THIN_BORDER;
    }
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export interface ExistingProductLookup {
  id: string;
  sku: string;
  barcode: string | null;
  baseUnit: string;
  unitBarcodes: string[];
  secondaryUnitBarcodes?: string[];
}

export interface ParsedImportProductRow {
  rowNumber: number;
  action: "CREATE" | "UPDATE";
  existingProductId: string | null;
  sku: string;
  barcode: string | null;
  name: string;
  category: string;
  baseUnit: string;
  isWeighable: boolean;
  costPrice: string;
  baseSellPrice: string;
  minStockAlert: string;
  initialStockQty: string;
  isOnlineVisible: boolean;
  isActive: boolean;
}

export interface ParsedProductExcelResult {
  totalRows: number;
  createCount: number;
  updateCount: number;
  errorCount: number;
  rows: ProductExcelImportRowResult[];
  validRows: ParsedImportProductRow[];
}

function extractRawCell(cell: ExcelJS.Cell): {
  text: string;
  isFormulaObject: boolean;
} {
  const val = cell.value;
  if (val === null || val === undefined) {
    return { text: "", isFormulaObject: false };
  }
  if (typeof val === "object") {
    if ("formula" in val || "sharedFormula" in val) {
      return { text: "", isFormulaObject: true };
    }
    if ("richText" in val && Array.isArray(val.richText)) {
      return {
        text: val.richText.map((part) => part.text ?? "").join("").trim(),
        isFormulaObject: false,
      };
    }
    if ("text" in val && typeof val.text === "string") {
      return { text: val.text.trim(), isFormulaObject: false };
    }
    return { text: String(val).trim(), isFormulaObject: false };
  }
  return { text: String(val).trim(), isFormulaObject: false };
}

function parseYesNo(
  raw: string,
  defaultVal: boolean,
  fieldLabel: string,
  errors: string[],
): boolean {
  const up = raw.trim().toUpperCase();
  if (!up) return defaultVal;
  if (up === "YA" || up === "YES" || up === "TRUE" || up === "1") return true;
  if (up === "TIDAK" || up === "NO" || up === "FALSE" || up === "0") {
    return false;
  }
  errors.push(`${fieldLabel} harus bernilai YA atau TIDAK.`);
  return defaultVal;
}

function parseStatusFlag(raw: string, errors: string[]): boolean {
  const up = raw.trim().toUpperCase();
  if (!up || up === "AKTIF" || up === "ACTIVE") return true;
  if (up === "ARSIP" || up === "NONAKTIF" || up === "INACTIVE") return false;
  errors.push("Status harus bernilai AKTIF atau ARSIP.");
  return true;
}

function parseNonNegativeDecimal(
  raw: string,
  maxDecimals: number,
  defaultVal: string,
  fieldLabel: string,
  errors: string[],
): string {
  const cleaned = raw.trim();
  if (!cleaned) return defaultVal;
  const regex = new RegExp(`^\\d+(\\.\\d{1,${maxDecimals}})?$`);
  if (!regex.test(cleaned)) {
    errors.push(
      `${fieldLabel} harus berupa angka >= 0 (maks. ${maxDecimals} desimal).`,
    );
    return defaultVal;
  }
  const d = new Decimal(cleaned);
  if (d.isNegative()) {
    errors.push(`${fieldLabel} tidak boleh negatif.`);
    return defaultVal;
  }
  return d.toFixed(maxDecimals);
}

export async function parseProductsExcelBuffer(params: {
  buffer: Buffer | Uint8Array;
  existingProducts: ExistingProductLookup[];
  maxRows?: number;
}): Promise<ParsedProductExcelResult> {
  const maxRows = params.maxRows ?? MAX_PRODUCT_IMPORT_ROWS;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    Buffer.isBuffer(params.buffer)
      ? (params.buffer as unknown as Parameters<typeof workbook.xlsx.load>[0])
      : (Buffer.from(params.buffer) as unknown as Parameters<
          typeof workbook.xlsx.load
        >[0]),
  );

  const sheet =
    workbook.getWorksheet("Katalog Produk") ?? workbook.worksheets[0];
  if (!sheet) {
    throw new Error("File Excel tidak memiliki worksheet yang dapat dibaca.");
  }

  const existingBySku = new Map<string, ExistingProductLookup>();
  const existingBarcodeOwner = new Map<string, string>(); // barcode -> productId
  for (const prod of params.existingProducts) {
    existingBySku.set(prod.sku.toUpperCase().trim(), prod);
    if (prod.barcode) {
      existingBarcodeOwner.set(prod.barcode.trim(), prod.id);
    }
    for (const ub of prod.unitBarcodes) {
      if (ub) existingBarcodeOwner.set(ub.trim(), prod.id);
    }
  }

  const seenSkusInFile = new Map<string, number>();
  const seenBarcodesInFile = new Map<string, number>();

  const rows: ProductExcelImportRowResult[] = [];
  const validRows: ParsedImportProductRow[] = [];
  let createCount = 0;
  let updateCount = 0;
  let errorCount = 0;

  let dataRowCount = 0;
  const lastRow = sheet.actualRowCount;

  for (let rowNumber = 2; rowNumber <= lastRow; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    const cells = Array.from({ length: 12 }, (_, i) =>
      extractRawCell(row.getCell(i + 1)),
    );

    // Lewati baris yang seluruhnya kosong
    const isEmptyRow = cells.every((c) => !c.text && !c.isFormulaObject);
    if (isEmptyRow) continue;

    dataRowCount++;
    if (dataRowCount > maxRows) {
      throw new Error(
        `Jumlah baris melebihi batas maksimal ${maxRows} produk per file impor.`,
      );
    }

    const errors: string[] = [];

    // Tolak objek formula Excel pada kolom mana pun
    cells.forEach((cell, idx) => {
      if (cell.isFormulaObject) {
        errors.push(
          `Kolom "${PRODUCT_EXCEL_HEADERS[idx]}" mengandung rumus Excel yang tidak diizinkan.`,
        );
      }
    });

    // Tolak formula prefix pada kolom teks (SKU, Barcode, Nama, Kategori, Satuan)
    for (const textIdx of [0, 1, 2, 3, 4]) {
      if (cells[textIdx].text && hasExcelFormulaPrefix(cells[textIdx].text)) {
        errors.push(
          `Kolom "${PRODUCT_EXCEL_HEADERS[textIdx]}" diawali karakter rumus (=, +, -, @) yang tidak diizinkan.`,
        );
      }
    }

    const sku = cells[0].text.toUpperCase().trim();
    const barcode = cells[1].text.trim() || null;
    const name = cells[2].text.trim();
    const category = cells[3].text.trim() || "UMUM";
    const baseUnit = cells[4].text.toUpperCase().trim();

    if (sku.length < 2 || sku.length > 64) {
      errors.push("SKU wajib diisi (2 sampai 64 karakter).");
    } else if (seenSkusInFile.has(sku)) {
      errors.push(
        `SKU "${sku}" duplikat di dalam file (sudah ada di baris ${seenSkusInFile.get(sku)}).`,
      );
    } else {
      seenSkusInFile.set(sku, rowNumber);
    }

    if (barcode && barcode.length > 64) {
      errors.push("Barcode maksimal 64 karakter.");
    }

    if (name.length < 2 || name.length > 200) {
      errors.push("Nama Produk wajib diisi (2 sampai 200 karakter).");
    }

    if (category.length > 100) {
      errors.push("Kategori maksimal 100 karakter.");
    }

    if (baseUnit.length < 1 || baseUnit.length > 32) {
      errors.push("Satuan Dasar wajib diisi (maksimal 32 karakter).");
    }

    const isWeighable = parseYesNo(
      cells[5].text,
      false,
      "Timbangan",
      errors,
    );
    const costPrice = parseNonNegativeDecimal(
      cells[6].text,
      2,
      "0.00",
      "Harga Modal (HPP)",
      errors,
    );
    const baseSellPrice = parseNonNegativeDecimal(
      cells[7].text,
      2,
      "0.00",
      "Harga Jual Dasar",
      errors,
    );
    const minStockAlert = parseNonNegativeDecimal(
      cells[8].text,
      3,
      "0.000",
      "Stok Minimum",
      errors,
    );
    const initialStockQty = parseNonNegativeDecimal(
      cells[9].text,
      3,
      "0.000",
      "Stok Awal",
      errors,
    );
    const isOnlineVisible = parseYesNo(
      cells[10].text,
      true,
      "Tampil Online",
      errors,
    );
    const isActive = parseStatusFlag(cells[11].text, errors);

    if (!isWeighable && !new Decimal(initialStockQty).isInteger()) {
      errors.push(
        "Stok Awal untuk produk non-timbangan harus berupa bilangan bulat.",
      );
    }

    const existing = sku ? existingBySku.get(sku) ?? null : null;

    if (barcode) {
      if (seenBarcodesInFile.has(barcode)) {
        errors.push(
          `Barcode "${barcode}" duplikat di dalam file (sudah ada di baris ${seenBarcodesInFile.get(barcode)}).`,
        );
      } else {
        seenBarcodesInFile.set(barcode, rowNumber);
      }

      const ownerProductId = existingBarcodeOwner.get(barcode);
      if (ownerProductId && ownerProductId !== existing?.id) {
        errors.push(
          `Barcode "${barcode}" sudah digunakan oleh produk lain di toko ini.`,
        );
      } else if (
        existing?.secondaryUnitBarcodes?.includes(barcode)
      ) {
        errors.push(
          `Barcode "${barcode}" sudah digunakan oleh satuan tambahan (non-dasar) pada produk ini.`,
        );
      }
    }

    if (errors.length > 0) {
      errorCount++;
      rows.push({
        rowNumber,
        action: "ERROR",
        sku: sku || "-",
        name: name || "-",
        category,
        baseUnit: baseUnit || "-",
        costPrice,
        baseSellPrice,
        initialStockQty,
        errors,
      });
    } else {
      const action: "CREATE" | "UPDATE" = existing ? "UPDATE" : "CREATE";
      if (action === "CREATE") createCount++;
      else updateCount++;

      rows.push({
        rowNumber,
        action,
        sku,
        name,
        category,
        baseUnit,
        costPrice,
        baseSellPrice,
        initialStockQty: action === "CREATE" ? initialStockQty : "0.000",
        errors: [],
      });

      validRows.push({
        rowNumber,
        action,
        existingProductId: existing?.id ?? null,
        sku,
        barcode,
        name,
        category,
        baseUnit,
        isWeighable,
        costPrice,
        baseSellPrice,
        minStockAlert,
        initialStockQty: action === "CREATE" ? initialStockQty : "0.000",
        isOnlineVisible,
        isActive,
      });
    }
  }

  if (dataRowCount === 0) {
    throw new Error(
      "File Excel tidak berisi baris data produk (hanya header atau kosong).",
    );
  }

  return {
    totalRows: dataRowCount,
    createCount,
    updateCount,
    errorCount,
    rows,
    validRows,
  };
}
