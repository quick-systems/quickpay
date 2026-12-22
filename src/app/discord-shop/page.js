import DiscordDemo from "@/components/home/DiscordDemo";
import { FinalCta } from "@/components/home/Sections";
import MarketingPage from "@/components/seo/MarketingPage";
import { CheckList, FaqList, FeatureGrid, LandingHero, LandingSection, MoneyFacts, RelatedLinks, StepList } from "@/components/seo/Landing";
import { getT } from "@/lib/i18n-server";
import { planCatalog } from "@/lib/plans";
import { breadcrumbJsonLd, landingMetadata, softwareApplicationJsonLd } from "@/lib/seo";

const PATH = "/discord-shop";

// Search intent: a bot that sells Discord roles and memberships and hands them out by itself. Every claim below is
// what the bot and the dashboard do today (see the "Discord bot" part of the docs).
export async function generateMetadata({ searchParams }) {
  const [t, query] = await Promise.all([getT(), searchParams]);
  return landingMetadata({
    path: PATH,
    lang: t.lang,
    query,
    title: t("Discord shop bot for selling roles and memberships"),
    description: t("Sell Discord roles, memberships and license keys with the quickpay bot. Members buy with /buy, pay on your own Stripe account and get the role automatically."),
  });
}

export default async function DiscordShopPage() {
  const t = await getT();
  const crumbs = [
    { name: t("Home"), path: "/" },
    { name: t("Discord shop bot"), path: PATH },
  ];

  return (
    <MarketingPage jsonLd={[breadcrumbJsonLd(crumbs), softwareApplicationJsonLd()]}>
      <LandingHero
        crumbs={crumbs}
        eyebrow={t("Discord shop bot")}
        title={t("A Discord shop bot that hands out roles by itself")}
        lead={t("Add the quickpay bot, create products and let members buy with /buy. Each payment is created on your own Stripe account, and the bot delivers the role, the code or your message once it clears.")}
        secondary={{ href: "/docs#add-bot", label: t("Read the bot setup guide") }}
      />

      <LandingSection id="how-it-works" eyebrow={t("How it works")} title={t("From /buy to the role in five steps")}>
        <StepList
          items={[
            { title: t("Connect Stripe"), text: t("Create or connect your Stripe account on the Payouts page. Payments are created on that account, so the money never passes through quickpay.") },
            { title: t("Add the bot"), text: t("Invite the bot to your server. It asks for one permission, Manage Roles, which is all it needs to hand out a purchased role.") },
            { title: t("Create products"), text: t("Give each product a name, a price, a currency and what the buyer gets: a role, a message, a unique code, or a mix of them.") },
            { title: t("Members run /buy"), text: t("/buy opens a private shop panel. Picking a product returns a Pay now link to Stripe Checkout in your server's language.") },
            { title: t("The bot delivers"), text: t("Payments are recorded from Stripe, never from the buyer's browser. Within about 15 seconds the bot adds the role and sends the message and the code by DM.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="what-you-can-sell" eyebrow={t("What you can sell")} title={t("Roles, memberships, keys and access")}>
        <FeatureGrid
          items={[
            { title: t("Roles"), text: t("Sell ranks, perks or access as a Discord role. The bot checks the role on Discord again right before every grant and refuses roles with staff permissions.") },
            { title: t("Time limited roles"), text: t("Sell a role for a number of days. The bot removes it when the time runs out, and buying again adds the days to the current end date.") },
            { id: "subscriptions", title: t("Role subscriptions"), text: t("Monthly or yearly memberships that Stripe bills on your account. The role stays while members pay and goes when the subscription ends.") },
            { title: t("Unique codes"), text: t("License keys, gift cards or one time codes. Each buyer gets one code from the product's pool, reserved during checkout so two buyers never get the same one.") },
            { title: t("Messages and downloads"), text: t("A DM after payment with links, instructions or access details, written in Discord markdown.") },
            { title: t("Discount codes and limits"), text: t("Discount codes members enter in /buy, and a limit per buyer for products that should sell once.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="members" eyebrow={t("What members see")} title={t("A shop inside your server")}>
        <div className="grid grid-cols-1 gap-12">
          <CheckList
            className="max-w-3xl"
            items={[
              t("/buy lists the products on sale with their price, description, stock and access length."),
              t("/purchases shows a member's latest purchases, role end dates and codes."),
              t("/subscriptions opens your Stripe customer portal, where members change their card or cancel."),
              t("Closed DMs do not block delivery: everything stays available in /purchases."),
            ]}
          />
          <div className="relative min-w-0">
            <DiscordDemo />
          </div>
        </div>
      </LandingSection>

      <LandingSection id="refunds" eyebrow={t("Refunds and disputes")} title={t("Access follows the money")}>
        <CheckList
          className="max-w-3xl"
          items={[
            t("A full refund, or a dispute the buyer wins, removes the role and tells the buyer by DM."),
            t("A role the buyer had before buying, or that another purchase still covers, is never taken away."),
            t("Anything not yet delivered is held while a dispute is open. Respond to disputes in your Stripe Dashboard."),
          ]}
        />
      </LandingSection>

      <LandingSection id="money" eyebrow={t("Money")} title={t("Paid into your own Stripe account")}>
        <MoneyFacts />
      </LandingSection>

      <LandingSection id="questions" eyebrow={t("Questions")} title={t("Before you add the bot")}>
        <FaqList
          items={[
            { q: t("Does the money go through quickpay?"), a: t("No. Every payment is created on your own Stripe account and Stripe pays out to your bank on its normal schedule. quickpay never holds a balance.") },
            { q: t("Which permissions does the bot need?"), a: t("Only Manage Roles. It answers with private replies and DMs, never reads messages and never pings anyone.") },
            { q: t("Which payment methods can members use?"), a: t("The ones turned on in your Stripe account and activated by Stripe for it. Each buyer sees the ones that fit the price's currency and their country.") },
            { q: t("What if a role sits above the bot?"), a: t("Discord does not let a bot hand out a role at or above its own highest role. Drag the quickpay role above the roles you sell. Failed deliveries are retried, and you can retry them from the dashboard.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="related" eyebrow={t("Keep reading")} title={t("More ways to sell")}>
        <RelatedLinks
          links={[
            { href: "/creators", label: t("For creators"), text: t("Tips, goals and OBS alerts for streams.") },
            { href: "/sell-digital-products", label: t("Sell digital products"), text: t("A product page with a link and a QR code.") },
            { href: "/docs#roles", label: t("Selling roles"), text: t("Which roles the bot can hand out, and why.") },
            { href: "/docs#role-subscriptions", label: t("Role subscriptions"), text: t("Prices, grace periods and what members can do.") },
            { href: "/docs#bot-commands", label: t("Bot commands"), text: t("Everything members can run.") },
          ]}
        />
      </LandingSection>

      <FinalCta feePercent={planCatalog().BASIC.feePercent} />
    </MarketingPage>
  );
}
