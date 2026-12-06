import { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  calculateExclusiveTax,
  checkCashierDiscountNeedsApproval,
} from "@/features/pos/supervisor-policy";
import {
  updateStaffSchema,
  updateTenantSettingsSchema,
} from "@/features/settings/schemas";
import { prisma } from "@/infrastructure/database/prisma";
import {
  consumeSupervisorApprovalToken,
  signSupervisorApprovalToken,
  verifySupervisorApprovalToken,
} from "@/server/auth/supervisor-pin";

describe("Phase 1A: Exclusive Tax (PPN) Calculation", () => {
  it("returns 0 when taxEnabled is false", () => {
    const tax = calculateExclusiveTax({
      subtotal: "100000",
      orderDiscount: "0",
      taxEnabled: false,
      taxRatePct: "11",
    });
    expect(tax.toFixed(2)).toBe("0.00");
  });

  it("calculates 11% exclusive tax on subtotal minus orderDiscount", () => {
    const tax = calculateExclusiveTax({
      subtotal: "150000",
      orderDiscount: "50000",
      taxEnabled: true,
      taxRatePct: "11",
    });
    expect(tax.toFixed(2)).toBe("11000.00");
  });

  it("clamps taxable base to 0 when orderDiscount >= subtotal", () => {
    const tax = calculateExclusiveTax({
      subtotal: "50000",
      orderDiscount: "75000",
      taxEnabled: true,
      taxRatePct: "11",
    });
    expect(tax.toFixed(2)).toBe("0.00");
  });

  it("rounds fractional tax using ROUND_HALF_UP to 2 decimals", () => {
    const tax = calculateExclusiveTax({
      subtotal: "12345.67",
      orderDiscount: "0",
      taxEnabled: true,
      taxRatePct: "11",
    });
    // 12345.67 * 0.11 = 1358.0237 -> 1358.02
    expect(tax.toFixed(2)).toBe("1358.02");

    const taxHalfUp = calculateExclusiveTax({
      subtotal: "100.05",
      orderDiscount: "0",
      taxEnabled: true,
      taxRatePct: "11",
    });
    // 100.05 * 0.11 = 11.0055 -> 11.01
    expect(taxHalfUp.toFixed(2)).toBe("11.01");
  });
});

describe("Phase 1A: Cashier Discount Policy", () => {
  it("never requires approval for OWNER or ADMIN regardless of discount", () => {
    const ownerCheck = checkCashierDiscountNeedsApproval({
      role: "OWNER",
      grossSubtotal: "100000",
      itemDiscountTotal: "25000",
      orderDiscount: "25000",
      cashierMaxDiscountPct: "0",
    });
    const adminCheck = checkCashierDiscountNeedsApproval({
      role: "ADMIN",
      grossSubtotal: "100000",
      itemDiscountTotal: "50000",
      orderDiscount: "0",
      cashierMaxDiscountPct: "0",
    });
    expect(ownerCheck.needsApproval).toBe(false);
    expect(adminCheck.needsApproval).toBe(false);
  });

  it("allows CASHIER without approval when total discount is 0", () => {
    const check = checkCashierDiscountNeedsApproval({
      role: "CASHIER",
      grossSubtotal: "100000",
      itemDiscountTotal: "0",
      orderDiscount: "0",
      cashierMaxDiscountPct: "0",
    });
    expect(check.needsApproval).toBe(false);
  });

  it("requires approval for CASHIER when cap is 0% and any discount is given", () => {
    const check = checkCashierDiscountNeedsApproval({
      role: "CASHIER",
      grossSubtotal: "100000",
      itemDiscountTotal: "1000",
      orderDiscount: "0",
      cashierMaxDiscountPct: "0",
    });
    expect(check.needsApproval).toBe(true);
    expect(check.discountPct.toFixed(2)).toBe("1.00");
  });

  it("combines per-item and order discounts against cashierMaxDiscountPct", () => {
    const withinCap = checkCashierDiscountNeedsApproval({
      role: "CASHIER",
      grossSubtotal: "200000",
      itemDiscountTotal: "4000",
      orderDiscount: "6000",
      cashierMaxDiscountPct: "5",
    });
    expect(withinCap.needsApproval).toBe(false);
    expect(withinCap.discountPct.toFixed(2)).toBe("5.00");

    const slightlyAboveCap = checkCashierDiscountNeedsApproval({
      role: "CASHIER",
      grossSubtotal: "200000",
      itemDiscountTotal: "4000",
      orderDiscount: "6001",
      cashierMaxDiscountPct: "5",
    });
    expect(slightlyAboveCap.needsApproval).toBe(true);

    const clearlyAbove = checkCashierDiscountNeedsApproval({
      role: "CASHIER",
      grossSubtotal: "200000",
      itemDiscountTotal: "5000",
      orderDiscount: "5500",
      cashierMaxDiscountPct: "5",
    });
    expect(clearlyAbove.needsApproval).toBe(true);
    expect(clearlyAbove.discountPct.toFixed(2)).toBe("5.25");
  });
});

describe("Phase 1A: Supervisor Approval Token (JWT)", () => {
  const originalSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    process.env.AUTH_SECRET = "test-super-secret-key-for-phase1a-unit-tests";
  });

  afterEach(() => {
    process.env.AUTH_SECRET = originalSecret;
  });

  it("signs and verifies a valid supervisor approval token", async () => {
    const token = await signSupervisorApprovalToken({
      tenantId: "tenant-1",
      storeId: "store-1",
      approverUserId: "user-owner-1",
      approverName: "Budi Owner",
      approverRole: "OWNER",
      scope: "VOID",
    });

    const verified = await verifySupervisorApprovalToken(token, {
      tenantId: "tenant-1",
      storeId: "store-1",
      scope: "VOID",
    });

    expect(verified).not.toBeNull();
    expect(verified?.approverUserId).toBe("user-owner-1");
    expect(verified?.approverRole).toBe("OWNER");
    expect(verified?.scope).toBe("VOID");
    expect(verified?.jti).toBeTruthy();
    expect(verified?.expiresAt).toBeInstanceOf(Date);
  });

  it("enforces single-use jti consumption and rejects replayed token", async () => {
    const token = await signSupervisorApprovalToken({
      tenantId: "tenant-1",
      storeId: "store-1",
      approverUserId: "user-owner-1",
      approverName: "Budi Owner",
      approverRole: "OWNER",
      scope: "VOID",
    });

    const seenJtis = new Set<string>();
    const createSpy = vi
      .spyOn(prisma.usedSupervisorToken, "create")
      .mockImplementation((args) => {
        const jti = args.data.jti;
        if (seenJtis.has(jti)) {
          return Promise.reject(
            new Prisma.PrismaClientKnownRequestError("Unique constraint", {
              code: "P2002",
              clientVersion: "6.6.0",
            }),
          ) as unknown as ReturnType<typeof prisma.usedSupervisorToken.create>;
        }
        seenJtis.add(jti);
        return Promise.resolve({
          jti,
          tenantId: args.data.tenantId,
          scope: args.data.scope,
          approverUserId: args.data.approverUserId,
          expiresAt: new Date(args.data.expiresAt),
          usedAt: new Date(),
        }) as unknown as ReturnType<typeof prisma.usedSupervisorToken.create>;
      });
    const deleteSpy = vi
      .spyOn(prisma.usedSupervisorToken, "deleteMany")
      .mockResolvedValue({ count: 0 });

    try {
      const firstUse = await consumeSupervisorApprovalToken(token, {
        tenantId: "tenant-1",
        storeId: "store-1",
        scope: "VOID",
      });
      expect(firstUse).not.toBeNull();
      expect(firstUse?.jti).toBeTruthy();

      const replayUse = await consumeSupervisorApprovalToken(token, {
        tenantId: "tenant-1",
        storeId: "store-1",
        scope: "VOID",
      });
      expect(replayUse).toBeNull();
    } finally {
      createSpy.mockRestore();
      deleteSpy.mockRestore();
    }
  });

  it("rejects token when scope, storeId, or tenantId mismatches", async () => {
    const token = await signSupervisorApprovalToken({
      tenantId: "tenant-1",
      storeId: "store-1",
      approverUserId: "user-admin-1",
      approverName: "Sari Admin",
      approverRole: "ADMIN",
      scope: "DISCOUNT",
    });

    expect(
      await verifySupervisorApprovalToken(token, {
        tenantId: "tenant-1",
        storeId: "store-1",
        scope: "VOID",
      }),
    ).toBeNull();

    expect(
      await verifySupervisorApprovalToken(token, {
        tenantId: "tenant-1",
        storeId: "store-2",
        scope: "DISCOUNT",
      }),
    ).toBeNull();

    expect(
      await verifySupervisorApprovalToken(token, {
        tenantId: "tenant-2",
        storeId: "store-1",
        scope: "DISCOUNT",
      }),
    ).toBeNull();
  });
});

describe("Phase 1A: Settings & Staff Schema Validation", () => {
  it("validates tax and cashier discount percentages between 0 and 100", () => {
    const valid = updateTenantSettingsSchema.safeParse({
      name: "Toko Makmur",
      businessType: "HYBRID",
      stockPolicy: "STRICT_STOCK",
      taxEnabled: true,
      taxRatePct: "11.5",
      cashierMaxDiscountPct: "5",
    });
    expect(valid.success).toBe(true);

    const tooHighTax = updateTenantSettingsSchema.safeParse({
      name: "Toko Makmur",
      businessType: "HYBRID",
      stockPolicy: "STRICT_STOCK",
      taxEnabled: true,
      taxRatePct: "101",
    });
    expect(tooHighTax.success).toBe(false);

    const negativeCap = updateTenantSettingsSchema.safeParse({
      name: "Toko Makmur",
      businessType: "HYBRID",
      stockPolicy: "STRICT_STOCK",
      cashierMaxDiscountPct: "-1",
    });
    expect(negativeCap.success).toBe(false);
  });

  it("enforces 6-digit numeric format for staff supervisorPin", () => {
    const valid = updateStaffSchema.safeParse({
      fullName: "Admin Toko",
      role: "ADMIN",
      isActive: true,
      supervisorPin: "123456",
    });
    expect(valid.success).toBe(true);

    const shortPin = updateStaffSchema.safeParse({
      fullName: "Admin Toko",
      role: "ADMIN",
      isActive: true,
      supervisorPin: "1234",
    });
    expect(shortPin.success).toBe(false);

    const alphaPin = updateStaffSchema.safeParse({
      fullName: "Admin Toko",
      role: "ADMIN",
      isActive: true,
      supervisorPin: "12ab56",
    });
    expect(alphaPin.success).toBe(false);
  });
});
