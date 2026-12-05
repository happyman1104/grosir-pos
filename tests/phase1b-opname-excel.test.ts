import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  calculateOpnameLineVariance,
  summarizeOpnameItems,
  validateOpnameCountedQty,
} from "@/features/inventory/opname";
import {
  buildProductsExcelBuffer,
  parseProductsExcelBuffer,
  PRODUCT_EXCEL_HEADERS,
  sanitizeProductExcelText,
} from "@/features/inventory/product-excel";
import {
  createOpnameSchema,
  setProductStatusSchema,
} from "@/features/inventory/schemas";
import type { ProductCatalogItemDTO } from "@/types/inventory";

describe("Phase 1B: Stock Opname Variance & Validation", () => {
  it("calculates positive, negative, and zero variance with decimal precision", () => {
    const surplus = calculateOpnameLineVariance({
      systemQtyBase: "10.000",
      countedQtyBase: "12.500",
      unitCost: "14000",
    });
    expect(surplus.varianceQtyBase.toFixed(3)).toBe("2.500");
    expect(surplus.varianceValue.toFixed(2)).toBe("35000.00");

    const loss = calculateOpnameLineVariance({
      systemQtyBase: "20",
      countedQtyBase: "17",
      unitCost: "3250.50",
    });
    expect(loss.varianceQtyBase.toFixed(3)).toBe("-3.000");
    expect(loss.varianceValue.toFixed(2)).toBe("-9751.50");

    const exact = calculateOpnameLineVariance({
      systemQtyBase: "5",
      countedQtyBase: "5",
      unitCost: "10000",
    });
    expect(exact.varianceQtyBase.toFixed(3)).toBe("0.000");
    expect(exact.varianceValue.toFixed(2)).toBe("0.00");
  });

  it("enforces integer counted qty for non-weighable products and allows decimals for weighable", () => {
    const nonWeighableFrac = validateOpnameCountedQty({
      countedQtyBase: "5.5",
      isWeighable: false,
      productName: "Indomie",
    });
    expect(nonWeighableFrac.valid).toBe(false);

    const nonWeighableInt = validateOpnameCountedQty({
      countedQtyBase: "5",
      isWeighable: false,
      productName: "Indomie",
    });
    expect(nonWeighableInt.valid).toBe(true);

    const weighableFrac = validateOpnameCountedQty({
      countedQtyBase: "12.375",
      isWeighable: true,
      productName: "Beras",
    });
    expect(weighableFrac.valid).toBe(true);

    const negative = validateOpnameCountedQty({
      countedQtyBase: "-1",
      isWeighable: true,
    });
    expect(negative.valid).toBe(false);
  });

  it("summarizes opname items accurately", () => {
    const summary = summarizeOpnameItems([
      { varianceQtyBase: "5.000", varianceValue: "50000.00" },
      { varianceQtyBase: "-2.000", varianceValue: "-30000.00" },
      { varianceQtyBase: "0.000", varianceValue: "0.00" },
    ]);
    expect(summary.itemCount).toBe(3);
    expect(summary.changedItemCount).toBe(2);
    expect(summary.totalPositiveVarianceQty.toFixed(3)).toBe("5.000");
    expect(summary.totalNegativeVarianceQty.toFixed(3)).toBe("-2.000");
    expect(summary.totalVarianceValue.toFixed(2)).toBe("20000.00");
  });

  it("validates opname & product status schemas", () => {
    expect(setProductStatusSchema.safeParse({ isActive: false }).success).toBe(
      true,
    );
    expect(
      createOpnameSchema.safeParse({
        notes: "Opname mingguan",
        items: [],
      }).success,
    ).toBe(false);
    expect(
      createOpnameSchema.safeParse({
        notes: "Opname mingguan",
        items: [
          {
            productId: "11111111-1111-4111-8111-111111111111",
            countedQtyBase: "15",
          },
        ],
      }).success,
    ).toBe(true);
  });
});

describe("Phase 1B: Product Catalog Excel Export & Import", () => {
  it("sanitizes formula prefixes on export", () => {
    expect(sanitizeProductExcelText("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(sanitizeProductExcelText("+cmd|' /C calc'!A0")).toBe(
      "'+cmd|' /C calc'!A0",
    );
    expect(sanitizeProductExcelText("Minyak Goreng 1L")).toBe(
      "Minyak Goreng 1L",
    );
  });

  it("round-trips exported template and classifies CREATE vs UPDATE", async () => {
    const templateBuffer = await buildProductsExcelBuffer({
      products: [],
      tenantName: "Toko Jaya",
      storeCode: "PST",
      storeName: "Pusat",
      includeCostPrice: true,
      mode: "template",
    });

    const parsed = await parseProductsExcelBuffer({
      buffer: templateBuffer,
      existingProducts: [
        {
          id: "prod-1",
          sku: "IND-GRG-01",
          barcode: "8991002101012",
          baseUnit: "PCS",
          unitBarcodes: ["8991002101012"],
        },
      ],
    });

    expect(parsed.totalRows).toBe(2);
    expect(parsed.errorCount).toBe(0);
    expect(parsed.updateCount).toBe(1);
    expect(parsed.createCount).toBe(1);
    expect(parsed.validRows[0].action).toBe("UPDATE");
    expect(parsed.validRows[0].initialStockQty).toBe("0.000");
    expect(parsed.validRows[1].action).toBe("CREATE");
    expect(parsed.validRows[1].isWeighable).toBe(true);
    expect(parsed.validRows[1].initialStockQty).toBe("100.500");
  });

  it("redacts cost price in catalog export when includeCostPrice is false", async () => {
    const sampleProduct: ProductCatalogItemDTO = {
      id: "prod-x",
      sku: "SKU-001",
      barcode: "8990001",
      name: "Gula Pasir 1Kg",
      category: "Sembako",
      description: null,
      imageUrl: null,
      isOnlineVisible: true,
      baseUnit: "PCS",
      isWeighable: false,
      costPrice: "14500.00",
      baseSellPrice: "16500.00",
      minStockAlert: "10.000",
      isActive: true,
      version: 1,
      updatedAt: new Date().toISOString(),
      units: [],
      priceTiers: [],
      stockBalance: null,
    };

    const buffer = await buildProductsExcelBuffer({
      products: [sampleProduct],
      tenantName: "Toko Jaya",
      storeCode: "PST",
      storeName: "Pusat",
      includeCostPrice: false,
      mode: "catalog",
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      buffer as unknown as Parameters<typeof wb.xlsx.load>[0],
    );
    const ws = wb.getWorksheet("Katalog Produk");
    expect(ws?.getRow(2).getCell(7).value).toBe(0);
    expect(ws?.getRow(2).getCell(8).value).toBe(16500);
  });

  it("rejects formula injection, duplicate SKUs, barcode conflicts, and non-integer stock on non-weighable items", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Katalog Produk");
    ws.addRow([...PRODUCT_EXCEL_HEADERS]);
    // Row 2: formula injection in Name
    ws.addRow([
      "SKU-A",
      "",
      "=HYPERLINK(\"http://evil\")",
      "Umum",
      "PCS",
      "TIDAK",
      1000,
      2000,
      5,
      10,
      "YA",
      "AKTIF",
    ]);
    // Row 3: valid SKU-B
    ws.addRow([
      "SKU-B",
      "899111",
      "Sabun Mandi",
      "Toiletries",
      "PCS",
      "TIDAK",
      3000,
      4000,
      5,
      10,
      "YA",
      "AKTIF",
    ]);
    // Row 4: duplicate SKU-B + decimal stock for non-weighable
    ws.addRow([
      "SKU-B",
      "899222",
      "Sabun Mandi 2",
      "Toiletries",
      "PCS",
      "TIDAK",
      3000,
      4000,
      5,
      2.5,
      "YA",
      "AKTIF",
    ]);
    // Row 5: barcode conflicts with existing product
    ws.addRow([
      "SKU-C",
      "899999",
      "Teh Celup",
      "Minuman",
      "PCS",
      "TIDAK",
      5000,
      7000,
      5,
      10,
      "YA",
      "AKTIF",
    ]);

    const rawBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const parsed = await parseProductsExcelBuffer({
      buffer: rawBuf,
      existingProducts: [
        {
          id: "existing-other",
          sku: "OTHER-1",
          barcode: "899999",
          baseUnit: "PCS",
          unitBarcodes: ["899999"],
        },
      ],
    });

    expect(parsed.totalRows).toBe(4);
    expect(parsed.createCount).toBe(1); // Only SKU-B row 3 is valid
    expect(parsed.errorCount).toBe(3);
    expect(parsed.rows[0].errors.some((e) => e.includes("rumus"))).toBe(true);
    expect(parsed.rows[2].errors.some((e) => e.includes("duplikat"))).toBe(true);
    expect(parsed.rows[2].errors.some((e) => e.includes("bilangan bulat"))).toBe(
      true,
    );
    expect(parsed.rows[3].errors.some((e) => e.includes("Barcode"))).toBe(true);
  });

  it("enforces maxRows limit on import", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Katalog Produk");
    ws.addRow([...PRODUCT_EXCEL_HEADERS]);
    for (let i = 1; i <= 4; i++) {
      ws.addRow([
        `SKU-${i}`,
        "",
        `Produk ${i}`,
        "Umum",
        "PCS",
        "TIDAK",
        1000,
        2000,
        0,
        0,
        "YA",
        "AKTIF",
      ]);
    }
    const rawBuf = Buffer.from(await wb.xlsx.writeBuffer());

    await expect(
      parseProductsExcelBuffer({
        buffer: rawBuf,
        existingProducts: [],
        maxRows: 3,
      }),
    ).rejects.toThrow(/melebihi batas maksimal 3/);
  });
});
