import { FinalCta } from "@/components/home/Sections";
import MarketingPage from "@/components/seo/MarketingPage";
import { CheckList, CodeBlock, FaqList, FeatureGrid, LandingHero, LandingSection, MoneyFacts, RelatedLinks } from "@/components/seo/Landing";
import { getT } from "@/lib/i18n-server";
import { planCatalog } from "@/lib/plans";
import { absoluteUrl, breadcrumbJsonLd, landingMetadata, softwareApplicationJsonLd } from "@/lib/seo";

const PATH = "/creators";

// Search intent: streamers and creators looking for tips, donation goals and stream alerts paid to their own
// account. Memberships are mentioned and handed over to /discord-shop, which owns that intent.
export async function generateMetadata({ searchParams }) {
  const [t, query] = await Promise.all([getT(), searchParams]);
  return landingMetadata({
    path: PATH,
    lang: t.lang,
    query,
    title: t("Tips, donation goals and OBS alerts for creators"),
    description: t("Take tips with a name and a message, show alerts and a donation goal in OBS, and sell Discord memberships. Every payment goes to your own Stripe account."),
  });
}

const goalSnippet = () => `<quickpay-goal goal-id="goal_..."></quickpay-goal>\n<script src="${absoluteUrl("/quickpay.v1.js")}"></script>`;

export default async function CreatorsPage() {
  const t = await getT();
  const crumbs = [
    { name: t("Home"), path: "/" },
    { name: t("For creators"), path: PATH },
  ];

  return (
    <MarketingPage jsonLd={[breadcrumbJsonLd(crumbs), softwareApplicationJsonLd()]}>
      <LandingHero
        crumbs={crumbs}
        eyebrow={t("For streamers and creators")}
        title={t("Tips, goals and stream alerts, paid to your own Stripe account")}
        lead={t("Let supporters pick an amount and leave a message, play it live in OBS, fill a goal bar and offer paid Discord roles. Every payment lands on your own Stripe account.")}
        secondary={{ href: "/docs#tips", label: t("Read the tips guide") }}
      />

      <LandingSection id="tips" eyebrow={t("Tips")} title={t("Pay what you want, with a message")}>
        <FeatureGrid
          items={[
            { title: t("Supporters choose the amount"), text: t("Set a minimum, a maximum and up to four quick amounts. Supporters pick or type an amount and can add their name and a short message.") },
            { title: t("Where supporters tip"), text: t("On your website, in your Discord server with /buy, or on a tip page with its own link and QR code.") },
            { title: t("Moderation built in"), text: t("Links are refused and swear words are masked wherever tips are shown publicly. Hide a tip to take it off your overlay.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="obs" eyebrow={t("On stream")} title={t("Alerts and a goal bar in OBS")}>
        <FeatureGrid
          columns={2}
          items={[
            { title: t("Tip alerts"), text: t("A browser source with a transparent background that plays each new tip with its name, amount and message.") },
            { title: t("Donation goals"), text: t("A goal fills up with paid sales in its currency, until its end date if it has one. Show it in OBS or on your website.") },
            { title: t("Works where you stream"), text: t("OBS Studio, Streamlabs Desktop and any tool that takes a browser source.") },
            { title: t("Tips in Discord"), text: t("Post every paid tip to a Discord channel through a channel webhook, with the masked message.") },
          ]}
        />
        <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-[1.1fr_1fr]">
          <CodeBlock label={t("Goal bar on your website")} language="HTML" code={goalSnippet()} />
          <CheckList
            items={[
              t("Only tips paid while the overlay is open play, so reloading OBS never replays old ones."),
              t("Each overlay link contains a secret. Keep it out of screenshots, and replace the link if it leaks."),
              t("A refunded tip no longer plays or counts towards a goal."),
            ]}
          />
        </div>
      </LandingSection>

      <LandingSection id="memberships" eyebrow={t("Memberships")} title={t("Paid Discord roles for your community")}>
        <CheckList
          className="max-w-3xl"
          items={[
            t("Sell a role per month or per year. Stripe bills members on your account."),
            t("The bot adds the role when the first payment clears, keeps it while members pay and removes it when the subscription ends."),
            t("Members manage their card and cancel in your Stripe customer portal."),
          ]}
        />
      </LandingSection>

      <LandingSection id="money" eyebrow={t("Money")} title={t("Paid into your own Stripe account")}>
        <MoneyFacts />
      </LandingSection>

      <LandingSection id="questions" eyebrow={t("Questions")} title={t("Before you go live")}>
        <FaqList
          items={[
            { q: t("Do I need a website?"), a: t("No. A tip page has its own link and QR code for your stream description or your screen.") },
            { q: t("Do supporters get a receipt?"), a: t("Yes. Supporters get the same receipts and invoices as buyers, and the usual platform fee applies.") },
            { q: t("Can a goal mix currencies?"), a: t("No. Make one goal per currency if you take tips in several.") },
            { q: t("What does the overlay need?"), a: t("A browser source in your streaming software. Alerts are made for an 800 x 400 source and goal bars for 1200 x 160.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="related" eyebrow={t("Keep reading")} title={t("More for your community")}>
        <RelatedLinks
          links={[
            { href: "/discord-shop", label: t("Discord shop bot"), text: t("Roles, keys and memberships in Discord.") },
            { href: "/sell-digital-products", label: t("Sell digital products"), text: t("A product page with a link and a QR code.") },
            { href: "/docs#stream-overlays", label: t("Stream overlays (OBS)"), text: t("Set up alerts and goal bars step by step.") },
            { href: "/docs#goals", label: t("Fundraising goals"), text: t("Targets, end dates and what counts.") },
          ]}
        />
      </LandingSection>

      <FinalCta feePercent={planCatalog().BASIC.feePercent} />
    </MarketingPage>
  );
}
