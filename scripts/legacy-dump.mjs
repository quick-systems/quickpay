export function statements(text) {
  const out = [];
  let cur = "";
  let quote = null;
  let esc = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (quote) {
      cur += ch;
      if (esc) esc = false;
      else if (ch === "\\" && quote !== "`") esc = true;
      else if (ch === quote) quote = null;
      continue;
    }

    if (ch === "-" && text[i + 1] === "-" && (i + 2 >= text.length || /\s/.test(text[i + 2]))) {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end;
      continue;
    }
    if (ch === "#") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end;
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 1;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === ";") {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }

  if (quote) throw new Error("The dump ends inside a quoted value");
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function splitTuples(blob) {
  const rows = [];
  let depth = 0;
  let cur = [];
  let quote = null;
  let esc = false;
  let between = "";

  for (const ch of blob) {
    if (esc) {
      cur.push(ch);
      esc = false;
      continue;
    }
    if (quote) {
      cur.push(ch);
      if (ch === "\\") esc = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (depth === 0) {
      if (ch === "(") {
        if (between.trim() !== "" && between.trim() !== ",") throw new Error("Unexpected text between rows");
        between = "";
        depth = 1;
        cur = [];
      } else {
        between += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      cur.push(ch);
      continue;
    }
    if (ch === "(") depth += 1;
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        rows.push(cur.join(""));
        continue;
      }
    }
    cur.push(ch);
  }

  if (depth !== 0 || quote) throw new Error("A row in the dump is not closed");
  if (between.trim() !== "") throw new Error("Unexpected text after the last row");
  return rows;
}

const UNESCAPE = { n: "\n", r: "\r", t: "\t", 0: "\0", Z: "\x1a" };

export function splitFields(row) {
  const out = [];
  let cur = "";
  let quote = null;
  let quoted = false;

  const push = () => {
    out.push({ value: quoted ? cur : cur.trim(), quoted });
    cur = "";
    quoted = false;
  };

  for (let i = 0; i < row.length; i += 1) {
    const ch = row[i];
    if (quote) {
      if (ch === "\\" && i + 1 < row.length) {
        i += 1;
        cur += UNESCAPE[row[i]] ?? row[i];
      } else if (ch === quote && row[i + 1] === quote) {
        i += 1;
        cur += ch;
      } else if (ch === quote) {
        quote = null;
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      quoted = true;
      continue;
    }
    if (ch === ",") {
      push();
      continue;
    }
    cur += ch;
  }
  if (quote) throw new Error("A value in the dump is not closed");
  push();
  return out;
}

const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const tableRef = (table) => `(?:\`${escapeRe(table)}\`|${escapeRe(table)}(?=[\\s(]))`;

export function columns(stmts, table) {
  const head = new RegExp(`^CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?${tableRef(table)}\\s*\\(`, "i");
  const create = stmts.find((stmt) => head.test(stmt));
  if (!create) return [];
  return [...create.matchAll(/^\s*`([^`]+)`\s+[a-z]/gim)].map((m) => m[1]);
}

export function rows(stmts, table) {
  const declared = columns(stmts, table);
  const head = new RegExp(
    `^INSERT\\s+INTO\\s+${tableRef(table)}\\s*(?:\\(([^)]*)\\)\\s*)?VALUES\\s*([\\s\\S]*)$`,
    "i"
  );
  const out = [];

  for (const stmt of stmts) {
    const match = head.exec(stmt);
    if (!match) continue;
    const cols = match[1] ? match[1].split(",").map((c) => c.trim().replace(/^`|`$/g, "")) : declared;
    if (!cols.length) throw new Error(`No column list for ${table}`);

    for (const tuple of splitTuples(match[2])) {
      const fields = splitFields(tuple);
      if (fields.length !== cols.length) {
        throw new Error(`A ${table} row has ${fields.length} values, expected ${cols.length}`);
      }
      const row = {};
      cols.forEach((c, i) => {
        const { value, quoted } = fields[i];
        row[c] = !quoted && value.toUpperCase() === "NULL" ? null : value;
      });
      out.push(row);
    }
  }
  return out;
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;
const SNOWFLAKE = /^\d{5,25}$/;
const USER_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const validEmail = (value) => typeof value === "string" && value.length <= 254 && EMAIL.test(value);

export const validGuildId = (value) => typeof value === "string" && SNOWFLAKE.test(value);

export const validUserId = (value) => typeof value === "string" && USER_ID.test(value);

export const foldName = (value) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").toLowerCase() : "");

export const foldEmail = (value) => (typeof value === "string" ? value.trim().toLowerCase() : "");

// Resolves a legacy website's owner. A legacy owner id is the only proof of ownership: a display name can be stale
// (a rename, a deleted users row) and then names whoever holds it now, so an owner found only by name comes back
// with byName set and the import leaves it for the operator to check. An id held by several legacy users is ambiguous.
export function ownersByName(users) {
  const byName = new Map();
  const byId = new Map();
  const repeatedIds = new Set();
  for (const u of users) {
    if (u.id) {
      const id = String(u.id);
      if (byId.has(id)) repeatedIds.add(id);
      byId.set(id, u);
    }
    const name = foldName(u.name);
    if (!name) continue;
    const holders = byName.get(name) ?? [];
    holders.push(u);
    byName.set(name, holders);
  }
  const resolve = (name, ownerId) => {
    const id = ownerId == null ? "" : String(ownerId).trim();
    if (id) {
      if (repeatedIds.has(id)) return { email: null, ambiguous: true };
      const owner = byId.get(id);
      if (!owner) return { email: null, ambiguous: false };
      return { email: foldEmail(owner.email) || null, ambiguous: false };
    }
    const holders = name ? byName.get(foldName(name)) : null;
    if (!holders) return { email: null, ambiguous: false };
    const people = new Set(holders.map((u) => foldEmail(u.email) || `id:${u.id}`));
    if (people.size > 1) return { email: null, ambiguous: true };
    return { email: foldEmail(holders[0].email) || null, ambiguous: false, byName: true };
  };
  return resolve;
}

export const legacyOwnerId = (website) =>
  [website?.owner_id, website?.user_id, website?.ownerId].find((value) => value != null && String(value).trim() !== "") ?? null;

export function userPlan(matches, legacyId, { deletionsExist = false } = {}) {
  if (matches.length > 1) return "ambiguous";
  const [match] = matches;
  if (match?.deletedAt || match?.deletionRequestedAt) return "deleted";
  if (match) return "update";
  if (legacyId?.deletedAt || legacyId?.deletionRequestedAt) return "deleted";
  if (legacyId) return "taken";
  if (deletionsExist) return "maybe_deleted";
  return "create";
}

export function guildPlan(existing) {
  if (!existing) return "create";
  return existing.name ? "keep" : "fill";
}

export function toOrigin(domain) {
  if (!domain) return null;
  const trimmed = String(domain).trim();
  if (!trimmed) return null;
  try {
    return new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`).origin;
  } catch {
    return null;
  }
}

export function websitePlan(existing, ownerId) {
  if (existing && existing.ownerId !== ownerId) return "conflict";
  return existing ? "update" : "create";
}
