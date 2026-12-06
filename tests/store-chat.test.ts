import { describe, expect, it } from "vitest";
import {
  buildChatPreviewText,
  sendChatMessageSchema,
  sendGuestOrderChatSchema,
  startConsumerChatSchema,
  updateChatThreadStatusSchema,
} from "@/features/chat/schemas";
import { config as middlewareConfig } from "@/middleware";
import { PROTECTED_DASHBOARD_PREFIXES } from "@/server/auth/csrf";
import { isOrderPublicTokenValid } from "@/server/repositories/chat.repository";

describe("Internal Store Chat: Schemas, Token Security & Middleware", () => {
  it("validates chat message length and trims whitespace", () => {
    expect(sendChatMessageSchema.safeParse({ body: "   " }).success).toBe(
      false,
    );
    expect(
      sendChatMessageSchema.safeParse({ body: "a".repeat(1001) }).success,
    ).toBe(false);

    const ok = sendChatMessageSchema.safeParse({
      body: "  Apakah beras 5kg ready?  ",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.body).toBe("Apakah beras 5kg ready?");
    }
  });

  it("validates startConsumerChatSchema, guest order chat, and thread status", () => {
    expect(
      startConsumerChatSchema.safeParse({
        storeId: "11111111-1111-4111-8111-111111111111",
        body: "Halo min",
      }).success,
    ).toBe(true);
    expect(
      startConsumerChatSchema.safeParse({ storeId: "not-a-uuid" }).success,
    ).toBe(false);

    expect(
      sendGuestOrderChatSchema.safeParse({
        token: "abc123token",
        body: "Kurir sudah jalan?",
      }).success,
    ).toBe(true);

    expect(
      updateChatThreadStatusSchema.safeParse({ status: "RESOLVED" }).success,
    ).toBe(true);
    expect(
      updateChatThreadStatusSchema.safeParse({ status: "ARCHIVED" }).success,
    ).toBe(false);
  });

  it("truncates long preview text cleanly", () => {
    const longBody = `Halo   ${"panjang ".repeat(60)}`;
    const preview = buildChatPreviewText(longBody);
    expect(preview.length).toBeLessThanOrEqual(280);
    expect(preview.endsWith("...")).toBe(true);
    expect(preview).not.toContain("   ");
  });

  it("verifies guest order publicToken using constant-time comparison", () => {
    expect(isOrderPublicTokenValid("tok-secret-999", "tok-secret-999")).toBe(
      true,
    );
    expect(isOrderPublicTokenValid("tok-secret-999", "tok-secret-998")).toBe(
      false,
    );
    expect(isOrderPublicTokenValid("tok-secret-999", "short")).toBe(false);
    expect(isOrderPublicTokenValid("tok-secret-999", null)).toBe(false);
  });

  it("protects /chat route in middleware", () => {
    expect(PROTECTED_DASHBOARD_PREFIXES).toContain("/chat");
    expect(middlewareConfig.matcher).toContain("/chat/:path*");
  });
});
