export const SETUP_PARAM = "setup";

// A link that opens a guided setup flow on the page that hosts it.
export function setupHref(path, flow, params = {}) {
  const query = new URLSearchParams({ ...params, [SETUP_PARAM]: flow });
  return `${path}?${query.toString()}`;
}
