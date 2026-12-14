import { DOCUMENTS, LANGUAGES, OWNER_MARKER, legalText } from "@/content/legal-v2";

// The legal documents are always live, so an unfinished edit must never ship.
// legal-pages.js runs assertLegalDocumentsFinal() when it loads, which fails `next build` and the tests.
export function unfinishedLegalDocuments() {
  const reasons = [];
  for (const [id, doc] of Object.entries(DOCUMENTS)) {
    if (doc.status !== "FINAL") reasons.push(`${id} is marked ${doc.status || "without a status"}`);
  }
  for (const lang of LANGUAGES) {
    if (JSON.stringify(legalText(lang) ?? null).includes(OWNER_MARKER)) reasons.push(`the ${lang} text still contains ${OWNER_MARKER}`);
  }
  return reasons;
}

export function assertLegalDocumentsFinal() {
  const reasons = unfinishedLegalDocuments();
  if (reasons.length) throw new Error(`The legal documents are not final: ${reasons.join("; ")}.`);
}
