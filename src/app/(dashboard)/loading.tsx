export default function DashboardLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-center"
    >
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5">
        <div className="text-sm font-bold text-slate-900">
          Memuat ruang kerja GrosirPOS...
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Mengambil ringkasan omzet, stok cabang, dan status perangkat aktif.
        </p>
      </div>
    </div>
  );
}
