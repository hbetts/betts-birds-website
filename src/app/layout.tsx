import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Geist_Mono } from "next/font/google";
import "./globals.css";
import { ServiceWorker } from "@/components/ServiceWorker";

// Satoshi and Cabinet Grotesk: Indian Type Foundry, free licence (fontshare.com)
const satoshi = localFont({
  src: [
    { path: "./fonts/Satoshi-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Satoshi-Italic.woff2", weight: "400", style: "italic" },
    { path: "./fonts/Satoshi-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Satoshi-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-satoshi",
  display: "swap",
});
const cabinet = localFont({
  src: [
    { path: "./fonts/CabinetGrotesk-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/CabinetGrotesk-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-cabinet",
  display: "swap",
});
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

const description = "Every bird heard in the garden, as a sticker collage.";
// The address people in Uganda can reach (see cloudflare-proxy); links and previews point here.
const site = process.env.NEXT_PUBLIC_SITE_URL || "https://bettsbirds.pages.dev";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "Betts’ Birds", template: "%s · Betts’ Birds" },
  description,
  applicationName: "Betts’ Birds",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Betts’ Birds", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png?v=2" },
  // A family site: shared by link, kept out of search results.
  robots: { index: false, follow: false },
  openGraph: { type: "website", siteName: "Betts’ Birds", locale: "en_GB", title: "Betts’ Birds", description, url: "/" },
  twitter: { card: "summary_large_image", title: "Betts’ Birds", description },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#1e1e24" },
  ],
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

// Runs before paint so a chosen theme never flashes the other one first.
const themeScript = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${satoshi.variable} ${cabinet.variable} ${mono.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
