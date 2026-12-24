import { createTranslator, LOCALES } from "@/lib/locales";

// The few words of the language picker itself. It also stands on pages that load no dictionary (product pages, tips,
// payment pages), so its words come with it.
export const PICKER_STRINGS = Object.freeze({
  en: Object.freeze({ language: "Language", search: "Search languages", none: "No matching language" }),
  pl: Object.freeze({ language: "Język", search: "Szukaj języka", none: "Brak pasującego języka" }),
  de: Object.freeze({ language: "Sprache", search: "Sprache suchen", none: "Keine passende Sprache" }),
  fr: Object.freeze({ language: "Langue", search: "Rechercher une langue", none: "Aucune langue trouvée" }),
  es: Object.freeze({ language: "Idioma", search: "Buscar un idioma", none: "No hay ningún idioma que coincida" }),
  it: Object.freeze({ language: "Lingua", search: "Cerca una lingua", none: "Nessuna lingua trovata" }),
  pt: Object.freeze({ language: "Idioma", search: "Buscar idioma", none: "Nenhum idioma encontrado" }),
  nl: Object.freeze({ language: "Taal", search: "Taal zoeken", none: "Geen taal gevonden" }),
  sv: Object.freeze({ language: "Språk", search: "Sök språk", none: "Inget språk hittades" }),
  nb: Object.freeze({ language: "Språk", search: "Søk etter språk", none: "Fant ingen språk" }),
  da: Object.freeze({ language: "Sprog", search: "Søg efter sprog", none: "Intet sprog fundet" }),
  fi: Object.freeze({ language: "Kieli", search: "Hae kieltä", none: "Kieltä ei löytynyt" }),
  cs: Object.freeze({ language: "Jazyk", search: "Hledat jazyk", none: "Žádný jazyk neodpovídá" }),
  sk: Object.freeze({ language: "Jazyk", search: "Hľadať jazyk", none: "Nenašiel sa žiadny jazyk" }),
  hu: Object.freeze({ language: "Nyelv", search: "Nyelv keresése", none: "Nincs ilyen nyelv" }),
  ro: Object.freeze({ language: "Limbă", search: "Caută o limbă", none: "Nicio limbă găsită" }),
  tr: Object.freeze({ language: "Dil", search: "Dil ara", none: "Dil bulunamadı" }),
  uk: Object.freeze({ language: "Мова", search: "Пошук мови", none: "Мову не знайдено" }),
  ja: Object.freeze({ language: "言語", search: "言語を検索", none: "該当する言語がありません" }),
});

export const pickerText = createTranslator(PICKER_STRINGS);

// Letters whose stroke or dot is part of the letter, so taking the accents off leaves them as they are.
const PLAIN = Object.freeze({ "ł": "l", "ø": "o", "đ": "d", "ı": "i", "æ": "ae", "œ": "oe", "ß": "ss" });

const fold = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[łøđıæœß]/g, (letter) => PLAIN[letter])
    .trim();

// The languages a typed text can mean: by code, by their own name and by their English name, accents ignored. The
// closest come first: the code itself, then names with a word that starts like the text, then the rest.
export function findLocales(query, locales = LOCALES) {
  const wanted = fold(query);
  if (!wanted) return [...locales];
  const rank = (locale) => {
    if (locale.code === wanted) return 0;
    const names = [fold(locale.label), fold(locale.english)];
    if (names.some((name) => name.split(/[\s(]+/).some((word) => word.startsWith(wanted)) || name.startsWith(wanted))) return 1;
    return names.some((name) => name.includes(wanted)) ? 2 : null;
  };
  return locales
    .map((locale, index) => ({ locale, index, rank: rank(locale) }))
    .filter((entry) => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.locale);
}
