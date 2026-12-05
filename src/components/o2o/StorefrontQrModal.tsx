"use client";

import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Printer,
  QrCode,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import {
  buildShopPublicUrl,
  buildWhatsappShareHref,
  buildWhatsappShareMessage,
} from "@/features/o2o/storefront-access";

interface StorefrontQrModalProps {
  tenantSlug: string;
  tenantName: string;
  tagline?: string | null;
  city?: string | null;
  activeOnlineStoreCount: number;
  onClose: () => void;
}

export function StorefrontQrModal({
  tenantSlug,
  tenantName,
  tagline,
  city,
  activeOnlineStoreCount,
  onClose,
}: StorefrontQrModalProps) {
  const [origin, setOrigin] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedWaText, setCopiedWaText] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const shopUrl = useMemo(() => {
    if (!origin) return `/shop/${tenantSlug}`;
    return buildShopPublicUrl(origin, tenantSlug);
  }, [origin, tenantSlug]);

  const waMessage = useMemo(
    () =>
      buildWhatsappShareMessage({
        tenantName,
        shopUrl,
        city,
        tagline,
      }),
    [tenantName, shopUrl, city, tagline],
  );

  const waHref = useMemo(() => buildWhatsappShareHref(waMessage), [waMessage]);

  useEffect(() => {
    let active = true;
    async function generateQr() {
      if (!origin) return;
      setQrError(null);
      try {
        const url = await QRCode.toDataURL(shopUrl, {
          width: 512,
          margin: 2,
          errorCorrectionLevel: "M",
          color: {
            dark: "#0f172a",
            light: "#ffffff",
          },
        });
        if (active) setQrDataUrl(url);
      } catch {
        if (active) setQrError("Gagal membuat gambar QR Code etalase.");
      }
    }
    void generateQr();
    return () => {
      active = false;
    };
  }, [origin, shopUrl]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(shopUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Abaikan jika browser menolak clipboard API
    }
  }

  async function handleCopyWaText() {
    try {
      await navigator.clipboard.writeText(waMessage);
      setCopiedWaText(true);
      window.setTimeout(() => setCopiedWaText(false), 2000);
    } catch {
      // Abaikan jika browser menolak clipboard API
    }
  }

  function handleDownloadPng() {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `QR-Etalase-${tenantSlug}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="storefront-qr-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4 print:static print:bg-white print:p-0"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-canvas-border bg-white text-ink shadow-2xl sm:rounded-2xl print:max-h-none print:border-0 print:shadow-none">
        {/* Header (disembunyikan saat cetak) */}
        <div className="flex items-center justify-between border-b border-canvas-border px-5 py-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pine-tint text-pine">
              <QrCode className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="storefront-qr-title"
                className="text-base font-extrabold text-ink"
              >
                QR Code Etalase &amp; Bagikan ke Pelanggan
              </h2>
              <p className="text-xs text-ink-muted">
                Cetak untuk meja kasir atau bagikan langsung lewat WhatsApp
                pelanggan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal QR etalase"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-12 print:block print:overflow-visible print:p-0">
          {/* Kolom Kiri: Poster Kartu Meja Kasir (Area Cetak Utama) */}
          <div className="md:col-span-6 print:mx-auto print:max-w-sm">
            <div className="overflow-hidden rounded-2xl border-2 border-pine bg-white text-center shadow-xs print:shadow-none">
              <div className="bg-pine px-4 py-4 text-white">
                <div className="font-mono text-[10px] font-bold tracking-widest text-[#f3b699] uppercase">
                  PESAN ONLINE LANGSUNG DARI HP
                </div>
                <div className="font-display mt-1 text-lg font-extrabold leading-tight text-white">
                  {tenantName}
                </div>
                {city && (
                  <div className="mt-0.5 text-[11px] font-medium text-[#d8ede4]">
                    {city}
                  </div>
                )}
              </div>

              <div className="px-5 py-5">
                <div className="mx-auto flex h-52 w-52 items-center justify-center rounded-xl border border-slate-300 bg-white p-2">
                  {qrDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrDataUrl}
                      alt={`QR Code etalase online ${tenantName}`}
                      className="h-full w-full object-contain"
                    />
                  ) : qrError ? (
                    <span className="text-xs font-semibold text-red-700">
                      {qrError}
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-slate-600">
                      Menyiapkan QR Code...
                    </span>
                  )}
                </div>

                <p className="mt-3 text-xs font-extrabold text-slate-900">
                  Arahkan kamera HP untuk cek harga &amp; pesan
                </p>
                {tagline && (
                  <p className="mt-1 text-[11px] text-slate-600">{tagline}</p>
                )}

                <div className="mt-3 rounded-lg border border-slate-200 bg-surface-muted px-2.5 py-1.5 font-mono text-[11px] font-bold break-all text-slate-900">
                  /shop/{tenantSlug}
                </div>
              </div>
            </div>
          </div>

          {/* Kolom Kanan: Aksi Distribusi (disembunyikan saat cetak) */}
          <div className="flex flex-col justify-between space-y-4 md:col-span-6 print:hidden">
            <div className="space-y-3">
              {activeOnlineStoreCount === 0 && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900"
                >
                  Belum ada cabang yang mengaktifkan Pesan Online. Aktifkan
                  minimal 1 cabang di daftar bawah agar pelanggan bisa checkout.
                </div>
              )}

              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  Tautan Etalase Publik
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    aria-label="URL etalase publik"
                    value={shopUrl}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-surface-muted px-3 font-mono text-[11px] font-bold text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 hover:bg-slate-100"
                  >
                    {copiedUrl ? (
                      <Check className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    <span>{copiedUrl ? "Tersalin" : "Salin"}</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  Pesan Promosi Siap Kirim (WhatsApp)
                </div>
                <textarea
                  readOnly
                  rows={4}
                  aria-label="Teks promosi WhatsApp"
                  value={waMessage}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-surface-muted p-3 text-xs leading-relaxed text-slate-800"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-pine px-3.5 text-xs font-extrabold text-white transition hover:bg-pine-hover"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Bagikan via WhatsApp</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyWaText()}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                  >
                    {copiedWaText ? (
                      <Check className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    <span>{copiedWaText ? "Tersalin" : "Salin Teks"}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={handleDownloadPng}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Unduh QR (PNG)</span>
                </button>
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={() => window.print()}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-copper px-3.5 text-xs font-extrabold text-white transition hover:bg-copper-hover disabled:opacity-50"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  <span>Cetak Poster</span>
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600">
                Tips: tempel poster QR di meja kasir dan pasang tautan di bio
                WhatsApp Business serta profil Google Maps toko Anda.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
