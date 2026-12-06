"use client";

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShoppingBag,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import type { VerifiedAuthContext } from "@/types/auth";
import type {
  ChatMessageDTO,
  ChatThreadDTO,
  ChatThreadStatus,
} from "@/types/chat";

const QUICK_REPLIES = [
  "Stok tersedia, silakan pesan.",
  "Pesanan sedang kami siapkan.",
  "Kurir sedang menuju lokasi Anda.",
  "Pesanan sudah siap diambil di toko.",
] as const;

function StoreChatContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderIdParam = searchParams.get("orderId");
  const threadIdParam = searchParams.get("threadId");

  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [threads, setThreads] = useState<ChatThreadDTO[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | ChatThreadStatus>(
    "ALL",
  );
  const [search, setSearch] = useState("");
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [activeThread, setActiveThread] = useState<ChatThreadDTO | null>(null);
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const initializedOrderRef = useRef<string | null>(null);

  const fetchThreads = useCallback(async (silent = false) => {
    try {
      const res = await fetch("/api/chat/threads?status=ALL", {
        cache: "no-store",
      });
      if (res.status === 401 || res.status === 403) {
        router.push("/login");
        return;
      }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        if (!silent) {
          setLoadError(json?.message ?? "Gagal memuat daftar percakapan.");
        }
        return;
      }
      setThreads(json.data?.threads ?? []);
    } catch {
      if (!silent) {
        setLoadError("Gagal terhubung ke server.");
      }
    }
  }, [router]);

  const fetchMessages = useCallback(
    async (threadId: string, silent = false) => {
      if (!silent) setLoadingMessages(true);
      try {
        const res = await fetch(
          `/api/chat/threads/${encodeURIComponent(threadId)}/messages`,
          { cache: "no-store" },
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          if (!silent) {
            setChatError(json?.message ?? "Gagal memuat pesan.");
          }
          return;
        }
        const loadedThread = json.data.thread as ChatThreadDTO;
        setActiveThread(loadedThread);
        setMessages(json.data.messages ?? []);
        setThreads((prev) =>
          prev.map((t) => (t.id === loadedThread.id ? loadedThread : t)),
        );
      } catch {
        if (!silent) setChatError("Gagal terhubung ke server.");
      } finally {
        if (!silent) setLoadingMessages(false);
      }
    },
    [],
  );

  // Load awal auth & threads
  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setLoadError(null);
      try {
        const meRes = await fetch("/api/auth/me");
        if (meRes.status === 401 || meRes.status === 403) {
          router.push("/login");
          return;
        }
        const meJson = await meRes.json().catch(() => null);
        if (!meRes.ok || !meJson?.success) {
          if (active) setLoadError("Gagal memuat sesi pengguna.");
          return;
        }
        if (active) setAuth(meJson.data as VerifiedAuthContext);
        await fetchThreads(false);
      } catch {
        if (active) setLoadError("Gagal terhubung ke server.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [router, fetchThreads]);

  // Jika masuk lewat /chat?orderId=... otomatis buat/buka thread pesanan tersebut
  useEffect(() => {
    if (!auth || !orderIdParam || initializedOrderRef.current === orderIdParam) {
      return;
    }
    initializedOrderRef.current = orderIdParam;
    async function openOrderThread() {
      try {
        const res = await fetch(
          `/api/chat/orders/${encodeURIComponent(orderIdParam!)}`,
          { method: "POST" },
        );
        const json = await res.json().catch(() => null);
        if (res.ok && json?.success && json.data?.id) {
          const thread = json.data as ChatThreadDTO;
          setSelectedThreadId(thread.id);
          await fetchThreads(true);
          await fetchMessages(thread.id, false);
        }
      } catch {
        // Abaikan jika gagal
      }
    }
    void openOrderThread();
  }, [auth, orderIdParam, fetchThreads, fetchMessages]);

  useEffect(() => {
    if (threadIdParam && !selectedThreadId) {
      setSelectedThreadId(threadIdParam);
    }
  }, [threadIdParam, selectedThreadId]);

  // Muat pesan saat thread dipilih
  useEffect(() => {
    if (!selectedThreadId) {
      setActiveThread(null);
      setMessages([]);
      return;
    }
    setChatError(null);
    void fetchMessages(selectedThreadId, false);
  }, [selectedThreadId, fetchMessages]);

  // Auto-scroll ke pesan terbaru
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Smart polling tiap 5 detik saat tab aktif
  useEffect(() => {
    if (!auth) return;
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchThreads(true);
      if (selectedThreadId) {
        void fetchMessages(selectedThreadId, true);
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [auth, selectedThreadId, fetchThreads, fetchMessages]);

  const filteredThreads = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (!kw) return true;
      return (
        t.customerName.toLowerCase().includes(kw) ||
        t.customerPhone.toLowerCase().includes(kw) ||
        (t.orderNumber && t.orderNumber.toLowerCase().includes(kw)) ||
        (t.lastMessageText && t.lastMessageText.toLowerCase().includes(kw))
      );
    });
  }, [threads, statusFilter, search]);

  async function handleSendReply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedThreadId) return;
    const clean = replyText.trim();
    if (!clean) return;

    setSending(true);
    setChatError(null);
    try {
      const res = await fetch(
        `/api/chat/threads/${encodeURIComponent(selectedThreadId)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: clean }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setChatError(json?.message ?? "Gagal mengirim pesan.");
        return;
      }
      const nextThread = json.data.thread as ChatThreadDTO;
      const nextMsg = json.data.message as ChatMessageDTO;
      setReplyText("");
      setActiveThread(nextThread);
      setMessages((prev) => [...prev, nextMsg]);
      setThreads((prev) => {
        const rest = prev.filter((t) => t.id !== nextThread.id);
        return [nextThread, ...rest];
      });
    } catch {
      setChatError("Gagal terhubung ke server.");
    } finally {
      setSending(false);
    }
  }

  async function handleToggleStatus() {
    if (!activeThread) return;
    const nextStatus: ChatThreadStatus =
      activeThread.status === "OPEN" ? "RESOLVED" : "OPEN";
    setUpdatingStatus(true);
    setChatError(null);
    try {
      const res = await fetch(
        `/api/chat/threads/${encodeURIComponent(activeThread.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setChatError(json?.message ?? "Gagal memperbarui status chat.");
        return;
      }
      const updated = json.data as ChatThreadDTO;
      setActiveThread(updated);
      setThreads((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t)),
      );
    } catch {
      setChatError("Gagal terhubung ke server.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat inbox chat pelanggan..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-extrabold text-ink">
            Gagal Memuat Chat Pelanggan
          </h1>
          <p className="mt-2 text-xs text-ink-muted">
            {loadError ?? "Terjadi kendala saat memuat halaman."}
          </p>
          <button
            type="button"
            onClick={() => void fetchThreads(false)}
            className="mt-4 min-h-11 rounded-xl bg-pine px-5 text-xs font-bold text-white"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  const totalUnread = threads.reduce((sum, t) => sum + t.unreadByStore, 0);

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:px-4 sm:py-6"
      >
        {/* Header Ringkas */}
        <section className="ledger-divider flex flex-wrap items-center justify-between gap-3 pb-3">
          <div>
            <h1 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              Chat Pelanggan
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Balas pertanyaan etalase dan koordinasi pesanan langsung di
              aplikasi.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {totalUnread > 0 && (
              <span className="rounded-xl bg-copper px-3 py-2 font-mono text-xs font-extrabold text-white">
                {totalUnread} belum dibaca
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                void fetchThreads(false);
                if (selectedThreadId) void fetchMessages(selectedThreadId, true);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink hover:bg-surface-muted"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Segarkan</span>
            </button>
          </div>
        </section>

        {loadError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Split Inbox */}
        <section className="grid min-h-[68dvh] overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs lg:grid-cols-12">
          {/* Daftar Percakapan (Kiri) */}
          <div
            className={`flex flex-col border-canvas-border lg:col-span-4 lg:border-r ${
              selectedThreadId ? "hidden lg:flex" : "flex"
            }`}
          >
            <div className="space-y-2.5 border-b border-canvas-border p-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Cari percakapan pelanggan"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama, HP, atau nomor pesanan..."
                  className="min-h-10 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-9 text-xs font-medium text-ink focus:border-pine"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-muted p-1 text-xs font-bold">
                {(
                  [
                    { id: "ALL", label: "Semua" },
                    { id: "OPEN", label: "Aktif" },
                    { id: "RESOLVED", label: "Selesai" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`min-h-9 rounded-lg transition ${
                      statusFilter === tab.id
                        ? "bg-pine text-white"
                        : "text-slate-700 hover:bg-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
              {filteredThreads.length === 0 ? (
                <div className="px-5 py-12 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-pine-tint text-pine">
                    <MessageSquare className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="mt-3 text-xs font-extrabold text-ink">
                    Belum ada percakapan
                  </div>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Chat pelanggan dari etalase atau halaman lacak pesanan akan
                    muncul di sini.
                  </p>
                </div>
              ) : (
                filteredThreads.map((t) => {
                  const isSelected = t.id === selectedThreadId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedThreadId(t.id)}
                      className={`flex w-full items-start justify-between gap-2.5 px-3.5 py-3 text-left transition ${
                        isSelected
                          ? "bg-pine-tint/70"
                          : "hover:bg-surface-muted/70"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-extrabold text-ink">
                            {t.customerName}
                          </span>
                          {t.status === "RESOLVED" && (
                            <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-700">
                              SELESAI
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-slate-600">
                          <span className="font-mono">{t.customerPhone}</span>
                          {t.orderNumber && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-bold text-amber-900">
                              {t.orderNumber}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs text-slate-700">
                          {t.lastSenderType === "STORE" ? "Anda: " : ""}
                          {t.lastMessageText || "Belum ada pesan"}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-[10px] text-slate-500">
                          {t.lastMessageAtJakarta.slice(11, 16)}
                        </span>
                        {t.unreadByStore > 0 && (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-copper px-1.5 font-mono text-[10px] font-extrabold text-white">
                            {t.unreadByStore}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Ruang Percakapan (Kanan) */}
          <div
            className={`flex flex-col lg:col-span-8 ${
              selectedThreadId ? "flex" : "hidden lg:flex"
            }`}
          >
            {!activeThread ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-pine-tint text-pine">
                  <MessageSquare className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="mt-3 text-sm font-extrabold text-ink">
                  Pilih percakapan di sebelah kiri
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Atau klik tombol Chat pada pesanan di menu Pesanan Online.
                </p>
              </div>
            ) : (
              <>
                {/* Header Thread Aktif */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-canvas-border bg-surface-muted/60 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedThreadId(null)}
                      aria-label="Kembali ke daftar chat"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 lg:hidden"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-sm font-extrabold text-ink">
                          {activeThread.customerName}
                        </h2>
                        {activeThread.orderNumber && (
                          <Link
                            href="/orders"
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-amber-900 hover:bg-amber-200"
                          >
                            <ShoppingBag
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span>{activeThread.orderNumber}</span>
                          </Link>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-600">
                        {activeThread.customerPhone}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => void handleToggleStatus()}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition disabled:opacity-50 ${
                      activeThread.status === "OPEN"
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                        : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    {activeThread.status === "OPEN" ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tandai Selesai</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Buka Lagi</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Daftar Pesan */}
                <div className="flex-1 space-y-3 overflow-y-auto bg-canvas/50 p-4">
                  {loadingMessages ? (
                    <div className="py-10 text-center text-xs text-ink-muted">
                      Memuat pesan...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="py-10 text-center text-xs text-ink-muted">
                      Belum ada pesan. Kirim sapaan atau info pesanan di bawah.
                    </div>
                  ) : (
                    messages.map((m) => {
                      const isStore = m.senderType === "STORE";
                      return (
                        <div
                          key={m.id}
                          className={`flex ${isStore ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs ${
                              isStore
                                ? "bg-pine text-white"
                                : "border border-canvas-border bg-white text-ink"
                            }`}
                          >
                            <div
                              className={`text-[10px] font-bold ${
                                isStore ? "text-[#d8ede4]" : "text-slate-600"
                              }`}
                            >
                              {m.senderName}
                            </div>
                            <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                              {m.body}
                            </p>
                            <div
                              className={`mt-1 text-right font-mono text-[9px] ${
                                isStore ? "text-[#a9d5c4]" : "text-slate-500"
                              }`}
                            >
                              {m.createdAtJakarta}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Balasan Cepat & Form Input */}
                <div className="space-y-2 border-t border-canvas-border bg-white p-3">
                  {chatError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-800"
                    >
                      {chatError}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_REPLIES.map((qr) => (
                      <button
                        key={qr}
                        type="button"
                        onClick={() => setReplyText(qr)}
                        className="rounded-lg border border-canvas-border bg-surface-muted px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-pine"
                      >
                        {qr}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleSendReply} className="flex gap-2">
                    <input
                      type="text"
                      maxLength={1000}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Tulis balasan untuk pelanggan..."
                      className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-ink focus:border-pine"
                    />
                    <button
                      type="submit"
                      disabled={sending || !replyText.trim()}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>{sending ? "Kirim..." : "Kirim"}</span>
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        </section>
      </main>
    </WorkspaceShell>
  );
}

export default function StoreChatPage() {
  return (
    <Suspense fallback={<PageSkeleton label="Memuat inbox chat pelanggan..." />}>
      <StoreChatContent />
    </Suspense>
  );
}
