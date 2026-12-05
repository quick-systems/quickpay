export const COOKIE_CHOICE_KEY = "qp-cookie-choice";
export const COOKIE_CHOICE_EVENT = "qp-cookie-choice-change";

export function readCookieChoice(storage, version) {
  try {
    const raw = storage?.getItem(COOKIE_CHOICE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (!value || value.version !== version || typeof value.analytics !== "boolean") return null;
    return value;
  } catch {
    return null;
  }
}

export function analyticsAllowed(storage, version) {
  return readCookieChoice(storage, version)?.analytics === true;
}

export function saveCookieChoice(storage, version, analytics, now = new Date()) {
  try {
    storage.setItem(COOKIE_CHOICE_KEY, JSON.stringify({ version, analytics: analytics === true, at: now.toISOString() }));
    return true;
  } catch {
    return false;
  }
}

export function clearCookieChoice(storage) {
  try {
    storage.removeItem(COOKIE_CHOICE_KEY);
    return true;
  } catch {
    return false;
  }
}
