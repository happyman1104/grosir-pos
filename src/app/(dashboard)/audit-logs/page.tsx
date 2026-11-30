"use client";

import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Code2,
  Lock,
  MonitorSmartphone,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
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
      setLoading(true);
      setError(null);
      try {
        const meRes = await fetch("/api/auth/me");
        if (!meRes.ok) {
          router.push("/login");
          return;
        }
        const meJson = await meRes.json();
        const verifiedAuth = meJson.data as VerifiedAuthContext;
        setAuth(verifiedAuth);

        if (verifiedAuth.role !== "OWNER" && verifiedAuth.role !== "ADMIN") {
          return;
        }

        const qs = new URLSearchParams();
        if (opts.startDate) qs.set("startDate", opts.startDate);
        if (opts.endDate) qs.set("endDate", opts.endDate);
        qs.set("scope", opts.scope);
        if (opts.action) qs.set("action", opts.action);
        if (opts.entityType) qs.set("entityType", opts.entityType);
        if (opts.search.trim()) qs.set("search", opts.search.trim());
        qs.set("page", String(opts.page));
        qs.set("pageSize", "30");

        const res = await fetch(`/api/audit-logs?${qs.toString()}`);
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
      } catch {
        setError("Gagal terhubung ke server.");
      } finally {
        setLoading(false);
      }
    },
    [router],
  );

  useEffect(() => {
    loadLogs({
      startDate: getJakartaDateOffset(6),
      endDate: getJakartaDateOffset(0),
      scope: "ALL_STORES",
      action: "",
      entityType: "",
      search: "",
      page: 1,
    });
  }, [loadLogs]);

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

  if (loading && !auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-slate-700">
        Memuat jejak audit sistem...
      </div>
    );
  }

  if (!auth) return null;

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
        className="mx-auto max-w-7xl space-y-5 px-4 py-6"
      >
        {/* Header */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-xs">
              <ClipboardList className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                Audit Log &amp; Jejak Aktivitas
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">
                Pantau transaksi, pembatalan (void), mutasi stok, perubahan
                staf/cabang, login, dan ekspor laporan pada{" "}
                <strong>{auth.tenant.name}</strong>.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {data && (
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>{data.totalCount.toLocaleString("id-ID")} catatan</span>
              </div>
            )}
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
              className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Segarkan
            </button>
          </div>
        </section>

        {/* Filter Bar */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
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
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    activePreset === preset.id
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-2xs"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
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
                className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:border-emerald-600 focus:outline-none"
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
            className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12"
          >
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 lg:col-span-2">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="date"
                aria-label="Dari tanggal"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActivePreset("CUSTOM");
                }}
                className="w-full text-xs font-bold text-slate-800 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 lg:col-span-2">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="date"
                aria-label="Sampai tanggal"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActivePreset("CUSTOM");
                }}
                className="w-full text-xs font-bold text-slate-800 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter aksi"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:border-emerald-600 focus:outline-none lg:col-span-2"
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
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:border-emerald-600 focus:outline-none lg:col-span-2"
            >
              <option value="">Semua Entitas</option>
              {(data?.availableEntityTypes ?? []).map((ent) => (
                <option key={ent} value={ent}>
                  {ent}
                </option>
              ))}
            </select>

            <div className="relative lg:col-span-3">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari user, struk, metadata, IP..."
                className="min-h-10 w-full rounded-xl border border-slate-300 bg-slate-50 pr-3 pl-9 text-xs text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="min-h-10 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 lg:col-span-1"
            >
              Filter
            </button>
          </form>
        </section>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Tabel Audit Log */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <div className="overflow-x-auto">
            {loading && !data ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Memuat catatan audit...
              </div>
            ) : !data || data.items.length === 0 ? (
              <div className="py-14 text-center">
                <ClipboardList className="mx-auto h-9 w-9 text-slate-300" />
                <div className="mt-2 text-sm font-extrabold text-slate-700">
                  Tidak Ada Catatan Audit
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Ubah rentang tanggal atau kriteria filter untuk melihat
                  aktivitas lainnya.
                </p>
              </div>
            ) : (
              <table className="w-full min-w-225 border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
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
                        <div className="mt-1 text-[11px] font-semibold text-slate-500">
                          {log.entityType}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {log.actorName ?? "Sistem"}
                        </div>
                        {log.actorEmail && (
                          <div className="text-[11px] text-slate-500">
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
                          <div className="text-slate-400">Level Tenant</div>
                        )}
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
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
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800"
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Pagination Footer */}
          {data && data.totalCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <span className="font-semibold text-slate-600">
                Halaman <strong>{data.page}</strong> dari{" "}
                <strong>{data.totalPages}</strong> ({data.totalCount} total
                aktivitas)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={data.page <= 1 || loading}
                  onClick={() => goToPage(data.page - 1)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.totalPages || loading}
                  onClick={() => goToPage(data.page + 1)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-extrabold ${getActionBadgeStyle(selectedLog.action)}`}
                >
                  {selectedLog.action}
                </span>
                <span className="text-xs font-bold text-slate-500">
                  {selectedLog.entityType}
                </span>
              </div>
              <button
                type="button"
                aria-label="Tutup detail"
                onClick={() => setSelectedLog(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto p-5 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Waktu (WIB)
                  </div>
                  <div className="mt-0.5 font-mono font-bold text-slate-900">
                    {selectedLog.createdAtJakarta}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Pelaku
                  </div>
                  <div className="mt-0.5 font-bold text-slate-900">
                    {selectedLog.actorName ?? "Sistem"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Cabang &amp; Terminal
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-800">
                    {selectedLog.storeCode
                      ? `[${selectedLog.storeCode}] ${selectedLog.storeName}`
                      : "Level Tenant"}
                    {selectedLog.deviceCode ? ` • ${selectedLog.deviceCode}` : ""}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    IP Address / Entity ID
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-slate-700">
                    {selectedLog.ipAddress ?? "-"} / {selectedLog.entityId ?? "-"}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-extrabold uppercase text-slate-500">
                  Payload Metadata JSON
                </div>
                <pre className="max-h-72 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-emerald-300">
                  {JSON.stringify(selectedLog.metadata ?? {}, null, 2)}
                </pre>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="min-h-9 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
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
