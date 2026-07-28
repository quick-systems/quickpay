/**
 * Escapes user-supplied text before it goes into a popup's
 * dangerouslySetInnerHTML. Product, code and website names are
 * attacker-controllable, so interpolating them raw would be stored XSS.
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
