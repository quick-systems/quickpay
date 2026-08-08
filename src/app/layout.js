import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

import { Analytics } from "@vercel/analytics/next";

import SessionWrapper from "@/components/SessionWrapper";
import { ToastProvider } from "@/components/ToastContext";
import { PopupProvider } from "@/components/PopupContext";
import CookieConsent from "@/components/CookieConsent";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_URL = (process.env.NEXTAUTH_URL || "https://quickpay.kotelek.dev").replace(/\/$/, "");

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "quickpay - payments for Discord servers and websites",
    // Sub-pages set their own title; this frames it, e.g. "Payouts - quickpay".
    template: "%s - quickpay",
  },
  description:
    "quickpay is the payment layer for Discord servers and websites. Sellers connect their own Stripe account, take payments through website checkout buttons or the Discord bot, and get paid out automatically. Free to start, a small fee per sale.",
  keywords: [
    "quickpay",
    "Discord server payments",
    "sell Discord roles",
    "Discord bot payments",
    "Stripe Connect",
    "website checkout button",
    "webshop payments",
    "digital goods payments",
  ],
  applicationName: "quickpay",
  authors: [{ name: "xKotelek", url: "https://kotelek.dev" }],
  creator: "xKotelek",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "quickpay",
    url: SITE_URL,
    title: "quickpay - payments for Discord servers and websites",
    description:
      "Take payments on your Discord server or website. Sellers keep their own Stripe account and get paid out automatically. Free to start.",
    images: [{ url: "/logo.webp", width: 512, height: 512, alt: "quickpay" }],
  },
  twitter: {
    card: "summary",
    title: "quickpay - payments for Discord servers and websites",
    description:
      "Take payments on your Discord server or website, paid straight to your own Stripe account. Free to start.",
    images: ["/logo.webp"],
  },
  icons: { icon: "/logo.webp", apple: "/logo.webp" },
  robots: { index: true, follow: true },
};

export const viewport = {
  width: "device-width",
  initialScale: 1.0,
  themeColor: "#090013",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="antialiased bg-[#090013] text-white">
        <SessionWrapper>
          <ToastProvider>
            <PopupProvider>
              {children}
              <CookieConsent />
            </PopupProvider>
          </ToastProvider>
        </SessionWrapper>
        {/* Page views only, and cookieless - it sets no identifier, so it sits
            outside the consent banner rather than behind it. */}
        <Analytics />
      </body>
    </html>
  );
}
