export interface HeldCartItem {
  lineKey: string;
  productId: string;
  productUnitId: string;
  qty: string;
  discountAmount: string;
}

export interface HeldCartRecord {
  id: string;
  label: string;
  customerId: string;
  customerName: string | null;
  items: HeldCartItem[];
  orderDiscount: string;
  notes: string;
  itemCount: number;
  estimatedTotal: string;
  heldAt: string;
  heldAtJakarta: string;
}

const STORAGE_PREFIX = "grosirpos:held-carts:v1:";

function getKey(scopeKey: string): string {
  return `${STORAGE_PREFIX}${scopeKey}`;
}

export function loadHeldCarts(scopeKey: string): HeldCartRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getKey(scopeKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as HeldCartRecord[];
  } catch {
    return [];
  }
}

export function saveHeldCarts(
  scopeKey: string,
  records: HeldCartRecord[],
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getKey(scopeKey), JSON.stringify(records));
  } catch {
    // Abaikan jika quota storage browser penuh
  }
}

export function clearAllHeldCarts(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Abaikan jika storage tidak dapat diakses
  }
}
