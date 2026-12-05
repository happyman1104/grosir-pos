"use client";

import { KeyRound, ShieldAlert, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SupervisorPinScope } from "@/features/pos/supervisor-policy";

export interface SupervisorPinApprovalResult {
  approvalToken: string;
  approverName: string;
  approverRole: "OWNER" | "ADMIN";
  scope: SupervisorPinScope;
}

interface SupervisorPinModalProps {
  scope: SupervisorPinScope;
  title: string;
  description: string;
  onApproved: (result: SupervisorPinApprovalResult) => void;
  onClose: () => void;
}

const SCOPE_LABELS: Record<SupervisorPinScope, string> = {
  DISCOUNT: "Otorisasi Diskon Kasir",
  VOID: "Otorisasi Pembatalan (Void)",
  RETURN: "Otorisasi Retur Barang",
};

export function SupervisorPinModal({
  scope,
  title,
  description,
  onApproved,
  onClose,
}: SupervisorPinModalProps) {
  const [pin, setPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = pin.replace(/\D/g, "");
    if (cleaned.length !== 6) {
      setError("Masukkan 6 digit angka PIN Supervisor.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: cleaned, scope }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "PIN Supervisor tidak valid.",
        );
        setPin("");
        inputRef.current?.focus();
        return;
      }

      onApproved(json.data as SupervisorPinApprovalResult);
    } catch {
      setError("Gagal terhubung ke server untuk memverifikasi PIN.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="supervisor-pin-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
      className="fixed inset-0 z-60 flex items-end justify-center bg-slate-950/70 p-0 sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-amber-50 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-amber-900">
                {SCOPE_LABELS[scope]}
              </div>
              <h2
                id="supervisor-pin-title"
                className="text-sm font-extrabold text-slate-900"
              >
                {title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Tutup modal PIN Supervisor"
            className="flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-amber-100 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
        >
          <p className="text-xs leading-relaxed text-slate-600">
            {description}
          </p>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="supervisor-pin-input"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
            >
              PIN Supervisor (6 Digit) *
            </label>
            <input
              ref={inputRef}
              id="supervisor-pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="******"
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-center font-mono text-2xl font-extrabold tracking-[0.5em] text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/20"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              Minta OWNER atau ADMIN memasukkan PIN 6 digit yang diatur di menu
              Pengaturan.
            </p>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || pin.length !== 6}
              className="min-h-11 rounded-xl bg-amber-700 px-5 text-xs font-extrabold text-white shadow-xs hover:bg-amber-800 disabled:opacity-50"
            >
              {submitting ? "Memverifikasi..." : "Setujui & Lanjutkan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
