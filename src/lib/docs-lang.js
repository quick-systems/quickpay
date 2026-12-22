import { normaliseLang } from "@/lib/i18n";
import { askedPageLang } from "@/lib/page-lang";

// The docs speak English or Polish. ?lang= in the link wins (shared links and search results open in the language
// they name), then the visitor's language as everywhere else on quickpay: the qp_lang cookie, the country, the browser.
export function pickDocsLang(query, visitor = "en") {
  return askedPageLang(Array.isArray(query) ? query[0] : query) ?? normaliseLang(visitor) ?? "en";
}

export const docsHref = (lang) => (lang === "pl" ? "/docs?lang=pl" : "/docs?lang=en");

export const DOCS_UI = Object.freeze({
  en: Object.freeze({
    title: "Documentation",
    description:
      "Learn how quickpay works: connect Stripe, sell from your website with checkout buttons or inside Discord with the bot, and get paid out automatically.",
    search: "Search docs",
    noMatch: 'No pages match "{query}".',
    menu: "Menu",
    close: "Close",
    back: "Back to site",
    previous: "Previous",
    next: "Next",
    language: "Language",
    nav: "Documentation pages",
    status: "Service status",
    copyright: "Copyright \u00a9",
  }),
  pl: Object.freeze({
    title: "Dokumentacja",
    description:
      "Dowiedz się, jak działa quickpay: połącz Stripe, sprzedawaj na swojej stronie przyciskami płatności albo na Discordzie przez bota i otrzymuj wypłaty automatycznie.",
    search: "Szukaj w dokumentacji",
    noMatch: "Brak stron pasujących do „{query}”.",
    menu: "Menu",
    close: "Zamknij",
    back: "Wróć na stronę",
    previous: "Poprzednia",
    next: "Następna",
    language: "Język",
    nav: "Strony dokumentacji",
    status: "Status usług",
    copyright: "\u00a9",
  }),
});
