import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import { SectionHeading } from "@/components/home/Sections";
import { ArrowIcon, CheckIcon } from "@/components/home/ui";
import { getT } from "@/lib/i18n-server";
import { planCatalog } from "@/lib/plans";

// The building blocks of the landing pages, all server components in the homepage's lp- vocabulary. Every text is
// passed in already translated, so each page keeps its copy (and its t() keys) in one place. Nothing here hides
// content until JavaScript runs: Motion only animates blocks that are still below the screen.

const shell = "mx-auto w-full max-w-6xl px-5 sm:px-6";

/** The page's one h1, with the breadcrumb trail above it and the sign up call to action below. */
export async function LandingHero({ crumbs, eyebrow, title, lead, secondary, children }) {
  const t = await getT();
  return (
    <section className="relative overflow-hidden pb-14 pt-24 sm:pt-28 lg:pb-20">
      <div className="lp-aurora" aria-hidden="true">
        <span className="left-[12%] top-[-14%] h-[26rem] w-[36rem] bg-[#8b3dff]/40" />
        <span className="right-[4%] top-[24%] h-[20rem] w-[22rem] bg-[#6d6cff]/20" />
      </div>
      <div className="lp-grid" aria-hidden="true" />
      <div className={`relative ${shell}`}>
        <nav aria-label={t("Breadcrumb")} className="lp-fade-up" style={{ "--i": 0 }}>
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-white/45">
            {crumbs.map((crumb, index) => (
              <li key={crumb.path} className="flex items-center gap-2">
                {index > 0 && <span aria-hidden="true">/</span>}
                {index < crumbs.length - 1 ? (
                  <Link href={crumb.path} className="rounded outline-none transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
                    {crumb.name}
                  </Link>
                ) : (
                  <span aria-current="page" className="text-white/70">
                    {crumb.name}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <div className="mt-8 max-w-4xl">
          {eyebrow && (
            <p className="lp-eyebrow lp-fade-up" style={{ "--i": 1 }}>
              {eyebrow}
            </p>
          )}
          <h1 className="lp-h1 lp-ink lp-fade-up mt-5 break-words !text-[clamp(2.15rem,5.4vw,4.6rem)] !leading-[1]" style={{ "--i": 2 }}>
            {title}
          </h1>
          <p className="lp-lead lp-fade-up mt-6 max-w-2xl" style={{ "--i": 3 }}>
            {lead}
          </p>
          <div className="lp-fade-up mt-9 flex flex-col gap-3 sm:flex-row sm:items-center" style={{ "--i": 4 }}>
            <GetStartedButton className="w-full sm:w-auto" />
            {secondary && (
              <Link href={secondary.href} className="lp-btn lp-btn-ghost lp-btn-lg w-full whitespace-normal text-center sm:w-auto">
                {secondary.label}
              </Link>
            )}
          </div>
        </div>
        {children && <div className="relative mt-14 min-w-0 sm:mt-16">{children}</div>}
      </div>
    </section>
  );
}

/** A section with its h2 (and optional eyebrow and lead) from the homepage's SectionHeading. */
export function LandingSection({ id, eyebrow, title, lead, align = "left", children, className = "" }) {
  return (
    <section id={id} data-band className={`lp-section scroll-mt-24 ${className}`}>
      <div className={shell}>
        <SectionHeading eyebrow={eyebrow} title={title} lead={lead} align={align} />
        {children && <div className="mt-12 min-w-0 sm:mt-14">{children}</div>}
      </div>
    </section>
  );
}

/** Cards with an h3 each. */
export function FeatureGrid({ items, columns = 3 }) {
  const cols = columns === 2 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <ul data-reveal-stagger="up" className={`grid grid-cols-1 gap-4 ${cols}`}>
      {items.map((item) => (
        <li key={item.title} id={item.id} className="lp-panel min-w-0 scroll-mt-24 p-6 sm:p-7">
          <h3 className="break-words text-lg font-semibold tracking-[-0.02em] text-white">{item.title}</h3>
          <p className="mt-3 text-[15px] leading-relaxed text-white/60">{item.text}</p>
          {item.code && <code className="mt-4 block break-words font-mono text-[13px] text-[#d9c2ff]">{item.code}</code>}
        </li>
      ))}
    </ul>
  );
}

/** Numbered steps, each with a short title (h3) and a sentence. */
export function StepList({ items }) {
  return (
    <ol data-reveal-stagger="up" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {items.map((item, index) => (
        <li key={item.title} className="lp-panel flex min-w-0 gap-4 p-6">
          <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#b66dff]/40 bg-[#b66dff]/10 font-mono text-[13px] font-bold text-[#d9c2ff]">
            {index + 1}
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-semibold tracking-[-0.015em] text-white">{item.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-white/60">{item.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A plain list with check marks, for facts that need no heading of their own. */
export function CheckList({ items, className = "" }) {
  return (
    <ul data-reveal-stagger="up" className={`flex flex-col gap-3 ${className}`}>
      {items.map((item) => (
        <li key={item} className="flex min-w-0 items-start gap-3 text-[15px] leading-relaxed text-white/70">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#b66dff]/15 text-[#d9c2ff]">
            <CheckIcon className="h-3 w-3" />
          </span>
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Code as text, scrolling inside its own box so a long line never widens the page. */
export function CodeBlock({ code, label, language }) {
  return (
    <figure data-reveal="up" className="lp-frame min-w-0 overflow-hidden">
      {label && (
        <figcaption className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-2.5 font-mono text-[12px] text-white/50">
          <span>{label}</span>
          {language && <span className="text-white/30">{language}</span>}
        </figcaption>
      )}
      <pre tabIndex={0} className="max-w-full overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-white/80 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b66dff]/60 sm:p-5">
        <code>{code}</code>
      </pre>
    </figure>
  );
}

/** Questions as h3 with their answers. */
export function FaqList({ items }) {
  return (
    <div data-reveal-stagger="up" className="grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-2">
      {items.map((item) => (
        <div key={item.q} className="min-w-0 border-t border-white/[0.08] pt-6">
          <h3 className="text-base font-semibold tracking-[-0.015em] text-white">{item.q}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-white/60">{item.a}</p>
        </div>
      ))}
    </div>
  );
}

/** Links to the pages that continue the reader's question: other landing pages and the docs. */
export function RelatedLinks({ links }) {
  return (
    <ul data-reveal-stagger="up" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {links.map((link) => (
        <li key={link.href} className="min-w-0">
          <Link href={link.href} className="lp-panel lp-lift group flex h-full flex-col gap-2 p-5 outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
            <span className="flex items-center justify-between gap-3 text-[15px] font-semibold text-white">
              {link.label}
              <ArrowIcon />
            </span>
            {link.text && <span className="text-sm leading-relaxed text-white/55">{link.text}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * How the money moves, the same four facts on every page: direct charges on the seller's own Stripe account, no
 * balance held by quickpay, the seller as merchant of record, Stripe's payout schedule. The fee is lib/plans' own.
 */
export async function MoneyFacts() {
  const t = await getT();
  const plans = planCatalog();
  const facts = [
    t("Every payment is a direct charge on your own Stripe account."),
    t("quickpay never holds your money, so there are no payout requests and no waiting on us."),
    t("You are the merchant of record, and Stripe pays out to your bank on its own schedule."),
    t("Free to start: no monthly fee and {percent} per sale on the Free plan. Stripe charges its own processing fee on your account.", { percent: t.percent(plans.BASIC.feePercent) }),
  ];
  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1.4fr_1fr]">
      <CheckList items={facts} />
      <div data-reveal="up" className="lp-panel p-6">
        <p className="text-[15px] leading-relaxed text-white/60">
          {t("Pro and Network lower the platform fee to {pro} and {network} per sale for a monthly price.", {
            pro: t.percent(plans.PRO.feePercent),
            network: t.percent(plans.NETWORK.feePercent),
          })}
        </p>
        <Link href="/#pricing" className="lp-link mt-4 text-[14px]">
          {t("See plans and pricing")}
          <ArrowIcon />
        </Link>
      </div>
    </div>
  );
}
