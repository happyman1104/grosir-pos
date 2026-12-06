import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  resetSupervisorCleanupThrottleForTests,
  shouldRunSupervisorTokenCleanup,
  SUPERVISOR_CLEANUP_INTERVAL_MS,
} from "@/server/auth/supervisor-pin";
import { buildSalesReportExcel } from "@/server/reports/excel-builder";
import type { SalesReportDTO } from "@/types/report";

vi.mock("@/infrastructure/database/prisma", () => ({
  prisma: {
    $queryRaw: vi.fn(),
  },
}));

describe("Performance & Scale Optimizations (100+ Concurrent Users)", () => {
  beforeEach(() => {
    resetSupervisorCleanupThrottleForTests();
    vi.clearAllMocks();
  });

  describe("Supervisor Token Cleanup Throttling", () => {
    it("allows cleanup once per 5-minute window and skips rapid repeat calls", () => {
      const t0 = 1_700_000_000_000;
      expect(shouldRunSupervisorTokenCleanup(t0)).toBe(true);
      expect(shouldRunSupervisorTokenCleanup(t0 + 1_000)).toBe(false);
      expect(
        shouldRunSupervisorTokenCleanup(t0 + SUPERVISOR_CLEANUP_INTERVAL_MS - 1),
      ).toBe(false);
      expect(
        shouldRunSupervisorTokenCleanup(t0 + SUPERVISOR_CLEANUP_INTERVAL_MS),
      ).toBe(true);
      expect(
        shouldRunSupervisorTokenCleanup(
          t0 + SUPERVISOR_CLEANUP_INTERVAL_MS + 5_000,
        ),
      ).toBe(false);
    });
  });

  describe("Healthcheck Endpoint (/api/health)", () => {
    it("returns 200 ok with dbLatencyMs when database responds", async () => {
      const { prisma } = await import("@/infrastructure/database/prisma");
      vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ 1: 1 }]);

      const { GET } = await import("@/app/api/health/route");
      const res = await GET();
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(body.status).toBe("ok");
      expect(body.db).toBe("up");
      expect(typeof body.dbLatencyMs).toBe("number");
      expect(typeof body.uptimeSeconds).toBe("number");
    });

    it("returns 503 degraded without leaking internal error details when database fails", async () => {
      const { prisma } = await import("@/infrastructure/database/prisma");
      vi.mocked(prisma.$queryRaw).mockRejectedValueOnce(
        new Error("mysql://root:secret@127.0.0.1:3306 connection refused"),
      );

      const { GET } = await import("@/app/api/health/route");
      const res = await GET();
      const body = await res.json();

      expect(res.status).toBe(503);
      expect(body.status).toBe("degraded");
      expect(body.db).toBe("down");
      expect(JSON.stringify(body)).not.toContain("secret");
      expect(JSON.stringify(body)).not.toContain("3306");
    });
  });

  describe("Excel Export Memory Guard Truncation Notice", () => {
    it("renders truncation metadata note on Sheet 1 when transactionsTruncated is true", async () => {
      const truncatedReport: SalesReportDTO = {
        meta: {
          tenantName: "Toko Besar",
          scope: "ALL_STORES",
          storeCode: null,
          storeName: "Semua Cabang (Gabungan)",
          startDate: "2026-01-01",
          endDate: "2026-12-07",
          generatedAtJakarta: "07/12/2026 10:00:00 WIB",
        },
        summary: {
          totalTransactions: 20000,
          completedTransactions: 19900,
          voidedTransactions: 100,
          totalLineItems: 65000,
          grossSales: "500000000.00",
          totalDiscounts: "10000000.00",
          netRevenue: "490000000.00",
          estimatedCogs: "390000000.00",
          grossProfit: "100000000.00",
          grossMarginPct: "20.41",
          averageOrderValue: "24623.12",
          shortageSalesCount: 0,
        },
        paymentBreakdown: [],
        dailySeries: [],
        topProducts: [],
        cashierPerformance: [],
        transactions: [],
        transactionsTruncated: true,
        transactionsTotal: 20000,
      };

      const bytes = await buildSalesReportExcel(truncatedReport);
      const wb = new ExcelJS.Workbook();
      const arrayBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      await wb.xlsx.load(arrayBuffer);

      const wsSummary = wb.getWorksheet("Ringkasan")!;
      const allText: string[] = [];
      wsSummary.eachRow((row) => {
        row.eachCell((cell) => {
          allText.push(String(cell.value ?? ""));
        });
      });

      expect(allText.some((t) => t.includes("Catatan Detail Transaksi"))).toBe(
        true,
      );
      expect(allText.some((t) => t.includes("KPI ringkasan tetap dihitung penuh"))).toBe(
        true,
      );
    });
  });
});
