"use client";

import { CheckCircle2, Star } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { OrderReviewDTO } from "@/types/o2o";

interface OrderReviewCardProps {
  orderNumber: string;
  token: string | null;
  existingReview: OrderReviewDTO | null;
  onReviewSubmitted: (review: OrderReviewDTO) => void;
}

export function OrderReviewCard({
  orderNumber,
  token,
  existingReview,
  onReviewSubmitted,
}: OrderReviewCardProps) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (existingReview) {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-950">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>Ulasan Anda Tersimpan</span>
          </div>
          <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className={`h-4 w-4 ${
                  star <= existingReview.rating
                    ? "fill-amber-400 text-amber-500"
                    : "text-slate-300"
                }`}
                aria-hidden="true"
              />
            ))}
          </div>
        </div>
        {existingReview.comment && (
          <p className="mt-2 text-xs text-slate-800">{existingReview.comment}</p>
        )}
        <div className="mt-1.5 font-mono text-[10px] text-slate-500">
          Dikirim {existingReview.createdAtJakarta}
        </div>
      </section>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const qs = token ? `?t=${encodeURIComponent(token)}` : "";
      const res = await fetch(
        `/api/public/orders/${encodeURIComponent(orderNumber)}/review${qs}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rating,
            comment: comment.trim() || null,
          }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "Gagal mengirim ulasan pesanan.",
        );
        return;
      }
      onReviewSubmitted(json.data as OrderReviewDTO);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
      <h2 className="font-display text-sm font-extrabold text-ink">
        Beri Penilaian Pesanan
      </h2>
      <p className="mt-0.5 text-xs text-ink-muted">
        Bagaimana pengalaman belanja dan pengiriman pesanan ini?
      </p>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <div className="flex items-center gap-1.5">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              aria-label={`Beri ${star} bintang`}
              onClick={() => setRating(star)}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-surface-muted transition hover:border-amber-400"
            >
              <Star
                className={`h-5 w-5 ${
                  star <= rating
                    ? "fill-amber-400 text-amber-500"
                    : "text-slate-300"
                }`}
              />
            </button>
          ))}
          <span className="ml-2 text-xs font-extrabold text-slate-800">
            {rating} / 5
          </span>
        </div>

        <textarea
          rows={2}
          maxLength={500}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Tulis ulasan singkat (opsional, misal: barang lengkap dan pengantaran cepat)"
          className="w-full rounded-xl border border-slate-300 bg-surface-muted/50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:bg-white"
        />

        {error && (
          <p role="alert" className="text-xs font-bold text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 rounded-xl bg-copper px-5 text-xs font-bold text-white shadow-xs transition hover:bg-copper-hover disabled:opacity-50"
        >
          {submitting ? "Mengirim Ulasan..." : "Kirim Penilaian"}
        </button>
      </form>
    </section>
  );
}
