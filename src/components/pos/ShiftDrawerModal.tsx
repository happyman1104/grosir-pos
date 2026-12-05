"use client";

import Decimal from "decimal.js";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Lock,
  Printer,
  Unlock,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { CashierShiftDTO, ShiftCashMovementType } from "@/types/shift";

interface ShiftDrawerModalProps {
  tenantName: string;
  storeCode: string;
  storeName: string;
  deviceCode: string | null;
  shift: CashierShiftDTO | null;
  canOperate: boolean;
  onClose: () => void;
  onShiftChanged: (shift: CashierShiftDTO | null) => void;
}

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(num);
}

function formatExactAmountInput(val: Decimal): string {
  const fixed = val.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
  return fixed.endsWith(".00") ? fixed.slice(0, -3) : fixed;
}

const OPENING_CASH_PRESETS = [100000, 200000, 500000, 1000000];

export function ShiftDrawerModal({
  tenantName,
  storeCode,
  storeName,
  deviceCode,
  shift,
  canOperate,
  onClose,
  onShiftChanged,
}: ShiftDrawerModalProps) {
  const [activeShift, setActiveShift] = useState<CashierShiftDTO | null>(shift);
  const [tab, setTab] = useState<"MOVEMENTS" | "CLOSE">("MOVEMENTS");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form Buka Shift
  const [openingCash, setOpeningCash] = useState("200000");
  const [openingNotes, setOpeningNotes] = useState("");

  // Form Mutasi Kas (Kas Masuk / Kas Keluar)
  const [movementType, setMovementType] =
    useState<ShiftCashMovementType>("CASH_OUT");
  const [movementAmount, setMovementAmount] = useState("");
  const [movementReason, setMovementReason] = useState("");

  // Form Tutup Shift
  const [closingCashActual, setClosingCashActual] = useState(
    shift ? formatExactAmountInput(new Decimal(shift.expectedCash)) : "",
  );
  const closingCashEditedRef = useRef(false);
  const [closingNotes, setClosingNotes] = useState("");

  // Sinkronkan detail shift terbaru dari server (termasuk expectedCash setelah penjualan/retur terbaru)
  useEffect(() => {
    if (!shift?.id) return;
    const controller = new AbortController();
    let active = true;

    (async () => {
      try {
        const res = await fetch(`/api/shifts/${shift.id}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        if (!active || !json?.success || !json.data) return;
        const fresh = json.data as CashierShiftDTO;
        setActiveShift(fresh);
        if (!closingCashEditedRef.current) {
          setClosingCashActual(
            formatExactAmountInput(new Decimal(fresh.expectedCash)),
          );
        }
      } catch {
        // Abaikan pembatalan request (AbortError) atau gangguan ringan saat memuat detail terbaru
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [shift?.id]);

  const liveDiff = useMemo(() => {
    if (!activeShift || activeShift.status !== "OPEN") return null;
    if (closingCashActual.trim() === "" || Number.isNaN(Number(closingCashActual))) {
      return null;
    }
    return new Decimal(closingCashActual)
      .minus(new Decimal(activeShift.expectedCash))
      .toDecimalPlaces(2);
  }, [activeShift, closingCashActual]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  async function handleOpenShift(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          openingCash: openingCash.trim() || "0",
          openingNotes: openingNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(
          json.issues?.[0]?.message ?? json.message ?? "Gagal membuka shift.",
        );
        return;
      }
      const opened = json.data as CashierShiftDTO;
      setActiveShift(opened);
      closingCashEditedRef.current = false;
      setClosingCashActual(formatExactAmountInput(new Decimal(opened.expectedCash)));
      setSuccessMsg(json.message ?? `Shift ${opened.shiftNumber} dibuka.`);
      onShiftChanged(opened);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddCashMovement(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeShift) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/shifts/${activeShift.id}/cash-movements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          movementType,
          amount: movementAmount.trim(),
          reason: movementReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal mencatat mutasi kas.",
        );
        return;
      }
      const updated = json.data as CashierShiftDTO;
      setActiveShift(updated);
      closingCashEditedRef.current = false;
      setClosingCashActual(formatExactAmountInput(new Decimal(updated.expectedCash)));
      setMovementAmount("");
      setMovementReason("");
      setSuccessMsg(json.message ?? "Mutasi kas berhasil dicatat.");
      onShiftChanged(updated);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCloseShift(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeShift) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/shifts/${activeShift.id}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          closingCashActual: closingCashActual.trim() || "0",
          closingNotes: closingNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(
          json.issues?.[0]?.message ?? json.message ?? "Gagal menutup shift.",
        );
        return;
      }
      const closed = json.data as CashierShiftDTO;
      setActiveShift(closed);
      setSuccessMsg(json.message ?? "Shift berhasil ditutup.");
      onShiftChanged(null);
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
      aria-labelledby="shift-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                !activeShift
                  ? "bg-amber-50 text-amber-800"
                  : activeShift.status === "OPEN"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-700"
              }`}
            >
              {!activeShift ? (
                <Unlock aria-hidden="true" className="h-5 w-5" />
              ) : activeShift.status === "OPEN" ? (
                <Wallet aria-hidden="true" className="h-5 w-5" />
              ) : (
                <Lock aria-hidden="true" className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2
                id="shift-modal-title"
                className="text-base font-extrabold text-slate-900"
              >
                {!activeShift
                  ? "Buka Shift Kasir Baru"
                  : activeShift.status === "OPEN"
                    ? `Shift Aktif: ${activeShift.shiftNumber}`
                    : `Ringkasan Tutup Shift: ${activeShift.shiftNumber}`}
              </h2>
              <p className="text-xs text-slate-600">
                Outlet [{storeCode}] {storeName}
                {(activeShift?.deviceCode ?? deviceCode)
                  ? ` • Terminal ${activeShift?.deviceCode ?? deviceCode}`
                  : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal shift kasir"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700 print:hidden"
            >
              {error}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 print:hidden"
            >
              <CheckCircle2
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-emerald-700"
              />
              <span>{successMsg}</span>
            </div>
          )}

          {/* MODE 1: BELUM ADA SHIFT AKTIF -> FORM BUKA SHIFT */}
          {!activeShift && (
            <form onSubmit={handleOpenShift} className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-900">
                <div className="font-extrabold">
                  Mengapa perlu membuka shift kasir?
                </div>
                <p className="mt-1 text-emerald-800">
                  Mencatat modal awal di laci, pemasukan tunai/QRIS/transfer,
                  kas keluar operasional, dan otomatis menghitung selisih uang
                  fisik saat tutup toko.
                </p>
              </div>

              <div>
                <label
                  htmlFor="shift-opening-cash"
                  className="mb-1.5 block text-xs font-bold text-slate-700"
                >
                  Modal Awal Laci Tunai (Rp) *
                </label>
                <input
                  id="shift-opening-cash"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3.5 text-base font-extrabold text-slate-900 focus:border-emerald-700"
                />
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {OPENING_CASH_PRESETS.map((nom) => (
                    <button
                      key={nom}
                      type="button"
                      onClick={() => setOpeningCash(String(nom))}
                      className="min-h-11 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                    >
                      {nom >= 1000000
                        ? `${nom / 1000000} Jt`
                        : `${nom / 1000}rb`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="shift-opening-notes"
                  className="mb-1.5 block text-xs font-bold text-slate-700"
                >
                  Catatan Pembukaan (Opsional)
                </label>
                <input
                  id="shift-opening-notes"
                  type="text"
                  value={openingNotes}
                  onChange={(e) => setOpeningNotes(e.target.value)}
                  placeholder="Contoh: Shift Pagi, uang receh Rp 50.000 + Rp 150.000"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3.5 text-xs text-slate-900 focus:border-emerald-700"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Nanti Saja
                </button>
                <button
                  type="submit"
                  disabled={submitting || !canOperate}
                  className="min-h-11 rounded-xl bg-emerald-700 px-5 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {submitting ? "Membuka Shift..." : "Buka Shift Sekarang"}
                </button>
              </div>
            </form>
          )}

          {/* MODE 2: SHIFT SEDANG OPEN -> LIVE DASHBOARD + KAS MASUK/KELUAR + TUTUP SHIFT */}
          {activeShift && activeShift.status === "OPEN" && (
            <div className="space-y-5">
              {/* Ringkasan Laci Live */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] font-bold text-slate-600">
                    Modal Awal
                  </div>
                  <div className="mt-1 text-sm font-extrabold text-slate-900">
                    {formatRupiah(activeShift.openingCash)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] font-bold text-slate-600">
                    Tunai Penjualan
                  </div>
                  <div className="mt-1 text-sm font-extrabold text-emerald-700">
                    +{formatRupiah(activeShift.cashSalesAmount)}
                  </div>
                  {Number(activeShift.cashRefundsAmount) > 0 && (
                    <div className="text-[11px] font-bold text-amber-800">
                      Retur: -{formatRupiah(activeShift.cashRefundsAmount)}
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] font-bold text-slate-600">
                    Kas Masuk / Keluar
                  </div>
                  <div className="mt-1 text-xs font-extrabold text-emerald-700">
                    +{formatRupiah(activeShift.cashInTotal)}
                  </div>
                  <div className="text-xs font-extrabold text-red-600">
                    -{formatRupiah(activeShift.cashOutTotal)}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3">
                  <div className="text-[11px] font-extrabold text-emerald-800">
                    Estimasi di Laci
                  </div>
                  <div className="mt-1 text-base font-extrabold text-emerald-900">
                    {formatRupiah(activeShift.expectedCash)}
                  </div>
                </div>
              </div>

              {/* Info Non-Tunai & Transaksi */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
                <div className="text-slate-600">
                  Dibuka oleh <strong>{activeShift.openedByName}</strong> pada{" "}
                  {activeShift.openedAtJakarta}
                </div>
                <div className="flex flex-wrap items-center gap-3 font-bold">
                  <span className="text-slate-800">
                    {activeShift.totalSalesCount} struk
                  </span>
                  <span className="text-emerald-700">
                    Non-Tunai: {formatRupiah(activeShift.nonCashSalesAmount)}
                  </span>
                </div>
              </div>

              {/* Sub-Tab Selector */}
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setTab("MOVEMENTS");
                  }}
                  aria-pressed={tab === "MOVEMENTS"}
                  className={`min-h-11 rounded-lg text-xs font-extrabold transition ${
                    tab === "MOVEMENTS"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  1. Kas Masuk / Keluar ({activeShift.cashMovements.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    if (!closingCashEditedRef.current) {
                      setClosingCashActual(
                        formatExactAmountInput(
                          new Decimal(activeShift.expectedCash),
                        ),
                      );
                    }
                    setTab("CLOSE");
                  }}
                  aria-pressed={tab === "CLOSE"}
                  className={`min-h-11 rounded-lg text-xs font-extrabold transition ${
                    tab === "CLOSE"
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  2. Tutup Shift &amp; Hitung Laci
                </button>
              </div>

              {/* TAB 1: KAS MASUK / KELUAR */}
              {tab === "MOVEMENTS" && (
                <div className="space-y-4">
                  {canOperate && (
                    <form
                      onSubmit={handleAddCashMovement}
                      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <div className="text-xs font-extrabold text-slate-900">
                        Catat Mutasi Kas Laci (Non-Penjualan)
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setMovementType("CASH_OUT")}
                          aria-pressed={movementType === "CASH_OUT"}
                          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition ${
                            movementType === "CASH_OUT"
                              ? "border-red-600 bg-red-50 text-red-700"
                              : "border-slate-200 bg-white text-slate-600"
                          }`}
                        >
                          <ArrowUpCircle
                            aria-hidden="true"
                            className="h-4 w-4"
                          />
                          Kas Keluar (Biaya)
                        </button>
                        <button
                          type="button"
                          onClick={() => setMovementType("CASH_IN")}
                          aria-pressed={movementType === "CASH_IN"}
                          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition ${
                            movementType === "CASH_IN"
                              ? "border-emerald-700 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-white text-slate-600"
                          }`}
                        >
                          <ArrowDownCircle
                            aria-hidden="true"
                            className="h-4 w-4"
                          />
                          Kas Masuk (Tambah)
                        </button>
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-3">
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          required
                          aria-label="Nominal mutasi kas (Rp)"
                          placeholder="Nominal (Rp)"
                          value={movementAmount}
                          onChange={(e) => setMovementAmount(e.target.value)}
                          className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-slate-900 focus:border-emerald-700"
                        />
                        <input
                          type="text"
                          required
                          minLength={3}
                          aria-label="Keterangan mutasi kas"
                          placeholder={
                            movementType === "CASH_OUT"
                              ? "Keterangan: mis. Beli plastik/es batu"
                              : "Keterangan: mis. Tambah uang kembalian"
                          }
                          value={movementReason}
                          onChange={(e) => setMovementReason(e.target.value)}
                          className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-700 sm:col-span-2"
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="min-h-11 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {submitting ? "Menyimpan..." : "Simpan Mutasi Kas"}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Daftar Mutasi */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-600">
                      Riwayat Kas Masuk / Keluar Shift Ini
                    </div>
                    {activeShift.cashMovements.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-600">
                        Belum ada kas masuk atau kas keluar operasional.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {activeShift.cashMovements.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <div className="font-bold text-slate-900">
                                {m.reason}
                              </div>
                              <div className="text-[11px] text-slate-600">
                                {m.occurredAtJakarta} • {m.actorName}
                              </div>
                            </div>
                            <span
                              className={`font-extrabold ${
                                m.movementType === "CASH_IN"
                                  ? "text-emerald-700"
                                  : "text-red-600"
                              }`}
                            >
                              {m.movementType === "CASH_IN" ? "+" : "-"}
                              {formatRupiah(m.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: TUTUP SHIFT & REKONSILIASI LACI */}
              {tab === "CLOSE" && (
                <form
                  onSubmit={handleCloseShift}
                  className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      Hitung Uang Fisik di Laci &amp; Tutup Shift
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Hitung seluruh uang tunai fisik di laci kasir lalu masukkan
                      totalnya di bawah ini. Sistem akan menghitung selisih
                      otomatis.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="shift-closing-cash"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Total Uang Fisik di Laci (Rp) *
                    </label>
                    <input
                      id="shift-closing-cash"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={closingCashActual}
                      onChange={(e) => {
                        closingCashEditedRef.current = true;
                        setClosingCashActual(e.target.value);
                      }}
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-extrabold text-slate-900 focus:border-emerald-700"
                    />
                  </div>

                  {liveDiff !== null && (
                    <div
                      className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-extrabold ${
                        liveDiff.isZero()
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : liveDiff.gt(0)
                            ? "border-amber-300 bg-amber-50 text-amber-900"
                            : "border-red-300 bg-red-50 text-red-800"
                      }`}
                    >
                      <span>
                        {liveDiff.isZero()
                          ? "Status Laci: COCOK (Pas 100%)"
                          : liveDiff.gt(0)
                            ? "Status Laci: LEBIH (Overage)"
                            : "Status Laci: KURANG (Shortage)"}
                      </span>
                      <span className="text-sm">
                        {liveDiff.gt(0) ? "+" : ""}
                        {formatRupiah(liveDiff.toFixed(2))}
                      </span>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="shift-closing-notes"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Catatan Tutup Shift (Opsional)
                    </label>
                    <input
                      id="shift-closing-notes"
                      type="text"
                      value={closingNotes}
                      onChange={(e) => setClosingNotes(e.target.value)}
                      placeholder="Contoh: Setor ke brankas owner / selisih uang receh"
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-slate-900 focus:border-emerald-700"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setTab("MOVEMENTS")}
                      className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      Kembali
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || !canOperate}
                      className="min-h-11 rounded-xl bg-red-600 px-5 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {submitting
                        ? "Menutup Shift..."
                        : "Konfirmasi Tutup Shift"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* MODE 3: SHIFT CLOSED -> RINGKASAN TUTUP SHIFT SIAP CETAK THERMAL 80MM */}
          {activeShift && activeShift.status === "CLOSED" && (
            <div className="space-y-4">
              <div
                id="printable-receipt"
                className="mx-auto max-w-sm rounded-xl border border-dashed border-slate-300 bg-white p-4 font-mono text-xs text-slate-900"
              >
                <div className="border-b border-dashed border-slate-300 pb-2.5 text-center">
                  <div className="text-sm font-extrabold uppercase">
                    {tenantName}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    [{activeShift.storeCode}] {activeShift.storeName}
                  </div>
                  <div className="mt-1 inline-block rounded bg-slate-900 px-2 py-0.5 text-[10px] font-extrabold text-white">
                    LAPORAN TUTUP SHIFT
                  </div>
                </div>

                <div className="space-y-1 border-b border-dashed border-slate-300 py-2.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-600">No. Shift</span>
                    <span className="font-bold">{activeShift.shiftNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Dibuka</span>
                    <span>{activeShift.openedAtJakarta}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Ditutup</span>
                    <span>{activeShift.closedAtJakarta}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Kasir Buka</span>
                    <span>{activeShift.openedByName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Kasir Tutup</span>
                    <span>{activeShift.closedByName ?? "-"}</span>
                  </div>
                </div>

                <div className="space-y-1 border-b border-dashed border-slate-300 py-2.5 text-[11px]">
                  <div className="font-bold uppercase text-slate-700">
                    Rekonsiliasi Laci Tunai
                  </div>
                  <div className="flex justify-between">
                    <span>Modal Awal</span>
                    <span>{formatRupiah(activeShift.openingCash)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Penjualan Tunai</span>
                    <span>+{formatRupiah(activeShift.cashSalesAmount)}</span>
                  </div>
                  {Number(activeShift.cashRefundsAmount) > 0 && (
                    <div className="flex justify-between text-amber-800">
                      <span>Retur Tunai</span>
                      <span>-{formatRupiah(activeShift.cashRefundsAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Kas Masuk</span>
                    <span>+{formatRupiah(activeShift.cashInTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Kas Keluar</span>
                    <span>-{formatRupiah(activeShift.cashOutTotal)}</span>
                  </div>
                  <div className="flex justify-between border-t border-dashed border-slate-200 pt-1 font-bold">
                    <span>Ekspektasi Laci</span>
                    <span>{formatRupiah(activeShift.expectedCash)}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>Uang Fisik</span>
                    <span>
                      {formatRupiah(activeShift.closingCashActual ?? "0")}
                    </span>
                  </div>
                  <div
                    className={`flex justify-between pt-1 text-xs font-extrabold ${
                      Number(activeShift.cashDifference ?? 0) === 0
                        ? "text-emerald-700"
                        : Number(activeShift.cashDifference ?? 0) > 0
                          ? "text-amber-800"
                          : "text-red-700"
                    }`}
                  >
                    <span>SELISIH LACI</span>
                    <span>
                      {Number(activeShift.cashDifference ?? 0) > 0 ? "+" : ""}
                      {formatRupiah(activeShift.cashDifference ?? "0")}
                    </span>
                  </div>
                </div>

                <div className="space-y-1 py-2.5 text-[11px]">
                  <div className="font-bold uppercase text-slate-700">
                    Ringkasan Penjualan Shift
                  </div>
                  <div className="flex justify-between">
                    <span>Transaksi Selesai / Void</span>
                    <span>
                      {activeShift.totalSalesCount} /{" "}
                      {activeShift.voidedSalesCount}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>QRIS</span>
                    <span>{formatRupiah(activeShift.qrisSalesAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Transfer Bank</span>
                    <span>{formatRupiah(activeShift.transferSalesAmount)}</span>
                  </div>
                  <div className="flex justify-between border-t border-dashed border-slate-200 pt-1 text-xs font-extrabold">
                    <span>TOTAL OMZET BERSIH</span>
                    <span>{formatRupiah(activeShift.totalSalesAmount)}</span>
                  </div>
                </div>

                {activeShift.closingNotes && (
                  <div className="border-t border-dashed border-slate-300 pt-2 text-[10px] text-slate-600">
                    Catatan: {activeShift.closingNotes}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-100"
                >
                  <Printer aria-hidden="true" className="h-4 w-4" />
                  Cetak Ringkasan (80mm)
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  Selesai
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
