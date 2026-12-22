import { strictHex } from "@/lib/color";
import { cleanTipText, hasLink, maskSellerWords, maskTipText, textLength } from "@/lib/tip-text";

// Settings for the stream overlays (tip alerts and the supporters list), stored as one JSON value on TipSettings.
// Everything a supporter typed is cleaned and masked on the server before it reaches a feed, and the overlay pages
// only ever write it with textContent. The look (layout, custom colors, message template, sound) is the Pro
// "branding" feature: it is kept after a downgrade, but the feeds then send the default look until the seller
// upgrades again.

export const OVERLAY_POSITIONS = Object.freeze(["center", "top", "bottom", "top-left", "top-right", "bottom-left", "bottom-right"]);
export const OVERLAY_ALIGNS = Object.freeze(["left", "center", "right"]);
export const OVERLAY_SOUNDS = Object.freeze(["chime", "coin", "pop", "bell"]);
export const NAME_MODES = Object.freeze(["full", "first", "anonymous"]);
export const SUPPORTER_MODES = Object.freeze(["recent", "top"]);
// The accents every plan could already pick for the alert link. Any other accent is a custom color.
export const PRESET_ACCENTS = Object.freeze(["#b66dff", "#2dd4a7", "#38bdf8", "#f472b6", "#fbbf24"]);
export const TEMPLATE_PLACEHOLDERS = Object.freeze(["name", "amount", "message", "product"]);

export const TEMPLATE_MAX = 120;
export const GOAL_LABEL_MAX = 40;
export const BLOCKED_WORDS_MAX = 50;
export const BLOCKED_WORD_MAX = 32;
export const DURATION_MIN = 4;
export const DURATION_MAX = 30;
export const SUPPORTERS_MIN = 3;
export const SUPPORTERS_MAX = 20;
export const MIN_AMOUNT_MAX = 100000;

export const DEFAULT_COLORS = Object.freeze({ accent: "#b66dff", background: "#0d0d0feb", text: "#ffffff" });

export const DEFAULT_OVERLAY = Object.freeze({
  alerts: Object.freeze({ position: "center", align: "left", duration: 8, minAmount: 0, template: "", sound: false, soundName: "chime", volume: 60 }),
  colors: DEFAULT_COLORS,
  privacy: Object.freeze({ names: "full", hideAmounts: false, hideMessages: false, blockedWords: Object.freeze([]) }),
  supporters: Object.freeze({ count: 5, mode: "recent", ticker: false }),
});

const SECTIONS = Object.keys(DEFAULT_OVERLAY);
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const own = (object, key) => isObject(object) && Object.prototype.hasOwnProperty.call(object, key);

const copy = (overlay) => ({
  alerts: { ...overlay.alerts },
  colors: { ...overlay.colors },
  privacy: { ...overlay.privacy, blockedWords: [...overlay.privacy.blockedWords] },
  supporters: { ...overlay.supporters },
});

const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);
const whole = (value, min, max, fallback) => (Number.isInteger(value) && value >= min && value <= max ? value : fallback);

function cleanTemplate(value) {
  return typeof value === "string" ? [...cleanTipText(value)].slice(0, TEMPLATE_MAX).join("") : "";
}

function cleanWords(value) {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,\n]/) : [];
  const words = [];
  for (const entry of list) {
    if (typeof entry !== "string") continue;
    const word = cleanTipText(entry).toLowerCase();
    if (!word || word.includes(" ") || textLength(word) > BLOCKED_WORD_MAX || words.includes(word)) continue;
    words.push(word);
  }
  return words.slice(0, BLOCKED_WORDS_MAX);
}

/**
 * The stored JSON as a complete settings object. Never throws: anything missing or not valid falls back to the
 * default, so a row written by an older version, or edited by hand, still gives a working overlay.
 */
export function readOverlay(json) {
  const value = isObject(json) ? json : {};
  const alerts = isObject(value.alerts) ? value.alerts : {};
  const colors = isObject(value.colors) ? value.colors : {};
  const privacy = isObject(value.privacy) ? value.privacy : {};
  const supporters = isObject(value.supporters) ? value.supporters : {};
  const base = DEFAULT_OVERLAY;
  const minAmount = Number(alerts.minAmount);
  const template = cleanTemplate(alerts.template);
  return {
    alerts: {
      position: pick(alerts.position, OVERLAY_POSITIONS, base.alerts.position),
      align: pick(alerts.align, OVERLAY_ALIGNS, base.alerts.align),
      duration: whole(alerts.duration, DURATION_MIN, DURATION_MAX, base.alerts.duration),
      minAmount: Number.isFinite(minAmount) && minAmount >= 0 && minAmount <= MIN_AMOUNT_MAX ? Math.round(minAmount * 100) / 100 : 0,
      template: hasLink(template) ? "" : template,
      sound: alerts.sound === true,
      soundName: pick(alerts.soundName, OVERLAY_SOUNDS, base.alerts.soundName),
      volume: whole(alerts.volume, 0, 100, base.alerts.volume),
    },
    colors: {
      accent: strictHex(colors.accent) ?? base.colors.accent,
      background: strictHex(colors.background, { alpha: true }) ?? base.colors.background,
      text: strictHex(colors.text) ?? base.colors.text,
    },
    privacy: {
      names: pick(privacy.names, NAME_MODES, base.privacy.names),
      hideAmounts: privacy.hideAmounts === true,
      hideMessages: privacy.hideMessages === true,
      blockedWords: cleanWords(privacy.blockedWords),
    },
    supporters: {
      count: whole(supporters.count, SUPPORTERS_MIN, SUPPORTERS_MAX, base.supporters.count),
      mode: pick(supporters.mode, SUPPORTER_MODES, base.supporters.mode),
      ticker: supporters.ticker === true,
    },
  };
}

const placeholdersOf = (template) => [...template.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]);

/**
 * Validates a change sent from the dashboard on top of the current settings. Only the sections and fields that
 * are present change. Returns { value } with the complete settings, or { error } naming the first problem.
 */
export function parseOverlaySettings(input, current = null) {
  if (!isObject(input)) return { error: "Overlay settings must be an object" };
  const next = copy(readOverlay(current));
  for (const key of Object.keys(input)) {
    if (!SECTIONS.includes(key)) return { error: "Unknown overlay setting" };
    if (!isObject(input[key])) return { error: "Overlay settings must be an object" };
  }
  const { alerts = {}, colors = {}, privacy = {}, supporters = {} } = input;

  if (own(alerts, "position")) {
    if (!OVERLAY_POSITIONS.includes(alerts.position)) return { error: "Pick a position for the alert" };
    next.alerts.position = alerts.position;
  }
  if (own(alerts, "align")) {
    if (!OVERLAY_ALIGNS.includes(alerts.align)) return { error: "Pick an alignment for the alert" };
    next.alerts.align = alerts.align;
  }
  if (own(alerts, "duration")) {
    const seconds = Number(alerts.duration);
    if (!Number.isInteger(seconds) || seconds < DURATION_MIN || seconds > DURATION_MAX) return { error: "An alert can stay on screen for 4 to 30 seconds" };
    next.alerts.duration = seconds;
  }
  if (own(alerts, "minAmount")) {
    const raw = typeof alerts.minAmount === "string" ? alerts.minAmount.replace(",", ".").trim() : alerts.minAmount;
    const amount = raw === "" || raw === null ? 0 : Number(raw);
    if (!Number.isFinite(amount) || amount < 0 || amount > MIN_AMOUNT_MAX) return { error: "The minimum amount for an alert must be a number from 0 to 100000" };
    next.alerts.minAmount = Math.round(amount * 100) / 100;
  }
  if (own(alerts, "template")) {
    if (alerts.template !== null && typeof alerts.template !== "string") return { error: "The alert message must be text" };
    const template = cleanTipText(alerts.template ?? "");
    if (textLength(template) > TEMPLATE_MAX) return { error: `The alert message can be at most ${TEMPLATE_MAX} characters` };
    if (hasLink(template)) return { error: "Links are not allowed in the alert message" };
    if (placeholdersOf(template).some((name) => !TEMPLATE_PLACEHOLDERS.includes(name))) {
      return { error: "The alert message can only use the name, amount, message and product placeholders" };
    }
    next.alerts.template = template;
  }
  if (own(alerts, "sound")) {
    if (typeof alerts.sound !== "boolean") return { error: "Turn the alert sound on or off" };
    next.alerts.sound = alerts.sound;
  }
  if (own(alerts, "soundName")) {
    if (!OVERLAY_SOUNDS.includes(alerts.soundName)) return { error: "Pick one of the built-in sounds" };
    next.alerts.soundName = alerts.soundName;
  }
  if (own(alerts, "volume")) {
    const volume = Number(alerts.volume);
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) return { error: "The volume must be a whole number from 0 to 100" };
    next.alerts.volume = volume;
  }

  for (const [key, alpha] of [["accent", false], ["background", true], ["text", false]]) {
    if (!own(colors, key)) continue;
    const color = strictHex(colors[key], { alpha });
    if (!color) return { error: "Colors must be hex values like #b66dff" };
    next.colors[key] = color;
  }

  if (own(privacy, "names")) {
    if (!NAME_MODES.includes(privacy.names)) return { error: "Pick how supporter names are shown" };
    next.privacy.names = privacy.names;
  }
  for (const key of ["hideAmounts", "hideMessages"]) {
    if (!own(privacy, key)) continue;
    if (typeof privacy[key] !== "boolean") return { error: "Privacy options must be on or off" };
    next.privacy[key] = privacy[key];
  }
  if (own(privacy, "blockedWords")) {
    const list = Array.isArray(privacy.blockedWords) ? privacy.blockedWords : typeof privacy.blockedWords === "string" ? privacy.blockedWords.split(/[,\n]/) : null;
    if (!list) return { error: "Hidden words must be a list" };
    const entries = list.filter((entry) => typeof entry === "string" && cleanTipText(entry));
    if (entries.length > BLOCKED_WORDS_MAX) return { error: `Hide at most ${BLOCKED_WORDS_MAX} words` };
    if (entries.some((entry) => textLength(cleanTipText(entry)) > BLOCKED_WORD_MAX)) return { error: `A hidden word can be at most ${BLOCKED_WORD_MAX} characters` };
    if (entries.some((entry) => cleanTipText(entry).includes(" "))) return { error: "List hidden words one at a time, without spaces" };
    next.privacy.blockedWords = cleanWords(entries);
  }

  if (own(supporters, "count")) {
    const count = Number(supporters.count);
    if (!Number.isInteger(count) || count < SUPPORTERS_MIN || count > SUPPORTERS_MAX) return { error: "Show from 3 to 20 supporters" };
    next.supporters.count = count;
  }
  if (own(supporters, "mode")) {
    if (!SUPPORTER_MODES.includes(supporters.mode)) return { error: "Pick recent or top supporters" };
    next.supporters.mode = supporters.mode;
  }
  if (own(supporters, "ticker")) {
    if (typeof supporters.ticker !== "boolean") return { error: "Turn the ticker on or off" };
    next.supporters.ticker = supporters.ticker;
  }

  return { value: next };
}

// The parts of the settings that are the Pro look, each as [path, value]. A preset accent is not custom: every
// plan could pick those before.
function proParts(overlay) {
  return [
    ["alerts.position", overlay.alerts.position],
    ["alerts.align", overlay.alerts.align],
    ["alerts.template", overlay.alerts.template],
    ["alerts.sound", overlay.alerts.sound],
    ["alerts.soundName", overlay.alerts.soundName],
    ["alerts.volume", overlay.alerts.volume],
    ["colors.accent", PRESET_ACCENTS.includes(overlay.colors.accent) ? DEFAULT_COLORS.accent : overlay.colors.accent],
    ["colors.background", overlay.colors.background],
    ["colors.text", overlay.colors.text],
  ];
}

/** Whether the settings use any part of the Pro look. */
export function usesProLook(overlay) {
  const defaults = new Map(proParts(readOverlay(null)));
  return proParts(readOverlay(overlay)).some(([path, value]) => defaults.get(path) !== value);
}

/**
 * The Pro fields a save would newly set: changed from what is stored, and not back to the default. A seller
 * without Pro can keep what they stored before a downgrade, reset it, and change everything else.
 */
export function newProChanges(next, current) {
  const before = new Map(proParts(readOverlay(current)));
  const defaults = new Map(proParts(readOverlay(null)));
  return proParts(readOverlay(next))
    .filter(([path, value]) => value !== before.get(path) && value !== defaults.get(path))
    .map(([path]) => path);
}

/** The settings the overlays apply now: the stored ones, with the Pro look swapped for the default without Pro. */
export function effectiveOverlay(json, pro) {
  const stored = readOverlay(json);
  if (pro) return stored;
  const base = readOverlay(null);
  return {
    ...stored,
    alerts: {
      ...stored.alerts,
      position: base.alerts.position,
      align: base.alerts.align,
      template: base.alerts.template,
      sound: base.alerts.sound,
      soundName: base.alerts.soundName,
      volume: base.alerts.volume,
    },
    colors: { ...base.colors, accent: PRESET_ACCENTS.includes(stored.colors.accent) ? stored.colors.accent : base.colors.accent },
  };
}

/**
 * What an overlay page needs to draw: the look only, never the privacy rules (those are applied before a feed
 * answers). Null while the seller has never saved settings, so links made before stored settings existed keep
 * the accent and duration written into them.
 */
export function alertLook(json, pro) {
  if (!isObject(json)) return null;
  const { minAmount: _minAmount, ...alerts } = effectiveOverlay(json, pro).alerts;
  return { ...alerts, ...effectiveOverlay(json, pro).colors };
}

export function supportersLook(json, pro) {
  const overlay = effectiveOverlay(json, pro);
  return { ...overlay.supporters, ...overlay.colors, custom: isObject(json) };
}

const firstName = (name) => name.split(/\s+/)[0];

/**
 * A tip as an overlay may show it. name, message and amount are null when the privacy settings hide them. Only
 * the typed name and message are read: a feed never receives an email address or a Discord id to leak.
 */
export function displayTip({ name, message, hidden = false, amount, currency }, privacy = DEFAULT_OVERLAY.privacy) {
  const words = privacy.blockedWords ?? [];
  const typed = typeof name === "string" ? cleanTipText(name) : "";
  let shown = null;
  if (typed && privacy.names !== "anonymous") shown = maskSellerWords(maskTipText(privacy.names === "first" ? firstName(typed) : typed), words);
  const text = typeof message === "string" ? cleanTipText(message) : "";
  const note = !text || hidden || privacy.hideMessages ? null : maskSellerWords(maskTipText(text), words);
  const value = Number(amount);
  return {
    name: shown || null,
    message: note || null,
    amount: privacy.hideAmounts || !Number.isFinite(value) ? null : value,
    currency: privacy.hideAmounts ? null : currency ?? null,
  };
}

/**
 * Top supporters: amounts summed by the name the overlay shows (case ignored), per currency, highest first.
 * Supporters without a shown name are one "Anonymous" row. Nothing but the shown name ties tips together.
 */
export function topSupporters(tips, privacy, count) {
  const rows = new Map();
  for (const tip of tips) {
    const shown = displayTip({ ...tip, message: null }, { ...privacy, hideAmounts: false });
    if (shown.amount === null) continue;
    const key = `${(shown.name ?? "").toLocaleLowerCase()}\u0000${shown.currency}`;
    const row = rows.get(key) ?? { name: shown.name, currency: shown.currency, amount: 0, tips: 0 };
    row.amount = Math.round((row.amount + shown.amount) * 100) / 100;
    row.tips += 1;
    rows.set(key, row);
  }
  return [...rows.values()]
    .sort((a, b) => b.amount - a.amount || b.tips - a.tips || String(a.name ?? "").localeCompare(String(b.name ?? "")))
    .slice(0, count)
    .map((row) => ({ name: row.name, amount: privacy.hideAmounts ? null : row.amount, currency: privacy.hideAmounts ? null : row.currency }));
}

/** The look of a goal bar, cleaned: { label, accent, background, text }, each null when unset. */
export function parseGoalLook(input) {
  if (input === null || input === undefined) return { value: null };
  if (!isObject(input)) return { error: "The goal look must be an object" };
  const label = cleanTipText(input.label ?? "");
  if (textLength(label) > GOAL_LABEL_MAX) return { error: `The goal label can be at most ${GOAL_LABEL_MAX} characters` };
  if (hasLink(label)) return { error: "Links are not allowed in the goal label" };
  const look = { label: label || null };
  for (const [key, alpha] of [["accent", false], ["background", true], ["text", false]]) {
    const raw = input[key];
    if (raw === null || raw === undefined || raw === "") {
      look[key] = null;
      continue;
    }
    const color = strictHex(raw, { alpha });
    if (!color) return { error: "Colors must be hex values like #b66dff" };
    look[key] = color;
  }
  return { value: Object.values(look).some(Boolean) ? look : null };
}

/** A stored goal look, or null when it is empty or the seller is not on a plan with the Pro look. */
export function readGoalLook(json, pro = true) {
  if (!pro || !isObject(json)) return null;
  const parsed = parseGoalLook(json);
  return parsed.error ? null : parsed.value;
}
