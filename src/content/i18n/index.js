import { loadSiteMessages } from "@/content/site";

// The dashboard's words, one folder per language and each loaded on its own. English needs none: the keys are the
// English source texts, and a missing key falls back to them.
const LOADERS = Object.freeze({
  pl: () => import("./pl/index.js"),
  de: () => import("./de/index.js"),
  fr: () => import("./fr/index.js"),
  es: () => import("./es/index.js"),
  it: () => import("./it/index.js"),
  pt: () => import("./pt/index.js"),
  nl: () => import("./nl/index.js"),
  sv: () => import("./sv/index.js"),
  nb: () => import("./nb/index.js"),
  da: () => import("./da/index.js"),
  fi: () => import("./fi/index.js"),
  cs: () => import("./cs/index.js"),
  sk: () => import("./sk/index.js"),
  hu: () => import("./hu/index.js"),
  ro: () => import("./ro/index.js"),
  tr: () => import("./tr/index.js"),
  uk: () => import("./uk/index.js"),
  ja: () => import("./ja/index.js"),
});

export const DASH_MESSAGE_LANGS = Object.freeze(Object.keys(LOADERS));

const NONE = Promise.resolve(Object.freeze({ messages: null, api: null }));
const loading = new Map();

// Some words the dashboard shares with the public site (plan cards, the cookie notice, short labels) are written
// once: Polish keeps them in pl/home.js, the other languages in content/site.
async function read(lang) {
  if (lang === "pl") {
    const { PL_MESSAGES, PL_API } = await LOADERS.pl();
    return { messages: PL_MESSAGES, api: PL_API };
  }
  const [{ MESSAGES, API }, site] = await Promise.all([LOADERS[lang](), loadSiteMessages(lang)]);
  return { messages: { ...site, ...MESSAGES }, api: API };
}

/** { messages, api } for one language, the same promise every time so a component can wait for it with use(). */
export function loadDashMessages(lang) {
  if (!Object.hasOwn(LOADERS, lang)) return NONE;
  if (!loading.has(lang)) loading.set(lang, read(lang));
  return loading.get(lang);
}
