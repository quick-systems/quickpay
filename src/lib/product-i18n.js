import { createTranslator, normaliseLocale } from "./locales.js";

// Buyer-facing text for a website product's availability and quantity: on its product page and in the embed.
const PRODUCT = {
  en: {
    soldOut: "Sold out",
    notYetAvailable: "Not available yet",
    noLongerAvailable: "No longer available",
    notAvailable: "Not available",
    quantity: "Quantity",
    quantityLess: "One less",
    quantityMore: "One more",
  },
  pl: {
    soldOut: "Wyprzedane",
    notYetAvailable: "Jeszcze niedostępne",
    noLongerAvailable: "Już niedostępne",
    notAvailable: "Niedostępne",
    quantity: "Ilość",
    quantityLess: "O jeden mniej",
    quantityMore: "O jeden więcej",
  },
  de: {
    soldOut: "Ausverkauft",
    notYetAvailable: "Noch nicht verfügbar",
    noLongerAvailable: "Nicht mehr verfügbar",
    notAvailable: "Nicht verfügbar",
    quantity: "Menge",
    quantityLess: "Eins weniger",
    quantityMore: "Eins mehr",
  },
  fr: {
    soldOut: "Épuisé",
    notYetAvailable: "Pas encore disponible",
    noLongerAvailable: "Plus disponible",
    notAvailable: "Indisponible",
    quantity: "Quantité",
    quantityLess: "Un de moins",
    quantityMore: "Un de plus",
  },
  es: {
    soldOut: "Agotado",
    notYetAvailable: "Aún no disponible",
    noLongerAvailable: "Ya no está disponible",
    notAvailable: "No disponible",
    quantity: "Cantidad",
    quantityLess: "Uno menos",
    quantityMore: "Uno más",
  },
  it: {
    soldOut: "Esaurito",
    notYetAvailable: "Non ancora disponibile",
    noLongerAvailable: "Non più disponibile",
    notAvailable: "Non disponibile",
    quantity: "Quantità",
    quantityLess: "Uno in meno",
    quantityMore: "Uno in più",
  },
  pt: {
    soldOut: "Esgotado",
    notYetAvailable: "Ainda não disponível",
    noLongerAvailable: "Já não está disponível",
    notAvailable: "Indisponível",
    quantity: "Quantidade",
    quantityLess: "Menos um",
    quantityMore: "Mais um",
  },
  cs: {
    soldOut: "Vyprodáno",
    notYetAvailable: "Zatím nedostupné",
    noLongerAvailable: "Už není dostupné",
    notAvailable: "Nedostupné",
    quantity: "Množství",
    quantityLess: "O jeden méně",
    quantityMore: "O jeden více",
  },
  tr: {
    soldOut: "Tükendi",
    notYetAvailable: "Henüz satışta değil",
    noLongerAvailable: "Artık satışta değil",
    notAvailable: "Satışta değil",
    quantity: "Adet",
    quantityLess: "Bir azalt",
    quantityMore: "Bir artır",
  },
  uk: {
    soldOut: "Розпродано",
    notYetAvailable: "Ще недоступно",
    noLongerAvailable: "Більше недоступно",
    notAvailable: "Недоступно",
    quantity: "Кількість",
    quantityLess: "На один менше",
    quantityMore: "На один більше",
  },
  ja: {
    soldOut: "売り切れ",
    notYetAvailable: "まだ購入できません",
    noLongerAvailable: "販売は終了しました",
    notAvailable: "購入できません",
    quantity: "数量",
    quantityLess: "1つ減らす",
    quantityMore: "1つ増やす",
  },
  nl: {
    soldOut: "Uitverkocht",
    notYetAvailable: "Nog niet beschikbaar",
    noLongerAvailable: "Niet meer beschikbaar",
    notAvailable: "Niet beschikbaar",
    quantity: "Aantal",
    quantityLess: "Eén minder",
    quantityMore: "Eén meer",
  },
  sv: {
    soldOut: "Slutsåld",
    notYetAvailable: "Inte tillgänglig än",
    noLongerAvailable: "Inte längre tillgänglig",
    notAvailable: "Inte tillgänglig",
    quantity: "Antal",
    quantityLess: "En färre",
    quantityMore: "En till",
  },
  nb: {
    soldOut: "Utsolgt",
    notYetAvailable: "Ikke tilgjengelig ennå",
    noLongerAvailable: "Ikke lenger tilgjengelig",
    notAvailable: "Ikke tilgjengelig",
    quantity: "Antall",
    quantityLess: "Én færre",
    quantityMore: "Én til",
  },
  da: {
    soldOut: "Udsolgt",
    notYetAvailable: "Ikke tilgængelig endnu",
    noLongerAvailable: "Ikke længere tilgængelig",
    notAvailable: "Ikke tilgængelig",
    quantity: "Antal",
    quantityLess: "Én færre",
    quantityMore: "Én mere",
  },
  fi: {
    soldOut: "Loppuunmyyty",
    notYetAvailable: "Ei vielä saatavilla",
    noLongerAvailable: "Ei enää saatavilla",
    notAvailable: "Ei saatavilla",
    quantity: "Määrä",
    quantityLess: "Yksi vähemmän",
    quantityMore: "Yksi lisää",
  },
  sk: {
    soldOut: "Vypredané",
    notYetAvailable: "Zatiaľ nedostupné",
    noLongerAvailable: "Už nie je dostupné",
    notAvailable: "Nedostupné",
    quantity: "Množstvo",
    quantityLess: "O jeden menej",
    quantityMore: "O jeden viac",
  },
  hu: {
    soldOut: "Elfogyott",
    notYetAvailable: "Még nem elérhető",
    noLongerAvailable: "Már nem elérhető",
    notAvailable: "Nem elérhető",
    quantity: "Mennyiség",
    quantityLess: "Eggyel kevesebb",
    quantityMore: "Eggyel több",
  },
  ro: {
    soldOut: "Epuizat",
    notYetAvailable: "Încă nu este disponibil",
    noLongerAvailable: "Nu mai este disponibil",
    notAvailable: "Indisponibil",
    quantity: "Cantitate",
    quantityLess: "Cu unul mai puțin",
    quantityMore: "Cu unul mai mult",
  },
};

export const PRODUCT_KEYS = Object.freeze(Object.keys(PRODUCT.en));
export const PRODUCT_LOCALES = Object.freeze(Object.keys(PRODUCT));

export const productText = createTranslator(PRODUCT);

export function productStrings(locale) {
  const code = normaliseLocale(locale);
  return (key, vars) => productText(code, key, vars);
}

const AVAILABILITY_KEYS = Object.freeze({ sold_out: "soldOut", not_yet: "notYetAvailable", ended: "noLongerAvailable", inactive: "notAvailable" });

/** The buyer's words for why a product cannot be bought now, or null when it can. */
export function availabilityText(locale, availability) {
  const key = AVAILABILITY_KEYS[availability];
  return key ? productText(locale, key) : null;
}

/** The labels the embed script reads for availability and the quantity picker. */
export function productPopupLabels(locale) {
  const t = productStrings(locale);
  return Object.fromEntries(PRODUCT_KEYS.map((key) => [key, t(key)]));
}
