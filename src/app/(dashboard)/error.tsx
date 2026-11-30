"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import Link from "next/link";

interface DashboardErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function DashboardError({ error, reset }: DashboardErrorProps) {
  return (
    <div
      role="alert"
      className="flex min-h-screen items-center justify-center bg-canvas px-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-base font-extrabold text-slate-900">
          Halaman gagal dimuat
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
          {error.message ||
            "Terjadi gangguan sementara saat mengambil data operasional dari server."}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white transition hover:bg-emerald-800"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Coba Muat Ulang
          </button>
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
          >
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
