export interface ShopManifestInput {
  tenantSlug: string;
  tenantName: string;
  tagline?: string | null;
}

export interface ShopOpenGraphInput {
  tenantSlug: string;
  tenantName: string;
  tagline?: string | null;
  city?: string | null;
  activeOnlineStoreCount: number;
}

/**
 * Membangun URL publik etalase toko berdasarkan origin aktif dan slug tenant.
 */
export function buildShopPublicUrl(origin: string, tenantSlug: string): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, "");
  const cleanSlug = encodeURIComponent(tenantSlug.trim());
  return `${cleanOrigin}/shop/${cleanSlug}`;
}

/**
 * Menyusun pesan promosi WhatsApp yang faktual dan langsung memuat tautan etalase toko.
 */
export function buildWhatsappShareMessage(params: {
  tenantName: string;
  shopUrl: string;
  city?: string | null;
  tagline?: string | null;
}): string {
  const lines: string[] = [];
  const titleLine = params.city?.trim()
    ? `${params.tenantName.trim()} (${params.city.trim()})`
    : params.tenantName.trim();
  lines.push(`Pesan belanja online langsung di ${titleLine}.`);
  if (params.tagline?.trim()) {
    lines.push(params.tagline.trim());
  }
  lines.push(`Lihat katalog, harga grosir, dan kirim pesanan lewat HP di sini:`);
  lines.push(params.shopUrl);
  return lines.join("\n");
}

export function buildWhatsappShareHref(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/**
 * Menghasilkan Web App Manifest dinamis per toko agar pelanggan yang memasang
 * etalase ke layar utama HP langsung membuka /shop/<slug> (bukan /pos).
 */
export function buildShopManifestPayload(input: ShopManifestInput) {
  const cleanSlug = encodeURIComponent(input.tenantSlug.trim());
  const startUrl = `/shop/${cleanSlug}`;
  const cleanName = input.tenantName.trim() || "Etalase Toko";
  const shortName =
    cleanName.length > 16 ? `${cleanName.slice(0, 15).trim()}…` : cleanName;

  return {
    id: startUrl,
    name: `${cleanName} - Pesan Online`,
    short_name: shortName,
    description:
      input.tagline?.trim() ||
      `Katalog belanja online dan grosir resmi ${cleanName}.`,
    start_url: startUrl,
    scope: "/shop/",
    display: "standalone",
    background_color: "#faf7f2",
    theme_color: "#0b3b2e",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any maskable",
      },
    ],
  };
}

/**
 * Membangun objek metadata SEO + OpenGraph (pratinjau tautan WhatsApp/sosial)
 * dari data nyata toko tanpa klaim generik.
 */
export function buildShopOpenGraphMetadata(input: ShopOpenGraphInput) {
  const cleanName = input.tenantName.trim();
  const cityPart = input.city?.trim() ? ` - ${input.city.trim()}` : "";
  const title = `${cleanName}${cityPart} | Pesan Online`;

  const descriptionParts: string[] = [];
  if (input.tagline?.trim()) {
    descriptionParts.push(input.tagline.trim());
  }
  if (input.activeOnlineStoreCount > 0) {
    descriptionParts.push(
      `Lihat katalog harga eceran & grosir ${cleanName} (${input.activeOnlineStoreCount} cabang aktif) dan pesan antar atau ambil di toko.`,
    );
  } else {
    descriptionParts.push(
      `Katalog belanja resmi ${cleanName}. Cek stok dan harga terbaru langsung dari HP.`,
    );
  }
  const description = descriptionParts.join(" ");
  const cleanSlug = encodeURIComponent(input.tenantSlug.trim());

  return {
    title,
    description,
    manifest: `/api/public/shops/${cleanSlug}/manifest`,
    openGraph: {
      title,
      description,
      type: "website" as const,
      locale: "id_ID",
      siteName: cleanName,
    },
    twitter: {
      card: "summary" as const,
      title,
      description,
    },
  };
}
