"use client";

import { CheckCircle2, KeyRound, ShieldCheck, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

interface ChangePasswordModalProps {
  userName: string;
  userEmail: string;
  onClose: () => void;
}

export function ChangePasswordModal({
  userName,
  userEmail,
  onClose,
}: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 8) {
      setError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Kata sandi baru tidak boleh sama dengan kata sandi saat ini.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal mengubah kata sandi.",
        );
        return;
      }

      setSuccess(json.message ?? "Kata sandi berhasil diperbarui.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="change-password-title"
                className="text-sm font-extrabold text-slate-900"
              >
                Ubah Kata Sandi Akun
              </h2>
              <p className="text-xs text-slate-600">
                {userName} ({userEmail})
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup modal ubah kata sandi"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900"
            >
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <span>{success}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="current-password-input"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              Kata Sandi Saat Ini *
            </label>
            <input
              id="current-password-input"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Masukkan kata sandi lama"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-emerald-700"
            />
          </div>

          <div>
            <label
              htmlFor="new-password-input"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              Kata Sandi Baru * (minimal 8 karakter)
            </label>
            <input
              id="new-password-input"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-emerald-700"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-password-input"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              Ulangi Kata Sandi Baru *
            </label>
            <input
              id="confirm-password-input"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ketik ulang kata sandi baru"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-emerald-700"
            />
          </div>

          <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <span>
              Perubahan kata sandi dicatat otomatis di Audit Log keamanan toko.
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 rounded-xl bg-emerald-700 px-4 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {submitting ? "Menyimpan..." : "Simpan Kata Sandi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
