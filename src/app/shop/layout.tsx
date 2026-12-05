import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Direktori Toko Belanja Online | GrosirPOS",
  description:
    "Temukan toko sembako, agen, dan grosir terdekat yang menerima pesan antar atau ambil di toko langsung dari HP.",
  openGraph: {
    title: "Direktori Toko Belanja Online | GrosirPOS",
    description:
      "Temukan toko sembako, agen, dan grosir terdekat yang menerima pesan antar atau ambil di toko langsung dari HP.",
    type: "website",
    locale: "id_ID",
  },
};

export default function ShopDirectoryLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
