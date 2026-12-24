import { ImageResponse } from "next/og";

import { loadProductPage } from "@/lib/product-page-data";
import { DEFAULT_CHECKOUT_THEME, publicCheckoutTheme } from "@/lib/checkout-theme";
import { askedLocale } from "@/lib/buyer-locale";
import { htmlLang } from "@/lib/locales";

export const dynamic = "force-dynamic";

function priceText(price, currency, locale) {
  try {
    return new Intl.NumberFormat(htmlLang(locale), { style: "currency", currency }).format(price);
  } catch {
    return `${price} ${currency}`;
  }
}

// A branded preview card for product pages without their own image. No remote images are fetched.
export async function GET(request, { params }) {
  const { slug } = await params;
  const page = await loadProductPage(slug);
  if (!page) return new Response("Not found", { status: 404 });
  const locale = askedLocale(request.nextUrl.searchParams) ?? page.locale;
  const { colors } = page.theme ?? publicCheckoutTheme(DEFAULT_CHECKOUT_THEME);
  const name = page.name.length > 70 ? `${page.name.slice(0, 69)}…` : page.name;

  const image = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: colors.background,
          backgroundImage: `radial-gradient(900px 500px at 0% 0%, ${colors.accent}40, transparent), radial-gradient(800px 500px at 100% 100%, ${colors.button}55, transparent)`,
          color: colors.text,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              background: colors.surface,
              border: `2px solid ${colors.border}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 34,
              color: colors.accent,
            }}
          >
            {page.shop.slice(0, 1).toUpperCase()}
          </div>
          <div style={{ fontSize: 34, color: colors.muted }}>{page.shop.slice(0, 48)}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: name.length > 34 ? 64 : 84, lineHeight: 1.05, letterSpacing: -2, maxWidth: 1000 }}>{name}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <div
              style={{
                fontSize: 40,
                padding: "14px 32px",
                borderRadius: 999,
                background: colors.button,
                color: colors.buttonText,
              }}
            >
              {priceText(page.price, page.currency, locale)}
            </div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
  // Kept short, so an unpublished page or a closed account stops showing its card within minutes.
  image.headers.set("Cache-Control", "public, max-age=300, s-maxage=300, stale-while-revalidate=300");
  return image;
}
