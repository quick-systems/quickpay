import { PREVIEW_SCENES } from "@/lib/theme-previews";

const ORDER = PREVIEW_SCENES.map((scene) => scene.id);

export function galleryScenes(theme) {
  const previews = Array.isArray(theme?.previews) ? theme.previews.filter((item) => item && typeof item.url === "string" && item.url) : [];
  if (previews.length) return previews;
  if (typeof theme?.image === "string" && theme.image) return [{ scene: "cover", label: "Preview", url: theme.image, width: null, height: null }];
  return [];
}

export function coverPreview(theme) {
  return galleryScenes(theme)[0] ?? null;
}

export function sceneFor(theme, scene) {
  return galleryScenes(theme).find((item) => item.scene === scene) ?? null;
}

export function nextIndex(current, length, key) {
  if (!Number.isInteger(length) || length < 1) return null;
  const index = Number.isInteger(current) && current >= 0 && current < length ? current : 0;
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % length;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + length) % length;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  return null;
}

export function sceneUnion(...themes) {
  const seen = new Map();
  for (const theme of themes) {
    for (const item of galleryScenes(theme)) if (!seen.has(item.scene)) seen.set(item.scene, item.label);
  }
  const rank = (scene) => (ORDER.includes(scene) ? ORDER.indexOf(scene) : ORDER.length);
  return [...seen.entries()].map(([scene, label]) => ({ scene, label })).sort((a, b) => rank(a.scene) - rank(b.scene));
}

export function isPortrait(item) {
  return Boolean(item?.width && item?.height && item.height > item.width);
}

export function galleryPalettes(theme) {
  return Array.isArray(theme?.palettes) ? theme.palettes.filter((palette) => palette && typeof palette.id === "string") : [];
}

export function paletteCover(theme, paletteId) {
  if (!paletteId || paletteId === "default") return null;
  const palette = galleryPalettes(theme).find((item) => item.id === paletteId);
  const cover = Array.isArray(theme?.paletteCovers) ? theme.paletteCovers.find((item) => item?.palette === paletteId && typeof item.url === "string") : null;
  if (!palette || !cover) return null;
  return { scene: `palette-${paletteId}`, label: `${palette.name} palette`, url: cover.url, width: cover.width ?? null, height: cover.height ?? null };
}

export function knownPalette(theme, paletteId) {
  const list = galleryPalettes(theme);
  return list.some((palette) => palette.id === paletteId) ? paletteId : "default";
}

export const LIVE_PATH = "/shop/theme-preview/live";
const LIVE_THEME = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const LIVE_PALETTE = /^[a-z0-9][a-z0-9-]{0,23}$/;

export function livePreviewPath(themeId, palette = null) {
  if (typeof themeId !== "string" || !LIVE_THEME.test(themeId)) return null;
  const base = `${LIVE_PATH}/${themeId}`;
  return typeof palette === "string" && palette !== "default" && LIVE_PALETTE.test(palette) ? `${base}/${palette}` : base;
}
