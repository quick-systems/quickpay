const HEX = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const NUMBER = "(-?\\d+(?:\\.\\d+)?)";
const RGB = new RegExp(`^rgba?\\(\\s*${NUMBER}\\s*[,\\s]\\s*${NUMBER}\\s*[,\\s]\\s*${NUMBER}\\s*(?:[,/]\\s*${NUMBER}(%)?\\s*)?\\)$`, "i");
const HSL = new RegExp(`^hsla?\\(\\s*${NUMBER}(?:deg)?\\s*[,\\s]\\s*${NUMBER}%\\s*[,\\s]\\s*${NUMBER}%\\s*(?:[,/]\\s*${NUMBER}(%)?\\s*)?\\)$`, "i");
const NAMED = { white: "#ffffff", black: "#000000", transparent: "#00000000" };

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, digits = 0) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

function alphaOf(value, percent) {
  if (value === undefined) return 1;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return clamp(percent ? number / 100 : number, 0, 1);
}

export function colorFormat(value) {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (text.startsWith("rgb")) return "rgb";
  if (text.startsWith("hsl")) return "hsl";
  return "hex";
}

export function parseColor(value) {
  if (typeof value !== "string" || value.length > 64) return null;
  const text = value.trim().toLowerCase();
  if (Object.hasOwn(NAMED, text)) return parseColor(NAMED[text]);
  const hex = HEX.exec(text);
  if (hex) {
    let digits = hex[1];
    if (digits.length <= 4) digits = [...digits].map((digit) => digit + digit).join("");
    const channel = (index) => parseInt(digits.slice(index, index + 2), 16);
    return { r: channel(0), g: channel(2), b: channel(4), a: digits.length === 8 ? round(channel(6) / 255, 3) : 1 };
  }
  const rgb = RGB.exec(text);
  if (rgb) {
    const [r, g, b] = [rgb[1], rgb[2], rgb[3]].map(Number);
    const a = alphaOf(rgb[4], rgb[5]);
    if (![r, g, b].every(Number.isFinite) || a === null) return null;
    return { r: clamp(round(r), 0, 255), g: clamp(round(g), 0, 255), b: clamp(round(b), 0, 255), a };
  }
  const hsl = HSL.exec(text);
  if (hsl) {
    const a = alphaOf(hsl[4], hsl[5]);
    if (a === null) return null;
    return { ...hslToRgb({ h: Number(hsl[1]), s: Number(hsl[2]), l: Number(hsl[3]) }), a };
  }
  return null;
}

export function isColor(value) {
  return parseColor(value) !== null;
}

export function rgbToHsv({ r, g, b }) {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta) {
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? (delta / max) * 100 : 0, v: max * 100 };
}

export function hsvToRgb({ h, s, v }) {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const val = clamp(v, 0, 100) / 100;
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  const [r, g, b] =
    hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}

export function rgbToHsl({ r, g, b }) {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const delta = max - min;
  const s = delta ? delta / (1 - Math.abs(2 * l - 1)) : 0;
  const { h } = rgbToHsv({ r, g, b });
  return { h: round(h), s: round(s * 100), l: round(l * 100) };
}

export function hslToRgb({ h, s, l }) {
  const sat = clamp(s, 0, 100) / 100;
  const light = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const hue = ((h % 360) + 360) % 360;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  const [r, g, b] =
    hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}

const hex2 = (value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0");

export function toHex({ r, g, b, a = 1 }, { alpha = true } = {}) {
  const base = `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  return alpha && a < 1 ? `${base}${hex2(a * 255)}` : base;
}

export function toRgbString({ r, g, b, a = 1 }) {
  return a < 1 ? `rgba(${r}, ${g}, ${b}, ${round(a, 2)})` : `rgb(${r}, ${g}, ${b})`;
}

export function toHslString(color) {
  const { h, s, l } = rgbToHsl(color);
  const a = color.a ?? 1;
  return a < 1 ? `hsla(${h}, ${s}%, ${l}%, ${round(a, 2)})` : `hsl(${h}, ${s}%, ${l}%)`;
}

export function formatColor(color, format = "hex", { alpha = true } = {}) {
  const value = alpha ? color : { ...color, a: 1 };
  if (format === "rgb") return toRgbString(value);
  if (format === "hsl") return toHslString(value);
  return toHex(value, { alpha });
}

function luminance({ r, g, b }) {
  const linear = (channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function over(top, bottom) {
  const a = top.a ?? 1;
  return { r: top.r * a + bottom.r * (1 - a), g: top.g * a + bottom.g * (1 - a), b: top.b * a + bottom.b * (1 - a), a: 1 };
}

export function contrast(foreground, background) {
  const bg = typeof background === "string" ? parseColor(background) : background;
  const fg = typeof foreground === "string" ? parseColor(foreground) : foreground;
  if (!bg || !fg) return null;
  const base = over(bg, { r: 0, g: 0, b: 0, a: 1 });
  const top = over(fg, base);
  const [hi, lo] = [luminance(top), luminance(base)].sort((x, y) => y - x);
  return round((hi + 0.05) / (lo + 0.05), 2);
}

export function readableOn(background) {
  const color = typeof background === "string" ? parseColor(background) : background;
  if (!color) return "#ffffff";
  return (contrast("#ffffff", color) ?? 0) >= (contrast("#111111", color) ?? 0) ? "#ffffff" : "#111111";
}

export function strictHex(value, { alpha = false } = {}) {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  const pattern = alpha ? /^#([0-9a-f]{6}|[0-9a-f]{8})$/ : /^#[0-9a-f]{6}$/;
  return pattern.test(text) ? text : null;
}
