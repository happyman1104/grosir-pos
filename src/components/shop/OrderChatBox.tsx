"use client";

import { MessageSquare, RefreshCw, Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatMessageDTO } from "@/types/chat";

interface OrderChatBoxProps {
  orderNumber: string;
  token: string | null;
  storeName: string;
  orderStatus: string;
}

export function OrderChatBox({
  orderNumber,
  token,
  storeName,
  orderStatus,
}: OrderChatBoxProps) {
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const qs = token ? `?t=${encodeURIComponent(token)}` : "";
        const res = await fetch(
          `/api/public/orders/${encodeURIComponent(orderNumber)}/chat${qs}`,
          { cache: "no-store" },
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          if (!silent) {
            setError(json?.message ?? "Gagal memuat chat pesanan.");
          }
          return;
        }
        setMessages(json.data?.messages ?? []);
        if (!silent) setError(null);
      } catch {
        if (!silent) setError("Gagal terhubung ke server.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [orderNumber, token],
  );

  useEffect(() => {
    void loadMessages(false);
  }, [loadMessages]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadMessages(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const clean = body.trim();
    if (!clean) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/public/orders/${encodeURIComponent(orderNumber)}/chat`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(token ? { token } : {}),
            body: clean,
          }),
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

  const isClosed = orderStatus === "CANCELLED";

  return (
    <section className="overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs">
      <div className="flex items-center justify-between gap-2 border-b border-canvas-border bg-surface-muted/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-pine text-white">
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-xs font-extrabold text-ink">
              Chat dengan {storeName}
            </h2>
            <p className="text-[11px] text-ink-muted">
              Tanya ongkir, bukti bayar, atau pengiriman langsung di sini.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadMessages(false)}
          aria-label="Segarkan pesan chat"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-72 space-y-2.5 overflow-y-auto bg-canvas/50 p-4">
        {loading ? (
          <div className="py-6 text-center text-xs text-ink-muted">
            Memuat percakapan...
          </div>
        ) : messages.length === 0 ? (
          <div className="py-6 text-center text-xs text-ink-muted">
            Belum ada pesan. Kirim pesan ke admin toko di bawah.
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

        {isClosed ? (
          <div className="text-center text-xs font-semibold text-ink-muted">
            Pesanan dibatalkan. Pengiriman pesan baru ditutup.
          </div>
        ) : (
          <form onSubmit={handleSend} className="flex gap-2">
            <input
              type="text"
              maxLength={1000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Tulis pesan untuk toko..."
              className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-ink focus:border-pine"
            />
            <button
              type="submit"
              disabled={sending || !body.trim()}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{sending ? "..." : "Kirim"}</span>
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
