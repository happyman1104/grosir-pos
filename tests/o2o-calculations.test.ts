import { describe, expect, it } from "vitest";
import {
  computeAvailableOnlineQty,
  computeOnlineDeliveryFee,
  isValidOrderStatusTransition,
  maskDeliveryAddress,
  maskPhoneNumber,
  normalizeWhatsappNumber,
} from "@/features/o2o/calculations";
import { publicCheckoutSchema } from "@/features/o2o/schemas";

describe("O2O Storefront & Order Calculations", () => {
  it("menghitung stok tersedia online dikurangi reservedQty dengan batas minimum 0", () => {
    expect(computeAvailableOnlineQty("50.000", "12.500").toFixed(3)).toBe(
      "37.500",
    );
    expect(computeAvailableOnlineQty("5.000", "9.000").toFixed(3)).toBe("0.000");
    expect(computeAvailableOnlineQty("-2.000", "0.000").toFixed(3)).toBe(
      "0.000",
    );
  });

  it("menghitung ongkir delivery, gratis ongkir otomatis, dan pickup 0", () => {
    const pickup = computeOnlineDeliveryFee({
      fulfillmentType: "PICKUP",
      subtotal: "50000",
      baseDeliveryFee: "10000",
      freeDeliveryMinAmount: "150000",
    });
    expect(pickup.deliveryFee.toFixed(2)).toBe("0.00");
    expect(pickup.isFreeDeliveryApplied).toBe(false);

    const deliveryPaid = computeOnlineDeliveryFee({
      fulfillmentType: "DELIVERY",
      subtotal: "95000",
      baseDeliveryFee: "10000",
      freeDeliveryMinAmount: "150000",
    });
    expect(deliveryPaid.deliveryFee.toFixed(2)).toBe("10000.00");
    expect(deliveryPaid.isFreeDeliveryApplied).toBe(false);
    expect(deliveryPaid.amountToFreeDelivery?.toFixed(2)).toBe("55000.00");

    const deliveryFree = computeOnlineDeliveryFee({
      fulfillmentType: "DELIVERY",
      subtotal: "150000",
      baseDeliveryFee: "10000",
      freeDeliveryMinAmount: "150000",
    });
    expect(deliveryFree.deliveryFee.toFixed(2)).toBe("0.00");
    expect(deliveryFree.isFreeDeliveryApplied).toBe(true);
  });

  it("menegakkan state machine status pesanan DELIVERY dan PICKUP", () => {
    expect(
      isValidOrderStatusTransition({
        currentStatus: "NEW",
        nextStatus: "CONFIRMED",
        fulfillmentType: "DELIVERY",
      }),
    ).toBe(true);
    expect(
      isValidOrderStatusTransition({
        currentStatus: "NEW",
        nextStatus: "COMPLETED",
        fulfillmentType: "DELIVERY",
      }),
    ).toBe(false);
    expect(
      isValidOrderStatusTransition({
        currentStatus: "PREPARING",
        nextStatus: "OUT_FOR_DELIVERY",
        fulfillmentType: "DELIVERY",
      }),
    ).toBe(true);
    expect(
      isValidOrderStatusTransition({
        currentStatus: "PREPARING",
        nextStatus: "READY_FOR_PICKUP",
        fulfillmentType: "DELIVERY",
      }),
    ).toBe(false);
    expect(
      isValidOrderStatusTransition({
        currentStatus: "PREPARING",
        nextStatus: "READY_FOR_PICKUP",
        fulfillmentType: "PICKUP",
      }),
    ).toBe(true);
    expect(
      isValidOrderStatusTransition({
        currentStatus: "READY_FOR_PICKUP",
        nextStatus: "COMPLETED",
        fulfillmentType: "PICKUP",
      }),
    ).toBe(true);
    expect(
      isValidOrderStatusTransition({
        currentStatus: "COMPLETED",
        nextStatus: "CANCELLED",
        fulfillmentType: "PICKUP",
      }),
    ).toBe(false);
  });

  it("memvalidasi alamat wajib saat DELIVERY dan menyamarkan data sensitif", () => {
    const missingAddr = publicCheckoutSchema.safeParse({
      storeId: "11111111-1111-4111-8111-111111111111",
      fulfillmentType: "DELIVERY",
      paymentMethod: "CASH",
      customerName: "Bu Siti",
      customerPhone: "081234567890",
      deliveryAddress: "",
      items: [
        {
          productId: "22222222-2222-4222-8222-222222222222",
          productUnitId: "33333333-3333-4333-8333-333333333333",
          qty: "2",
        },
      ],
    });
    expect(missingAddr.success).toBe(false);

    const pickupOk = publicCheckoutSchema.safeParse({
      storeId: "11111111-1111-4111-8111-111111111111",
      fulfillmentType: "PICKUP",
      paymentMethod: "QRIS",
      customerName: "Bu Siti",
      customerPhone: "081234567890",
      items: [
        {
          productId: "22222222-2222-4222-8222-222222222222",
          productUnitId: "33333333-3333-4333-8333-333333333333",
          qty: "1.5",
        },
      ],
    });
    expect(pickupOk.success).toBe(true);

    expect(maskPhoneNumber("081234567890")).toBe("0812****890");
    expect(maskDeliveryAddress("Jl. Merdeka No. 14 RT 02")).toContain(
      "Jl. Merdeka ",
    );
    expect(normalizeWhatsappNumber("0812-3456-7890")).toBe("6281234567890");
  });
});
