export const ADMIN_PAGE_SIZE = 10;

export const ADMIN_THEME_SORTS = Object.freeze([
  { value: "name", label: "Name" },
  { value: "added", label: "Newest first" },
  { value: "shops", label: "Most used" },
  { value: "status", label: "Status" },
]);

export const ADMIN_SUBMISSION_SORTS = Object.freeze([
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name", label: "Name" },
  { value: "status", label: "Status" },
]);

export const OPEN_REVIEW_STATUSES = Object.freeze(["submitted", "in_review", "approved", "merging", "merged", "merge_failed", "publishing", "publish_failed"]);

const THEME_STATUS_ORDER = { published: 0, hidden: 1, withdrawn: 2, retired: 3 };
const REVIEW_ORDER = { submitted: 0, in_review: 1, merge_failed: 2, approved: 3, merging: 4, merged: 5, publishing: 6, publish_failed: 7, error: 8, rejected: 9, published: 10, withdrawn: 11 };

const text = (value) => (typeof value === "string" ? value : "");
const time = (value) => {
  const parsed = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
};
const needleOf = (query) => text(query).trim().toLowerCase().slice(0, 80);

export function filterAdminThemes(themes, { query = "", status = "all", premium = "all", visibility = "all" } = {}) {
  const needle = needleOf(query);
  return (Array.isArray(themes) ? themes : []).filter((theme) => {
    if (status !== "all" && theme.status !== status) return false;
    if (premium === "pro" && !theme.proOnly) return false;
    if (premium === "free" && theme.proOnly) return false;
    if (visibility !== "all" && theme.visibility !== visibility) return false;
    if (needle) {
      const haystack = [theme.id, theme.name, theme.author, ...(Array.isArray(theme.tags) ? theme.tags : [])].map(text).join(" ").toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
}

export function sortAdminThemes(themes, sort = "name") {
  const list = [...(Array.isArray(themes) ? themes : [])];
  const byName = (a, b) => text(a.name).localeCompare(text(b.name)) || text(a.id).localeCompare(text(b.id));
  if (sort === "added") return list.sort((a, b) => time(b.addedAt) - time(a.addedAt) || byName(a, b));
  if (sort === "shops") return list.sort((a, b) => (Number(b.shops) || 0) - (Number(a.shops) || 0) || byName(a, b));
  if (sort === "status") return list.sort((a, b) => (THEME_STATUS_ORDER[a.status] ?? 9) - (THEME_STATUS_ORDER[b.status] ?? 9) || byName(a, b));
  return list.sort(byName);
}

export function filterAdminSubmissions(submissions, { query = "", status = "open" } = {}) {
  const needle = needleOf(query);
  return (Array.isArray(submissions) ? submissions : []).filter((item) => {
    if (status === "open" && !OPEN_REVIEW_STATUSES.includes(item.status)) return false;
    if (status !== "open" && status !== "all" && item.status !== status) return false;
    if (needle) {
      const author = item.author ?? {};
      const haystack = [item.id, item.name, item.slug, author.discordUsername, author.name, item.githubLogin, item.repo].map(text).join(" ").toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
}

export function sortAdminSubmissions(submissions, sort = "newest") {
  const list = [...(Array.isArray(submissions) ? submissions : [])];
  const byName = (a, b) => text(a.name).localeCompare(text(b.name)) || text(a.id).localeCompare(text(b.id));
  if (sort === "oldest") return list.sort((a, b) => time(a.createdAt) - time(b.createdAt) || byName(a, b));
  if (sort === "name") return list.sort(byName);
  if (sort === "status") return list.sort((a, b) => (REVIEW_ORDER[a.status] ?? 9) - (REVIEW_ORDER[b.status] ?? 9) || time(b.createdAt) - time(a.createdAt));
  return list.sort((a, b) => time(b.createdAt) - time(a.createdAt) || byName(a, b));
}

export function paginate(list, page = 1, size = ADMIN_PAGE_SIZE) {
  const items = Array.isArray(list) ? list : [];
  const perPage = Number.isInteger(size) && size > 0 ? size : ADMIN_PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(Math.max(1, Number.isInteger(page) ? page : 1), pages);
  const start = (current - 1) * perPage;
  return {
    items: items.slice(start, start + perPage),
    page: current,
    pages,
    total: items.length,
    from: items.length ? start + 1 : 0,
    to: Math.min(items.length, start + perPage),
  };
}

export function countByStatus(list) {
  const counts = {};
  for (const item of Array.isArray(list) ? list : []) counts[item.status] = (counts[item.status] ?? 0) + 1;
  return counts;
}

export function themeActionConfirm(theme, body) {
  const name = text(theme?.name) || text(theme?.id) || "this theme";
  const shops = Number(theme?.shops) || 0;
  const inUse = shops ? ` ${shops === 1 ? "1 shop uses" : `${shops} shops use`} it and keeps working.` : "";
  switch (body?.action) {
    case "hide":
      return { title: `Hide ${name}?`, text: `It disappears from the theme store.${inUse} You can restore it later.`, confirm: "Hide theme", danger: false };
    case "withdraw":
      return { title: `Withdraw ${name}?`, text: `It is removed from the catalogue and cannot be chosen again until restored.${inUse}`, confirm: "Withdraw theme", danger: true };
    case "restore":
      return { title: `Restore ${name}?`, text: "It becomes available in the theme store again with its current visibility.", confirm: "Restore theme", danger: false };
    case "set_premium":
      return body.proOnly
        ? { title: `Make ${name} Pro only?`, text: `Only Pro accounts can choose it.${shops ? " Shops on the free plan that use it fall back to the default look until they upgrade." : ""}`, confirm: "Make Pro only", danger: true }
        : { title: `Make ${name} free?`, text: "Every account can choose it.", confirm: "Make free", danger: false };
    case "set_visibility":
      if (body.visibility === "hidden") return { title: `Hide ${name} from everyone?`, text: `It is no longer offered, even by direct link.${inUse}`, confirm: "Set hidden", danger: true };
      if (body.visibility === "unlisted") return { title: `Unlist ${name}?`, text: "It leaves the store list but stays reachable by direct link.", confirm: "Set unlisted", danger: false };
      return { title: `List ${name} publicly?`, text: "It shows in the theme store for everyone.", confirm: "Set public", danger: false };
    default:
      return null;
  }
}
