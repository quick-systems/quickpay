import { contrast, readableOn, strictHex } from "@/lib/color";
import { msg } from "@/lib/i18n";

export const CHECKOUT_THEME_VERSION = 1;
export const MAX_VARIANTS = 6;

export const CHECKOUT_COLOR_KEYS = Object.freeze([
  "primary",
  "accent",
  "background",
  "surface",
  "text",
  "muted",
  "button",
  "border",
  "hover",
  "success",
  "error",
  "warning",
  "info",
]);

export const CHECKOUT_COLOR_LABELS = Object.freeze({
  primary: msg("Primary"),
  accent: msg("Accent"),
  background: msg("Popup background"),
  surface: msg("Surfaces and cards"),
  text: msg("Main text"),
  muted: msg("Secondary text"),
  button: msg("Buttons"),
  border: msg("Borders"),
  hover: msg("Hover"),
  success: msg("Success"),
  error: msg("Error"),
  warning: msg("Warning"),
  info: msg("Info"),
});

export const CHECKOUT_OPTIONS = Object.freeze({
  shadow: ["none", "soft", "strong"],
  spacing: ["compact", "normal", "roomy"],
  width: ["narrow", "normal", "wide"],
  buttonShape: ["square", "rounded", "pill"],
  buttonVariant: ["solid", "outline", "soft"],
  fieldShape: ["rectangular", "rounded", "pill"],
  font: ["default", "inter", "montserrat", "nunito", "lora", "roboto_slab", "ubuntu_mono"],
  headerAlign: ["left", "center"],
  summary: ["top", "bottom", "hidden"],
  mobile: ["sheet", "centered"],
  borderWidth: [0, 1, 2],
});

export const CHECKOUT_LIMITS = Object.freeze({ radiusMin: 0, radiusMax: 28, shopName: 60, tagline: 120, footer: 160, url: 512, variantName: 40 });

export const FONT_STACKS = Object.freeze({
  default: 'ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif',
  inter: 'Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif',
  montserrat: 'Montserrat,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Arial,sans-serif',
  nunito: 'Nunito,ui-rounded,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Arial,sans-serif',
  lora: 'Lora,Georgia,"Times New Roman",ui-serif,serif',
  roboto_slab: '"Roboto Slab",Rockwell,"Courier New",ui-serif,serif',
  ubuntu_mono: '"Ubuntu Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
});

const base = (colors, appearance, branding, layout) => ({
  version: CHECKOUT_THEME_VERSION,
  colors,
  appearance: { radius: 16, buttonRadius: 12, shadow: "strong", borderWidth: 1, spacing: "normal", width: "normal", buttonShape: "rounded", buttonVariant: "solid", fieldShape: "rounded", font: "default", ...appearance },
  branding: { shopName: "", tagline: "", footer: "", logoUrl: "", ...branding },
  layout: { headerAlign: "left", summary: "top", mobile: "sheet", ...layout },
});

export const CHECKOUT_PRESETS = Object.freeze([
  {
    id: "quickpay-night",
    name: "Quickpay Night",
    description: msg("The original look: deep violet glass with a bright accent."),
    theme: base(
      { primary: "#611aa8", accent: "#b66dff", background: "#0d0a12", surface: "#17121f", text: "#ffffff", muted: "#a59bb3", button: "#611aa8", border: "#2a2233", hover: "#7a2bcc", success: "#2dd4a7", error: "#ed4245", warning: "#f5b041", info: "#5eb1ff" },
      {},
      {},
      {}
    ),
  },
  {
    id: "paper",
    name: "Paper",
    description: msg("Warm off white, serif type, square edges and a calm centred header."),
    theme: base(
      { primary: "#1f1b16", accent: "#b4532a", background: "#fbf7f0", surface: "#f2ebdf", text: "#1f1b16", muted: "#6b6155", button: "#1f1b16", border: "#ded4c4", hover: "#3a3229", success: "#2f7d4f", error: "#b3261e", warning: "#9a6700", info: "#2b5ea7" },
      { radius: 4, buttonRadius: 2, shadow: "soft", spacing: "roomy", buttonShape: "square", fieldShape: "rectangular", font: "lora" },
      {},
      { headerAlign: "center", summary: "top", mobile: "centered" }
    ),
  },
  {
    id: "terminal",
    name: "Terminal",
    description: msg("Black console, monospace text, hard edges and a green prompt."),
    theme: base(
      { primary: "#39ff88", accent: "#39ff88", background: "#050806", surface: "#0b120d", text: "#d6ffe4", muted: "#6fae86", button: "#39ff88", border: "#1f3b2a", hover: "#7dffb0", success: "#39ff88", error: "#ff5c5c", warning: "#ffd23f", info: "#5ccfff" },
      { radius: 0, buttonRadius: 0, shadow: "none", borderWidth: 2, spacing: "compact", buttonShape: "square", buttonVariant: "outline", fieldShape: "rectangular", font: "ubuntu_mono" },
      {},
      { headerAlign: "left", summary: "bottom", mobile: "sheet" }
    ),
  },
  {
    id: "candy",
    name: "Candy",
    description: msg("Playful pink and lemon, pill buttons and generous spacing."),
    theme: base(
      { primary: "#ff4fa3", accent: "#ffd23f", background: "#fff4fa", surface: "#ffe3f1", text: "#3a0d24", muted: "#8c4a6b", button: "#ff4fa3", border: "#ffc2df", hover: "#e8368c", success: "#18a26f", error: "#d7263d", warning: "#c98a00", info: "#3d6bff" },
      { radius: 28, buttonRadius: 999, shadow: "strong", borderWidth: 0, spacing: "roomy", width: "narrow", buttonShape: "pill", buttonVariant: "solid", fieldShape: "pill", font: "nunito" },
      {},
      { headerAlign: "center", summary: "top", mobile: "sheet" }
    ),
  },
  {
    id: "slate",
    name: "Slate",
    description: msg("Clean navy and steel for stores that want a quiet, trusted checkout."),
    theme: base(
      { primary: "#1d4ed8", accent: "#38bdf8", background: "#0f172a", surface: "#1e293b", text: "#f1f5f9", muted: "#94a3b8", button: "#2563eb", border: "#334155", hover: "#1d4ed8", success: "#22c55e", error: "#ef4444", warning: "#f59e0b", info: "#38bdf8" },
      { radius: 12, buttonRadius: 8, shadow: "soft", spacing: "normal", width: "wide", buttonShape: "rounded", buttonVariant: "solid", fieldShape: "rounded", font: "inter" },
      {},
      { headerAlign: "left", summary: "bottom", mobile: "centered" }
    ),
  },
]);

export const DEFAULT_CHECKOUT_THEME = CHECKOUT_PRESETS[0].theme;

const isPlain = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const clone = (value) => JSON.parse(JSON.stringify(value));

export function checkoutPreset(id) {
  return CHECKOUT_PRESETS.find((preset) => preset.id === id) ?? null;
}

export function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f<>`]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function safeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  const text = value.trim();
  if (text.length > CHECKOUT_LIMITS.url) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  return url.toString();
}

export function sanitizeCheckoutTheme(input) {
  const errors = [];
  const source = isPlain(input) ? input : {};
  const fallback = checkoutPreset(source.preset)?.theme ?? DEFAULT_CHECKOUT_THEME;
  const theme = clone(fallback);
  theme.preset = checkoutPreset(source.preset) ? source.preset : null;

  const colors = isPlain(source.colors) ? source.colors : {};
  for (const key of CHECKOUT_COLOR_KEYS) {
    if (colors[key] === undefined) continue;
    const hex = strictHex(colors[key]);
    if (!hex) errors.push({ path: `colors.${key}`, message: `${CHECKOUT_COLOR_LABELS[key]} must be a #rrggbb color` });
    else theme.colors[key] = hex;
  }

  const appearance = isPlain(source.appearance) ? source.appearance : {};
  for (const key of ["shadow", "spacing", "width", "buttonShape", "buttonVariant", "fieldShape", "font"]) {
    if (appearance[key] === undefined) continue;
    if (CHECKOUT_OPTIONS[key].includes(appearance[key])) theme.appearance[key] = appearance[key];
    else errors.push({ path: `appearance.${key}`, message: `Unknown ${key} option` });
  }
  if (appearance.borderWidth !== undefined) {
    if (CHECKOUT_OPTIONS.borderWidth.includes(appearance.borderWidth)) theme.appearance.borderWidth = appearance.borderWidth;
    else errors.push({ path: "appearance.borderWidth", message: "Border width must be 0, 1 or 2" });
  }
  for (const key of ["radius", "buttonRadius"]) {
    if (appearance[key] === undefined) continue;
    const value = Number(appearance[key]);
    const max = key === "buttonRadius" ? 999 : CHECKOUT_LIMITS.radiusMax;
    if (!Number.isInteger(value) || value < 0 || value > max) errors.push({ path: `appearance.${key}`, message: `Use a whole number from 0 to ${max}` });
    else theme.appearance[key] = value;
  }

  const branding = isPlain(source.branding) ? source.branding : {};
  for (const [key, max] of [["shopName", CHECKOUT_LIMITS.shopName], ["tagline", CHECKOUT_LIMITS.tagline], ["footer", CHECKOUT_LIMITS.footer]]) {
    if (branding[key] === undefined) continue;
    if (typeof branding[key] !== "string") errors.push({ path: `branding.${key}`, message: "Must be text" });
    else if (branding[key].length > max) errors.push({ path: `branding.${key}`, message: `Keep it under ${max} characters` });
    else theme.branding[key] = cleanText(branding[key], max);
  }
  if (branding.logoUrl !== undefined) {
    const url = safeImageUrl(branding.logoUrl);
    if (url === null) errors.push({ path: "branding.logoUrl", message: "The logo must be an https image link" });
    else theme.branding.logoUrl = url;
  }

  const layout = isPlain(source.layout) ? source.layout : {};
  for (const key of ["headerAlign", "summary", "mobile"]) {
    if (layout[key] === undefined) continue;
    if (CHECKOUT_OPTIONS[key].includes(layout[key])) theme.layout[key] = layout[key];
    else errors.push({ path: `layout.${key}`, message: `Unknown ${key} option` });
  }

  theme.version = CHECKOUT_THEME_VERSION;
  return { theme, errors };
}

export function storedCheckoutTheme(value) {
  if (!isPlain(value)) return null;
  const { theme } = sanitizeCheckoutTheme(value);
  return theme;
}

export function checkoutWarnings(theme) {
  const warnings = [];
  const pairs = [
    ["text", "background", msg("Main text on the popup background"), 4.5],
    ["muted", "background", msg("Secondary text on the popup background"), 3],
    ["text", "surface", msg("Main text on cards"), 4.5],
  ];
  for (const [fg, bg, label, min] of pairs) {
    const ratio = contrast(theme.colors[fg], theme.colors[bg]);
    if (ratio !== null && ratio < min) warnings.push({ path: `colors.${fg}`, message: `${label} has contrast ${ratio}:1, below ${min}:1` });
  }
  return warnings;
}

export function publicCheckoutTheme(value) {
  const theme = storedCheckoutTheme(value);
  if (!theme) return null;
  return {
    version: theme.version,
    colors: { ...theme.colors, buttonText: readableOn(theme.colors.button) },
    appearance: { ...theme.appearance, fontStack: FONT_STACKS[theme.appearance.font] },
    branding: { ...theme.branding },
    layout: { ...theme.layout },
  };
}

export function stripeBranding(value) {
  const theme = storedCheckoutTheme(value);
  if (!theme) return null;
  return {
    background_color: theme.colors.background,
    button_color: theme.colors.button,
    border_style: theme.appearance.fieldShape,
    font_family: theme.appearance.font,
  };
}

export function sanitizeVariants(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list.slice(0, MAX_VARIANTS)) {
    if (!isPlain(item) || typeof item.id !== "string" || !/^v_[a-z0-9]{8,24}$/.test(item.id)) continue;
    const name = cleanText(item.name, CHECKOUT_LIMITS.variantName);
    const theme = storedCheckoutTheme(item.theme);
    if (name && theme) out.push({ id: item.id, name, theme });
  }
  return out;
}
