import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

import AnalyticsGate from "@/components/legal/AnalyticsGate";
import LegalAcceptanceDialog from "@/components/legal/LegalAcceptanceDialog";
import { DOCUMENTS } from "@/content/legal-v2";

import SessionWrapper from "@/components/SessionWrapper";
import { ToastProvider } from "@/components/ToastContext";
import { PopupProvider } from "@/components/PopupContext";
import CookieConsent from "@/components/CookieConsent";
import { getDocumentLang } from "@/lib/i18n-server";
import { htmlLang } from "@/lib/locales";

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
  publisher: "Quick Systems",
  // No canonical or og:url here: every page that does not set its own would inherit them and point search engines
  // and link previews at the homepage. The homepage, landing, docs, legal and product pages each set their own.
  openGraph: {
    type: "website",
    siteName: "quickpay",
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
  // No robots default here: pages are indexable unless they say otherwise, and an inherited "index, follow" would sit
  // next to the noindex Next.js gives a not found page.
};

export const viewport = {
  width: "device-width",
  initialScale: 1.0,
  themeColor: "#000000",
};

export default async function RootLayout({ children }) {
  const cookieVersion = DOCUMENTS.cookies.version;
  // The visitor's language, picked on the server the same way the pages pick theirs (cookie, then country, then
  // Accept-Language), so the first HTML already says which language it is in. Pages with content in another
  // language (checkout, product pages, legal documents in the other language) mark that content with its own lang.
  const lang = htmlLang(await getDocumentLang());
  return (
    <html lang={lang} className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="qs-ui antialiased bg-black text-white">
        <SessionWrapper>
          <ToastProvider>
            <PopupProvider>
              {/* First in the DOM so keyboard users reach the choice before the page; it is fixed, so nothing moves on screen. */}
              <CookieConsent version={cookieVersion} />
              {children}
              <LegalAcceptanceDialog />
            </PopupProvider>
          </ToastProvider>
        </SessionWrapper>
        <AnalyticsGate version={cookieVersion} />
      </body>
    </html>
  );
}
