export const LEGAL_ACCEPTANCE_EVENT = "legal-acceptance-request";
export const ACCEPTANCE_REQUIRED = "legal_acceptance_required";

export function requestLegalAcceptance(documents, target = typeof window === "undefined" ? null : window) {
  if (!target || !Array.isArray(documents) || documents.length === 0) return Promise.resolve(false);
  return new Promise((resolve) => {
    const event = new CustomEvent(LEGAL_ACCEPTANCE_EVENT, { detail: { documents, resolve }, cancelable: true });
    target.dispatchEvent(event);
    if (!event.defaultPrevented) resolve(false);
  });
}

export async function legalFetch(input, init, { request = fetch, ask = requestLegalAcceptance } = {}) {
  const response = await request(input, init);
  if (response.status !== 409) return response;
  let data = null;
  try {
    data = await response.clone().json();
  } catch {
    return response;
  }
  if (data?.code !== ACCEPTANCE_REQUIRED || !Array.isArray(data.documents)) return response;
  const accepted = await ask(data.documents);
  return accepted ? request(input, init) : response;
}
