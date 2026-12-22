// Cursor pagination for the public API. Lists are newest first, ordered by (createdAt, id) descending; a cursor names
// the last item of a page, so the next page starts right after it even when new items arrive in between. Cursors are
// opaque to clients (base64url JSON) and checked when they come back.

export const DEFAULT_PAGE = 25;
export const MAX_PAGE = 100;

export function encodeCursor(item) {
  return Buffer.from(JSON.stringify({ t: new Date(item.createdAt).toISOString(), i: String(item.id) }), "utf8").toString("base64url");
}

/** { value } with { createdAt, id }, { value: null } when there is no cursor, or { error }. */
export function decodeCursor(text) {
  if (text == null || text === "") return { value: null };
  if (typeof text !== "string" || text.length > 200 || !/^[A-Za-z0-9_-]+$/.test(text)) return { error: "Invalid cursor" };
  try {
    const parsed = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
    const createdAt = new Date(parsed?.t);
    if (typeof parsed?.t !== "string" || Number.isNaN(createdAt.getTime()) || typeof parsed?.i !== "string" || !parsed.i || parsed.i.length > 64) {
      return { error: "Invalid cursor" };
    }
    return { value: { createdAt, id: parsed.i } };
  } catch {
    return { error: "Invalid cursor" };
  }
}

/** The page size asked for: 1 to MAX_PAGE, DEFAULT_PAGE when absent. */
export function pageLimit(value) {
  if (value == null || value === "") return { value: DEFAULT_PAGE };
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > MAX_PAGE) return { error: `limit must be a whole number from 1 to ${MAX_PAGE}` };
  return { value: number };
}

/** The Prisma filter for items after a cursor in (createdAt desc, id desc) order. */
export const afterCursor = (cursor) =>
  cursor ? { OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] } : {};

export const PAGE_ORDER = Object.freeze([{ createdAt: "desc" }, { id: "desc" }]);

const newerFirst = (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

/**
 * One page from rows fetched with take: limit + 1 (from one list, or several lists merged, each already after the
 * cursor): the first `limit` in order, whether there are more, and the cursor of the last one.
 */
export function pageOf(rows, limit) {
  const sorted = [...rows].sort(newerFirst);
  const data = sorted.slice(0, limit);
  const more = sorted.length > limit;
  return { data, hasMore: more, nextCursor: more && data.length ? encodeCursor(data.at(-1)) : null };
}

/** A time filter value: ISO 8601 or Unix seconds. */
export function timeParam(value, name) {
  if (value == null || value === "") return { value: null };
  const text = String(value).trim();
  const date = /^\d{1,12}$/.test(text) ? new Date(Number(text) * 1000) : new Date(text);
  if (Number.isNaN(date.getTime())) return { error: `${name} must be an ISO 8601 time or Unix seconds` };
  return { value: date };
}
