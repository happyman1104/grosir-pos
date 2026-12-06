"use client";

import { MessageSquare, Send, User, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatMessageDTO, ChatThreadDTO } from "@/types/chat";
import type { VerifiedConsumerContext } from "@/types/consumer";

interface StoreChatDrawerProps {
  storeId: string;
  tenantName: string;
  storeName: string;
  consumer: VerifiedConsumerContext | null;
  loginRedirectUrl: string;
  whatsappHref?: string | null;
  onClose: () => void;
}

export function StoreChatDrawer({
  storeId,
  tenantName,
  storeName,
  consumer,
  loginRedirectUrl,
  whatsappHref,
  onClose,
}: StoreChatDrawerProps) {
  const [thread, setThread] = useState<ChatThreadDTO | null>(null);
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [loading, setLoading] = useState(Boolean(consumer));
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadThread = useCallback(
    async (silent = false) => {
      if (!consumer) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/consumer/chat/threads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storeId }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          if (!silent) {
            setError(json?.message ?? "Gagal membuka chat toko.");
          }
          return;
        }
        setThread(json.data.thread as ChatThreadDTO);
        setMessages(json.data.messages ?? []);
        if (!silent) setError(null);
      } catch {
        if (!silent) setError("Gagal terhubung ke server.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [consumer, storeId],
  );

  useEffect(() => {
    void loadThread(false);
  }, [loadThread]);

  useEffect(() => {
    if (!consumer || !thread) return;
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetch(
        `/api/consumer/chat/threads/${encodeURIComponent(thread.id)}/messages`,
        { cache: "no-store" },
      )
        .then((r) => r.json())
        .then((json) => {
          if (json?.success) {
            setMessages(json.data.messages ?? []);
          }
        })
        .catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, [consumer, thread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!consumer || !thread) return;
    const clean = body.trim();
    if (!clean) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/consumer/chat/threads/${encodeURIComponent(thread.id)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: clean }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(json?.message ?? "Gagal mengirim pesan.");
        return;
      }
      setBody("");
      const sentMsg = json.data.message as ChatMessageDTO;
      setMessages((prev) => [...prev, sentMsg]);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-chat-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-canvas-border bg-white text-ink shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-canvas-border bg-pine px-4 py-3.5 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-copper text-white">
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="store-chat-title"
                className="truncate text-sm font-extrabold text-white"
              >
                Chat {tenantName}
              </h2>
              <p className="truncate text-[11px] text-[#d8ede4]">
                Cabang {storeName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup chat toko"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white hover:bg-white/15"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        {!consumer ? (
          <div className="space-y-4 p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pine-tint text-pine">
              <User className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-ink">
                Masuk untuk Chat Langsung
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Masuk akun pembeli agar riwayat chat tersimpan, atau kirim pesan
                lewat halaman lacak setelah checkout.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Link
                href={`/shop/login?redirect=${encodeURIComponent(loginRedirectUrl)}`}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-copper px-5 text-xs font-extrabold text-white hover:bg-copper-hover"
              >
                Masuk Akun Pembeli
              </Link>
              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-ink hover:bg-surface-muted"
                >
                  Chat via WhatsApp
                </a>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="min-h-64 flex-1 space-y-2.5 overflow-y-auto bg-canvas/50 p-4">
              {loading ? (
                <div className="py-10 text-center text-xs text-ink-muted">
                  Memuat percakapan...
                </div>
              ) : messages.length === 0 ? (
                <div className="py-10 text-center text-xs text-ink-muted">
                  Tanyakan ketersediaan stok, harga grosir, atau jadwal antar di
                  sini.
                </div>
              ) : (
                messages.map((m) => {
                  const isCustomer = m.senderType === "CUSTOMER";
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isCustomer ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs shadow-2xs ${
                          isCustomer
                            ? "bg-pine text-white"
                            : "border border-canvas-border bg-white text-ink"
                        }`}
                      >
                        <div
                          className={`text-[10px] font-bold ${
                            isCustomer ? "text-[#d8ede4]" : "text-copper-ink"
                          }`}
                        >
                          {isCustomer ? "Anda" : `${m.senderName} (Toko)`}
                        </div>
                        <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                          {m.body}
                        </p>
                        <div
                          className={`mt-1 text-right font-mono text-[9px] ${
                            isCustomer ? "text-[#a9d5c4]" : "text-slate-500"
                          }`}
                        >
                          {m.createdAtJakarta}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            <div className="border-t border-canvas-border bg-white p-3">
              {error && (
                <div
                  role="alert"
                  className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-800"
                >
                  {error}
                </div>
              )}
              <form onSubmit={handleSend} className="flex gap-2">
                <input
                  type="text"
                  maxLength={1000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Tulis pertanyaan ke toko..."
                  className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-ink focus:border-pine"
                />
                <button
                  type="submit"
                  disabled={sending || !body.trim() || !thread}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>{sending ? "..." : "Kirim"}</span>
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
