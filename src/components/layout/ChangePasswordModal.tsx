"use client";

import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";

interface ChangePasswordModalProps {
  userName: string;
  userEmail: string;
  onClose: () => void;
}

function evaluatePasswordStrength(pw: string) {
  if (!pw) {
    return { score: 0, label: "", barClass: "bg-slate-200", textClass: "" };
  }
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 2) {
    return {
      score: 1,
      label: "Lemah",
      barClass: "bg-red-600",
      textClass: "text-red-700",
    };
  }
  if (score <= 3) {
    return {
      score: 2,
      label: "Cukup",
      barClass: "bg-amber-700",
      textClass: "text-amber-800",
    };
  }
  return {
    score: 3,
    label: "Kuat",
    barClass: "bg-emerald-700",
    textClass: "text-emerald-800",
  };
}

export function ChangePasswordModal({
  userName,
  userEmail,
  onClose,
}: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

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

  const strength = useMemo(
    () => evaluatePasswordStrength(newPassword),
    [newPassword],
  );

  const hasMinLength = newPassword.length >= 8;
  const hasMixedChars =
    /[A-Za-z]/.test(newPassword) && /\d/.test(newPassword);
  const isDifferentFromOld =
    newPassword.length > 0 &&
    (currentPassword.length === 0 || newPassword !== currentPassword);
  const hasConfirmInput = confirmPassword.length > 0;
  const isConfirmMatch = hasConfirmInput && newPassword === confirmPassword;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!hasMinLength) {
      setError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi baru belum sama.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Kata sandi baru harus berbeda dari kata sandi saat ini.");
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

      setSuccess(
        json.message ??
          "Kata sandi berhasil diperbarui. Sesi login Anda tetap aktif.",
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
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
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-canvas-border bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="change-password-title"
                className="text-sm font-extrabold text-slate-900"
              >
                Ubah Kata Sandi Akun
              </h2>
              <p className="truncate text-xs text-slate-600">
                {userName} ({userEmail})
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup modal ubah kata sandi"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <span>{success}</span>
            </div>
          )}

          {/* Kata Sandi Saat Ini */}
          <div>
            <label
              htmlFor="current-password-input"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              Kata Sandi Saat Ini *
            </label>
            <div className="relative">
              <input
                id="current-password-input"
                type={showCurrent ? "text" : "password"}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Masukkan kata sandi lama"
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-12 pl-3.5 text-sm text-slate-900 focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={
                  showCurrent
                    ? "Sembunyikan kata sandi saat ini"
                    : "Tampilkan kata sandi saat ini"
                }
                className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                {showCurrent ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Kata Sandi Baru + Strength Meter + Checklist */}
          <div>
            <label
              htmlFor="new-password-input"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              Kata Sandi Baru *
            </label>
            <div className="relative">
              <input
                id="new-password-input"
                type={showNew ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-12 pl-3.5 text-sm text-slate-900 focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={
                  showNew
                    ? "Sembunyikan kata sandi baru"
                    : "Tampilkan kata sandi baru"
                }
                className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                {showNew ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {newPassword.length > 0 && (
              <div className="mt-2 space-y-2 rounded-xl border border-slate-200 bg-surface-muted p-3">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-600">Kekuatan kata sandi</span>
                  <span className={strength.textClass}>{strength.label}</span>
                </div>
                <div
                  aria-hidden="true"
                  className="grid grid-cols-3 gap-1.5"
                >
                  {[1, 2, 3].map((step) => (
                    <span
                      key={step}
                      className={`h-1.5 rounded-full transition ${
                        strength.score >= step
                          ? strength.barClass
                          : "bg-slate-200"
                      }`}
                    />
                  ))}
                </div>
                <ul className="space-y-1 text-[11px]">
                  <li
                    className={`flex items-center gap-1.5 font-semibold ${
                      hasMinLength ? "text-emerald-800" : "text-slate-600"
                    }`}
                  >
                    <Check
                      className={`h-3.5 w-3.5 ${
                        hasMinLength ? "text-emerald-700" : "text-slate-500"
                      }`}
                      aria-hidden="true"
                    />
                    <span>Minimal 8 karakter</span>
                  </li>
                  <li
                    className={`flex items-center gap-1.5 font-semibold ${
                      hasMixedChars ? "text-emerald-800" : "text-slate-600"
                    }`}
                  >
                    <Check
                      className={`h-3.5 w-3.5 ${
                        hasMixedChars ? "text-emerald-700" : "text-slate-500"
                      }`}
                      aria-hidden="true"
                    />
                    <span>Kombinasi huruf dan angka (disarankan)</span>
                  </li>
                  {currentPassword.length > 0 && (
                    <li
                      className={`flex items-center gap-1.5 font-semibold ${
                        isDifferentFromOld
                          ? "text-emerald-800"
                          : "text-red-700"
                      }`}
                    >
                      <Check
                        className={`h-3.5 w-3.5 ${
                          isDifferentFromOld
                            ? "text-emerald-700"
                            : "text-red-600"
                        }`}
                        aria-hidden="true"
                      />
                      <span>Berbeda dari kata sandi saat ini</span>
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* Konfirmasi Kata Sandi Baru + Live Match */}
          <div>
            <label
              htmlFor="confirm-password-input"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              Ulangi Kata Sandi Baru *
            </label>
            <div className="relative">
              <input
                id="confirm-password-input"
                type={showConfirm ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang kata sandi baru"
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-12 pl-3.5 text-sm text-slate-900 focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={
                  showConfirm
                    ? "Sembunyikan konfirmasi kata sandi"
                    : "Tampilkan konfirmasi kata sandi"
                }
                className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                {showConfirm ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {hasConfirmInput && (
              <p
                role="status"
                className={`mt-1.5 flex items-center gap-1.5 text-xs font-bold ${
                  isConfirmMatch ? "text-emerald-800" : "text-red-700"
                }`}
              >
                {isConfirmMatch ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Kata sandi baru cocok.</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Kata sandi baru belum sama.</span>
                  </>
                )}
              </p>
            )}
          </div>

          <div className="space-y-1 rounded-xl border border-slate-200 bg-surface-muted px-3.5 py-2.5 text-xs text-slate-700">
            <div className="flex items-start gap-2">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <span>
                Perubahan sandi tercatat di Audit Log dan sesi login Anda tetap
                aktif.
              </span>
            </div>
            <p className="pl-6 text-[11px] text-slate-600">
              Lupa kata sandi lama? Staf dapat meminta reset sandi ke Owner atau
              Admin melalui menu Pengaturan Staf.
            </p>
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
              disabled={
                submitting ||
                !currentPassword ||
                !hasMinLength ||
                !isDifferentFromOld ||
                !isConfirmMatch
              }
              className="min-h-11 rounded-xl bg-emerald-700 px-5 text-xs font-extrabold text-white transition hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-700"
            >
              {submitting ? "Menyimpan..." : "Simpan Kata Sandi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
