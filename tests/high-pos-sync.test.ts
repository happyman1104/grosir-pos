import { describe, expect, it } from "vitest";
import { redactProductCostList } from "@/features/inventory/redact";
import { createSaleSchema, returnSaleSchema } from "@/features/pos/schemas";
import {
  addShiftCashMovementSchema,
  closeShiftSchema,
  openShiftSchema,
} from "@/features/shifts/schemas";
import {
  resolveOfflineSoldAt,
  syncPullQuerySchema,
  syncPushBodySchema,
} from "@/features/sync/schemas";
import { ForbiddenError } from "@/lib/errors";
import { o2oService } from "@/server/services/o2o.service";
import { shiftService } from "@/server/services/shift.service";
import type { VerifiedAuthContext } from "@/types/auth";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

function makeAuth(overrides?: Partial<VerifiedAuthContext>): VerifiedAuthContext {
  return {
    user: {
      id: "user-1",
      fullName: "Staf Uji",
      email: "staf@uji.test",
    },
    role: "CASHIER",
    tenant: {
      id: "tenant-1",
      name: "Toko Uji",
      slug: "toko-uji",
      businessType: "GROSIR",
      stockPolicy: "STRICT_STOCK",
    },
    store: {
      id: "store-1",
      code: "PST",
      name: "Pusat",
      isMain: true,
    },
    device: null,
    canSwitchStore: false,
    availableStores: [
      { id: "store-1", code: "PST", name: "Pusat", isMain: true },
    ],
    memberships: [],
    ...overrides,
  };
}

describe("resolveOfflineSoldAt", () => {
  const now = new Date("2026-12-05T10:00:00.000Z");

  it("menerima clientCreatedAt valid dalam rentang [now - 7 hari, now + 5 menit]", () => {
    const twoHoursAgo = "2026-12-05T08:00:00.000Z";
    expect(resolveOfflineSoldAt(twoHoursAgo, now).toISOString()).toBe(
      twoHoursAgo,
    );

    const exactMinus7Days = new Date(
      now.getTime() - 7 * 24 * 60 * 60 * 1000,
    ).toISOString();
    expect(resolveOfflineSoldAt(exactMinus7Days, now).toISOString()).toBe(
      exactMinus7Days,
    );

    const exactPlus5Min = new Date(
      now.getTime() + 5 * 60 * 1000,
    ).toISOString();
    expect(resolveOfflineSoldAt(exactPlus5Min, now).toISOString()).toBe(
      exactPlus5Min,
    );
  });

  it("fallback ke now jika clientCreatedAt di luar rentang atau tidak valid", () => {
    const tooOld = new Date(
      now.getTime() - 7 * 24 * 60 * 60 * 1000 - 1000,
    ).toISOString();
    expect(resolveOfflineSoldAt(tooOld, now)).toBe(now);

    const tooFuture = new Date(
      now.getTime() + 5 * 60 * 1000 + 1000,
    ).toISOString();
    expect(resolveOfflineSoldAt(tooFuture, now)).toBe(now);

    expect(resolveOfflineSoldAt(null, now)).toBe(now);
    expect(resolveOfflineSoldAt(undefined, now)).toBe(now);
    expect(resolveOfflineSoldAt("", now)).toBe(now);
    expect(resolveOfflineSoldAt("   ", now)).toBe(now);
    expect(resolveOfflineSoldAt("not-a-valid-date", now)).toBe(now);
  });
});

describe("Validasi ketat skema desimal POS, Shift, dan Sync", () => {
  const badValues = [
    "",
    "   ",
    "Infinity",
    "-Infinity",
    "NaN",
    "1e20",
    "1e5",
    "-10",
    "-0.01",
    "99999999999999.99",
  ];

  it("menolak nilai tidak valid pada createSaleSchema dan menerima rupiah pecahan serta qty 3 desimal", () => {
    for (const bad of badValues) {
      expect(
        createSaleSchema.safeParse({
          items: [
            {
              productId: UUID_1,
              productUnitId: UUID_2,
              qty: bad,
            },
          ],
          payments: [{ paymentMethod: "CASH", amount: "10000" }],
        }).success,
      ).toBe(false);

      expect(
        createSaleSchema.safeParse({
          items: [
            {
              productId: UUID_1,
              productUnitId: UUID_2,
              qty: "1",
            },
          ],
          payments: [{ paymentMethod: "CASH", amount: bad }],
        }).success,
      ).toBe(false);
    }

    // Tolak 0 untuk qty dan payment amount
    expect(
      createSaleSchema.safeParse({
        items: [{ productId: UUID_1, productUnitId: UUID_2, qty: "0" }],
        payments: [{ paymentMethod: "CASH", amount: "1000" }],
      }).success,
    ).toBe(false);
    expect(
      createSaleSchema.safeParse({
        items: [{ productId: UUID_1, productUnitId: UUID_2, qty: "1" }],
        payments: [{ paymentMethod: "CASH", amount: "0" }],
      }).success,
    ).toBe(false);

    // Tolak kelebihan digit desimal
    expect(
      createSaleSchema.safeParse({
        items: [{ productId: UUID_1, productUnitId: UUID_2, qty: "1.1234" }],
        payments: [{ paymentMethod: "CASH", amount: "1000" }],
      }).success,
    ).toBe(false);
    expect(
      createSaleSchema.safeParse({
        items: [{ productId: UUID_1, productUnitId: UUID_2, qty: "1" }],
        payments: [{ paymentMethod: "CASH", amount: "1110.111" }],
      }).success,
    ).toBe(false);

    // Terima rupiah pecahan 2 desimal dan qty timbangan 3 desimal
    expect(
      createSaleSchema.safeParse({
        items: [
          {
            productId: UUID_1,
            productUnitId: UUID_2,
            qty: "1.255",
            discountAmount: "0",
          },
        ],
        discountTotal: "0",
        taxTotal: "0",
        payments: [{ paymentMethod: "QRIS", amount: "1110.11" }],
      }).success,
    ).toBe(true);
  });

  it("menolak nilai tidak valid pada returnSaleSchema dan skema Shift", () => {
    for (const bad of badValues) {
      expect(
        returnSaleSchema.safeParse({
          items: [{ saleItemId: UUID_1, qty: bad }],
          refundMethod: "CASH",
          reason: "Kemasan rusak",
        }).success,
      ).toBe(false);

      expect(openShiftSchema.safeParse({ openingCash: bad }).success).toBe(
        false,
      );
      expect(
        closeShiftSchema.safeParse({ closingCashActual: bad }).success,
      ).toBe(false);
      expect(
        addShiftCashMovementSchema.safeParse({
          movementType: "CASH_OUT",
          amount: bad,
          reason: "Beli plastik",
        }).success,
      ).toBe(false);
    }

    // 0 boleh untuk openingCash / closingCashActual, ditolak untuk cash movement
    expect(openShiftSchema.safeParse({ openingCash: "0" }).success).toBe(true);
    expect(
      closeShiftSchema.safeParse({ closingCashActual: "0.00" }).success,
    ).toBe(true);
    expect(
      closeShiftSchema.safeParse({ closingCashActual: "125500.50" }).success,
    ).toBe(true);
    expect(
      addShiftCashMovementSchema.safeParse({
        movementType: "CASH_IN",
        amount: "0",
        reason: "Tambah receh",
      }).success,
    ).toBe(false);
  });

  it("menolak nilai tidak valid pada clientExpectedGrandTotal dan clientItemPrices di syncPushBodySchema", () => {
    const baseOp = {
      operationId: UUID_1,
      operationType: "SALE_CREATE" as const,
      payload: {
        items: [{ productId: UUID_2, productUnitId: UUID_3, qty: "1" }],
        payments: [{ paymentMethod: "CASH" as const, amount: "5000" }],
      },
    };

    expect(
      syncPushBodySchema.safeParse({
        operations: [{ ...baseOp, clientExpectedGrandTotal: "Infinity" }],
      }).success,
    ).toBe(false);

    expect(
      syncPushBodySchema.safeParse({
        operations: [{ ...baseOp, clientExpectedGrandTotal: "1e20" }],
      }).success,
    ).toBe(false);

    expect(
      syncPushBodySchema.safeParse({
        operations: [
          {
            ...baseOp,
            clientItemPrices: [
              { productId: UUID_2, productUnitId: UUID_3, unitPrice: "" },
            ],
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      syncPushBodySchema.safeParse({
        operations: [
          {
            ...baseOp,
            clientExpectedGrandTotal: "5000.00",
            clientItemPrices: [
              {
                productId: UUID_2,
                productUnitId: UUID_3,
                unitPrice: "5000.00",
              },
            ],
          },
        ],
      }).success,
    ).toBe(true);
  });
});

describe("syncPullQuerySchema batas BigInt cursor", () => {
  it("menerima cursor hingga 9223372036854775807 dan menolak overflow", () => {
    expect(syncPullQuerySchema.safeParse({ cursor: "0" }).success).toBe(true);
    expect(
      syncPullQuerySchema.safeParse({ cursor: "9223372036854775807" }).success,
    ).toBe(true);

    // Overflow max signed 64-bit int
    expect(
      syncPullQuerySchema.safeParse({ cursor: "9223372036854775808" }).success,
    ).toBe(false);
    // Lebih dari 19 digit
    expect(
      syncPullQuerySchema.safeParse({ cursor: "10000000000000000000" }).success,
    ).toBe(false);
    expect(syncPullQuerySchema.safeParse({ cursor: "-1" }).success).toBe(false);
    expect(syncPullQuerySchema.safeParse({ cursor: "1e10" }).success).toBe(
      false,
    );
  });
});

describe("RBAC & Redaksi HPP", () => {
  it("menolak STOCK_KEEPER yang mencoba mengubah paymentStatus atau paymentReference pesanan", async () => {
    const stockKeeperAuth = makeAuth({ role: "STOCK_KEEPER" });

    await expect(
      o2oService.updateOrderStatus(stockKeeperAuth, UUID_1, {
        nextStatus: "PREPARING",
        paymentStatus: "PAID",
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      o2oService.updateOrderStatus(stockKeeperAuth, UUID_1, {
        nextStatus: "PREPARING",
        paymentReference: "TRF-123",
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("menolak CASHIER mengelola shift tanpa perangkat terikat", async () => {
    const cashierNoDevice = makeAuth({ role: "CASHIER", device: null });

    await expect(
      shiftService.addCashMovement(cashierNoDevice, UUID_1, {
        movementType: "CASH_OUT",
        amount: "10000",
        reason: "Beli plastik",
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      shiftService.closeShift(cashierNoDevice, UUID_1, {
        closingCashActual: "200000",
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("meredaksi costPrice (HPP) untuk CASHIER tetapi mempertahankan untuk OWNER/ADMIN", () => {
    const sample = [{ id: "p1", costPrice: "12500.00" }];
    expect(redactProductCostList(sample, "CASHIER")[0].costPrice).toBe("0.00");
    expect(redactProductCostList(sample, "OWNER")[0].costPrice).toBe("12500.00");
    expect(redactProductCostList(sample, "ADMIN")[0].costPrice).toBe("12500.00");
  });
});
