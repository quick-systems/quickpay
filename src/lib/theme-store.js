import { randomBytes } from "node:crypto";

export const THEME_ACTIONS = Object.freeze(["save_draft", "publish", "discard_draft", "save_variant", "delete_variant"]);

const isPlain = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function cleanName(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f<>`]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function planThemeAction(body, { current, sanitize, sanitizeVariants, maxVariants, nameMax = 40, now = new Date(), newId = () => `v_${randomBytes(8).toString("hex")}` }) {
  if (!isPlain(body) || !THEME_ACTIONS.includes(body.action)) return { status: 400, message: "Unknown action" };
  const variants = sanitizeVariants(current.variants);

  const checked = (input) => {
    const { theme, errors } = sanitize(input);
    return errors.length ? { status: 422, message: errors[0].message, errors } : { theme };
  };

  switch (body.action) {
    case "save_draft": {
      const result = checked(body.theme);
      if (result.status) return result;
      return { data: { draft: result.theme }, result: { draft: result.theme } };
    }
    case "publish": {
      let theme = null;
      if (body.theme !== undefined) {
        const result = checked(body.theme);
        if (result.status) return result;
        theme = result.theme;
      } else if (current.draft) {
        const result = checked(current.draft);
        if (result.status) return result;
        theme = result.theme;
      }
      if (!theme) return { status: 409, message: "There is nothing to publish yet. Save a draft first." };
      return { data: { draft: theme, published: theme, publishedAt: now }, result: { draft: theme, published: theme, publishedAt: now.toISOString() } };
    }
    case "discard_draft":
      return { data: { draft: null }, result: { draft: null } };
    case "save_variant": {
      const name = cleanName(body.name, nameMax);
      if (!name) return { status: 400, message: "Give the variant a name" };
      if (variants.length >= maxVariants) return { status: 409, message: `You can keep up to ${maxVariants} variants. Delete one first.` };
      const result = checked(body.theme);
      if (result.status) return result;
      const next = [...variants, { id: newId(), name, theme: result.theme }];
      return { data: { variants: next }, result: { variants: next } };
    }
    case "delete_variant": {
      if (typeof body.id !== "string") return { status: 400, message: "Unknown variant" };
      const next = variants.filter((variant) => variant.id !== body.id);
      if (next.length === variants.length) return { status: 404, message: "Unknown variant" };
      return { data: { variants: next }, result: { variants: next } };
    }
    default:
      return { status: 400, message: "Unknown action" };
  }
}
