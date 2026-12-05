"use client";

import {
  CheckCircle2,
  Hash,
  MonitorSmartphone,
  Pencil,
  PlusCircle,
  Power,
  Radio,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import type { SafeDeviceInfo, VerifiedAuthContext } from "@/types/auth";

function suggestNextDeviceCode(devices: SafeDeviceInfo[]): string {
  const existingCodes = new Set(
    devices.map((d) => d.deviceCode.toUpperCase().trim()),
  );
  for (let i = 1; i <= 99; i++) {
    const candidate = `KASIR-${String(i).padStart(2, "0")}`;
    if (!existingCodes.has(candidate)) {
      return candidate;
    }
  }
  return `KASIR-${devices.length + 1}`;
}

function getTodayCompactDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export default function DevicesPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [devices, setDevices] = useState<SafeDeviceInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Form pendaftaran perangkat baru
  const [deviceCode, setDeviceCode] = useState("");
  const [deviceName, setDeviceName] = useState("");

  // Modal ubah nama perangkat
  const [editingDevice, setEditingDevice] = useState<SafeDeviceInfo | null>(
    null,
  );
  const [editDeviceName, setEditDeviceName] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!editingDevice) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setEditingDevice(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingDevice]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [meRes, devRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/devices"),
      ]);

      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login?reason=expired");
        return;
      }
      if (!meRes.ok) {
        setLoadError(
          `Server sedang mengalami gangguan (HTTP ${meRes.status}). Silakan coba muat ulang.`,
        );
        return;
      }

      const meJson = await meRes.json();
      setAuth(meJson.data);

      if (devRes.ok) {
        const devJson = await devRes.json();
        setDevices(devJson.data?.devices ?? []);
      } else {
        const devErr = await devRes.json().catch(() => null);
        setMessage({
          type: "error",
          text: devErr?.message ?? "Gagal memuat daftar perangkat kasir.",
        });
      }
    } catch {
      setLoadError(
        "Gagal terhubung ke server. Periksa koneksi internet lalu coba muat ulang.",
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const suggestedCode = useMemo(
    () => suggestNextDeviceCode(devices),
    [devices],
  );

  const activeCount = useMemo(
    () => devices.filter((d) => d.isActive).length,
    [devices],
  );

  async function handleBind(deviceId: string) {
    setMessage(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/devices/bind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setMessage({
          type: "error",
          text: json.message ?? "Gagal menghubungkan perangkat.",
        });
        return;
      }

      setMessage({ type: "success", text: json.message });
      await loadData();
      router.refresh();
    } catch {
      setMessage({
        type: "error",
        text: "Tidak dapat terhubung ke server saat menghubungkan perangkat.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);

    try {
      const fingerprint =
        typeof window !== "undefined"
          ? window.navigator.userAgent.slice(0, 255)
          : undefined;

      const res = await fetch("/api/devices/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceCode,
          deviceName,
          deviceFingerprint: fingerprint,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setMessage({
          type: "error",
          text:
            json.issues?.[0]?.message ??
            json.message ??
            "Gagal mendaftarkan perangkat.",
        });
        return;
      }

      setDeviceCode("");
      setDeviceName("");
      setMessage({ type: "success", text: json.message });
      await loadData();
      router.refresh();
    } catch {
      setMessage({
        type: "error",
        text: "Tidak dapat terhubung ke server saat mendaftarkan perangkat.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(dev: SafeDeviceInfo) {
    setEditingDevice(dev);
    setEditDeviceName(dev.deviceName);
    setEditError(null);
  }

  async function handleSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingDevice) return;

    setSavingEdit(true);
    setEditError(null);
    setMessage(null);

    try {
      const res = await fetch(`/api/devices/${editingDevice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceName: editDeviceName }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setEditError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal memperbarui nama perangkat.",
        );
        return;
      }

      setEditingDevice(null);
      setMessage({ type: "success", text: json.message });
      await loadData();
      router.refresh();
    } catch {
      setEditError("Tidak dapat terhubung ke server.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleActive(dev: SafeDeviceInfo) {
    setTogglingId(dev.id);
    setMessage(null);

    try {
      const res = await fetch(`/api/devices/${dev.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !dev.isActive }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setMessage({
          type: "error",
          text: json.message ?? "Gagal mengubah status perangkat.",
        });
        return;
      }

      setMessage({ type: "success", text: json.message });
      await loadData();
      router.refresh();
    } catch {
      setMessage({
        type: "error",
        text: "Tidak dapat terhubung ke server.",
      });
    } finally {
      setTogglingId(null);
    }
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat konfigurasi perangkat kasir..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-extrabold text-slate-900">
            Gagal Memuat Perangkat Kasir
          </h1>
          <p className="mt-2 text-xs text-slate-600">
            {loadError ?? "Terjadi kendala saat memuat data perangkat."}
          </p>
          <button
            type="button"
            onClick={loadData}
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900"
          >
            Coba Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  const canManage = auth.role === "OWNER" || auth.role === "ADMIN";
  const previewCode = deviceCode.trim() || suggestedCode;
  const previewReceipt = `INV-${auth.store.code}-${getTodayCompactDate()}-${previewCode}-0001`;

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-4 sm:py-6"
      >
        {/* Header Halaman Editorial */}
        <section className="ledger-divider flex flex-col gap-3 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="font-mono text-xs font-bold text-copper-ink">
              TERMINAL KASIR · [{auth.store.code}] {auth.store.name}
            </div>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Perangkat Kasir Cabang
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
              Hubungkan browser ke terminal cabang aktif agar penomoran struk
              online &amp; offline tetap rapi. Kode seperti{" "}
              <code className="font-mono font-bold text-ink">KASIR-01</code> dan{" "}
              <code className="font-mono font-bold text-ink">KASIR-02</code>{" "}
              berlaku unik per cabang.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs font-bold">
            <span className="rounded-xl bg-pine px-3.5 py-2 font-mono text-white shadow-xs">
              {activeCount} aktif / {devices.length} terminal
            </span>
          </div>
        </section>

        {message && (
          <div
            role="status"
            className={`rounded-xl border p-3.5 text-sm font-semibold sm:p-4 ${
              message.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            {message.text}
          </div>
        )}

        {/* Daftar Perangkat di Outlet Aktif */}
        <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-6">
          <div className="flex items-center gap-2.5">
            <MonitorSmartphone className="h-5 w-5 text-emerald-700" />
            <h2 className="text-base font-extrabold text-slate-900">
              Perangkat Terdaftar pada Cabang Ini
            </h2>
          </div>

          {devices.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-surface-muted/60 px-4 py-8 text-center">
              <MonitorSmartphone className="mx-auto h-10 w-10 text-slate-500" />
              <p className="mt-2 text-sm font-bold text-slate-800">
                Belum ada perangkat kasir di cabang [{auth.store.code}]
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Gunakan formulir di bawah untuk mendaftarkan terminal pertama
                (misalnya <code className="font-mono font-bold">KASIR-01</code>
                ).
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-3.5 md:grid-cols-2">
              {devices.map((dev) => {
                const isBound = auth.device?.id === dev.id;
                const isToggling = togglingId === dev.id;
                return (
                  <article
                    key={dev.id}
                    className={`flex min-w-0 flex-col justify-between gap-4 rounded-2xl border p-4 transition sm:p-5 ${
                      isBound
                        ? "border-emerald-700 bg-emerald-50/50 shadow-2xs"
                        : dev.isActive
                          ? "border-slate-200 bg-white hover:border-slate-300"
                          : "border-slate-200 bg-surface-muted/60"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                          isBound
                            ? "bg-emerald-700 text-white"
                            : dev.isActive
                              ? "bg-slate-100 text-slate-700"
                              : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        <MonitorSmartphone className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-emerald-950 px-2 py-0.5 font-mono text-xs font-bold text-white">
                            {dev.deviceCode}
                          </span>
                          <h3 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">
                            {dev.deviceName}
                          </h3>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <Radio
                              className={`h-3.5 w-3.5 ${
                                dev.isActive
                                  ? "text-emerald-700"
                                  : "text-slate-500"
                              }`}
                            />
                            {dev.isActive ? "Terminal Aktif" : "Nonaktif"}
                          </span>
                          {isBound && (
                            <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                              Browser ini
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 border-t border-slate-200/80 pt-3 sm:flex-row sm:flex-wrap sm:items-center">
                      <button
                        type="button"
                        disabled={isBound || !dev.isActive || submitting}
                        onClick={() => handleBind(dev.id)}
                        className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition ${
                          isBound
                            ? "bg-emerald-700 text-white shadow-2xs"
                            : "border border-slate-300 bg-white text-slate-900 hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900 disabled:opacity-50"
                        }`}
                      >
                        {isBound ? (
                          <>
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Terhubung</span>
                          </>
                        ) : (
                          <span>Gunakan Terminal</span>
                        )}
                      </button>

                      {canManage && (
                        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(dev)}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Ubah Nama</span>
                          </button>
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => handleToggleActive(dev)}
                            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition disabled:opacity-50 ${
                              dev.isActive
                                ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                            }`}
                          >
                            <Power className="h-3.5 w-3.5" />
                            <span>
                              {isToggling
                                ? "..."
                                : dev.isActive
                                  ? "Nonaktifkan"
                                  : "Aktifkan"}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Form Registrasi Perangkat Baru (Khusus OWNER & ADMIN) */}
        {canManage && (
          <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <PlusCircle className="h-5 w-5 text-emerald-700" />
                <h2 className="text-base font-extrabold text-slate-900">
                  Daftarkan Perangkat Kasir Baru
                </h2>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDeviceCode(suggestedCode);
                  if (!deviceName.trim()) {
                    const numPart = suggestedCode.replace("KASIR-", "");
                    setDeviceName(`Meja Kasir ${numPart} (${auth.store.name})`);
                  }
                }}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-canvas-border bg-copper-tint px-3 text-xs font-bold text-copper-ink transition hover:bg-[#fae2d5]"
              >
                <Hash className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pakai Saran: {suggestedCode}</span>
              </button>
            </div>

            <form
              onSubmit={handleRegister}
              className="mt-4 grid gap-4 sm:grid-cols-3"
            >
              <div>
                <label
                  htmlFor="deviceCode"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                >
                  Kode Perangkat (Unik per Cabang)
                </label>
                <input
                  id="deviceCode"
                  type="text"
                  required
                  value={deviceCode}
                  onChange={(e) => setDeviceCode(e.target.value.toUpperCase())}
                  placeholder={`Contoh: ${suggestedCode}`}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-bold uppercase text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label
                  htmlFor="deviceName"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                >
                  Nama Perangkat
                </label>
                <input
                  id="deviceName"
                  type="text"
                  required
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="Contoh: Tablet Kasir Depan"
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-12 w-full rounded-xl bg-copper px-4 text-sm font-bold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Daftarkan & Hubungkan"}
                </button>
              </div>
            </form>

            {/* Preview Nomor Struk */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-surface-muted px-3.5 py-2.5 text-xs text-slate-700">
              <span className="font-bold text-slate-900">
                Pratinjau nomor struk:
              </span>{" "}
              <code className="break-all rounded bg-white px-1.5 py-0.5 font-mono font-bold text-emerald-900">
                {previewReceipt}
              </code>{" "}
              <span className="text-slate-600">
                (kode cabang{" "}
                <strong className="font-mono text-slate-800">
                  {auth.store.code}
                </strong>{" "}
                otomatis disertakan, jadi kode perangkat sama di cabang lain
                tetap aman).
              </span>
            </div>
          </section>
        )}
      </main>

      {/* Modal Ubah Nama Perangkat */}
      {editingDevice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-device-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setEditingDevice(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <h2
                  id="edit-device-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Ubah Nama Perangkat
                </h2>
                <p className="mt-0.5 font-mono text-xs font-bold text-emerald-800">
                  [{auth.store.code}] {editingDevice.deviceCode}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal ubah nama perangkat"
                onClick={() => setEditingDevice(null)}
                className="flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveEdit}
              className="space-y-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            >
              {editError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800"
                >
                  {editError}
                </div>
              )}

              <div>
                <label
                  htmlFor="editDeviceName"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                >
                  Nama Perangkat Baru *
                </label>
                <input
                  id="editDeviceName"
                  type="text"
                  required
                  minLength={3}
                  maxLength={100}
                  value={editDeviceName}
                  onChange={(e) => setEditDeviceName(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
                <p className="mt-1.5 text-[11px] text-slate-600">
                  Kode perangkat{" "}
                  <code className="font-mono font-bold">
                    {editingDevice.deviceCode}
                  </code>{" "}
                  tetap dipertahankan agar riwayat struk dan shift konsisten.
                </p>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setEditingDevice(null)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="min-h-11 rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
                >
                  {savingEdit ? "Menyimpan..." : "Simpan Nama"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
