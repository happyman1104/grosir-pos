"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";
import type { ProductExcelImportSummaryDTO } from "@/types/inventory";

interface ProductExcelImportModalProps {
  onClose: () => void;
  onImported: (message: string) => void;
}

function formatRupiah(value: string): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function ProductExcelImportModal({
  onClose,
  onImported,
}: ProductExcelImportModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ProductExcelImportSummaryDTO | null>(
    null,
  );
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !loadingPreview && !committing) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, loadingPreview, committing]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setPreview(null);
    setError(null);
  }

  async function handleDownloadTemplate() {
    setError(null);
    setDownloadingTemplate(true);
    try {
      const res = await fetch("/api/products/export?mode=template");
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        setError(
          errJson?.message ?? "Gagal mengunduh template Excel (.xlsx).",
        );
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Template-Impor-Produk-GrosirPOS.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Gagal terhubung ke server saat mengunduh template.");
    } finally {
      setDownloadingTemplate(false);
    }
  }

  async function runImportRequest(mode: "preview" | "commit") {
    if (!selectedFile) {
      setError("Pilih file Excel (.xlsx) terlebih dahulu.");
      return;
    }

    setError(null);
    if (mode === "preview") setLoadingPreview(true);
    else setCommitting(true);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("mode", mode);

      const res = await fetch("/api/products/import", {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => null);

      if (json?.data) {
        setPreview(json.data as ProductExcelImportSummaryDTO);
      }

      if (!res.ok || !json?.success) {
        setError(
          json?.message ??
            `Gagal memproses file Excel (HTTP ${res.status}).`,
        );
        return;
      }

      if (mode === "commit") {
        onImported(json.message ?? "Impor katalog produk berhasil.");
      }
    } catch {
      setError("Gagal terhubung ke server saat memproses file Excel.");
    } finally {
      if (mode === "preview") setLoadingPreview(false);
      else setCommitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="excel-import-title"
                className="text-base font-extrabold text-slate-900"
              >
                Impor Katalog Produk dari Excel (.xlsx)
              </h2>
              <p className="text-xs text-slate-600">
                Tambah atau perbarui hingga 1.000 produk sekaligus dengan
                validasi per baris sebelum disimpan.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loadingPreview || committing}
            onClick={onClose}
            aria-label="Tutup modal impor Excel"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Langkah 1: Template & Pilih File */}
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-surface-muted/70 p-4 sm:grid-cols-12 sm:items-center">
            <div className="space-y-1 sm:col-span-7">
              <div className="text-xs font-extrabold text-slate-900">
                1. Unduh Template &amp; Pilih File (.xlsx)
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600">
                SKU baru akan ditambahkan (termasuk Stok Awal jika diisi),
                sedangkan SKU yang sudah ada akan diperbarui metadata dan
                harganya tanpa menimpa saldo stok.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-5 sm:justify-end">
              <button
                type="button"
                disabled={downloadingTemplate}
                onClick={() => void handleDownloadTemplate()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {downloadingTemplate ? "Mengunduh..." : "Unduh Template"}
                </span>
              </button>
            </div>

            <div className="sm:col-span-12">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <label className="flex min-h-11 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-slate-400 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-700">
                  <span className="truncate">
                    {selectedFile
                      ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(1)} KB)`
                      : "Pilih file .xlsx dari komputer Anda (maks. 5 MB)..."}
                  </span>
                  <span className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-800">
                    Pilih File
                  </span>
                  <input
                    type="file"
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  disabled={!selectedFile || loadingPreview || committing}
                  onClick={() => void runImportRequest("preview")}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-hover disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {loadingPreview
                      ? "Memvalidasi..."
                      : "Pratinjau & Validasi"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {/* Langkah 2: Ringkasan & Tabel Pratinjau */}
          {preview && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="text-[11px] font-bold text-slate-600">
                    Total Baris
                  </div>
                  <div className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-slate-900">
                    {preview.totalRows}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <div className="text-[11px] font-bold text-emerald-900">
                    Produk Baru
                  </div>
                  <div className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-emerald-900">
                    {preview.createCount}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                  <div className="text-[11px] font-bold text-blue-900">
                    Perbarui SKU
                  </div>
                  <div className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-blue-900">
                    {preview.updateCount}
                  </div>
                </div>
                <div
                  className={`rounded-xl border p-3 ${
                    preview.errorCount > 0
                      ? "border-red-200 bg-red-50"
                      : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div
                    className={`text-[11px] font-bold ${
                      preview.errorCount > 0 ? "text-red-800" : "text-slate-600"
                    }`}
                  >
                    Baris Error
                  </div>
                  <div
                    className={`mt-0.5 font-display text-lg font-extrabold tabular-nums ${
                      preview.errorCount > 0 ? "text-red-800" : "text-slate-900"
                    }`}
                  >
                    {preview.errorCount}
                  </div>
                </div>
              </div>

              <div className="max-h-80 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-150 border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-[11px] font-extrabold text-slate-700">
                    <tr>
                      <th className="px-3 py-2.5">Baris</th>
                      <th className="px-3 py-2.5">Aksi</th>
                      <th className="px-3 py-2.5">SKU</th>
                      <th className="px-3 py-2.5">Nama Produk</th>
                      <th className="px-3 py-2.5 text-right">Harga Jual</th>
                      <th className="px-3 py-2.5">Keterangan / Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.rows.map((r) => (
                      <tr
                        key={r.rowNumber}
                        className={r.action === "ERROR" ? "bg-red-50/70" : ""}
                      >
                        <td className="px-3 py-2 font-mono font-bold text-slate-600">
                          #{r.rowNumber}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                              r.action === "CREATE"
                                ? "bg-emerald-100 text-emerald-900"
                                : r.action === "UPDATE"
                                  ? "bg-blue-100 text-blue-900"
                                  : "bg-red-100 text-red-800"
                            }`}
                          >
                            {r.action === "CREATE"
                              ? "BARU"
                              : r.action === "UPDATE"
                                ? "PERBARUI"
                                : "ERROR"}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-slate-900">
                          {r.sku}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">
                            {r.name}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {r.category} · {r.baseUnit}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums text-slate-900">
                          {formatRupiah(r.baseSellPrice)}
                        </td>
                        <td className="px-3 py-2">
                          {r.errors.length > 0 ? (
                            <ul className="list-disc space-y-0.5 pl-4 font-semibold text-red-700">
                              {r.errors.map((errMsg, idx) => (
                                <li key={idx}>{errMsg}</li>
                              ))}
                            </ul>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              {r.action === "CREATE" &&
                              Number(r.initialStockQty) > 0
                                ? `Valid (Stok awal: ${Number(r.initialStockQty)} ${r.baseUnit})`
                                : "Valid"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="text-[11px] font-semibold text-slate-600">
            {preview
              ? preview.errorCount > 0
                ? "Perbaiki baris error di Excel lalu unggah ulang untuk melanjutkan."
                : "Seluruh baris valid dan siap disimpan secara atomik."
              : "Lakukan pratinjau validasi terlebih dahulu sebelum impor."}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadingPreview || committing}
              onClick={onClose}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                !preview ||
                preview.errorCount > 0 ||
                preview.totalRows === 0 ||
                loadingPreview ||
                committing
              }
              onClick={() => void runImportRequest("commit")}
              className="min-h-11 rounded-xl bg-copper px-5 text-xs font-extrabold text-white shadow-xs transition hover:bg-copper-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {committing
                ? "Mengimpor Katalog..."
                : `Konfirmasi Impor (${preview ? preview.createCount + preview.updateCount : 0} Produk)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
