// The public site's words in the 17 languages beyond English and Polish (Polish lives in content/i18n/pl with the
// dashboard). Keys are the English source texts; a missing key falls back to English. Each language loads on its own.
const LOADERS = Object.freeze({
  de: () => import("./de.js"),
  fr: () => import("./fr.js"),
  es: () => import("./es.js"),
  it: () => import("./it.js"),
  pt: () => import("./pt.js"),
  nl: () => import("./nl.js"),
  sv: () => import("./sv.js"),
  nb: () => import("./nb.js"),
  da: () => import("./da.js"),
  fi: () => import("./fi.js"),
  cs: () => import("./cs.js"),
  sk: () => import("./sk.js"),
  hu: () => import("./hu.js"),
  ro: () => import("./ro.js"),
  tr: () => import("./tr.js"),
  uk: () => import("./uk.js"),
  ja: () => import("./ja.js"),
});

export const SITE_MESSAGE_LANGS = Object.freeze(Object.keys(LOADERS));

export function loadSiteMessages(lang) {
  const load = LOADERS[lang];
  return load ? load().then((module) => module.default) : Promise.resolve({});
}
