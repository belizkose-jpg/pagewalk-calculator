import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PageWalk Calculator",
  description: "Basit ve bilimsel hesap makinesi. Çevrimdışı çalışır.",
  applicationName: "PageWalk Calculator",
  appleWebApp: { capable: true, title: "Calculator", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  icons: { icon: [{ url: "/icon-192.png", sizes: "192x192" }, { url: "/icon-512.png", sizes: "512x512" }], apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#4F46E5",
};

// Tema ilk boyamadan önce uygulanır (yanıp sönme olmasın): kayıtlı tema, yoksa sistem açık/koyu.
const themeScript = `try{var t=localStorage.getItem("calc_theme");if(t!=="light"&&t!=="dark"&&t!=="green")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
