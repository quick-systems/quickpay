import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";

import { loadProductPage } from "@/lib/product-page-data";
import { DEFAULT_CHECKOUT_THEME, publicCheckoutTheme } from "@/lib/checkout-theme";
import { askedLocale, withLocale } from "@/lib/buyer-locale";
import { htmlLang } from "@/lib/locales";
import { payStrings, popupLabels } from "@/lib/pay-i18n";
import { chargesEnabled } from "@/lib/guilds";
import { getBaseUrl, getStripe, isStripeConfigured } from "@/lib/stripe";
import { buyerLegalLinks } from "@/lib/buyer-legal";
import { productPagePath, shortDescription } from "@/lib/product-pages";
import { absoluteUrl, productJsonLd, productPageIndexable } from "@/lib/seo";
import JsonLd from "@/components/seo/JsonLd";
import BuyerLanguage from "@/components/pay/BuyerLanguage";
import { normaliseAffiliateCode } from "@/lib/affiliates";
import { countAffiliateVisitSafely } from "@/lib/affiliate-visits";
import { clientIp, statusClientAllowed, statusSiteAllowed } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { tipPopupLabels, tipText } from "@/lib/tip-i18n";
import { availabilityText, productPopupLabels } from "@/lib/product-i18n";
import { subscriptionPopupLabels, subscriptionText } from "@/lib/subscription-i18n";
import { manageUrlFor } from "@/lib/website-subscription-portal";

export const dynamic = "force-dynamic";

const SESSION_ID = /^cs_(?:test|live)_[A-Za-z0-9]{8,200}$/;

function priceText(price, currency, locale) {
  try {
    return new Intl.NumberFormat(htmlLang(locale), { style: "currency", currency }).format(price);
  } catch {
    return `${price} ${currency}`;
  }
}

// The price as the page shows it: a range for pay what you want, "9.99 / month" for a subscription.
function pagePrice(page, locale) {
  if (page.tip) return tipText(locale, "tipAmountHint", { min: priceText(page.tip.min, page.currency, locale), max: priceText(page.tip.max, page.currency, locale) });
  const amount = priceText(page.price, page.currency, locale);
  if (!page.recurring) return amount;
  return `${amount} ${subscriptionText(locale, page.recurring.interval === "year" ? "perYear" : "perMonth")}`;
}

// Search engines may list a page only while it is switched on, its seller is active and Stripe takes payments for
// them (productPageIndexable in lib/seo). Anything else, an unknown address included, is noindex, and the page
// itself answers 404 through notFound(). Product pages live only on quickpay's own domain, at /p/<slug>.
async function sellableNow(page) {
  if (page?.availability !== "available") return false;
  return page?.owner?.stripeAccountId ? chargesEnabled(page.owner.stripeAccountId) : false;
}

const previewImage = (page, asked = null) =>
  page.imageUrl ? { url: page.imageUrl, alt: page.name } : { url: withLocale(absoluteUrl(`${productPagePath(page.slug)}/og`), asked), width: 1200, height: 630, alt: page.name };

// The page speaks the language in its address (?lang=), else the one the seller picked. Its own words are the
// seller's either way, so search engines get one address, the plain one; a link shared in one language keeps it in
// its preview.
export async function generateMetadata({ params, searchParams }) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const page = await loadProductPage(slug);
  if (!page) return { title: "Not found", robots: { index: false, follow: false } };
  const indexable = productPageIndexable(page, { sellable: await sellableNow(page) });
  const asked = askedLocale(search);
  const locale = asked ?? page.locale;
  const t = payStrings(locale);
  const price = pagePrice(page, locale);
  // The product's own words first; without a description, its price and who sells it, as the page shows them.
  const description = page.description ? shortDescription(page.description) : `${price}. ${t("pageSoldBy", { shop: page.shop })}.`;
  const title = `${page.name} - ${page.shop}`;
  const url = absoluteUrl(productPagePath(page.slug));
  const image = previewImage(page, asked);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: indexable ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: { type: "website", siteName: page.shop, url: withLocale(url, asked), title, description, images: [image] },
    twitter: { card: page.imageUrl ? "summary" : "summary_large_image", title, description, images: [image.url] },
  };
}

// Stripe sends the buyer back with the session id; only a completed checkout for this product counts. A subscription
// also gets the link where the buyer manages it.
async function paidHere(page, search) {
  if (search?.quickpay !== "paid" || typeof search.quickpay_session !== "string" || !SESSION_ID.test(search.quickpay_session)) return false;
  if (!isStripeConfigured() || !page.owner.stripeAccountId) return false;
  // The same bounds as the embed's status check: without them every page view could make a Stripe read.
  if (!(await statusClientAllowed(clientIp({ headers: await headers() }))).ok) return false;
  if (!(await statusSiteAllowed(page.websiteId)).ok) return false;
  try {
    const session = await getStripe().checkout.sessions.retrieve(search.quickpay_session, {}, { stripeAccount: page.owner.stripeAccountId, timeout: 5_000, maxNetworkRetries: 1 });
    if (session?.status !== "complete" || session.metadata?.button_id !== page.id) return false;
    if (session.mode !== "subscription") return { subscription: false };
    return { subscription: true, manageUrl: await manageUrlFor(page.owner.stripeAccountId) };
  } catch {
    return false;
  }
}

async function referralFor(page, search) {
  const code = normaliseAffiliateCode(search?.ref);
  if (!code) return null;
  const affiliate = await prisma.affiliate.findFirst({ where: { sellerId: page.owner.id, code, active: true }, select: { id: true, code: true, seller: { select: { affiliateCookieDays: true } } } });
  if (!affiliate) return null;
  const client = clientIp({ headers: await headers() });
  after(() => countAffiliateVisitSafely({ affiliateId: affiliate.id, sellerId: page.owner.id, client }));
  return { code: affiliate.code, days: affiliate.seller.affiliateCookieDays };
}

async function acceptsCodes(page) {
  const [code, affiliate] = await Promise.all([
    prisma.discountCode.findFirst({ where: { websiteId: page.websiteId, active: true }, select: { id: true } }),
    prisma.affiliate.findFirst({ where: { sellerId: page.owner.id, active: true }, select: { id: true } }),
  ]);
  return Boolean(code || affiliate);
}

const PAGE_CSS = `
.qp-product quickpay-checkout-button{display:block;width:100%}
.qp-product quickpay-checkout-button::part(wrap){display:flex;width:100%}
.qp-product quickpay-checkout-button::part(button){width:100%;min-height:52px;font-size:16px}
.qp-product .qp-buy-placeholder{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;border-radius:var(--pp-button-radius);background:var(--pp-button);color:var(--pp-button-text);font-weight:600;font-size:16px}
@keyframes qpProductRise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.qp-product .qp-rise-in{animation:qpProductRise .5s cubic-bezier(.2,.8,.2,1) both}
@media (prefers-reduced-motion:reduce){.qp-product .qp-rise-in{animation:none}}
`;

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4 shrink-0" aria-hidden="true">
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default async function ProductPage({ params, searchParams }) {
  const { slug } = await params;
  const search = (await searchParams) || {};
  const page = await loadProductPage(slug);
  if (!page) notFound();

  const asked = askedLocale(search);
  const locale = asked ?? page.locale;
  const t = payStrings(locale);
  const look = page.theme ?? publicCheckoutTheme(DEFAULT_CHECKOUT_THEME);
  const { colors, appearance, branding } = look;
  const [sellable, codes, referral, paid] = await Promise.all([
    sellableNow(page),
    acceptsCodes(page),
    referralFor(page, search),
    paidHere(page, search),
  ]);
  const legal = buyerLegalLinks(undefined, locale);
  const price = pagePrice(page, locale);
  const recurring = page.recurring;
  const radius = Math.max(0, Number(appearance.radius ?? 16));
  const buttonRadius = appearance.buttonShape === "pill" ? 999 : appearance.buttonShape === "square" ? Math.min(Number(appearance.buttonRadius ?? 4), 4) : Number(appearance.buttonRadius ?? 12);
  const preload = {
    button: {
      id: page.id,
      name: page.name,
      price: page.price,
      currency: page.currency,
      sellable: Boolean(sellable),
      availability: page.availability,
      maxQuantity: recurring ? null : page.maxQuantity,
      ...(page.tip ? { tip: page.tip } : {}),
      ...(recurring ? { interval: recurring.interval, trial_days: recurring.trialDays } : {}),
    },
    theme: look,
    labels: {
      ...(page.tip
        ? { ...popupLabels(locale), ...tipPopupLabels(locale), tipContinue: t("continueToPayment") }
        : recurring
          ? { ...popupLabels(locale), ...subscriptionPopupLabels(locale, recurring.trialDays) }
          : popupLabels(locale)),
      ...productPopupLabels(locale),
    },
    codes: page.tip || recurring ? false : codes,
    ...(referral ? { referral } : {}),
  };
  const vars = {
    "--pp-bg": colors.background,
    "--pp-surface": colors.surface,
    "--pp-text": colors.text,
    "--pp-muted": colors.muted,
    "--pp-border": colors.border,
    "--pp-accent": colors.accent,
    "--pp-success": colors.success,
    "--pp-button": colors.button,
    "--pp-button-text": colors.buttonText,
    "--pp-radius": `${radius}px`,
    "--pp-inner-radius": `${Math.max(radius - 6, 4)}px`,
    "--pp-button-radius": `${buttonRadius}px`,
    // The language picker in the header takes the seller's colors.
    "--picker-ink": colors.text,
    "--picker-panel": colors.surface,
    "--picker-accent": colors.accent,
    "--picker-line": colors.border,
    fontFamily: appearance.fontStack,
  };
  const paragraphs = (page.description ?? "").split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const base = getBaseUrl();
  // Structured data only where search engines may list the page; its offer is what the page itself shows.
  const url = absoluteUrl(productPagePath(page.slug));
  const structured = productPageIndexable(page, { sellable: Boolean(sellable) }) ? productJsonLd(page, { sellable: Boolean(sellable), url, image: previewImage(page).url }) : null;

  return (
    <main lang={htmlLang(locale)} style={vars} className="qp-product relative flex min-h-dvh flex-col bg-[var(--pp-bg)] text-[var(--pp-text)] antialiased">
      <style>{PAGE_CSS}</style>
      <JsonLd data={structured} />
      <header className="mx-auto flex w-full max-w-5xl items-center gap-3 px-4 pb-2 pt-6 sm:px-8 sm:pt-10">
        {branding.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={branding.logoUrl} alt="" referrerPolicy="no-referrer" className="h-8 max-w-[140px] object-contain" />
        ) : (
          <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-[var(--pp-inner-radius)] bg-[var(--pp-surface)] text-sm font-bold text-[var(--pp-accent)]">
            {page.shop.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold leading-tight">{page.shop}</p>
          {branding.tagline && <p className="truncate text-xs text-[var(--pp-muted)]">{branding.tagline}</p>}
        </div>
        {/* The address loses the payment's own params once it is confirmed, so they are put back for the message. */}
        <BuyerLanguage value={locale} keep={paid ? { quickpay: "paid", quickpay_session: search.quickpay_session } : null} className="ml-auto shrink-0" />
      </header>

      <div className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 items-start gap-8 px-4 pb-12 pt-4 sm:px-8 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] md:gap-12 md:pt-10">
        <div className="qp-rise-in overflow-hidden rounded-[var(--pp-radius)] border border-[var(--pp-border)] bg-[var(--pp-surface)]">
          {page.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={page.imageUrl} alt={page.name} referrerPolicy="no-referrer" fetchPriority="high" className="aspect-[4/3] w-full object-cover md:aspect-square" />
          ) : (
            <div aria-hidden="true" className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden md:aspect-square">
              <div className="absolute inset-0 opacity-60" style={{ background: `radial-gradient(120% 90% at 20% 10%, color-mix(in srgb, ${colors.accent} 35%, transparent), transparent 60%), radial-gradient(100% 80% at 90% 100%, color-mix(in srgb, ${colors.button} 40%, transparent), transparent 55%)` }} />
              <span className="relative text-7xl font-bold tracking-tight text-[var(--pp-text)] opacity-90 sm:text-8xl">{page.name.slice(0, 1).toUpperCase()}</span>
            </div>
          )}
        </div>

        <section className="qp-rise-in flex min-w-0 flex-col gap-6 md:sticky md:top-10" style={{ animationDelay: "60ms" }} aria-labelledby="product-name">
          {paid && (
            <div role="status" className="flex items-start gap-3 rounded-[var(--pp-inner-radius)] border px-4 py-3" style={{ borderColor: `color-mix(in srgb, ${colors.success} 45%, transparent)`, background: `color-mix(in srgb, ${colors.success} 12%, transparent)` }}>
              <span className="mt-0.5 text-[var(--pp-success)]">
                <CheckIcon />
              </span>
              <div className="min-w-0">
                <p className="font-semibold">{t("paidTitle")}</p>
                <p className="mt-0.5 text-sm text-[var(--pp-muted)]">{paid.subscription ? subscriptionText(locale, "subscribedText") : t("pagePaidText")}</p>
                {paid.manageUrl && (
                  <a href={paid.manageUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm font-semibold underline underline-offset-2 hover:opacity-80">
                    {subscriptionText(locale, "manage")}
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <h1 id="product-name" className="break-words text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              {page.name}
            </h1>
            <p className="text-2xl font-semibold tabular-nums">{price}</p>
            {page.availability !== "available" && (
              <p role="status" className="w-fit rounded-full border border-[var(--pp-border)] px-3 py-1 text-sm font-semibold text-[var(--pp-muted)]">
                {availabilityText(locale, page.availability)}
              </p>
            )}
            {recurring && (
              <p className="text-sm text-[var(--pp-muted)]">
                {recurring.trialDays > 0 ? subscriptionText(locale, "trialNote", { count: recurring.trialDays }) : subscriptionText(locale, "renewsNote")}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <quickpay-checkout-button
              website-id={page.websiteId}
              checkout-button-id={page.id}
              page={page.slug}
              lang={asked ?? undefined}
              label={page.tip ? tipText(locale, "tipChoose") : recurring ? subscriptionText(locale, "subscribe") : t("pageBuy")}
              data-quickpay-preload={JSON.stringify(preload)}
            >
              <span className="qp-buy-placeholder">{page.tip ? tipText(locale, "tipChoose") : recurring ? subscriptionText(locale, "subscribe") : t("pageBuy")}</span>
            </quickpay-checkout-button>
            <p className="flex items-center gap-2 text-xs text-[var(--pp-muted)]">
              <LockIcon />
              {t("pageSecure")}
            </p>
          </div>

          {paragraphs.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-[var(--pp-border)] pt-6 text-[15px] leading-relaxed opacity-90">
              {paragraphs.map((paragraph, index) => (
                <p key={index} className="whitespace-pre-line break-words">
                  {paragraph}
                </p>
              ))}
            </div>
          )}
        </section>
      </div>

      <footer className="mx-auto flex w-full max-w-5xl flex-col gap-2 border-t border-[var(--pp-border)] px-4 py-6 text-xs leading-relaxed text-[var(--pp-muted)] sm:px-8">
        {branding.footer && <p>{branding.footer}</p>}
        <p>
          {t("pageSoldBy", { shop: page.shop })}.{" "}
          {legal ? (
            <>
              {t("noticeBefore")}{" "}
              <a href={legal.terms} className="underline underline-offset-2 hover:text-[var(--pp-text)]">
                {t("noticeTerms")}
              </a>{" "}
              {t("noticeAnd")}{" "}
              <a href={legal.privacy} className="underline underline-offset-2 hover:text-[var(--pp-text)]">
                {t("noticePrivacy")}
              </a>
              .
            </>
          ) : null}
        </p>
        <a href={base} className="w-fit font-mono text-[10px] tracking-[0.3em] opacity-60 hover:opacity-100">
          POWERED BY QUICKPAY
        </a>
      </footer>
      <script src="/quickpay.v1.js" defer />
    </main>
  );
}
