import Decimal from "decimal.js";
import { AppError } from "@/lib/errors";

export interface ClientItemPriceSnapshot {
  productId: string;
  productUnitId: string;
  unitPrice: string;
}

export interface PriceDriftChangedItem {
  productId: string;
  productName: string;
  unitName: string;
  clientUnitPrice: string;
  serverUnitPrice: string;
}

export interface OfflinePriceDriftInfo {
  hasPriceDrift: boolean;
  clientGrandTotal: string;
  serverGrandTotal: string;
  deltaAmount: string; // serverGrandTotal - clientGrandTotal (positif = harga naik di server)
  changedItems: PriceDriftChangedItem[];
}

export class OfflinePriceDriftError extends AppError {
  public readonly priceDrift: OfflinePriceDriftInfo;

  constructor(message: string, priceDrift: OfflinePriceDriftInfo) {
    super(message, 409, "PRICE_DRIFT");
    this.name = "OfflinePriceDriftError";
    this.priceDrift = priceDrift;
  }
}

/**
 * Membandingkan grandTotal & harga satuan saat transaksi dicatat offline vs harga server terkini.
 * Digunakan khusus pada /api/sync/push agar selisih harga tidak menyebabkan error pembayaran samar
 * atau perbedaan diam-diam antara struk fisik offline dengan pembukuan server.
 */
export function detectOfflinePriceDrift(params: {
  clientExpectedGrandTotal?: string | null;
  serverGrandTotal: Decimal.Value;
  clientItemPrices?: ClientItemPriceSnapshot[] | null;
  serverItems: Array<{
    productId: string;
    productUnitId: string;
    productNameSnapshot: string;
    unitNameSnapshot: string;
    unitPriceSnapshot: string;
  }>;
}): OfflinePriceDriftInfo | null {
  if (!params.clientExpectedGrandTotal) {
    return null;
  }

  const clientGrand = new Decimal(params.clientExpectedGrandTotal).toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const serverGrand = new Decimal(params.serverGrandTotal).toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const deltaAmount = serverGrand.minus(clientGrand).toDecimalPlaces(2);

  const changedItems: PriceDriftChangedItem[] = [];
  if (params.clientItemPrices && params.clientItemPrices.length > 0) {
    const clientPriceMap = new Map(
      params.clientItemPrices.map((c) => [
        `${c.productId}:${c.productUnitId}`,
        new Decimal(c.unitPrice).toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
      ]),
    );

    for (const sItem of params.serverItems) {
      const key = `${sItem.productId}:${sItem.productUnitId}`;
      const clientUnit = clientPriceMap.get(key);
      if (!clientUnit) continue;
      const serverUnit = new Decimal(sItem.unitPriceSnapshot).toDecimalPlaces(2);
      if (!clientUnit.equals(serverUnit)) {
        changedItems.push({
          productId: sItem.productId,
          productName: sItem.productNameSnapshot,
          unitName: sItem.unitNameSnapshot,
          clientUnitPrice: clientUnit.toFixed(2),
          serverUnitPrice: serverUnit.toFixed(2),
        });
      }
    }
  }

  const hasPriceDrift = !deltaAmount.isZero() || changedItems.length > 0;

  return {
    hasPriceDrift,
    clientGrandTotal: clientGrand.toFixed(2),
    serverGrandTotal: serverGrand.toFixed(2),
    deltaAmount: deltaAmount.toFixed(2),
    changedItems,
  };
}
