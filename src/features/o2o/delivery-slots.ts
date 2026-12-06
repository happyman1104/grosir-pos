export interface DeliverySlotOption {
  id: string;
  label: string;
  shortLabel: string;
  subtitle: string;
}

export const DELIVERY_SLOT_OPTIONS: readonly DeliverySlotOption[] = [
  {
    id: "INSTANT",
    label: "Instan (1-2 Jam)",
    shortLabel: "Instan",
    subtitle: "Langsung diproses & dikirim secepatnya",
  },
  {
    id: "MORNING",
    label: "Pagi (08.00 - 11.00 WIB)",
    shortLabel: "Pagi",
    subtitle: "Cocok untuk kebutuhan warung & dapur pagi",
  },
  {
    id: "MIDDAY",
    label: "Siang (11.00 - 15.00 WIB)",
    shortLabel: "Siang",
    subtitle: "Pengiriman atau pengambilan siang hari",
  },
  {
    id: "AFTERNOON",
    label: "Sore (15.00 - 18.00 WIB)",
    shortLabel: "Sore",
    subtitle: "Pengiriman atau pengambilan sore hari",
  },
] as const;

export const ALLOWED_DELIVERY_SLOT_LABELS = new Set<string>(
  DELIVERY_SLOT_OPTIONS.map((s) => s.label),
);

export function isAllowedDeliverySlotLabel(label: string): boolean {
  return ALLOWED_DELIVERY_SLOT_LABELS.has(label.trim());
}

export function computeStoreRatingSummary(ratings: number[]): {
  averageRating: number;
  reviewCount: number;
} {
  const valid = ratings.filter(
    (r) => Number.isFinite(r) && r >= 1 && r <= 5,
  );
  if (valid.length === 0) {
    return { averageRating: 0, reviewCount: 0 };
  }
  const sum = valid.reduce((acc, r) => acc + r, 0);
  const avg = Math.round((sum / valid.length) * 10) / 10;
  return {
    averageRating: avg,
    reviewCount: valid.length,
  };
}
