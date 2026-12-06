import { describe, expect, it } from "vitest";
import {
  buildIndonesianPhoneVariants,
  consumerCancelOrderSchema,
  consumerChangePasswordSchema,
  consumerLoginSchema,
  consumerRegisterSchema,
  listConsumerOrdersQuerySchema,
  saveConsumerAddressSchema,
} from "@/features/consumer/schemas";
import { normalizeWhatsappNumber } from "@/features/o2o/calculations";
import { publicCheckoutSchema } from "@/features/o2o/schemas";
import {
  signConsumerSessionToken,
  verifyConsumerSessionToken,
} from "@/server/auth/consumer-jwt";
import { signSessionToken } from "@/server/auth/jwt";

describe("Consumer Auth, Phone Variants & Schemas", () => {
  it("menormalisasi nomor WA dan menghasilkan varian 628/08/+628 yang konsisten", () => {
    const n1 = normalizeWhatsappNumber("0812-3456-7890");
    const n2 = normalizeWhatsappNumber("+62 812 3456 7890");
    const n3 = normalizeWhatsappNumber("81234567890");

    expect(n1).toBe("6281234567890");
    expect(n2).toBe("6281234567890");
    expect(n3).toBe("6281234567890");

    const variants = buildIndonesianPhoneVariants(n1!);
    expect(variants).toContain("6281234567890");
    expect(variants).toContain("081234567890");
    expect(variants).toContain("+6281234567890");
  });

  it("memvalidasi registrasi, login, dan alamat konsumen dengan Zod", () => {
    const regOk = consumerRegisterSchema.safeParse({
      fullName: "Warung Berkah Ibu Ani",
      phone: "081398765432",
      email: "ani@warung.id",
      password: "Password1",
      initialAddress: {
        label: "Warung",
        fullAddress: "Jl. Pasar Baru No. 12 RT 03",
        notes: "Samping masjid",
      },
    });
    expect(regOk.success).toBe(true);

    const regBadPhone = consumerRegisterSchema.safeParse({
      fullName: "Ibu Ani",
      phone: "123",
      password: "Password1",
    });
    expect(regBadPhone.success).toBe(false);

    const loginOk = consumerLoginSchema.safeParse({
      phone: "+6281398765432",
      password: "Password1",
    });
    expect(loginOk.success).toBe(true);

    const loginTooLong = consumerLoginSchema.safeParse({
      phone: "+6281398765432",
      password: "a".repeat(101),
    });
    expect(loginTooLong.success).toBe(false);

    const checkoutDashPhone = publicCheckoutSchema.safeParse({
      storeId: "11111111-1111-4111-8111-111111111111",
      fulfillmentType: "PICKUP",
      paymentMethod: "CASH",
      customerName: "Bu Siti",
      customerPhone: "--------",
      items: [
        {
          productId: "22222222-2222-4222-8222-222222222222",
          productUnitId: "33333333-3333-4333-8333-333333333333",
          qty: "1",
        },
      ],
    });
    expect(checkoutDashPhone.success).toBe(false);

    const checkoutLandline = publicCheckoutSchema.safeParse({
      storeId: "11111111-1111-4111-8111-111111111111",
      fulfillmentType: "PICKUP",
      paymentMethod: "CASH",
      customerName: "Bu Siti",
      customerPhone: "021-8899001",
      items: [
        {
          productId: "22222222-2222-4222-8222-222222222222",
          productUnitId: "33333333-3333-4333-8333-333333333333",
          qty: "1",
        },
      ],
    });
    expect(checkoutLandline.success).toBe(false);

    const checkoutHugeQty = publicCheckoutSchema.safeParse({
      storeId: "11111111-1111-4111-8111-111111111111",
      fulfillmentType: "PICKUP",
      paymentMethod: "CASH",
      customerName: "Bu Siti",
      customerPhone: "081234567890",
      items: [
        {
          productId: "22222222-2222-4222-8222-222222222222",
          productUnitId: "33333333-3333-4333-8333-333333333333",
          qty: "9999999999",
        },
      ],
    });
    expect(checkoutHugeQty.success).toBe(false);

    const addrShort = saveConsumerAddressSchema.safeParse({
      label: "Rumah",
      recipientName: "Ibu Ani",
      recipientPhone: "081398765432",
      fullAddress: "Jl. A",
    });
    expect(addrShort.success).toBe(false);

    const changePwSame = consumerChangePasswordSchema.safeParse({
      currentPassword: "Password1",
      newPassword: "Password1",
    });
    expect(changePwSame.success).toBe(false);

    const changePwOk = consumerChangePasswordSchema.safeParse({
      currentPassword: "Password1",
      newPassword: "Password2",
    });
    expect(changePwOk.success).toBe(true);

    const cancelDefault = consumerCancelOrderSchema.safeParse({});
    expect(cancelDefault.success).toBe(true);
    if (cancelDefault.success) {
      expect(cancelDefault.data.reason).toBe("Dibatalkan oleh pembeli");
    }

    const queryOk = listConsumerOrdersQuerySchema.safeParse({
      status: "ACTIVE",
      q: "ORD-PST",
      limit: "20",
      offset: "0",
    });
    expect(queryOk.success).toBe(true);
  });

  it("mengisolasi token JWT konsumen agar menolak token staf kasir POS", async () => {
    process.env.AUTH_SECRET = "test-secret-minimum-32-characters-long";

    const consumerToken = await signConsumerSessionToken({
      consumerId: "consumer-uuid-123",
    });
    const verifiedConsumer = await verifyConsumerSessionToken(consumerToken);
    expect(verifiedConsumer).toEqual({
      consumerId: "consumer-uuid-123",
      tokenVersion: 1,
    });

    const consumerV3Token = await signConsumerSessionToken({
      consumerId: "consumer-uuid-123",
      tokenVersion: 3,
    });
    const verifiedV3 = await verifyConsumerSessionToken(consumerV3Token);
    expect(verifiedV3).toEqual({
      consumerId: "consumer-uuid-123",
      tokenVersion: 3,
    });

    const staffToken = await signSessionToken({
      userId: "staff-1",
      tenantId: "tenant-1",
      storeId: "store-1",
      deviceId: null,
      role: "OWNER",
    });
    const rejectedStaff = await verifyConsumerSessionToken(staffToken);
    expect(rejectedStaff).toBeNull();
  });
});
