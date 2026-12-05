export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 600;

const clone = (value) => JSON.parse(JSON.stringify(value));

export function getPath(object, path) {
  return path.split(".").reduce((node, key) => (node == null ? undefined : node[key]), object);
}

export function setPath(object, path, value) {
  const next = clone(object);
  const keys = path.split(".");
  let node = next;
  for (const key of keys.slice(0, -1)) {
    if (node[key] === null || typeof node[key] !== "object") node[key] = {};
    node = node[key];
  }
  node[keys.at(-1)] = value;
  return next;
}

export function createHistory(initial) {
  return { past: [], present: clone(initial), future: [], saved: JSON.stringify(initial), lastPath: null, lastAt: 0 };
}

export function editHistory(history, path, value, now = Date.now()) {
  if (JSON.stringify(getPath(history.present, path)) === JSON.stringify(value)) return history;
  const present = setPath(history.present, path, value);
  const coalesce = history.lastPath === path && now - history.lastAt < COALESCE_MS && history.past.length > 0;
  const past = coalesce ? history.past : [...history.past, history.present].slice(-HISTORY_LIMIT);
  return { ...history, past, present, future: [], lastPath: path, lastAt: now };
}

export function replaceHistory(history, value) {
  if (JSON.stringify(history.present) === JSON.stringify(value)) return history;
  return { ...history, past: [...history.past, history.present].slice(-HISTORY_LIMIT), present: clone(value), future: [], lastPath: null, lastAt: 0 };
}

export function undoHistory(history) {
  if (!history.past.length) return history;
  return { ...history, past: history.past.slice(0, -1), present: history.past.at(-1), future: [history.present, ...history.future], lastPath: null, lastAt: 0 };
}

export function redoHistory(history) {
  if (!history.future.length) return history;
  return { ...history, past: [...history.past, history.present], present: history.future[0], future: history.future.slice(1), lastPath: null, lastAt: 0 };
}

export function markSaved(history, value = history.present) {
  return { ...history, saved: JSON.stringify(value) };
}

export function isDirty(history) {
  return JSON.stringify(history.present) !== history.saved;
}
