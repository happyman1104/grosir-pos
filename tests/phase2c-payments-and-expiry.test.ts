import { describe, expect, it } from "vitest";
import { midtransWebhookSchema, publicCheckoutSchema } from "@/features/o2o/schemas";
import { isCsrfWebhookBypassPath } from "@/server/auth/csrf";
import {
  createDigitalPaymentCharge,
  resolveDigitalPaymentChannel,
} from "@/server/payments/gateway";
import {
  computeMidtransSignatureKey,
  verifyMidtransSignatureKey,
} from "@/server/payments/signature";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

describe("Sub-Fase 2C: Payment Gateway Dual-Mode (MOCK + MIDTRANS) & Auto-Expire", () => {
  describe("Midtrans SHA-512 Signature Verification", () => {
    it("computes deterministic SHA-512 signature and verifies constant-time match", () => {
      const sig = computeMidtransSignatureKey({
        orderId: "ORD-PST-261207-ABCD",
        statusCode: "200",
        grossAmount: "125000.00",
        serverKey: "SB-Mid-server-test-key-12345",
      });

      expect(sig).toHaveLength(128);
      expect(
        verifyMidtransSignatureKey({
          orderId: "ORD-PST-261207-ABCD",
          statusCode: "200",
          grossAmount: "125000.00",
          serverKey: "SB-Mid-server-test-key-12345",
          providedSignature: sig,
        }),
      ).toBe(true);

      // Tampered amount must fail
      expect(
        verifyMidtransSignatureKey({
          orderId: "ORD-PST-261207-ABCD",
          statusCode: "200",
          grossAmount: "1000.00",
          serverKey: "SB-Mid-server-test-key-12345",
          providedSignature: sig,
        }),
      ).toBe(false);

      // Wrong server key must fail
      expect(
        verifyMidtransSignatureKey({
          orderId: "ORD-PST-261207-ABCD",
          statusCode: "200",
          grossAmount: "125000.00",
          serverKey: "wrong-key",
          providedSignature: sig,
        }),
      ).toBe(false);
    });
  });

  describe("Payment Channel Resolution & MOCK Charge Generator", () => {
    it("resolves digital payment channels accurately by paymentMethod", () => {
      expect(resolveDigitalPaymentChannel("CASH", "VA_BCA")).toBeNull();
      expect(resolveDigitalPaymentChannel("QRIS", null)).toBe("QRIS");
      expect(resolveDigitalPaymentChannel("TRANSFER", null)).toBe("VA_BCA");
      expect(resolveDigitalPaymentChannel("TRANSFER", "VA_MANDIRI")).toBe(
        "VA_MANDIRI",
      );
    });

    it("generates MOCK QRIS payload and Virtual Account numbers with 30-min expiry", async () => {
      const prevProvider = process.env.PAYMENT_PROVIDER;
      process.env.PAYMENT_PROVIDER = "MOCK";
      try {
        const fixedNow = new Date("2026-12-07T04:00:00.000Z");

        const qrisCharge = await createDigitalPaymentCharge({
          externalOrderId: "ORD-PST-261207-Q001",
          grossAmount: "75000.00",
          channel: "QRIS",
          customerName: "Budi",
          customerPhone: "081234567890",
          storeName: "Toko Berkah",
          now: fixedNow,
        });
        expect(qrisCharge.provider).toBe("MOCK");
        expect(qrisCharge.qrString).toContain("ORD-PST-261207-Q001");
        expect(qrisCharge.vaNumber).toBeNull();
        expect(qrisCharge.expiresAt.getTime() - fixedNow.getTime()).toBe(
          30 * 60 * 1000,
        );

        const vaCharge = await createDigitalPaymentCharge({
          externalOrderId: "ORD-PST-261207-V001",
          grossAmount: "150000.00",
          channel: "VA_BCA",
          customerName: "Siti",
          customerPhone: "081234567891",
          storeName: "Toko Berkah",
          now: fixedNow,
        });
        expect(vaCharge.provider).toBe("MOCK");
        expect(vaCharge.bankCode).toBe("BCA");
        expect(vaCharge.vaNumber?.startsWith("8808")).toBe(true);
        expect(vaCharge.qrString).toBeNull();
      } finally {
        if (prevProvider === undefined) delete process.env.PAYMENT_PROVIDER;
        else process.env.PAYMENT_PROVIDER = prevProvider;
      }
    });
  });

  describe("Webhook CSRF Bypass & Schemas", () => {
    it("only bypasses browser CSRF origin check for /api/webhooks/* and /api/cron/*", () => {
      expect(isCsrfWebhookBypassPath("/api/webhooks/payments/midtrans")).toBe(
        true,
      );
      expect(isCsrfWebhookBypassPath("/api/cron/expire-orders")).toBe(true);
      expect(isCsrfWebhookBypassPath("/api/sales")).toBe(false);
      expect(isCsrfWebhookBypassPath("/api/promos")).toBe(false);
    });

    it("validates paymentChannel in checkout schema and midtransWebhookSchema", () => {
      const checkout = publicCheckoutSchema.parse({
        storeId: UUID_1,
        fulfillmentType: "PICKUP",
        paymentMethod: "TRANSFER",
        paymentChannel: "VA_BRI",
        customerName: "Pak Anton",
        customerPhone: "081234567890",
        items: [{ productId: UUID_2, productUnitId: UUID_3, qty: "1" }],
      });
      expect(checkout.paymentChannel).toBe("VA_BRI");

      const webhook = midtransWebhookSchema.parse({
        order_id: "ORD-PST-261207-V001",
        status_code: 200,
        gross_amount: "150000.00",
        signature_key: "a".repeat(128),
        transaction_status: "settlement",
      });
      expect(webhook.status_code).toBe("200");
    });
  });
});
