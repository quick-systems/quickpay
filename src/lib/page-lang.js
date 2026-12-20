// A page whose address names its language (/docs?lang=pl) tells the root layout through this request header, set by
// the proxy: layouts get no search params, and the first HTML should already carry the page's <html lang>.
export const PAGE_LANG_HEADER = "x-qp-page-lang";
export const PAGE_LANG_PATHS = Object.freeze(["/docs"]);

export function askedPageLang(value) {
  const lang = typeof value === "string" ? value.trim().toLowerCase() : null;
  return lang === "en" || lang === "pl" ? lang : null;
}
