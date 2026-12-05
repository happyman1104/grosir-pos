"use client";

import { Download, Share2, Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface InstallShopAppButtonProps {
  tenantName: string;
}

export function InstallShopAppButton({
  tenantName,
}: InstallShopAppButtonProps) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standaloneMatch =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    setIsStandalone(standaloneMatch);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIos(/iphone|ipad|ipod/.test(ua));

    function onBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    }

    function onAppInstalled() {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowGuide(false);
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!showGuide) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setShowGuide(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showGuide]);

  if (isStandalone || installed) {
    return null;
  }

  async function handleClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowGuide(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={`Simpan etalase ${tenantName} ke layar utama HP`}
        title="Simpan toko ini ke layar utama HP"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-2.5 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white sm:px-3"
      >
        {deferredPrompt ? (
          <Download className="h-4 w-4 text-[#f3b699]" aria-hidden="true" />
        ) : (
          <Smartphone className="h-4 w-4 text-[#f3b699]" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">Simpan di HP</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-shop-guide-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 text-ink sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-canvas-border bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pine-tint text-pine">
                  <Smartphone className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="install-shop-guide-title"
                    className="text-sm font-extrabold text-ink"
                  >
                    Simpan {tenantName} ke Layar HP
                  </h2>
                  <p className="text-[11px] text-ink-muted">
                    Buka etalase langsung dari layar utama tanpa unduh aplikasi.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan pasang ke layar HP"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="mt-4 space-y-2.5 rounded-xl border border-canvas-border bg-surface-muted p-4 text-xs leading-relaxed text-slate-800">
              {isIos ? (
                <>
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-pine font-mono text-[11px] font-bold text-white">
                      1
                    </span>
                    <span>
                      Ketuk tombol{" "}
                      <strong className="inline-flex items-center gap-1">
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Bagikan (Share)
                      </strong>{" "}
                      di bagian bawah browser Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-pine font-mono text-[11px] font-bold text-white">
                      2
                    </span>
                    <span>
                      Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>,
                      lalu ketuk <strong>Tambah</strong>.
                    </span>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-pine font-mono text-[11px] font-bold text-white">
                      1
                    </span>
                    <span>
                      Ketuk menu titik tiga (<strong>⋮</strong>) di pojok kanan
                      atas browser Chrome.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-pine font-mono text-[11px] font-bold text-white">
                      2
                    </span>
                    <span>
                      Pilih <strong>Tambahkan ke layar utama</strong> atau{" "}
                      <strong>Instal aplikasi</strong>, lalu konfirmasi.
                    </span>
                  </li>
                </>
              )}
            </ol>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 min-h-11 w-full rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-hover"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
