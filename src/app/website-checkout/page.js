import Link from "next/link";

import WebsiteDemo from "@/components/home/WebsiteDemo";
import { FinalCta } from "@/components/home/Sections";
import { ArrowIcon } from "@/components/home/ui";
import MarketingPage from "@/components/seo/MarketingPage";
import { CheckList, CodeBlock, FaqList, FeatureGrid, LandingHero, LandingSection, MoneyFacts, RelatedLinks, StepList } from "@/components/seo/Landing";
import { intlLocale } from "@/lib/i18n";
import { getT } from "@/lib/i18n-server";
import { quickpayPlanTable } from "@/lib/plan-features";
import { planCatalog } from "@/lib/plans";
import { absoluteUrl, breadcrumbJsonLd, landingMetadata, softwareApplicationJsonLd } from "@/lib/seo";

const PATH = "/website-checkout";

// Search intent: a payment button or embedded checkout for a website the seller already has. The snippet and the
// attributes are the ones public/quickpay.v1.js reads.
export async function generateMetadata({ searchParams }) {
  const [t, query] = await Promise.all([getT(), searchParams]);
  return landingMetadata({
    path: PATH,
    lang: t.lang,
    query,
    title: t("Payment button and embedded checkout for websites"),
    description: t("Add a payment button to any website with one snippet. Buyers pay in an embedded Stripe checkout on your own account, and your server gets a signed webhook."),
  });
}

const snippet = () =>
  [
    "<quickpay-checkout-button",
    '  website-id="web_..."',
    '  checkout-button-id="btn_..."',
    "></quickpay-checkout-button>",
    `<script src="${absoluteUrl("/quickpay.v1.js")}"></script>`,
  ].join("\n");

export default async function WebsiteCheckoutPage() {
  const t = await getT();
  const crumbs = [
    { name: t("Home"), path: "/" },
    { name: t("Website checkout"), path: PATH },
  ];
  // The plans that let a website set its own name and logo on Stripe Checkout, read from plan-features.
  const identityPlans = quickpayPlanTable()
    .filter((plan) => plan.checkoutIdentity)
    .map((plan) => plan.name);
  const planList = new Intl.ListFormat(intlLocale(t.lang), { type: "conjunction" }).format(identityPlans);

  return (
    <MarketingPage jsonLd={[breadcrumbJsonLd(crumbs), softwareApplicationJsonLd()]}>
      <LandingHero
        crumbs={crumbs}
        eyebrow={t("Website checkout")}
        title={t("A payment button for any website, with Stripe checkout in a popup")}
        lead={t("Paste one snippet and buyers pay without leaving your page. The checkout runs on your own Stripe account, so you are the merchant of record and Stripe pays you out directly.")}
        secondary={{ href: "/docs#checkout-buttons", label: t("Read the checkout button guide") }}
      />

      <LandingSection id="snippet" eyebrow={t("One snippet")} title={t("Paste it where the button goes")}>
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[1.1fr_1fr]">
          <CodeBlock label={t("Your page")} language="HTML" code={snippet()} />
          <CheckList
            items={[
              t("website-id and checkout-button-id come from the dashboard: click Embed on a button, then Copy."),
              t("Add label to write your own button text, for example label=\"Get VIP\"."),
              t("Load the script once per page, after the buttons. One script serves any number of buttons."),
              t("Style the button from your stylesheet with quickpay-checkout-button::part(button). It draws in its own shadow DOM, so your CSS cannot break it."),
            ]}
          />
        </div>
      </LandingSection>

      <LandingSection id="buyers" eyebrow={t("What buyers see")} title={t("Checkout without leaving your page")}>
        <div className="grid grid-cols-1 gap-12">
          <CheckList
            className="max-w-3xl"
            items={[
              t("A click opens an embedded Stripe checkout in a popup, in the website's checkout language."),
              t("After paying, the buyer comes back to the same page, and the script tidies the address bar."),
              t("Payment methods come from your Stripe settings, filtered by the price's currency and the buyer's country."),
            ]}
          />
          <div className="relative min-w-0">
            <WebsiteDemo />
          </div>
        </div>
      </LandingSection>

      <LandingSection id="setup" eyebrow={t("Setup")} title={t("Live on your site in four steps")}>
        <StepList
          items={[
            { title: t("Add your website"), text: t("Enter the address you sell from. The guided setup has tips for WordPress, Wix, Squarespace and Webflow.") },
            { title: t("Verify the domain"), text: t("Add the DNS TXT record the dashboard shows. Buttons take payments once the domain is verified; product pages do not need it.") },
            { title: t("Create a button"), text: t("Name the item, set the price and currency, and copy the snippet.") },
            { title: t("Fulfil from your server"), text: t("Turn on the payment webhook to grant each purchase from your own backend.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="design" eyebrow={t("Your brand")} title={t("Make the popup match your site")}>
        <FeatureGrid
          columns={2}
          items={[
            { title: t("Popup design"), text: t("Presets, colors, corner radius, button shape, font, logo and shop name, with a live preview of the real checkout.") },
            {
              title: t("Checkout name and logo"),
              text: t("On {plans}, a website can show its own business name, logo and a note on Stripe Checkout.", { plans: planList }),
            },
          ]}
        />
        <Link href="/webhooks" className="lp-link mt-10 text-[15px]">
          {t("How the payment webhook works")}
          <ArrowIcon />
        </Link>
      </LandingSection>

      <LandingSection id="money" eyebrow={t("Money")} title={t("Paid into your own Stripe account")}>
        <MoneyFacts />
      </LandingSection>

      <LandingSection id="questions" eyebrow={t("Questions")} title={t("Before you paste the snippet")}>
        <FaqList
          items={[
            { q: t("Do buyers leave my website?"), a: t("No. The checkout opens in a popup on your page. Payment methods that need a bank or wallet page send the buyer back to it afterwards.") },
            { q: t("Does it work in single page apps?"), a: t("The script picks up the buttons that are on the page when it loads. Load it after inserting a button that appears later.") },
            { q: t("Who is the merchant of record?"), a: t("You are. Payments are direct charges on your own Stripe account, and refunds and disputes happen there.") },
            { q: t("Can I sell without a website?"), a: t("Yes. A product page gives any button its own link and QR code on quickpay.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="related" eyebrow={t("Keep reading")} title={t("More ways to sell")}>
        <RelatedLinks
          links={[
            { href: "/webhooks", label: t("Payment webhooks"), text: t("Deliver from your own server, verified.") },
            { href: "/sell-digital-products", label: t("Sell digital products"), text: t("A product page with a link and a QR code.") },
            { href: "/docs#add-website", label: t("Add a website"), text: t("Addresses, domain checks and settings.") },
            { href: "/docs#popup-design", label: t("Popup design"), text: t("Every option of the checkout popup.") },
          ]}
        />
      </LandingSection>

      <FinalCta feePercent={planCatalog().BASIC.feePercent} />
    </MarketingPage>
  );
}
