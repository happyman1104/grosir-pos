import { describe, expect, it } from "vitest";
import { auditLogQuerySchema } from "@/features/audit/schemas";
import { createSaleSchema } from "@/features/pos/schemas";
import { salesReportQuerySchema } from "@/features/reports/schemas";
import { updateStaffSchema } from "@/features/settings/schemas";
import {
  formatJakartaDateTime as formatDateFromDateLib,
  getJakartaDayRange,
} from "@/lib/date";
import {
  ConflictError,
  handleApiError,
  TooManyRequestsError,
} from "@/lib/errors";
import { formatJakartaDateTime as formatDateFromTimezoneLib } from "@/lib/timezone";

describe("Schemas, Jakarta Timezone, and Error Handler", () => {
  it("formats Jakarta timestamps identically in date.ts and timezone.ts", () => {
    const sample = new Date("2026-11-28T03:15:30.000Z");
    expect(formatDateFromDateLib(sample)).toBe("28/11/2026 10:15:30 WIB");
    expect(formatDateFromTimezoneLib(sample)).toBe("28/11/2026 10:15:30 WIB");
  });

  it("computes exact UTC+7 Jakarta day boundaries", () => {
    const range = getJakartaDayRange("2026-11-28");
    expect(range.start.toISOString()).toBe("2026-11-27T17:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-11-28T16:59:59.999Z");
  });

  it("rejects reversed dates and ranges over 366 days in salesReportQuerySchema", () => {
    expect(
      salesReportQuerySchema.safeParse({
        startDate: "2026-11-28",
        endDate: "2026-11-20",
      }).success,
    ).toBe(false);

    expect(
      salesReportQuerySchema.safeParse({
        startDate: "2025-01-01",
        endDate: "2026-11-28",
      }).success,
    ).toBe(false);

    expect(
      salesReportQuerySchema.safeParse({
        startDate: "2026-11-01",
        endDate: "2026-11-28",
        scope: "ALL_STORES",
      }).success,
    ).toBe(true);
  });

  it("validates createSaleSchema payment methods (no kasbon) and positive qty", () => {
    const valid = createSaleSchema.safeParse({
      items: [
        {
          productId: "11111111-1111-4111-8111-111111111111",
          productUnitId: "22222222-2222-4222-8222-222222222222",
          qty: "1.5",
        },
      ],
      payments: [{ paymentMethod: "QRIS", amount: "15000" }],
    });
    expect(valid.success).toBe(true);

    const kasbonRejected = createSaleSchema.safeParse({
      items: [
        {
          productId: "11111111-1111-4111-8111-111111111111",
          productUnitId: "22222222-2222-4222-8222-222222222222",
          qty: "1",
        },
      ],
      payments: [{ paymentMethod: "KASBON", amount: "15000" }],
    });
    expect(kasbonRejected.success).toBe(false);
  });

  it("validates updateStaffSchema optional newPassword and auditLogQuerySchema defaults", () => {
    expect(
      updateStaffSchema.safeParse({
        fullName: "Rina",
        role: "CASHIER",
        isActive: true,
        newPassword: "",
      }).success,
    ).toBe(true);

    expect(
      updateStaffSchema.safeParse({
        fullName: "Rina",
        role: "CASHIER",
        isActive: true,
        newPassword: "short",
      }).success,
    ).toBe(false);

    const parsedAudit = auditLogQuerySchema.parse({});
    expect(parsedAudit.page).toBe(1);
    expect(parsedAudit.pageSize).toBe(30);
    expect(parsedAudit.scope).toBe("ALL_STORES");
  });

  it("maps TooManyRequestsError (429), ConflictError (409), and SyntaxError (400) properly", () => {
    const r429 = handleApiError(new TooManyRequestsError("Batas tercapai", 120));
    expect(r429.status).toBe(429);
    expect(r429.headers.get("Retry-After")).toBe("120");

    const r409 = handleApiError(new ConflictError("Duplikat"));
    expect(r409.status).toBe(409);

    const r400 = handleApiError(new SyntaxError("Unexpected token"));
    expect(r400.status).toBe(400);
  });
});
