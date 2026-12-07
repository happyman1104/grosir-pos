import { describe, expect, it } from "vitest";
import { saveConsumerAddressSchema } from "@/features/consumer/schemas";
import {
  buildGoogleMapsUrl,
  buildOsmEmbedUrl,
  calculateHaversineDistanceKm,
  computeDistanceDeliveryFee,
  formatDistanceKm,
  rankStoresByDistance,
} from "@/features/o2o/geo";
import { publicCheckoutSchema } from "@/features/o2o/schemas";
import { updateStoreSchema } from "@/features/settings/schemas";

describe("Phase 2D: Haversine Geo & Distance Delivery Fee", () => {
  describe("calculateHaversineDistanceKm", () => {
    it("mengembalikan 0 km untuk dua titik koordinat yang identik", () => {
      expect(
        calculateHaversineDistanceKm(-6.208763, 106.845599, -6.208763, 106.845599),
      ).toBe(0);
    });

    it("menghitung jarak Monas ke Bundaran HI secara akurat (~2.2 km)", () => {
      const km = calculateHaversineDistanceKm(
        -6.175392,
        106.827153,
        -6.194957,
        106.823047,
      );
      expect(km).toBeGreaterThanOrEqual(2.1);
      expect(km).toBeLessThanOrEqual(2.35);
    });

    it("menolak koordinat di luar batas geografis", () => {
      expect(() =>
        calculateHaversineDistanceKm(95, 106.8, -6.2, 106.8),
      ).toThrow();
      expect(() =>
        calculateHaversineDistanceKm(-6.2, 190, -6.2, 106.8),
      ).toThrow();
    });
  });

  describe("computeDistanceDeliveryFee", () => {
    it("selalu 0 dan tidak outOfRange untuk PICKUP", () => {
      const res = computeDistanceDeliveryFee({
        fulfillmentType: "PICKUP",
        subtotal: "50000",
        baseDeliveryFee: "5000",
        deliveryFeePerKm: "2000",
        maxDeliveryRadiusKm: "5",
        distanceKm: 20,
      });
      expect(res.fee.toFixed(0)).toBe("0");
      expect(res.outOfRange).toBe(false);
      expect(res.isFreeDelivery).toBe(true);
    });

    it("jatuh kembali ke ongkir flat saat jarak kosong atau tarif per km = 0", () => {
      const noDist = computeDistanceDeliveryFee({
        fulfillmentType: "DELIVERY",
        subtotal: "50000",
        baseDeliveryFee: "7500",
        deliveryFeePerKm: "2000",
        distanceKm: null,
      });
      expect(noDist.fee.toFixed(2)).toBe("7500.00");
      expect(noDist.isDistanceBased).toBe(false);

      const zeroPerKm = computeDistanceDeliveryFee({
        fulfillmentType: "DELIVERY",
        subtotal: "50000",
        baseDeliveryFee: "7500",
        deliveryFeePerKm: "0",
        distanceKm: 4.5,
      });
      expect(zeroPerKm.fee.toFixed(2)).toBe("7500.00");
      expect(zeroPerKm.isDistanceBased).toBe(false);
    });

    it("menghitung ongkir dasar + (jarak km * tarif/km) saat keduanya tersedia", () => {
      const res = computeDistanceDeliveryFee({
        fulfillmentType: "DELIVERY",
        subtotal: "80000",
        baseDeliveryFee: "5000",
        deliveryFeePerKm: "2000",
        maxDeliveryRadiusKm: "10",
        distanceKm: 2.4,
      });
      // 5000 + 2.4 * 2000 = 9800
      expect(res.fee.toFixed(0)).toBe("9800");
      expect(res.isDistanceBased).toBe(true);
      expect(res.outOfRange).toBe(false);
      expect(res.isFreeDelivery).toBe(false);
    });

    it("menerapkan gratis ongkir jika subtotal >= ambang, namun tetap menandai outOfRange", () => {
      const inRange = computeDistanceDeliveryFee({
        fulfillmentType: "DELIVERY",
        subtotal: "250000",
        baseDeliveryFee: "5000",
        deliveryFeePerKm: "2500",
        maxDeliveryRadiusKm: "10",
        freeDeliveryMinAmount: "200000",
        distanceKm: 6,
      });
      expect(inRange.fee.toFixed(0)).toBe("0");
      expect(inRange.isFreeDelivery).toBe(true);
      expect(inRange.outOfRange).toBe(false);

      const outRange = computeDistanceDeliveryFee({
        fulfillmentType: "DELIVERY",
        subtotal: "500000",
        baseDeliveryFee: "5000",
        deliveryFeePerKm: "2500",
        maxDeliveryRadiusKm: "8",
        freeDeliveryMinAmount: "200000",
        distanceKm: 12.5,
      });
      expect(outRange.outOfRange).toBe(true);
      expect(outRange.maxDeliveryRadiusKm).toBe(8);
    });
  });

  describe("rankStoresByDistance", () => {
    it("memilih cabang terdekat dan menempatkan cabang tanpa koordinat di akhir", () => {
      const stores = [
        { id: "no-geo", latitude: null, longitude: null },
        { id: "far", latitude: "-6.917464", longitude: "107.619123" }, // Bandung
        { id: "near", latitude: "-6.194957", longitude: "106.823047" }, // Bundaran HI
      ];

      const { nearest, ranked } = rankStoresByDistance(
        -6.175392,
        106.827153,
        stores,
      );

      expect(nearest?.store.id).toBe("near");
      expect(ranked.map((r) => r.store.id)).toEqual(["near", "far", "no-geo"]);
      expect(ranked[2].distanceKm).toBeNull();
    });

    it("mengembalikan nearest null bila tidak ada cabang berkoordinat", () => {
      const { nearest } = rankStoresByDistance(-6.2, 106.8, [
        { id: "a", latitude: null, longitude: null },
      ]);
      expect(nearest).toBeNull();
    });
  });

  describe("Format & URL helpers", () => {
    it("memformat jarak meter dan kilometer dengan rapi", () => {
      expect(formatDistanceKm(0.45)).toBe("450 m");
      expect(formatDistanceKm(2.5)).toBe("2.50 km");
      expect(formatDistanceKm(3)).toBe("3 km");
      expect(formatDistanceKm(14.25)).toBe("14.3 km");
    });

    it("membangun URL OpenStreetMap embed dan Google Maps valid", () => {
      expect(buildOsmEmbedUrl(-6.2, 106.8)).toContain(
        "https://www.openstreetmap.org/export/embed.html",
      );
      expect(buildGoogleMapsUrl(-6.2, 106.8)).toBe(
        "https://www.google.com/maps/search/?api=1&query=-6.200000,106.800000",
      );
    });
  });

  describe("Zod Geo Schema Validation", () => {
    it("memvalidasi koordinat berpasangan dan tarif/radius cabang pada updateStoreSchema", () => {
      const valid = updateStoreSchema.safeParse({
        code: "CBG1",
        name: "Cabang Utama",
        latitude: "-6.208763",
        longitude: "106.845599",
        deliveryFee: "5000",
        deliveryFeePerKm: "2000",
        maxDeliveryRadiusKm: "12.5",
      });
      expect(valid.success).toBe(true);

      const unpaired = updateStoreSchema.safeParse({
        code: "CBG1",
        name: "Cabang Utama",
        latitude: "-6.208763",
        longitude: "",
      });
      expect(unpaired.success).toBe(false);

      const outOfBounds = updateStoreSchema.safeParse({
        code: "CBG1",
        name: "Cabang Utama",
        latitude: "95",
        longitude: "106.8",
      });
      expect(outOfBounds.success).toBe(false);
    });

    it("memvalidasi koordinat pada saveConsumerAddressSchema dan publicCheckoutSchema", () => {
      const validAddr = saveConsumerAddressSchema.safeParse({
        label: "Rumah",
        recipientName: "Budi Santoso",
        recipientPhone: "081234567890",
        fullAddress: "Jl. Sudirman No. 12 Jakarta",
        latitude: -6.2088,
        longitude: 106.8456,
      });
      expect(validAddr.success).toBe(true);

      const unpairedAddr = saveConsumerAddressSchema.safeParse({
        label: "Rumah",
        recipientName: "Budi Santoso",
        recipientPhone: "081234567890",
        fullAddress: "Jl. Sudirman No. 12 Jakarta",
        latitude: null,
        longitude: 106.8456,
      });
      expect(unpairedAddr.success).toBe(false);

      const validCheckout = publicCheckoutSchema.safeParse({
        storeId: "11111111-1111-4111-8111-111111111111",
        fulfillmentType: "DELIVERY",
        paymentMethod: "CASH",
        customerName: "Ibu Sari",
        customerPhone: "081298765432",
        deliveryAddress: "Jl. Merdeka No. 99",
        deliveryLatitude: "-6.175392",
        deliveryLongitude: "106.827153",
        items: [
          {
            productId: "22222222-2222-4222-8222-222222222222",
            productUnitId: "33333333-3333-4333-8333-333333333333",
            qty: "2",
          },
        ],
      });
      expect(validCheckout.success).toBe(true);

      const badCheckout = publicCheckoutSchema.safeParse({
        storeId: "11111111-1111-4111-8111-111111111111",
        fulfillmentType: "DELIVERY",
        paymentMethod: "CASH",
        customerName: "Ibu Sari",
        customerPhone: "081298765432",
        deliveryAddress: "Jl. Merdeka No. 99",
        deliveryLatitude: "-6.175392",
        items: [
          {
            productId: "22222222-2222-4222-8222-222222222222",
            productUnitId: "33333333-3333-4333-8333-333333333333",
            qty: "2",
          },
        ],
      });
      expect(badCheckout.success).toBe(false);
    });
  });
});
