import { describe, expect, it } from "vitest";
import { changePasswordSchema } from "@/features/auth/schemas";
import {
  detectOfflinePriceDrift,
  OfflinePriceDriftError,
} from "@/features/sync/price-drift";
import { AppError, ConflictError } from "@/lib/errors";
import {
  isRetryableTransactionError,
  OptimisticLockError,
  runWithTransactionRetry,
} from "@/lib/retry";

describe("Optimistic Locking & Transaction Retry", () => {
  it("melakukan retry saat terjadi OptimisticLockError dan berhasil pada percobaan berikutnya", async () => {
    let attempts = 0;
    const result = await runWithTransactionRetry(
      async () => {
        attempts++;
        if (attempts < 3) {
          throw new OptimisticLockError();
        }
        return "OK";
      },
      { maxAttempts: 4, baseDelayMs: 1 },
    );

    expect(result).toBe("OK");
    expect(attempts).toBe(3);
  });

  it("melempar ConflictError (409) jika retry OptimisticLockError habis", async () => {
    await expect(
      runWithTransactionRetry(
        async () => {
          throw new OptimisticLockError();
        },
        { maxAttempts: 2, baseDelayMs: 1 },
      ),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("tidak melakukan retry pada error bisnis biasa (AppError)", async () => {
    let attempts = 0;
    await expect(
      runWithTransactionRetry(
        async () => {
          attempts++;
          throw new AppError("Stok tidak cukup", 400, "INSUFFICIENT_STOCK");
        },
        { maxAttempts: 4, baseDelayMs: 1 },
      ),
    ).rejects.toThrow("Stok tidak cukup");

    expect(attempts).toBe(1);
    expect(isRetryableTransactionError(new OptimisticLockError())).toBe(true);
    expect(isRetryableTransactionError(new AppError("x", 400))).toBe(false);
  });
});

describe("Offline PRICE_DRIFT Detection", () => {
  const serverItems = [
    {
      productId: "11111111-1111-4111-8111-111111111111",
      productUnitId: "22222222-2222-4222-8222-222222222222",
      productNameSnapshot: "Minyak Goreng 1L",
      unitNameSnapshot: "Pcs",
      unitPriceSnapshot: "18000.00",
    },
  ];

  it("mengembalikan hasPriceDrift=false saat harga offline dan server identik", () => {
    const info = detectOfflinePriceDrift({
      clientExpectedGrandTotal: "36000.00",
      serverGrandTotal: "36000.00",
      clientItemPrices: [
        {
          productId: "11111111-1111-4111-8111-111111111111",
          productUnitId: "22222222-2222-4222-8222-222222222222",
          unitPrice: "18000.00",
        },
      ],
      serverItems,
    });

    expect(info?.hasPriceDrift).toBe(false);
    expect(info?.deltaAmount).toBe("0.00");
    expect(info?.changedItems).toHaveLength(0);
  });

  it("mendeteksi kenaikan harga di server saat kasir offline lengkap dengan item yang berubah", () => {
    const info = detectOfflinePriceDrift({
      clientExpectedGrandTotal: "34000.00",
      serverGrandTotal: "36000.00",
      clientItemPrices: [
        {
          productId: "11111111-1111-4111-8111-111111111111",
          productUnitId: "22222222-2222-4222-8222-222222222222",
          unitPrice: "17000.00",
        },
      ],
      serverItems,
    });

    expect(info?.hasPriceDrift).toBe(true);
    expect(info?.deltaAmount).toBe("2000.00");
    expect(info?.changedItems).toHaveLength(1);
    expect(info?.changedItems[0].clientUnitPrice).toBe("17000.00");
    expect(info?.changedItems[0].serverUnitPrice).toBe("18000.00");

    const err = new OfflinePriceDriftError("Selisih harga", info!);
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe("PRICE_DRIFT");
  });

  it("mengembalikan null bila transaksi tidak mengirim clientExpectedGrandTotal", () => {
    const info = detectOfflinePriceDrift({
      clientExpectedGrandTotal: null,
      serverGrandTotal: "36000.00",
      serverItems,
    });
    expect(info).toBeNull();
  });
});

describe("Validasi Ubah Password Mandiri (changePasswordSchema)", () => {
  it("menerima perubahan kata sandi valid dan menolak kasus tidak valid", () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "OldPassword123",
        newPassword: "NewPassword456",
        confirmPassword: "NewPassword456",
      }).success,
    ).toBe(true);

    // Konfirmasi tidak cocok
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "OldPassword123",
        newPassword: "NewPassword456",
        confirmPassword: "DifferentPassword",
      }).success,
    ).toBe(false);

    // Sama dengan password lama
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "SamePassword123",
        newPassword: "SamePassword123",
        confirmPassword: "SamePassword123",
      }).success,
    ).toBe(false);

    // Terlalu pendek
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "OldPassword123",
        newPassword: "short",
        confirmPassword: "short",
      }).success,
    ).toBe(false);
  });
});
