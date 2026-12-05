import { colorFormat, formatColor, hsvToRgb, parseColor, rgbToHsv } from "@/lib/color";

export const RECENT_LIMIT = 8;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function hsvaFrom(value, fallback = "#000000") {
  const color = parseColor(value) ?? parseColor(fallback) ?? { r: 0, g: 0, b: 0, a: 1 };
  return { ...rgbToHsv(color), a: color.a ?? 1 };
}

export function outputColor(hsva, { format = "hex", alpha = false } = {}) {
  const rgb = hsvToRgb(hsva);
  return formatColor({ ...rgb, a: alpha ? clamp(hsva.a ?? 1, 0, 1) : 1 }, format, { alpha });
}

export function sameColor(a, b) {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return false;
  return x.r === y.r && x.g === y.g && x.b === y.b && Math.abs((x.a ?? 1) - (y.a ?? 1)) < 0.005;
}

export function pointToSv(rect, clientX, clientY) {
  const x = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  const y = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
  return { s: Math.round(x * 1000) / 10, v: Math.round((1 - y) * 1000) / 10 };
}

export function pointToRatio(rect, clientX) {
  return clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
}

const STEPS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };

export function keyStep(hsva, target, key, { shift = false } = {}) {
  const base = STEPS[key];
  const next = { ...hsva };
  if (target === "sv") {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return null;
    const step = shift ? 10 : 1;
    if (key === "ArrowLeft" || key === "ArrowRight") next.s = clamp(hsva.s + (key === "ArrowRight" ? step : -step), 0, 100);
    else next.v = clamp(hsva.v + (key === "ArrowUp" ? step : -step), 0, 100);
    return next;
  }
  if (target === "hue") {
    if (key === "Home") return { ...next, h: 0 };
    if (key === "End") return { ...next, h: 359 };
    if (base === undefined) return null;
    next.h = clamp(hsva.h + base * (shift ? 10 : 1), 0, 359);
    return next;
  }
  if (target === "alpha") {
    if (key === "Home") return { ...next, a: 0 };
    if (key === "End") return { ...next, a: 1 };
    if (base === undefined) return null;
    next.a = clamp(Math.round((hsva.a + (base * (shift ? 10 : 1)) / 100) * 100) / 100, 0, 1);
    return next;
  }
  return null;
}

export function pushRecent(list, value, limit = RECENT_LIMIT) {
  const color = parseColor(value);
  if (!color) return Array.isArray(list) ? list.slice(0, limit) : [];
  const entry = formatColor(color, "hex", { alpha: true });
  const rest = (Array.isArray(list) ? list : []).filter((item) => typeof item === "string" && parseColor(item) && !sameColor(item, entry));
  return [entry, ...rest].slice(0, limit);
}

export function readRecent(storage, key) {
  try {
    const parsed = JSON.parse(storage?.getItem(`qs-recent-colors:${key}`) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string" && parseColor(item)).slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

export function writeRecent(storage, key, list) {
  try {
    storage?.setItem(`qs-recent-colors:${key}`, JSON.stringify(list.slice(0, RECENT_LIMIT)));
    return true;
  } catch {
    return false;
  }
}

export function commitText(text, { format, alpha }) {
  const color = parseColor(text);
  if (!color) return { error: "Enter a valid color" };
  if (!alpha && (color.a ?? 1) < 1) return { value: formatColor({ ...color, a: 1 }, format ?? colorFormat(text), { alpha: false }) };
  return { value: formatColor(color, format ?? colorFormat(text), { alpha }) };
}
