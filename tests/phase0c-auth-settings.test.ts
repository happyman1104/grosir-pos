import { describe, expect, it } from "vitest";
import { auditLogQuerySchema } from "@/features/audit/schemas";
import {
  getJakartaDayRange,
  isValidCalendarDate,
} from "@/lib/date";
import {
  APP_TIMEZONE,
  formatJakartaDateTime,
  getJakartaCompactDate,
  nowUtc,
} from "@/lib/timezone";

describe("Fase 0C: Validasi Tanggal Kalender, Audit Schema, & Konsolidasi Timezone", () => {
  it("menolak tanggal kalender yang tidak valid seperti 2026-02-31 dan 2026-99-99", () => {
    expect(isValidCalendarDate("2026-02-28")).toBe(true);
    expect(isValidCalendarDate("2024-02-29")).toBe(true); // tahun kabisat
    expect(isValidCalendarDate("2026-02-29")).toBe(false); // bukan kabisat
    expect(isValidCalendarDate("2026-02-31")).toBe(false);
    expect(isValidCalendarDate("2026-13-01")).toBe(false);
    expect(isValidCalendarDate("2026-99-99")).toBe(false);

    // getJakartaDayRange tidak pernah menghasilkan Invalid Date
    const fallbackRange = getJakartaDayRange("2026-99-99");
    expect(Number.isNaN(fallbackRange.start.getTime())).toBe(false);
    expect(Number.isNaN(fallbackRange.end.getTime())).toBe(false);
  });

  it("auditLogQuerySchema menolak tanggal kalender ilegal", () => {
    expect(
      auditLogQuerySchema.safeParse({
        startDate: "2026-02-31",
        endDate: "2026-03-05",
      }).success,
    ).toBe(false);
    expect(
      auditLogQuerySchema.safeParse({
        startDate: "2026-99-99",
      }).success,
    ).toBe(false);
    expect(
      auditLogQuerySchema.safeParse({
        startDate: "2026-03-01",
        endDate: "2026-03-10",
      }).success,
    ).toBe(true);
  });

  it("timezone.ts mengekspor ulang helper zona Asia/Jakarta secara konsisten", () => {
    expect(APP_TIMEZONE).toBe("Asia/Jakarta");
    const sample = new Date("2026-05-15T05:00:00.000Z");
    expect(getJakartaCompactDate(sample)).toBe("20260515");
    expect(formatJakartaDateTime(sample)).toContain("15/05/2026");
    expect(nowUtc()).toBeInstanceOf(Date);
  });
});
