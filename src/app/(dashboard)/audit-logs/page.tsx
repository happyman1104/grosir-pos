"use client";

import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Code2,
  FileSpreadsheet,
  Lock,
  MonitorSmartphone,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import type { AuditLogItemDTO, AuditLogListDTO } from "@/types/audit";
import type { VerifiedAuthContext } from "@/types/auth";
import type { ReportScope } from "@/types/report";

function getJakartaDateOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}-${m}-${day}`;
}

function getActionBadgeStyle(action: string): string {
  if (
    action.includes("VOID") ||
    action.includes("PASSWORD") ||
    action.includes("DELETE")
  ) {
    return "bg-red-100 text-red-800";
  }
  if (
    action.includes("ADJUST") ||
    action.includes("UPDATED") ||
    action.includes("SWITCH")
  ) {
    return "bg-amber-100 text-amber-800";
  }
  if (action.includes("EXPORT") || action.includes("LOGIN") || action.includes("LOGOUT")) {
    return "bg-blue-100 text-blue-800";
  }
  return "bg-emerald-100 text-emerald-800";
}

function summarizeMetadata(metadata: Record<string, unknown> | null): string {
  if (!metadata) return "-";
  const entries = Object.entries(metadata)
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  return entries.join(" • ") || "-";
}

export default function AuditLogsPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [data, setData] = useState<AuditLogListDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter State
  const [startDate, setStartDate] = useState(() => getJakartaDateOffset(6));
  const [endDate, setEndDate] = useState(() => getJakartaDateOffset(0));
  const [activePreset, setActivePreset] = useState<
    "TODAY" | "7D" | "30D" | "ALL" | "CUSTOM"
  >("7D");
  const [scope, setScope] = useState<ReportScope>("ALL_STORES");
  const [actionFilter, setActionFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Detail Modal
  const [selectedLog, setSelectedLog] = useState<AuditLogItemDTO | null>(null);
  const [exporting, setExporting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!selectedLog) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedLog(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedLog]);

  const loadLogs = useCallback(
    async (opts: {
      startDate: string;
      endDate: string;
      scope: ReportScope;
      action: string;
      entityType: string;
      search: string;
      page: number;
    }) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (opts.startDate) qs.set("startDate", opts.startDate);
        if (opts.endDate) qs.set("endDate", opts.endDate);
        qs.set("scope", opts.scope);
        if (opts.action) qs.set("action", opts.action);
        if (opts.entityType) qs.set("entityType", opts.entityType);
        if (opts.search.trim()) qs.set("search", opts.search.trim());
        qs.set("page", String(opts.page));
        qs.set("pageSize", "30");

        const res = await fetch(`/api/audit-logs?${qs.toString()}`, {
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
          if (res.status === 401) {
            router.push("/login?reason=expired");
            return;
          }
        }
        const json = await res.json();
        if (!res.ok || !json.success) {
          setError(
            json.issues?.[0]?.message ??
              json.message ??
              "Gagal memuat data Audit Log.",
          );
          return;
        }

        setData(json.data);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError("Gagal terhubung ke server.");
      } finally {
        if (abortControllerRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [router],
  );

  const bootstrapAuthAndLogs = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login?reason=expired");
        return;
      }
      if (!meRes.ok) {
        setAuthError(
          `Server sedang mengalami gangguan (HTTP ${meRes.status}). Silakan coba muat ulang.`,
        );
        setLoading(false);
        return;
      }
      const meJson = await meRes.json();
      const verifiedAuth = meJson.data as VerifiedAuthContext;
      setAuth(verifiedAuth);

      if (verifiedAuth.role !== "OWNER" && verifiedAuth.role !== "ADMIN") {
        setLoading(false);
        return;
      }

      await loadLogs({
        startDate: getJakartaDateOffset(6),
        endDate: getJakartaDateOffset(0),
        scope: "ALL_STORES",
        action: "",
        entityType: "",
        search: "",
        page: 1,
      });
    } catch {
      setAuthError(
        "Gagal terhubung ke server. Periksa koneksi internet lalu coba muat ulang.",
      );
      setLoading(false);
    }
  }, [router, loadLogs]);

  useEffect(() => {
    bootstrapAuthAndLogs();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [bootstrapAuthAndLogs]);

  function applyFilterSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPage(1);
    loadLogs({
      startDate,
      endDate,
      scope,
      action: actionFilter,
      entityType: entityFilter,
      search,
      page: 1,
    });
  }

  function applyPreset(preset: "TODAY" | "7D" | "30D" | "ALL") {
    const today = getJakartaDateOffset(0);
    let nextStart = "";
    let nextEnd = "";
    if (preset === "TODAY") {
      nextStart = today;
      nextEnd = today;
    } else if (preset === "7D") {
      nextStart = getJakartaDateOffset(6);
      nextEnd = today;
    } else if (preset === "30D") {
      nextStart = getJakartaDateOffset(29);
      nextEnd = today;
    }

    setActivePreset(preset);
    setStartDate(nextStart);
    setEndDate(nextEnd);
    setPage(1);
    loadLogs({
      startDate: nextStart,
      endDate: nextEnd,
      scope,
      action: actionFilter,
      entityType: entityFilter,
      search,
      page: 1,
    });
  }

  function goToPage(nextPage: number) {
    setPage(nextPage);
    loadLogs({
      startDate,
      endDate,
      scope,
      action: actionFilter,
      entityType: entityFilter,
      search,
      page: nextPage,
    });
  }

  async function handleExportExcel() {
    setError(null);
    setExporting(true);
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set("startDate", startDate);
      if (endDate) qs.set("endDate", endDate);
      qs.set("scope", scope);
      if (actionFilter) qs.set("action", actionFilter);
      if (entityFilter) qs.set("entityType", entityFilter);
      if (search.trim()) qs.set("search", search.trim());

      const res = await fetch(`/api/audit-logs/export?${qs.toString()}`);
      if (res.status === 401) {
        router.push("/login?reason=expired");
        return;
      }
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        setError(
          errJson?.issues?.[0]?.message ??
            errJson?.message ??
            "Gagal mengunduh file Excel Riwayat Aktivitas.",
        );
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match?.[1] ?? "Riwayat-Aktivitas.xlsx";

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Gagal terhubung ke server saat mengunduh Excel.");
    } finally {
      setExporting(false);
    }
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat jejak aktivitas audit log..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-extrabold text-slate-900">
            Gagal Memuat Audit Log
          </h1>
          <p className="mt-2 text-xs text-slate-600">
            {authError ?? "Terjadi kendala saat memuat data audit."}
          </p>
          <button
            type="button"
            onClick={bootstrapAuthAndLogs}
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900"
          >
            Coba Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  const isManager = auth.role === "OWNER" || auth.role === "ADMIN";
  if (!isManager) {
    return (
      <WorkspaceShell auth={auth}>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-2xl px-4 py-16"
        >
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
              <Lock className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold text-slate-900">
              Akses Audit Log Terbatas
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Jejak aktivitas keamanan dan operasional hanya dapat dilihat oleh{" "}
              <strong>OWNER</strong> atau <strong>ADMIN</strong>.
            </p>
            <Link
              href="/dashboard"
              className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        </main>
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-4 sm:py-6"
      >
        {/* Header Kompak */}
        <section className="ledger-divider flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              Riwayat Aktivitas
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Catatan transaksi, pembatalan, stok, staf, dan keamanan akun.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            {data && (
              <div className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-pine px-3.5 font-mono text-xs font-bold text-white shadow-xs sm:flex-none">
                <ShieldCheck
                  className="h-4 w-4 text-[#f3b699]"
                  aria-hidden="true"
                />
                <span>{data.totalCount.toLocaleString("id-ID")} catatan</span>
              </div>
            )}
            <button
              type="button"
              disabled={exporting || loading}
              onClick={handleExportExcel}
              className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-bold text-white shadow-xs transition hover:bg-copper-hover disabled:opacity-50 sm:flex-none"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>{exporting ? "Menyiapkan..." : "Unduh Excel"}</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() =>
                loadLogs({
                  startDate,
                  endDate,
                  scope,
                  action: actionFilter,
                  entityType: entityFilter,
                  search,
                  page,
                })
              }
              className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted disabled:opacity-50 sm:flex-none"
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Segarkan
            </button>
          </div>
        </section>

        {/* Filter Bar */}
        <section className="space-y-3 rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
              {(
                [
                  { id: "TODAY", label: "Hari Ini" },
                  { id: "7D", label: "7 Hari Terakhir" },
                  { id: "30D", label: "30 Hari Terakhir" },
                  { id: "ALL", label: "Semua Waktu" },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  aria-pressed={activePreset === preset.id}
                  className={`min-h-10 rounded-xl border px-3 text-xs font-bold transition ${
                    activePreset === preset.id
                      ? "border-emerald-700 bg-emerald-700 text-white shadow-2xs"
                      : "border-slate-200 bg-surface-muted text-slate-700 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-900"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="w-full sm:w-auto">
              <select
                aria-label="Cakupan cabang"
                value={scope}
                onChange={(e) => {
                  const nextScope = e.target.value as ReportScope;
                  setScope(nextScope);
                  setPage(1);
                  loadLogs({
                    startDate,
                    endDate,
                    scope: nextScope,
                    action: actionFilter,
                    entityType: entityFilter,
                    search,
                    page: 1,
                  });
                }}
                className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 sm:w-auto"
              >
                <option value="ALL_STORES">Semua Cabang</option>
                <option value="CURRENT_STORE">
                  Cabang Aktif ([{auth.store.code}])
                </option>
              </select>
            </div>
          </div>

          <form
            onSubmit={applyFilterSubmit}
            className="grid grid-cols-2 gap-2.5 lg:grid-cols-12"
          >
            <div className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/20 lg:col-span-2">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <input
                type="date"
                aria-label="Dari tanggal"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActivePreset("CUSTOM");
                }}
                className="w-full min-w-0 bg-transparent text-xs font-bold text-slate-800 outline-none"
              />
            </div>

            <div className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/20 lg:col-span-2">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <input
                type="date"
                aria-label="Sampai tanggal"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActivePreset("CUSTOM");
                }}
                className="w-full min-w-0 bg-transparent text-xs font-bold text-slate-800 outline-none"
              />
            </div>

            <select
              aria-label="Filter aksi"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 lg:col-span-2"
            >
              <option value="">Semua Aksi</option>
              {(data?.availableActions ?? []).map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter entitas"
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 lg:col-span-2"
            >
              <option value="">Semua Entitas</option>
              {(data?.availableEntityTypes ?? []).map((ent) => (
                <option key={ent} value={ent}>
                  {ent}
                </option>
              ))}
            </select>

            <div className="relative col-span-2 lg:col-span-3">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                aria-label="Cari catatan audit"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari user, struk, metadata, IP..."
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-surface-muted/60 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:bg-white focus:ring-2 focus:ring-emerald-700/20 lg:min-h-10"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="col-span-2 min-h-11 rounded-xl bg-emerald-900 px-4 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50 lg:col-span-1 lg:min-h-10"
            >
              Filter
            </button>
          </form>
        </section>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Daftar Audit Log: Kartu Responsif (HP/Tablet) & Tabel (Desktop) */}
        <section className="overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs">
          {loading && !data ? (
            <div className="py-12 text-center text-sm text-slate-600">
              Memuat catatan audit...
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <ClipboardList className="mx-auto h-9 w-9 text-slate-500" />
              <div className="mt-2 text-sm font-extrabold text-slate-800">
                Tidak Ada Catatan Audit
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Ubah rentang tanggal atau kriteria filter untuk melihat aktivitas
                lainnya.
              </p>
            </div>
          ) : (
            <>
              {/* Mode HP & Tablet (< lg): Kartu Jejak Aktivitas */}
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:hidden">
                {data.items.map((log) => (
                  <article
                    key={log.id}
                    className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5 text-xs"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 font-mono text-[10px] font-extrabold ${getActionBadgeStyle(log.action)}`}
                        >
                          {log.action}
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-slate-600">
                          {log.createdAtJakarta}
                        </span>
                      </div>

                      <div className="space-y-0.5">
                        <div className="font-bold text-slate-900">
                          {log.actorName ?? "Sistem"}{" "}
                          <span className="font-normal text-slate-600">
                            ({log.entityType})
                          </span>
                        </div>
                        {log.actorEmail && (
                          <div className="truncate text-[11px] text-slate-600">
                            {log.actorEmail}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-800">
                          {log.storeCode
                            ? `[${log.storeCode}] ${log.storeName}`
                            : "Level Tenant"}
                        </span>
                        {log.deviceCode && (
                          <span className="inline-flex items-center gap-1">
                            <MonitorSmartphone className="h-3 w-3" />
                            {log.deviceCode}
                          </span>
                        )}
                        {log.ipAddress && <span>IP: {log.ipAddress}</span>}
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] text-slate-700">
                        <div className="line-clamp-2 break-all">
                          {summarizeMetadata(log.metadata)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedLog(log)}
                      className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900"
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      Lihat Detail Metadata
                    </button>
                  </article>
                ))}
              </div>

              {/* Mode Desktop (lg+): Tabel Penuh */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-225 border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-canvas-border bg-surface-muted text-xs font-bold text-ink">
                      <th className="px-4 py-3">Waktu (WIB)</th>
                      <th className="px-4 py-3">Aksi &amp; Entitas</th>
                      <th className="px-4 py-3">Pelaku</th>
                      <th className="px-4 py-3">Cabang / Terminal</th>
                      <th className="px-4 py-3">Ringkasan Detail</th>
                      <th className="px-4 py-3 text-right">Metadata</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.items.map((log) => (
                      <tr
                        key={log.id}
                        className="transition hover:bg-slate-50/80"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-700">
                          {log.createdAtJakarta}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 font-mono text-[10px] font-extrabold ${getActionBadgeStyle(log.action)}`}
                          >
                            {log.action}
                          </span>
                          <div className="mt-1 text-[11px] font-semibold text-slate-600">
                            {log.entityType}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            {log.actorName ?? "Sistem"}
                          </div>
                          {log.actorEmail && (
                            <div className="text-[11px] text-slate-600">
                              {log.actorEmail}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {log.storeCode ? (
                            <div className="font-bold">
                              [{log.storeCode}] {log.storeName}
                            </div>
                          ) : (
                            <div className="text-slate-500">Level Tenant</div>
                          )}
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-600">
                            {log.deviceCode && (
                              <span className="inline-flex items-center gap-1">
                                <MonitorSmartphone className="h-3 w-3" />
                                {log.deviceCode}
                              </span>
                            )}
                            {log.ipAddress && <span>IP: {log.ipAddress}</span>}
                          </div>
                        </td>
                        <td className="max-w-xs px-4 py-3 text-slate-600">
                          <div className="line-clamp-2 font-mono text-[11px]">
                            {summarizeMetadata(log.metadata)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedLog(log)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900"
                          >
                            <Code2 className="h-3.5 w-3.5" />
                            Detail
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination Footer */}
          {data && data.totalCount > 0 && (
            <div className="flex flex-col gap-3 border-t border-slate-200 bg-surface-muted px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="font-semibold text-slate-700">
                Halaman <strong>{data.page}</strong> dari{" "}
                <strong>{data.totalPages}</strong> ({data.totalCount} total
                aktivitas)
              </span>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <button
                  type="button"
                  disabled={data.page <= 1 || loading}
                  onClick={() => goToPage(data.page - 1)}
                  className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 sm:min-h-9 sm:rounded-lg"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.totalPages || loading}
                  onClick={() => goToPage(data.page + 1)}
                  className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 sm:min-h-9 sm:rounded-lg"
                >
                  Berikutnya
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Modal Detail Audit Log */}
      {selectedLog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedLog(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
        >
          <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span
                  id="audit-detail-title"
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-extrabold ${getActionBadgeStyle(selectedLog.action)}`}
                >
                  {selectedLog.action}
                </span>
                <span className="text-xs font-bold text-slate-600">
                  {selectedLog.entityType}
                </span>
              </div>
              <button
                type="button"
                aria-label="Tutup detail"
                onClick={() => setSelectedLog(null)}
                className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto p-4 text-xs sm:p-5">
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-surface-muted p-3.5 sm:grid-cols-2">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-600">
                    Waktu (WIB)
                  </div>
                  <div className="mt-0.5 font-mono font-bold text-slate-900">
                    {selectedLog.createdAtJakarta}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-600">
                    Pelaku
                  </div>
                  <div className="mt-0.5 font-bold text-slate-900">
                    {selectedLog.actorName ?? "Sistem"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-600">
                    Cabang &amp; Terminal
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-800">
                    {selectedLog.storeCode
                      ? `[${selectedLog.storeCode}] ${selectedLog.storeName}`
                      : "Level Tenant"}
                    {selectedLog.deviceCode
                      ? ` • ${selectedLog.deviceCode}`
                      : ""}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-600">
                    IP Address / Entity ID
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-slate-700">
                    {selectedLog.ipAddress ?? "-"} /{" "}
                    {selectedLog.entityId ?? "-"}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-extrabold uppercase text-slate-600">
                  Payload Metadata JSON
                </div>
                <pre className="max-h-72 overflow-auto rounded-xl bg-slate-900 p-3.5 font-mono text-xs text-emerald-300 sm:p-4">
                  {JSON.stringify(selectedLog.metadata ?? {}, null, 2)}
                </pre>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 bg-surface-muted px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="min-h-11 w-full rounded-xl bg-emerald-900 px-4 text-xs font-bold text-white hover:bg-emerald-800 sm:min-h-9 sm:w-auto"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
