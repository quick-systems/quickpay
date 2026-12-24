import Link from "next/link";

import { ChecklistRestore } from "@/components/dash/SetupChecklist";
import { Section } from "@/components/dash/ui";
import { buttonClass, panelClass } from "@/components/ui/styles";
import { setupHref } from "@/lib/setup-links";
import { englishT } from "@/lib/i18n";

const ICONS = {
  tips: "M10 16.5s-6-3.6-6-8.2A3.3 3.3 0 0 1 10 6.4a3.3 3.3 0 0 1 6 1.9c0 4.6-6 8.2-6 8.2Z",
  subscription: "M4 10a6 6 0 0 1 10.2-4.3M16 10a6 6 0 0 1-10.2 4.3M14 3v3h-3M6 17v-3h3",
  page: "M5 3h7l3 3v11H5V3Zm7 0v3h3M8 10h4M8 13h4",
  discount: "M4 10V4h6l6 6-6 6-6-6Zm3.5-3.5h.01",
  affiliate: "M7 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm6 2a2.5 2.5 0 1 0 0-5M2 17c0-2.8 2.2-5 5-5s5 2.2 5 5M14 12c2.2 0 4 1.8 4 4",
  embed: "M7 6 3 10l4 4M13 6l4 4-4 4",
};

function Feature({ icon, title, text, links, empty, picker }) {
  const button = `${buttonClass("secondary", "sm")} shrink-0`;
  return (
    <li className="flex min-w-0 items-center gap-3 px-4 py-3 sm:px-5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-qp-accent/15 text-qp-accent-text" aria-hidden="true">
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d={ICONS[icon]} />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-qp-text">{title}</h3>
        <p className="text-qp-hint text-qp-text-3">{links.length === 0 ? empty : text}</p>
      </div>
      {links.length === 1 ? (
        <Link href={links[0].href} aria-label={`${links[0].label}: ${title}`} className={button}>
          {links[0].label}
        </Link>
      ) : links.length > 1 ? (
        <details className="group relative shrink-0">
          <summary className={`${button} list-none [&::-webkit-details-marker]:hidden`}>
            {picker}
            <svg viewBox="0 0 16 16" className="h-3 w-3 transition-transform duration-150 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <ul className="absolute right-0 top-[calc(100%+4px)] z-20 w-60 rounded-qp-control border border-qp-line bg-qp-raised p-1 shadow-xl shadow-black/50">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="block truncate rounded-qp-small px-3 py-2.5 text-sm text-qp-text outline-none transition-colors duration-150 hover:bg-white/[0.06] focus-visible:bg-white/[0.08]">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}

// Every feature with its guided setup, one click away. Discord and discount setups need a place, so they list them.
export default function GuidedSetup({ guilds, websites, complete, t = englishT }) {
  const start = t("Set up");
  const perPlace = (items, href) => (items.length === 1 ? [{ href: href(items[0]), label: start }] : items.slice(0, 8).map((item) => ({ href: href(item), label: item.label })));

  const cards = [
    { icon: "tips", title: t("Tips and goals"), text: t("Pay what you want with a name and a message, a goal bar and stream alerts."), links: [{ href: setupHref("/dash/tips", "tips"), label: start }] },
    {
      icon: "subscription",
      title: t("Role subscriptions"),
      text: t("Members pay monthly or yearly and keep a Discord role while they do."),
      links: perPlace(guilds, (guild) => setupHref(`/dash/guilds/${guild.id}`, "subscription", { tab: "subscriptions" })),
      empty: t("Add the bot to a server first."),
    },
    { icon: "page", title: t("Product pages"), text: t("A page with its own link and QR code. Sell without a website."), links: [{ href: setupHref("/dash/websites", "page"), label: start }] },
    {
      icon: "discount",
      title: t("Discount codes"),
      text: t("Percent or fixed amount off, with optional limits and a last day."),
      links: perPlace(
        [...websites.map((website) => ({ ...website, kind: "website" })), ...guilds.map((guild) => ({ ...guild, kind: "guild" }))],
        (place) => setupHref(place.kind === "website" ? `/dash/websites/${place.id}` : `/dash/guilds/${place.id}`, "discount", { tab: "discounts" })
      ),
      empty: t("Add a website or a server first."),
    },
    { icon: "affiliate", title: t("Affiliates"), text: t("Partners get a link and a code, and you see what you owe them."), links: [{ href: setupHref("/dash/affiliates", "affiliate"), label: start }] },
    { icon: "embed", title: t("Website checkout"), text: t("A checkout button on your own site, with one snippet to paste."), links: [{ href: setupHref("/dash/websites", "embed"), label: start }] },
  ];

  return (
    <Section id="guided" title={t("Add something new")} description={t("Each one is a short guided setup with a preview.")} action={<ChecklistRestore complete={complete} />}>
      <ul className={`${panelClass} grid grid-cols-1 divide-y divide-white/[0.06] lg:grid-cols-2 lg:divide-y-0 lg:[&>li:nth-child(even)]:border-l lg:[&>li:nth-child(n+3)]:border-t lg:[&>li]:border-white/[0.06]`}>
        {cards.map((card) => (
          <Feature key={card.icon} {...card} picker={t("Choose where")} />
        ))}
      </ul>
    </Section>
  );
}
