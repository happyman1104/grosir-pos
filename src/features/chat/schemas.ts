import { z } from "zod";

export const CHAT_THREAD_STATUSES = ["OPEN", "RESOLVED"] as const;

export const sendChatMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Pesan tidak boleh kosong.")
    .max(1000, "Pesan maksimal 1.000 karakter."),
});

export const startConsumerChatSchema = z.object({
  storeId: z.string().uuid("ID cabang toko tidak valid."),
  body: z
    .string()
    .trim()
    .min(1, "Pesan tidak boleh kosong.")
    .max(1000, "Pesan maksimal 1.000 karakter.")
    .optional(),
});

export const sendGuestOrderChatSchema = z.object({
  token: z.string().trim().max(128).optional(),
  body: z
    .string()
    .trim()
    .min(1, "Pesan tidak boleh kosong.")
    .max(1000, "Pesan maksimal 1.000 karakter."),
});

export const updateChatThreadStatusSchema = z.object({
  status: z.enum(CHAT_THREAD_STATUSES),
});

export function buildChatPreviewText(body: string): string {
  const normalized = body.replace(/\s+/g, " ").trim();
  if (normalized.length <= 280) return normalized;
  return `${normalized.slice(0, 277)}...`;
}
