import { suggestSlug } from "@/lib/product-pages";
import { BUTTON_NAME_MAX } from "@/lib/button-input";

// What a duplicated website product starts with: every setting of the original, under a new name and with its own
// page address. Quantity and schedule settings come along only when the plan includes them (a copy is a new product,
// so it does not inherit what the original keeps from a higher plan). The copy starts active and so takes a slot.

/** The copy's name: the original's with " (copy)", kept within the name limit. */
export function copyName(name) {
  const suffix = " (copy)";
  return `${String(name).slice(0, BUTTON_NAME_MAX - suffix.length)}${suffix}`;
}

/** The data to create the copy with. `slug` is the copy's page address, or null when the original has no page. */
export function duplicateData(source, { advanced = false, slug = null } = {}) {
  return {
    websiteId: source.websiteId,
    name: copyName(source.name),
    price: source.price,
    currency: source.currency,
    redirectUrl: source.redirectUrl ?? null,
    ...(source.tipSettings ? { tipSettings: source.tipSettings } : {}),
    description: source.description ?? null,
    imageUrl: source.imageUrl ?? null,
    pageEnabled: Boolean(source.pageEnabled && slug),
    pageSlug: slug,
    active: true,
    stockLimit: source.stockLimit ?? null,
    maxQuantity: advanced && !source.tipSettings ? source.maxQuantity ?? null : null,
    publishAt: advanced ? source.publishAt ?? null : null,
    unpublishAt: advanced ? source.unpublishAt ?? null : null,
    locale: source.locale ?? null,
  };
}

/** A page address for the copy, based on the original's name. */
export const copySlug = (source, random) => (source.pageSlug ? suggestSlug(source.name, random) : null);
