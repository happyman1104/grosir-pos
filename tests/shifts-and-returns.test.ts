import { describe, expect, it } from "vitest";
import { calculatePartialReturn } from "@/features/pos/returns";
import { returnSaleSchema } from "@/features/pos/schemas";
import {
  calculateCashDifference,
  calculateShiftReconciliation,
} from "@/features/shifts/calculations";
import {
  addShiftCashMovementSchema,
  closeShiftSchema,
  openShiftSchema,
} from "@/features/shifts/schemas";

describe("Shift Kasir — calculateShiftReconciliation & calculateCashDifference", () => {
  it("menghitung ekspektasi laci tunai akurat termasuk kembalian, split payment, retur tunai, kas masuk/keluar, dan mengecualikan VOID", () => {
    const res = calculateShiftReconciliation({
      openingCash: "200000.00",
      sales: [
        // Struk 1: Belanja 85.000, bayar tunai 100.000, kembalian 15.000 -> tunai bersih = 85.000
        {
          status: "COMPLETED",
          grandTotal: "85000.00",
          changeTotal: "15000.00",
          payments: [{ paymentMethod: "CASH", amount: "100000.00" }],
        },
        // Struk 2: Split payment 150.000 (Tunai 50.000 + QRIS 100.000)
        {
          status: "COMPLETED",
          grandTotal: "150000.00",
          changeTotal: "0.00",
          payments: [
            { paymentMethod: "CASH", amount: "50000.00" },
            { paymentMethod: "QRIS", amount: "100000.00" },
          ],
        },
        // Struk 3: Transfer 300.000 (PARTIAL_RETURN)
        {
          status: "PARTIAL_RETURN",
          grandTotal: "300000.00",
          changeTotal: "0.00",
          payments: [{ paymentMethod: "TRANSFER", amount: "300000.00" }],
        },
        // Struk 4: VOIDED -> tidak boleh masuk hitungan omzet/laci
        {
          status: "VOIDED",
          grandTotal: "500000.00",
          changeTotal: "0.00",
          payments: [{ paymentMethod: "CASH", amount: "500000.00" }],
        },
      ],
      returns: [
        // Retur tunai 25.000 -> kurangi laci tunai
        { refundMethod: "CASH", refundTotal: "25000.00" },
        // Retur transfer 50.000 -> tidak kurangi laci tunai, tapi kurangi omzet bersih
        { refundMethod: "TRANSFER", refundTotal: "50000.00" },
      ],
      movements: [
        { movementType: "CASH_IN", amount: "100000.00" }, // tambah receh
        { movementType: "CASH_OUT", amount: "35000.00" }, // beli plastik
      ],
    });

    expect(res.totalSalesCount).toBe(3);
    expect(res.voidedSalesCount).toBe(1);
    expect(res.returnsCount).toBe(2);
    expect(res.cashSalesAmount.toFixed(2)).toBe("135000.00");
    expect(res.qrisSalesAmount.toFixed(2)).toBe("100000.00");
    expect(res.transferSalesAmount.toFixed(2)).toBe("300000.00");
    expect(res.nonCashSalesAmount.toFixed(2)).toBe("400000.00");
    expect(res.cashRefundsAmount.toFixed(2)).toBe("25000.00");
    expect(res.nonCashRefundsAmount.toFixed(2)).toBe("50000.00");
    expect(res.cashInTotal.toFixed(2)).toBe("100000.00");
    expect(res.cashOutTotal.toFixed(2)).toBe("35000.00");

    // Total omzet bersih = (85k + 150k + 300k) - (25k + 50k) = 460.000
    expect(res.totalSalesAmount.toFixed(2)).toBe("460000.00");

    // Ekspektasi laci = 200k + 135k - 25k + 100k - 35k = 375.000
    expect(res.expectedCash.toFixed(2)).toBe("375000.00");

    // Cek selisih laci
    expect(calculateCashDifference("375000", res.expectedCash).toFixed(2)).toBe(
      "0.00",
    );
    expect(calculateCashDifference("380000", res.expectedCash).toFixed(2)).toBe(
      "5000.00",
    );
    expect(calculateCashDifference("370000", res.expectedCash).toFixed(2)).toBe(
      "-5000.00",
    );
  });
});

describe("Retur Sebagian — calculatePartialReturn", () => {
  const baseSaleItems = [
    {
      saleItemId: "11111111-1111-4111-8111-111111111111",
      productId: "prod-mie",
      productNameSnapshot: "Indomie Goreng",
      skuSnapshot: "MIE-001",
      unitNameSnapshot: "Dus",
      factorToBaseSnapshot: "40.000",
      qty: "10.000",
      unitPriceSnapshot: "110000.00",
      costPriceSnapshot: "100000.00",
      lineTotal: "1100000.00",
      alreadyReturnedQty: "0.000",
    },
    {
      saleItemId: "22222222-2222-4222-8222-222222222222",
      productId: "prod-gula",
      productNameSnapshot: "Gula Pasir",
      skuSnapshot: "GUL-001",
      unitNameSnapshot: "Kg",
      factorToBaseSnapshot: "1.000",
      qty: "5.000",
      unitPriceSnapshot: "18000.00",
      costPriceSnapshot: "15000.00",
      lineTotal: "90000.00",
      alreadyReturnedQty: "0.000",
    },
  ];

  it("menghitung qtyBase dan nominal pengembalian retur sebagian pada satuan grosir", () => {
    const result = calculatePartialReturn({
      saleSubtotal: "1190000.00",
      saleGrandTotal: "1190000.00",
      previousRefundTotal: "0.00",
      saleItems: baseSaleItems,
      requestedItems: [
        {
          saleItemId: "11111111-1111-4111-8111-111111111111",
          qty: "2",
        },
      ],
    });

    expect(result.isFullRemainingReturn).toBe(false);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].qty.toFixed(3)).toBe("2.000");
    expect(result.items[0].qtyBase.toFixed(3)).toBe("80.000");
    expect(result.items[0].refundAmount.toFixed(2)).toBe("220000.00");
    expect(result.refundTotal.toFixed(2)).toBe("220000.00");
  });

  it("menyesuaikan refund proporsional terhadap diskon transaksi & mencegah kelebihan refund", () => {
    // Subtotal 1.190.000, Diskon order 119.000 (10%) -> GrandTotal 1.071.000
    const result = calculatePartialReturn({
      saleSubtotal: "1190000.00",
      saleGrandTotal: "1071000.00",
      previousRefundTotal: "0.00",
      saleItems: baseSaleItems,
      requestedItems: [
        {
          saleItemId: "11111111-1111-4111-8111-111111111111",
          qty: "10",
        },
        {
          saleItemId: "22222222-2222-4222-8222-222222222222",
          qty: "5",
        },
      ],
    });

    expect(result.isFullRemainingReturn).toBe(true);
    expect(result.refundTotal.toFixed(2)).toBe("1071000.00");
  });

  it("menolak retur melebihi sisa kuantitas yang belum diretur", () => {
    const itemsWithPreviousReturn = [
      {
        ...baseSaleItems[0],
        alreadyReturnedQty: "6.000", // sisa 4 Dus
      },
    ];

    expect(() =>
      calculatePartialReturn({
        saleSubtotal: "1100000.00",
        saleGrandTotal: "1100000.00",
        previousRefundTotal: "660000.00",
        saleItems: itemsWithPreviousReturn,
        requestedItems: [
          {
            saleItemId: "11111111-1111-4111-8111-111111111111",
            qty: "5",
          },
        ],
      }),
    ).toThrow(/melebihi sisa/);
  });

  it("mengecualikan deliveryFee dari perhitungan refund dan batas maksimum retur pesanan online", () => {
    const deliveryOrderItems = [
      {
        saleItemId: "33333333-3333-4333-8333-333333333333",
        productId: "prod-a",
        productNameSnapshot: "Minyak Goreng 2L",
        skuSnapshot: "MIN-2L",
        unitNameSnapshot: "Pcs",
        factorToBaseSnapshot: "1.000",
        qty: "1.000",
        unitPriceSnapshot: "25000.00",
        costPriceSnapshot: "21000.00",
        lineTotal: "25000.00",
        alreadyReturnedQty: "0.000",
      },
      {
        saleItemId: "44444444-4444-4444-8444-444444444444",
        productId: "prod-b",
        productNameSnapshot: "Gula 1Kg",
        skuSnapshot: "GUL-1K",
        unitNameSnapshot: "Pcs",
        factorToBaseSnapshot: "1.000",
        qty: "1.000",
        unitPriceSnapshot: "25000.00",
        costPriceSnapshot: "20000.00",
        lineTotal: "25000.00",
        alreadyReturnedQty: "0.000",
      },
    ];

    const partial = calculatePartialReturn({
      saleSubtotal: "50000.00",
      saleGrandTotal: "60000.00",
      saleDeliveryFee: "10000.00",
      previousRefundTotal: "0.00",
      saleItems: deliveryOrderItems,
      requestedItems: [
        { saleItemId: "33333333-3333-4333-8333-333333333333", qty: "1" },
      ],
    });
    expect(partial.refundTotal.toFixed(2)).toBe("25000.00");
    expect(partial.items[0].refundAmount.toFixed(2)).toBe("25000.00");

    const full = calculatePartialReturn({
      saleSubtotal: "50000.00",
      saleGrandTotal: "60000.00",
      saleDeliveryFee: "10000.00",
      previousRefundTotal: "0.00",
      saleItems: deliveryOrderItems,
      requestedItems: [
        { saleItemId: "33333333-3333-4333-8333-333333333333", qty: "1" },
        { saleItemId: "44444444-4444-4444-8444-444444444444", qty: "1" },
      ],
    });
    expect(full.isFullRemainingReturn).toBe(true);
    expect(full.refundTotal.toFixed(2)).toBe("50000.00");
  });
});

describe("Validasi Zod Shift & Retur", () => {
  it("memvalidasi payload buka shift, mutasi kas, tutup shift, dan retur sebagian", () => {
    expect(openShiftSchema.safeParse({ openingCash: "250000" }).success).toBe(
      true,
    );
    expect(openShiftSchema.safeParse({ openingCash: "-1000" }).success).toBe(
      false,
    );

    expect(
      addShiftCashMovementSchema.safeParse({
        movementType: "CASH_OUT",
        amount: "15000",
        reason: "Beli plastik kresek",
      }).success,
    ).toBe(true);

    expect(
      closeShiftSchema.safeParse({ closingCashActual: "500000" }).success,
    ).toBe(true);

    expect(
      returnSaleSchema.safeParse({
        items: [
          {
            saleItemId: "11111111-1111-4111-8111-111111111111",
            qty: "2",
          },
        ],
        refundMethod: "CASH",
        reason: "Dus rusak saat pengiriman",
      }).success,
    ).toBe(true);
  });
});
