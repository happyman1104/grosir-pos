import { describe, expect, it } from "vitest";
import {
  isValidDecimalString,
  nonNegativeMoneyString,
  positiveMoneyString,
  positiveQtyString,
} from "@/lib/decimal-schema";
import { signSessionToken, verifySessionToken } from "@/server/auth/jwt";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";

describe("High Findings: Auth JWT tokenVersion, Audit IP, & Decimal Helpers", () => {
  it("embeds and verifies tokenVersion in session JWT", async () => {
    const prevSecret = process.env.AUTH_SECRET;
    process.env.AUTH_SECRET = "test-secret-key-at-least-32-chars-long";
    try {
      const token = await signSessionToken({
        userId: "u-1",
        tenantId: "t-1",
        storeId: "s-1",
        deviceId: null,
        role: "OWNER",
        tokenVersion: 4,
      });
      const verified = await verifySessionToken(token);
      expect(verified).not.toBeNull();
      expect(verified?.tokenVersion).toBe(4);
      expect(verified?.userId).toBe("u-1");
    } finally {
      if (prevSecret === undefined) {
        delete process.env.AUTH_SECRET;
      } else {
        process.env.AUTH_SECRET = prevSecret;
      }
    }
  });

  it("extractClientIpOrNull returns null for missing, invalid, or oversized IPs", () => {
    expect(extractClientIpOrNull(new Headers())).toBeNull();
    expect(
      extractClientIpOrNull(
        new Headers({ "x-forwarded-for": "spoofed-value-over-45-chars-".repeat(3) }),
      ),
    ).toBeNull();
    expect(
      extractClientIpOrNull(
        new Headers({ "x-forwarded-for": "203.0.113.42, 10.0.0.1" }),
      ),
    ).toBe("203.0.113.42");
  });

  it("strictly rejects empty, Infinity, scientific notation, and DECIMAL overflow", () => {
    expect(isValidDecimalString("", { allowZero: true })).toBe(false);
    expect(isValidDecimalString("   ", { allowZero: true })).toBe(false);
    expect(isValidDecimalString("Infinity", { allowZero: true })).toBe(false);
    expect(isValidDecimalString("1e20", { allowZero: true })).toBe(false);
    expect(isValidDecimalString("-5", { allowZero: true })).toBe(false);
    expect(isValidDecimalString("99999999999999.99", { allowZero: true })).toBe(
      false,
    );
    expect(isValidDecimalString("12.345", { maxDecimals: 2 })).toBe(false);
    expect(isValidDecimalString("12.345", { maxDecimals: 3 })).toBe(true);

    expect(positiveMoneyString().safeParse("1000.50").success).toBe(true);
    expect(positiveMoneyString().safeParse("0").success).toBe(false);
    expect(nonNegativeMoneyString().safeParse("0").success).toBe(true);
    expect(positiveQtyString().safeParse("0.250").success).toBe(true);
    expect(positiveQtyString().safeParse("Infinity").success).toBe(false);
  });
});
