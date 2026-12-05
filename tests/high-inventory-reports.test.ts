import { mkdtemp, rm, stat } from "fs/promises";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveEffectiveUnitPrice } from "@/features/inventory/pricing";
import {
  canViewCostPrice,
  redactProductCost,
  redactProductCostList,
} from "@/features/inventory/redact";
import {
  adjustStockSchema,
  MANUAL_ADJUSTMENT_MOVEMENT_TYPES,
  parseMovementsLimit,
  saveProductSchema,
  transferStockSchema,
} from "@/features/inventory/schemas";
import { AppError } from "@/lib/errors";
import { inventoryService } from "@/server/services/inventory.service";
import { validatePriceTiersLogic } from "@/server/services/product.service";
import { productImageStorage } from "@/server/storage/image-storage";
import type { VerifiedAuthContext } from "@/types/auth";
import type { ProductPriceTierDTO } from "@/types/inventory";

const SAMPLE_UUID = "11111111-1111-4111-8111-111111111111";
const SAMPLE_UUID_2 = "22222222-2222-4222-8222-222222222222";

function buildValidProductPayload(overrides: Record<string, unknown> = {}) {
  return {
    sku: "SKU-001",
    name: "Gula Pasir 1Kg",
    baseUnit: "PCS",
    isWeighable: false,
    costPrice: "12000.50",
    baseSellPrice: "15000.00",
    minStockAlert: "5.000",
    units: [
      {
        unitName: "PCS",
        factorToBase: "1",
        sellPrice: "15000",
        isBaseUnit: true,
        isDefaultSaleUnit: true,
      },
    ],
    priceTiers: [],
    ...overrides,
  };
}

describe("HIGH Audit Fixes: Inventory, Product Integrity & Reports", () => {
  describe("Strict Decimal & Trim Validation Schemas", () => {
    it("trims string fields before checking minimum length", () => {
      const padded = saveProductSchema.parse(
        buildValidProductPayload({
          sku: "  SKU-99  ",
          name: "  Beras Pulen  ",
          baseUnit: "  KG  ",
          units: [
            {
              unitName: "  KG  ",
              factorToBase: "1",
              sellPrice: "14000",
              isBaseUnit: true,
              isDefaultSaleUnit: true,
            },
          ],
          priceTiers: [
            {
              unitName: "  KG  ",
              minQty: "5",
              price: "13500",
              tierLabel: "  Grosir  ",
            },
          ],
        }),
      );

      expect(padded.sku).toBe("SKU-99");
      expect(padded.name).toBe("Beras Pulen");
      expect(padded.baseUnit).toBe("KG");
      expect(padded.units[0].unitName).toBe("KG");
      expect(padded.priceTiers[0].unitName).toBe("KG");
      expect(padded.priceTiers[0].tierLabel).toBe("Grosir");

      expect(
        saveProductSchema.safeParse(buildValidProductPayload({ sku: "   " }))
          .success,
      ).toBe(false);
      expect(
        saveProductSchema.safeParse(buildValidProductPayload({ name: " a " }))
          .success,
      ).toBe(false);
      expect(
        saveProductSchema.safeParse(
          buildValidProductPayload({ baseUnit: "   " }),
        ).success,
      ).toBe(false);
      expect(
        saveProductSchema.safeParse(
          buildValidProductPayload({
            units: [
              {
                unitName: "   ",
                factorToBase: "1",
                sellPrice: "15000",
              },
            ],
          }),
        ).success,
      ).toBe(false);
      expect(
        saveProductSchema.safeParse(
          buildValidProductPayload({
            priceTiers: [
              {
                unitName: "   ",
                minQty: "5",
                price: "14000",
              },
            ],
          }),
        ).success,
      ).toBe(false);
    });

    it("rejects scientific notation, Infinity, negatives, overflow, and excessive decimals", () => {
      const badMoney = ["1e6", "Infinity", "-100", "100.123", "", "99999999999999.99"];
      for (const val of badMoney) {
        expect(
          saveProductSchema.safeParse(
            buildValidProductPayload({ baseSellPrice: val }),
          ).success,
        ).toBe(false);
      }

      const badQty = ["1e5", "Infinity", "-1", "0", "1.1234", ""];
      for (const val of badQty) {
        expect(
          transferStockSchema.safeParse({
            productId: SAMPLE_UUID,
            targetStoreId: SAMPLE_UUID_2,
            qty: val,
          }).success,
        ).toBe(false);
      }

      expect(
        saveProductSchema.safeParse(
          buildValidProductPayload({ expectedVersion: 3 }),
        ).success,
      ).toBe(true);
      expect(
        saveProductSchema.safeParse(
          buildValidProductPayload({ expectedVersion: 0 }),
        ).success,
      ).toBe(false);
      expect(
        saveProductSchema.safeParse(
          buildValidProductPayload({ expectedVersion: 1.5 }),
        ).success,
      ).toBe(false);
    });

    it("validates and clamps GET /api/inventory/movements limit strictly", () => {
      expect(parseMovementsLimit(null)).toBe(50);
      expect(parseMovementsLimit("")).toBe(50);
      expect(parseMovementsLimit("   ")).toBe(50);
      expect(parseMovementsLimit("1")).toBe(1);
      expect(parseMovementsLimit("75")).toBe(75);
      expect(parseMovementsLimit("200")).toBe(200);
      expect(parseMovementsLimit("999")).toBe(200);

      expect(() => parseMovementsLimit("0")).toThrow();
      expect(() => parseMovementsLimit("-5")).toThrow();
      expect(() => parseMovementsLimit("12.5")).toThrow();
      expect(() => parseMovementsLimit("abc")).toThrow();
      expect(() => parseMovementsLimit("1e2")).toThrow();
    });
  });

  describe("Manual Stock Adjustment Movement Type Enforcement", () => {
    it("allows only manual adjustment movement types in adjustStockSchema", () => {
      for (const movementType of MANUAL_ADJUSTMENT_MOVEMENT_TYPES) {
        const res = adjustStockSchema.safeParse({
          productId: SAMPLE_UUID,
          movementType,
          qty: "2.500",
          unitCost: "10000.00",
        });
        expect(res.success).toBe(true);
      }

      const systemOnly = ["SALE", "SALE_RETURN", "TRANSFER_IN", "TRANSFER_OUT"];
      for (const movementType of systemOnly) {
        const res = adjustStockSchema.safeParse({
          productId: SAMPLE_UUID,
          movementType,
          qty: "1",
        });
        expect(res.success).toBe(false);
      }
    });

    it("rejects system-only movement types inside inventoryService.recordStockAdjustment", async () => {
      const dummyAuth = {
        user: { id: SAMPLE_UUID, fullName: "Tester", email: "a@b.c" },
        tenant: {
          id: SAMPLE_UUID,
          name: "Toko",
          slug: "toko",
          businessType: "GROSIR",
          stockPolicy: "STRICT_STOCK",
        },
        store: { id: SAMPLE_UUID, code: "PST", name: "Pusat" },
        role: "OWNER",
        device: null,
        canSwitchStore: true,
        availableStores: [],
      } as unknown as VerifiedAuthContext;

      for (const movementType of [
        "SALE",
        "SALE_RETURN",
        "TRANSFER_IN",
        "TRANSFER_OUT",
      ] as const) {
        await expect(
          inventoryService.recordStockAdjustment(dummyAuth, {
            productId: SAMPLE_UUID,
            movementType,
            qty: "1",
          }),
        ).rejects.toBeInstanceOf(AppError);
      }
    });
  });

  describe("Wholesale Price Tier Overlap & Duplicate Validation", () => {
    const units = [{ unitName: "PCS" }, { unitName: "Dus" }];

    it("accepts non-overlapping ranges and separate store/global scopes", () => {
      expect(() =>
        validatePriceTiersLogic(units, [
          {
            unitName: "PCS",
            minQty: "5",
            maxQty: "9",
            price: "3300",
            storeSpecific: false,
          },
          {
            unitName: "PCS",
            minQty: "10",
            maxQty: null,
            price: "3100",
            storeSpecific: false,
          },
          {
            unitName: "PCS",
            minQty: "5",
            maxQty: null,
            price: "3200",
            storeSpecific: true,
          },
          {
            unitName: "Dus",
            minQty: "5",
            maxQty: null,
            price: "110000",
            storeSpecific: false,
          },
        ]),
      ).not.toThrow();
    });

    it("rejects duplicate minQty within the same unit and scope", () => {
      expect(() =>
        validatePriceTiersLogic(units, [
          {
            unitName: "PCS",
            minQty: "5",
            maxQty: "9",
            price: "3300",
            storeSpecific: false,
          },
          {
            unitName: "pcs",
            minQty: "5.000",
            maxQty: "12",
            price: "3200",
            storeSpecific: false,
          },
        ]),
      ).toThrow(AppError);
    });

    it("rejects overlapping closed and open-ended (null maxQty = Infinity) ranges", () => {
      // Touching boundary [5, 10] and [10, 20]
      expect(() =>
        validatePriceTiersLogic(units, [
          { unitName: "PCS", minQty: "5", maxQty: "10", price: "3300" },
          { unitName: "PCS", minQty: "10", maxQty: "20", price: "3100" },
        ]),
      ).toThrow(AppError);

      // Open-ended [5, Infinity) overlaps with [10, Infinity)
      expect(() =>
        validatePriceTiersLogic(units, [
          { unitName: "PCS", minQty: "5", maxQty: null, price: "3300" },
          { unitName: "PCS", minQty: "10", maxQty: null, price: "3100" },
        ]),
      ).toThrow(AppError);

      // Partial overlap [5, 12] and [10, 15]
      expect(() =>
        validatePriceTiersLogic(units, [
          {
            unitName: "PCS",
            minQty: "5",
            maxQty: "12",
            price: "3300",
            storeSpecific: true,
          },
          {
            unitName: "PCS",
            minQty: "10",
            maxQty: "15",
            price: "3100",
            storeSpecific: true,
          },
        ]),
      ).toThrow(AppError);
    });
  });

  describe("Pricing Store-Tier Isolation", () => {
    const tiers: ProductPriceTierDTO[] = [
      {
        id: "t-store-only",
        storeId: "store-2",
        productId: "p1",
        productUnitId: "u-dus",
        minQty: "3.000",
        maxQty: null,
        price: "110000.00",
        tierLabel: "Promo Cabang 2",
        isActive: true,
      },
      {
        id: "t-global",
        storeId: null,
        productId: "p1",
        productUnitId: "u-dus",
        minQty: "5.000",
        maxQty: null,
        price: "115000.00",
        tierLabel: "Grosir Pusat",
        isActive: true,
      },
    ];

    it("does NOT apply store-specific tier when storeId is undefined", () => {
      const qty4 = resolveEffectiveUnitPrice({
        unit: { id: "u-dus", sellPrice: "125000.00" },
        qty: "4",
        priceTiers: tiers,
      });
      expect(qty4.unitPrice.toFixed(2)).toBe("125000.00");
      expect(qty4.appliedTierLabel).toBeNull();

      const qty6 = resolveEffectiveUnitPrice({
        unit: { id: "u-dus", sellPrice: "125000.00" },
        qty: "6",
        priceTiers: tiers,
      });
      expect(qty6.unitPrice.toFixed(2)).toBe("115000.00");
      expect(qty6.appliedTierLabel).toBe("Grosir Pusat");
    });

    it("applies store-specific tier only when storeId matches exactly", () => {
      const match = resolveEffectiveUnitPrice({
        unit: { id: "u-dus", sellPrice: "125000.00" },
        qty: "4",
        priceTiers: tiers,
        storeId: "store-2",
      });
      expect(match.unitPrice.toFixed(2)).toBe("110000.00");
      expect(match.appliedTierLabel).toBe("Promo Cabang 2");
    });
  });

  describe("Product Image Storage & Orphan Cleanup", () => {
    let tempDir = "";
    const previousUploadDir = process.env.UPLOAD_DIR;
    // Minimal 12-byte valid PNG header buffer
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);

    beforeAll(async () => {
      tempDir = await mkdtemp(path.join(os.tmpdir(), "grosirpos-uploads-"));
      process.env.UPLOAD_DIR = tempDir;
    });

    afterAll(async () => {
      if (previousUploadDir === undefined) {
        delete process.env.UPLOAD_DIR;
      } else {
        process.env.UPLOAD_DIR = previousUploadDir;
      }
      if (tempDir) {
        await rm(tempDir, { recursive: true, force: true });
      }
    });

    it("saves, reads, and safely deletes tenant-scoped images while ignoring cross-tenant URLs", async () => {
      const saved = await productImageStorage.saveProductImage({
        tenantId: "tenant_a",
        buffer: validPng,
      });

      expect(saved.url.startsWith("/api/uploads/products/tenant_a/")).toBe(true);
      const filename = saved.url.split("/").pop()!;

      const readBack = await productImageStorage.readProductImage({
        tenantId: "tenant_a",
        filename,
      });
      expect(readBack?.contentType).toBe("image/png");
      expect(readBack?.buffer.equals(validPng)).toBe(true);

      // Cross-tenant deletion must be ignored
      await productImageStorage.deleteProductImageByUrl("tenant_b", saved.url);
      await expect(
        stat(path.join(tempDir, "tenant_a", filename)),
      ).resolves.toBeTruthy();

      // Same-tenant deletion removes file cleanly
      await productImageStorage.deleteProductImageByUrl("tenant_a", saved.url);
      const afterDelete = await productImageStorage.readProductImage({
        tenantId: "tenant_a",
        filename,
      });
      expect(afterDelete).toBeNull();

      // Missing file (ENOENT) must not throw
      await expect(
        productImageStorage.deleteProductImageByUrl("tenant_a", saved.url),
      ).resolves.toBeUndefined();
    });
  });

  describe("Cost Price Redaction by Role", () => {
    it("redacts costPrice for CASHIER and preserves it for OWNER, ADMIN, STOCK_KEEPER", () => {
      const sample = { id: "p1", costPrice: "12500.00" };
      expect(canViewCostPrice("CASHIER")).toBe(false);
      expect(canViewCostPrice("OWNER")).toBe(true);
      expect(canViewCostPrice("ADMIN")).toBe(true);
      expect(canViewCostPrice("STOCK_KEEPER")).toBe(true);

      expect(redactProductCost(sample, "CASHIER").costPrice).toBe("0.00");
      expect(redactProductCost(sample, "STOCK_KEEPER").costPrice).toBe(
        "12500.00",
      );
      expect(redactProductCostList([sample], "CASHIER")[0].costPrice).toBe(
        "0.00",
      );
    });
  });
});
