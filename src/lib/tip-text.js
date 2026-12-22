// Supporter names and messages are shown on stream and in Discord, so they are cleaned, kept short,
// refused when they carry links and masked when they contain slurs or swearing.

export const TIP_NAME_MAX = 32;
export const TIP_MESSAGE_MAX = 200;

export const LINK_ERROR = "Links are not allowed in your name or message.";

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const INVISIBLE =
  /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\u{e0000}-\u{e007f}]/gu;

export function cleanTipText(value) {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFKC")
    .replace(CONTROL, " ")
    .replace(INVISIBLE, "")
    .replace(/(\p{M}{2})\p{M}+/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export const textLength = (value) => [...value].length;

const TLDS =
  "com|net|org|io|gg|co|me|tv|xyz|ru|pl|de|uk|ly|app|dev|link|site|online|shop|store|info|biz|live|stream|fun|club|top|vip|cc|to|in|us|eu|fr|es|it|nl|br|cz|sk|be|ch|at|se|no|dk|fi|tk|ml|ga|cf|gq|ua|jp|tr|ro|hu|pt|ca|au|nz|lol|win|bet|cash|click|money|gift|art";

const LINK = new RegExp(
  [
    "[a-z][a-z0-9+.-]{1,20}:\\/\\/",
    "\\bwww\\s*\\.",
    "discord(?:app)?\\s*\\.\\s*(?:gg|com\\s*\\/\\s*invite)",
    `[\\p{L}\\p{N}-]+\\s*(?:\\.|\\(dot\\)|\\[dot\\])\\s*(?:${TLDS})(?![\\p{L}\\p{N}])`,
  ].join("|"),
  "iu"
);

export function hasLink(value) {
  return typeof value === "string" && LINK.test(value);
}

// "word" matches the whole word, "prefix" its start, "any" anywhere inside it. Letters may repeat,
// so "fuuuck" still matches; leetspeak and accents are folded before matching.
const BLOCKED = [
  ["fuck", "any"], ["fck", "word"], ["fuk", "word"], ["fukin", "prefix"], ["shit", "prefix"], ["bullshit", "any"], ["cunt", "prefix"],
  ["bitch", "any"], ["asshole", "any"], ["ass", "word"], ["dick", "word"], ["dickhead", "prefix"], ["cock", "word"],
  ["cocksucker", "any"], ["pussy", "word"], ["whore", "any"], ["slut", "prefix"], ["bastard", "prefix"],
  ["motherfuck", "any"], ["wanker", "prefix"], ["twat", "prefix"], ["porn", "prefix"],
  ["nigger", "any"], ["nigga", "any"], ["faggot", "any"], ["fag", "word"], ["fags", "word"], ["retard", "prefix"],
  ["tranny", "prefix"], ["kike", "word"], ["chink", "word"], ["spic", "word"], ["coon", "word"], ["paki", "word"],
  ["nazi", "prefix"], ["hitler", "prefix"], ["kys", "word"], ["killyourself", "any"],
  ["kurwa", "any"], ["kurwy", "any"], ["kurwi", "any"], ["skurw", "any"], ["chuj", "any"], ["chuja", "any"],
  ["huj", "word"], ["pierdol", "any"], ["pierdal", "any"], ["jebac", "any"], ["jeban", "any"], ["jebie", "any"],
  ["jebn", "any"], ["pizd", "any"], ["cipa", "word"], ["dziwka", "prefix"], ["cwel", "prefix"],
  ["szmata", "prefix"], ["debil", "prefix"], ["spierdal", "any"], ["zajeb", "any"],
  ["scheisse", "any"], ["scheise", "any"], ["fotze", "any"], ["hurensohn", "any"], ["wichser", "any"],
  ["arschloch", "any"], ["schlampe", "prefix"], ["missgeburt", "any"],
  ["puta", "word"], ["puto", "word"], ["putas", "word"], ["mierda", "any"], ["cabron", "prefix"], ["pendejo", "prefix"],
  ["joder", "any"], ["gilipollas", "any"], ["maricon", "prefix"],
  ["putain", "any"], ["merde", "any"], ["connard", "any"], ["salope", "any"], ["encule", "any"], ["pute", "word"],
  ["cazzo", "any"], ["stronzo", "any"], ["vaffanculo", "any"], ["puttana", "any"],
  ["caralho", "any"], ["porra", "word"], ["buceta", "any"], ["viado", "prefix"], ["arrombado", "any"],
  ["kut", "word"], ["klootzak", "any"], ["kanker", "prefix"], ["tering", "word"], ["hoer", "word"],
  ["kurva", "any"], ["pica", "word"], ["kokot", "any"], ["zmrd", "any"], ["picus", "any"],
  ["orospu", "any"], ["siktir", "any"], ["amk", "word"], ["yarrak", "any"],
  ["sukin", "any"],
  ["сука", "any"], ["блять", "any"], ["блядь", "any"], ["бля", "word"], ["хуй", "any"], ["хуе", "any"], ["хуя", "any"],
  ["пизд", "any"], ["ебат", "any"], ["ебан", "any"], ["ебал", "any"], ["уеб", "any"], ["мудак", "any"], ["підор", "any"], ["пидор", "any"],
  ["fitta", "word"], ["fitte", "word"], ["kuksuger", "any"], ["vittu", "any"], ["perkele", "any"],
  ["kurac", "any"], ["picsa", "any"], ["geci", "any"], ["pula", "word"], ["muie", "any"],
  ["くそ", "any"], ["ちんこ", "any"], ["まんこ", "any"], ["死ね", "any"],
];

const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", "@": "a", $: "s", "!": "i", "|": "l" };

function fold(word) {
  return word
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ß/g, "ss")
    .replace(/ł/g, "l")
    .replace(/[0134578@$!|]/g, (char) => LEET[char])
    .replace(/[^\p{L}]/gu, "");
}

const escape = (char) => char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const RULES = BLOCKED.map(([root, mode]) => {
  const body = [...fold(root)].map((char) => `${escape(char)}+`).join("");
  const pattern = mode === "word" ? `^${body}$` : mode === "prefix" ? `^${body}` : body;
  return new RegExp(pattern, "u");
});

const TOKEN = /[\p{L}\p{N}@$!|]*[\p{L}\p{N}](?:['’-][\p{L}\p{N}@$!|]*[\p{L}\p{N}])*/gu;

export function isBlockedWord(word) {
  const folded = fold(word);
  if (!folded) return false;
  return RULES.some((rule) => rule.test(folded));
}

const mask = (word) => {
  const chars = [...word];
  return chars[0] + "*".repeat(Math.max(chars.length - 1, 2));
};

// The text shown in public places: overlays, the goal widget and Discord announcements.
export function maskTipText(value) {
  if (typeof value !== "string" || !value) return value ?? null;
  let flagged = false;
  const text = value.replace(TOKEN, (word) => {
    if (!isBlockedWord(word)) return word;
    flagged = true;
    return mask(word);
  });
  return flagged ? text : value;
}

// The same folding the built-in list uses (case, accents and leetspeak), for a seller's own word list.
export const foldWord = (word) => fold(String(word ?? ""));

// Masks the words a seller listed for their overlays. A listed word hides the same word in any case or
// spelling; one of four letters or more also hides longer words that start with it ("spoil" hides "spoiler").
export function maskSellerWords(value, words) {
  if (typeof value !== "string" || !value || !words?.length) return value ?? null;
  const folded = words.map(foldWord).filter(Boolean);
  if (!folded.length) return value;
  return value.replace(TOKEN, (word) => {
    const token = fold(word);
    if (!token) return word;
    return folded.some((listed) => token === listed || (listed.length >= 4 && token.startsWith(listed))) ? mask(word) : word;
  });
}

export function isFlagged(value) {
  return typeof value === "string" && maskTipText(value) !== value;
}

export function parseSupporter({ name, message } = {}) {
  const cleanName = cleanTipText(name);
  const cleanMessage = cleanTipText(message);
  if (textLength(cleanName) > TIP_NAME_MAX) return { error: `Your name can be at most ${TIP_NAME_MAX} characters.` };
  if (textLength(cleanMessage) > TIP_MESSAGE_MAX) return { error: `Your message can be at most ${TIP_MESSAGE_MAX} characters.` };
  if (hasLink(cleanName) || hasLink(cleanMessage)) return { error: LINK_ERROR };
  return { value: { name: cleanName || null, message: cleanMessage || null } };
}

// Metadata is written by quickpay, but it is cleaned again before it is stored.
export function storedSupporter(meta) {
  const name = [...cleanTipText(meta?.tip_name)].slice(0, TIP_NAME_MAX).join("");
  const message = [...cleanTipText(meta?.tip_message)].slice(0, TIP_MESSAGE_MAX).join("");
  return {
    name: name && !hasLink(name) ? name : null,
    message: message && !hasLink(message) ? message : null,
  };
}

// Checkout metadata carries the supporter's name and message; the tip is created with the sale.
export function tipMetadata(supporter) {
  return { tip: "1", tip_name: supporter?.name ?? "", tip_message: supporter?.message ?? "" };
}

export function tipCreate(meta, sellerId) {
  if (meta?.tip !== "1" || !sellerId) return {};
  return { tip: { create: { sellerId, ...storedSupporter(meta) } } };
}
