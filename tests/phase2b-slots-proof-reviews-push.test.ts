import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  computeStoreRatingSummary,
  DELIVERY_SLOT_OPTIONS,
  isAllowedDeliverySlotLabel,
} from "@/features/o2o/delivery-slots";
import {
  publicCheckoutSchema,
  savePushSubscriptionSchema,
  submitOrderReviewSchema,
} from "@/features/o2o/schemas";
import { deliveryProofStorage } from "@/server/storage/image-storage";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

// Minimal valid PNG header (16 bytes)
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52,
]);

describe("Sub-Fase 2B: Slot Pengiriman, Foto Bukti Antar, Ulasan, & Push PWA", () => {
  let tempDir = "";
  let prevUploadEnv: string | undefined;

  beforeAll(async () => {
    prevUploadEnv = process.env.DELIVERY_PROOF_UPLOAD_DIR;
    tempDir = await mkdtemp(path.join(os.tmpdir(), "grosirpos-proof-"));
    process.env.DELIVERY_PROOF_UPLOAD_DIR = tempDir;
  });

  afterAll(async () => {
    if (prevUploadEnv === undefined) {
      delete process.env.DELIVERY_PROOF_UPLOAD_DIR;
    } else {
      process.env.DELIVERY_PROOF_UPLOAD_DIR = prevUploadEnv;
    }
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  describe("Delivery Slots & Store Rating Summary", () => {
    it("recognizes all built-in delivery slot labels and rejects unknown labels", () => {
      for (const slot of DELIVERY_SLOT_OPTIONS) {
        expect(isAllowedDeliverySlotLabel(slot.label)).toBe(true);
      }
      expect(isAllowedDeliverySlotLabel("Tengah Malam (02.00)")).toBe(false);
    });

    it("computes rounded 1-decimal store average rating and ignores out-of-range ratings", () => {
      expect(computeStoreRatingSummary([])).toEqual({
        averageRating: 0,
        reviewCount: 0,
      });
      expect(computeStoreRatingSummary([5, 5, 4])).toEqual({
        averageRating: 4.7,
        reviewCount: 3,
      });
      expect(computeStoreRatingSummary([5, 0, 6, 3])).toEqual({
        averageRating: 4,
        reviewCount: 2,
      });
    });
  });

  describe("Zod Validation Schemas (Slot, Review, Push Subscription)", () => {
    it("accepts deliverySlotLabel in publicCheckoutSchema", () => {
      const parsed = publicCheckoutSchema.parse({
        storeId: UUID_1,
        fulfillmentType: "DELIVERY",
        paymentMethod: "CASH",
        customerName: "Ibu Sari",
        customerPhone: "081234567890",
        deliveryAddress: "Jl. Merdeka No. 10, Jakarta",
        deliverySlotLabel: DELIVERY_SLOT_OPTIONS[1].label,
        items: [{ productId: UUID_2, productUnitId: UUID_3, qty: "2" }],
      });
      expect(parsed.deliverySlotLabel).toBe(DELIVERY_SLOT_OPTIONS[1].label);
    });

    it("validates submitOrderReviewSchema boundaries (1 to 5 stars)", () => {
      expect(submitOrderReviewSchema.safeParse({ rating: 0 }).success).toBe(
        false,
      );
      expect(submitOrderReviewSchema.safeParse({ rating: 6 }).success).toBe(
        false,
      );
      expect(
        submitOrderReviewSchema.parse({
          rating: "5",
          comment: "  Barang rapi dan cepat sampai  ",
        }),
      ).toEqual({
        rating: 5,
        comment: "Barang rapi dan cepat sampai",
      });
    });

    it("validates savePushSubscriptionSchema", () => {
      expect(
        savePushSubscriptionSchema.safeParse({
          endpoint: "https://fcm.googleapis.com/fcm/send/sample-token-123",
          p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ",
          authKey: "tBHItJI5svbpez7KI4CCXg",
          orderNumber: "ORD-PST-261207-ABCD",
        }).success,
      ).toBe(true);

      expect(
        savePushSubscriptionSchema.safeParse({
          endpoint: "not-a-url",
          p256dh: "short",
          authKey: "short",
        }).success,
      ).toBe(false);
    });
  });

  describe("Delivery Proof Image Storage Security", () => {
    it("saves and reads valid PNG proof image and blocks path traversal or fake files", async () => {
      const saved = await deliveryProofStorage.saveDeliveryProof({
        tenantId: "tenant_demo_1",
        buffer: VALID_PNG_BYTES,
      });
      expect(saved.url).toMatch(
        /^\/api\/uploads\/delivery-proofs\/tenant_demo_1\/[a-f0-9-]+\.png$/,
      );

      const filename = saved.url.split("/").pop()!;
      const loaded = await deliveryProofStorage.readDeliveryProof({
        tenantId: "tenant_demo_1",
        filename,
      });
      expect(loaded?.contentType).toBe("image/png");
      expect(loaded?.buffer.equals(VALID_PNG_BYTES)).toBe(true);

      // Tolak file non-gambar
      await expect(
        deliveryProofStorage.saveDeliveryProof({
          tenantId: "tenant_demo_1",
          buffer: Buffer.from("<script>alert(1)</script>"),
        }),
      ).rejects.toThrow();

      // Tolak path traversal
      const badRead = await deliveryProofStorage.readDeliveryProof({
        tenantId: "../etc",
        filename: "passwd.png",
      });
      expect(badRead).toBeNull();
    });
  });
});
