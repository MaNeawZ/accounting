import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "บัญชี | Accounting Workspace",
    short_name: "บัญชี",
    description: "บันทึกรายรับรายจ่ายและวางแผนการเงินไปด้วยกัน",
    lang: "th",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#102d23",
    theme_color: "#163f31",
    icons: [
      { src: "/icons/wallet-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/wallet-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/wallet-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
