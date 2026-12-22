import { FinalCta } from "@/components/home/Sections";
import MarketingPage from "@/components/seo/MarketingPage";
import { CheckList, FaqList, FeatureGrid, LandingHero, LandingSection, MoneyFacts, RelatedLinks, StepList } from "@/components/seo/Landing";
import { CURRENCIES } from "@/lib/currencies";
import { getT } from "@/lib/i18n-server";
import { planCatalog } from "@/lib/plans";
import { breadcrumbJsonLd, landingMetadata, softwareApplicationJsonLd } from "@/lib/seo";

const PATH = "/sell-digital-products";

// Search intent: selling a digital product with no website of one's own, through a shareable link or QR code. The
// page is honest about delivery: product pages take the payment, and the seller's server (webhook) or the Discord
// bot hands out what was bought.
export async function generateMetadata({ searchParams }) {
  const [t, query] = await Promise.all([getT(), searchParams]);
  return landingMetadata({
    path: PATH,
    lang: t.lang,
    query,
    title: t("Sell digital products with a link and a QR code"),
    description: t("Publish a product page, share its link or QR code and take payments on your own Stripe account. No website needed. Deliver through a signed webhook or Discord."),
  });
}

export default async function SellDigitalProductsPage() {
  const t = await getT();
  const crumbs = [
    { name: t("Home"), path: "/" },
    { name: t("Sell digital products"), path: PATH },
  ];

  return (
    <MarketingPage jsonLd={[breadcrumbJsonLd(crumbs), softwareApplicationJsonLd()]}>
      <LandingHero
        crumbs={crumbs}
        eyebrow={t("Product pages")}
        title={t("Sell digital products without building a website")}
        lead={t("Publish a product page with its own link and QR code. Buyers pay in an embedded Stripe checkout on your own Stripe account, and you deliver through a signed webhook or the Discord bot.")}
        secondary={{ href: "/docs#product-pages", label: t("Read the product page guide") }}
      />

      <LandingSection id="how-it-works" eyebrow={t("How it works")} title={t("A product page in a few minutes")}>
        <StepList
          items={[
            { title: t("Create a product page"), text: t("Under Websites, Create a product page picks or creates the shop, the product and the address, shows a preview and publishes the page.") },
            { title: t("Share the link or the QR code"), text: t("Every page has its own address on quickpay. Download its QR code as a PNG for posters, stream overlays or packaging.") },
            { title: t("Buyers pay"), text: t("The page uses the same embedded Stripe checkout as website buttons, in the shop's checkout language, with discount and referral codes.") },
            { title: t("You deliver"), text: t("Your server gets a signed payment.completed webhook for every payment and grants the purchase. You also see every sale with the buyer's email under Sales.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="page" eyebrow={t("What a page includes")} title={t("Everything a buyer needs on one page")}>
        <FeatureGrid
          items={[
            { title: t("Name, description and image"), text: t("The name and price of its checkout button, with an optional description and image.") },
            { title: t("Your design"), text: t("Colors, font, corner radius, logo and shop name come from the shop's popup design.") },
            { title: t("Link previews"), text: t("Shared links show the name, the price and your image, or a card in your colors when there is no image.") },
            { title: t("QR code"), text: t("A QR code for the page's link, ready to download as a PNG.") },
            { title: t("Pay what you want"), text: t("Make a product a tip product with a minimum, a maximum and quick amounts, and let buyers choose.") },
            { title: t("Discount and referral codes"), text: t("Your website discount codes and affiliate referral links work on product pages too.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="delivery" eyebrow={t("Delivery")} title={t("How buyers get what they paid for")}>
        <CheckList
          className="max-w-3xl"
          items={[
            t("quickpay records every payment from Stripe, so closing the tab cannot lose an order."),
            t("Product pages and website buttons: your server receives a signed payment.completed webhook with the sale, the product and the buyer's email, and grants the purchase."),
            t("Discord: the bot adds the role and sends a unique code and your message by DM, with no server of your own."),
            t("Buyers get Stripe's receipt by email, and an invoice when you turn on Invoices for buyers."),
          ]}
        />
      </LandingSection>

      <LandingSection id="money" eyebrow={t("Money")} title={t("Paid into your own Stripe account")}>
        <MoneyFacts />
      </LandingSection>

      <LandingSection id="questions" eyebrow={t("Questions")} title={t("Before you publish")}>
        <FaqList
          items={[
            { q: t("Do I need a website?"), a: t("No. Pick No website yet when you add a shop, and every product sells on its own page.") },
            { q: t("Can product pages use my own domain?"), a: t("No, product pages live on quickpay. To sell on your own domain, add a checkout button to your website.") },
            { q: t("Which currencies can I sell in?"), a: t("Each product has its own currency, from the {count} quickpay supports. Totals are shown per currency and never converted.", { count: CURRENCIES.length }) },
            { q: t("What happens when I switch a page off?"), a: t("Its link shows a not found page until you switch it on again. Deleting the checkout button takes the page down.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="related" eyebrow={t("Keep reading")} title={t("More ways to sell")}>
        <RelatedLinks
          links={[
            { href: "/website-checkout", label: t("Website checkout"), text: t("A payment button for a site you already have.") },
            { href: "/webhooks", label: t("Payment webhooks"), text: t("Deliver from your own server, verified.") },
            { href: "/discord-shop", label: t("Discord shop bot"), text: t("Roles, keys and memberships in Discord.") },
            { href: "/docs#product-pages", label: t("Product pages"), text: t("Every setting, step by step.") },
          ]}
        />
      </LandingSection>

      <FinalCta feePercent={planCatalog().BASIC.feePercent} />
    </MarketingPage>
  );
}
