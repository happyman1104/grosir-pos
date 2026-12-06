"use client";

import { Check, Sparkles, Tag } from "lucide-react";
import type { PublicPromoVoucherDTO } from "@/types/loyalty";

interface StorefrontPromoStripProps {
  vouchers: PublicPromoVoucherDTO[];
  appliedVoucherCode: string | null;
  onSelectVoucher: (code: string) => void;
}

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function StorefrontPromoStrip({
  vouchers,
  appliedVoucherCode,
  onSelectVoucher,
}: StorefrontPromoStripProps) {
  if (vouchers.length === 0) return null;

  return (
    <section
      aria-label="Voucher Promo Toko"
      className="rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
          <Sparkles className="h-4 w-4 text-copper" aria-hidden="true" />
          <span>Voucher Promo Tersedia</span>
        </div>
        <span className="text-[11px] text-ink-muted">
          Klik pakai untuk langsung potongan di keranjang
        </span>
      </div>

      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {vouchers.map((v) => {
          const isApplied =
            appliedVoucherCode?.toUpperCase() === v.code.toUpperCase();
          const badgeText =
            v.discountType === "PERCENT"
              ? `Diskon ${Number(v.discountValue)}%`
              : v.discountType === "FREE_DELIVERY"
                ? "Gratis Ongkir"
                : `Potongan ${formatRupiah(v.discountValue)}`;

          return (
            <div
              key={v.id}
              className={`flex min-w-60 shrink-0 items-center justify-between gap-3 rounded-xl border p-3 transition ${
                isApplied
                  ? "border-emerald-600 bg-emerald-50/70"
                  : "border-slate-200 bg-surface-muted/60"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 shrink-0 text-copper" />
                  <span className="font-mono text-xs font-extrabold text-pine">
                    {v.code}
                  </span>
                  <span className="rounded-md bg-copper-tint px-1.5 py-0.5 text-[10px] font-extrabold text-copper-ink">
                    {badgeText}
                  </span>
                </div>
                <div className="mt-1 truncate text-xs font-bold text-slate-900">
                  {v.title}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-600">
                  Min. belanja {formatRupiah(v.minOrderAmount)}
                  {v.remainingQuota !== null
                    ? ` · Sisa ${v.remainingQuota}`
                    : ""}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectVoucher(v.code)}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-3 text-[11px] font-bold transition ${
                  isApplied
                    ? "bg-emerald-700 text-white"
                    : "bg-pine text-white hover:bg-pine-deep"
                }`}
              >
                {isApplied && <Check className="h-3.5 w-3.5" />}
                <span>{isApplied ? "Terpasang" : "Pakai"}</span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
