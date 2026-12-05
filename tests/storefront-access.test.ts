import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import {
  buildShopManifestPayload,
  buildShopOpenGraphMetadata,
  buildShopPublicUrl,
  buildWhatsappShareHref,
  buildWhatsappShareMessage,
} from "@/features/o2o/storefront-access";

describe("Storefront Web Access: URL, WhatsApp Share, PWA Manifest & OG Metadata", () => {
  it("builds normalized public shop URL", () => {
    expect(buildShopPublicUrl("https://grosir.example.com/", "toko-berkah")).toBe(
      "https://grosir.example.com/shop/toko-berkah",
    );
  });

  it("builds factual WhatsApp share message and wa.me href", () => {
    const msg = buildWhatsappShareMessage({
      tenantName: "Toko Sembako Berkah",
      shopUrl: "https://grosir.example.com/shop/toko-berkah",
      city: "Bekasi",
      tagline: "Eceran dan grosir harga bersaing",
    });
    expect(msg).toContain("Toko Sembako Berkah (Bekasi)");
    expect(msg).toContain("Eceran dan grosir harga bersaing");
    expect(msg).toContain("https://grosir.example.com/shop/toko-berkah");

    const href = buildWhatsappShareHref(msg);
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(href.split("?text=")[1])).toBe(msg);
  });

  it("builds dynamic per-shop PWA manifest pointing to /shop/<slug> instead of /pos", () => {
    const manifest = buildShopManifestPayload({
      tenantSlug: "toko-berkah",
      tenantName: "Toko Sembako Berkah Nusantara",
      tagline: "Sembako harian dan grosir",
    });
    expect(manifest.start_url).toBe("/shop/toko-berkah");
    expect(manifest.id).toBe("/shop/toko-berkah");
    expect(manifest.scope).toBe("/shop/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.short_name.length).toBeLessThanOrEqual(16);
  });

  it("builds OpenGraph metadata and dynamic manifest link for storefront pages", () => {
    const meta = buildShopOpenGraphMetadata({
      tenantSlug: "toko-berkah",
      tenantName: "Toko Berkah",
      tagline: "Harga grosir langsung dari agen",
      city: "Bandung",
      activeOnlineStoreCount: 2,
    });
    expect(meta.title).toBe("Toko Berkah - Bandung | Pesan Online");
    expect(meta.manifest).toBe("/api/public/shops/toko-berkah/manifest");
    expect(meta.openGraph.locale).toBe("id_ID");
    expect(meta.description).toContain("2 cabang aktif");
  });

  it("generates a scannable PNG data URL QR code for shop URL", async () => {
    const dataUrl = await QRCode.toDataURL(
      "https://grosir.example.com/shop/toko-berkah",
      { width: 256, margin: 1 },
    );
    expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(dataUrl.length).toBeGreaterThan(200);
  });
});
