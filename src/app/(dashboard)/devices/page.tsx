"use client";

import {
  CheckCircle2,
  MonitorSmartphone,
  PlusCircle,
  Radio,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import type { SafeDeviceInfo, VerifiedAuthContext } from "@/types/auth";

export default function DevicesPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [devices, setDevices] = useState<SafeDeviceInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [deviceCode, setDeviceCode] = useState("");
  const [deviceName, setDeviceName] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, devRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/devices"),
      ]);

      if (!meRes.ok) {
        router.push("/login");
        return;
      }

      const meJson = await meRes.json();
      const devJson = await devRes.json();

      setAuth(meJson.data);
      setDevices(devJson.data?.devices ?? []);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
          text: json.message ?? "Gagal mendaftarkan perangkat.",
        });
        return;
      }

      setDeviceCode("");
      setDeviceName("");
      setMessage({ type: "success", text: json.message });
      await loadData();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-slate-700">
        Memuat konfigurasi perangkat...
      </div>
    );
  }

  const canRegister = auth.role === "OWNER" || auth.role === "ADMIN";

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-4 sm:py-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Perangkat Kasir — [{auth.store.code}] {auth.store.name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Hubungkan browser ini ke salah satu terminal kasir agar penomoran
              struk offline tidak pernah bentrok antar-kasir.
            </p>
          </div>
        </div>

        {message && (
          <div
            className={`rounded-xl border p-4 text-sm font-semibold ${
              message.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {message.text}
          </div>
        )}

        {/* Daftar Perangkat di Outlet Aktif */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <MonitorSmartphone className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Perangkat Terdaftar pada Outlet Ini
            </h2>
          </div>

          {devices.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <MonitorSmartphone className="mx-auto h-10 w-10 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                Belum ada perangkat kasir di cabang ini
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Gunakan formulir di bawah untuk mendaftarkan terminal kasir
                pertama Anda.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {devices.map((dev) => {
                const isBound = auth.device?.id === dev.id;
                return (
                  <div
                    key={dev.id}
                    className={`flex items-center justify-between gap-4 rounded-2xl border p-5 transition ${
                      isBound
                        ? "border-emerald-400 bg-emerald-50/50 shadow-2xs"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                          isBound
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        <MonitorSmartphone className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                            {dev.deviceCode}
                          </span>
                          <span className="text-base font-bold text-slate-900">
                            {dev.deviceName}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                          <Radio
                            className={`h-3.5 w-3.5 ${
                              dev.isActive
                                ? "text-emerald-600"
                                : "text-slate-400"
                            }`}
                          />
                          <span>
                            {dev.isActive ? "Terminal Aktif" : "Nonaktif"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isBound || !dev.isActive || submitting}
                      onClick={() => handleBind(dev.id)}
                      className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition ${
                        isBound
                          ? "bg-emerald-600 text-white shadow-2xs"
                          : "border border-slate-300 bg-white text-slate-900 hover:bg-slate-100 disabled:opacity-50"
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
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Form Registrasi Perangkat Baru (Khusus OWNER & ADMIN) */}
        {canRegister && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <PlusCircle className="h-5 w-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                Daftarkan Perangkat Kasir Baru
              </h2>
            </div>

            <form
              onSubmit={handleRegister}
              className="mt-5 grid gap-4 sm:grid-cols-3"
            >
              <div>
                <label
                  htmlFor="deviceCode"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
                >
                  Kode Perangkat (Unik)
                </label>
                <input
                  id="deviceCode"
                  type="text"
                  required
                  value={deviceCode}
                  onChange={(e) => setDeviceCode(e.target.value.toUpperCase())}
                  placeholder="Contoh: KSR02"
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-bold uppercase text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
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
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Daftarkan & Hubungkan"}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </WorkspaceShell>
  );
}
