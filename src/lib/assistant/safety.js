import { MAX_HISTORY_ITEM_LENGTH, MAX_HISTORY_TURNS } from "./config.js";

/**
 * Strip ASCII control characters (except newline/tab) and normalize whitespace length.
 */
export function sanitizeText(value, maxLen = 400) {
  const cleaned = String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\r\n/g, "\n")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

/**
 * Mask any 10+ digit number (phone numbers, UTRs, Aadhaar, account numbers, etc.)
 * before sending user text to OpenRouter. Allows normal short numbers like room 101,
 * years like 2026, or policy numbers like 48h / 30 days.
 */
export function maskLongNumbers(text) {
  const raw = String(text ?? "");
  // Match optional +country prefix followed by digit runs separated only by single space/dash,
  // and replace only when total digits >= 10.
  return raw.replace(/(?:\+\d{1,3}[\s-]?)?\d(?:[\s-]?\d){9,}/g, (match) => {
    const digitCount = (match.match(/\d/g) || []).length;
    if (digitCount < 10) return match;
    // Do not mask simple ISO dates like 2026-01-15 (8 digits anyway, extra safety guard)
    if (/^\d{4}-\d{2}-\d{2}$/.test(match.trim())) return match;
    return "[NUMBER_REDACTED]";
  });
}

/**
 * Prepare a user message for outbound OpenRouter payload.
 */
export function sanitizeUserMessageForModel(text, maxLen = 600) {
  return maskLongNumbers(sanitizeText(text, maxLen));
}

/**
 * Truncate & sanitize prior conversation history turns rather than rejecting long old turns.
 * Only "user" and "assistant" roles are permitted; callers validate role strictly with Zod.
 */
export function normalizeHistoryForModel(history = []) {
  if (!Array.isArray(history) || history.length === 0) return [];
  const recent = history.slice(-MAX_HISTORY_TURNS);
  return recent
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => {
      const base = sanitizeText(m.content, MAX_HISTORY_ITEM_LENGTH);
      return {
        role: m.role,
        content: m.role === "user" ? maskLongNumbers(base) : base,
      };
    })
    .filter((m) => m.content.length > 0);
}

/**
 * Strip raw URLs (http/https/www) and markdown link destinations from model replies so
 * the assistant physically cannot emit invented URLs.
 */
export function stripUrlsFromReply(text) {
  return String(text ?? "")
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.|\/)[^)]+\)/gi, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\bwww\.\S+/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Specific multi-word / emergency phrase detector across English, Hinglish, Hindi, and Gujarati.
 * Intentionally avoids single common words like "help", "gas", "bijli", "paani", or "police"
 * to prevent false positives on "bijli ka bill", "help me pay rent", "police verification status".
 */
const URGENT_PHRASES = [
  // English — fire, smoke, gas, electrical hazards
  /\b(?:fire\s+in|caught\s+fire|on\s+fire|house\s+fire|room\s+fire|short\s+circuit|electric(?:al)?\s+shock|got\s+shocked|electrocut(?:ed|ion)|gas\s+leak(?:ing)?|gas\s+smell|smell(?:s|ing)?\s+(?:of\s+)?gas|spark(?:s|ing)?\s+(?:from|in|out)|switchboard\s+spark|wire\s+burning|smoke\s+in\s+(?:the\s+)?room|heavy\s+smoke|fire\s+brigade)\b/i,
  // English — flooding / burst pipe / ceiling collapse
  /\b(?:burst\s+pipe|pipe\s+burst|water\s+flooding|room\s+(?:is\s+)?flooded|floor\s+(?:is\s+)?flooded|ceiling\s+fall(?:ing|en)|ceiling\s+collaps(?:e|ed|ing)|water\s+near\s+(?:the\s+)?switch)\b/i,
  // English — medical / personal safety / lockout emergency
  /\b(?:medical\s+emergency|call\s+(?:an\s+)?ambulance|need\s+(?:an\s+)?ambulance|unconscious|not\s+breathing|chest\s+pain|severe\s+injury|bleeding\s+heavily|locked\s+out|stuck\s+(?:in(?:side)?\s+)?(?:the\s+)?(?:lift|elevator|bathroom|room)|trapped\s+inside|break[\s-]?in|someone\s+broke\s+in|intruder\s+in|feel(?:ing)?\s+unsafe\s+right\s+now|call\s+(?:the\s+)?police|need\s+police|real\s+emergency|it(?:'s|\s+is)\s+an\s+emergency|urgent\s+emergency)\b/i,

  // Hinglish (Roman Hindi) — specific emergency phrases
  /\b(?:aag\s+lag(?:i|a|e|ne)?|dhua\s+nikal|gas\s+leak|gas\s+ki\s+badboo|gas\s+badboo|bijli\s+ka\s+(?:shock|jhatka)|current\s+lag(?:a|i|ne)?|spark\s+nikal|switchboard\s+jal|taar\s+jal|pipe\s+phat|paani\s+bhar\s+gaya|paani\s+bhar\s+raha|room\s+mein\s+paani\s+bhar|bahar\s+lock\s+ho|andar\s+band\s+ho|andar\s+phas|lift\s+mein\s+phas|ambulance\s+bula|hospital\s+le\s+chalo|emergency\s+hai|chori\s+ho\s+gayi|police\s+bula(?:o|ni)?|jaldi\s+madad\s+chahiye|bachao)\b/i,

  // Hindi (Devanagari) — specific emergency phrases
  /(?:आग\s*लग|धुआं\s*निकल|धुआँ\s*निकल|गैस\s*लीक|गैस\s*की\s*बदबू|शॉर्ट\s*सर्किट|बिजली\s*का\s*झटका|करंट\s*लग|स्पार्क\s*निकल|तार\s*जल|पाइप\s*फट|पानी\s*भर\s*गया|कमरे\s*में\s*पानी\s*भर|लिफ्ट\s*में\s*फंस|अंदर\s*फंस|बाहर\s*लॉक|एम्बुलेंस\s*बुला|मेडिकल\s*इमरजेंसी|इमरजेंसी\s*है|चोरी\s*हो\s*गई|पुलिस\s*बुला|जल्दी\s*मदद|बचाओ)/,

  // Gujarati — specific emergency phrases
  /(?:આગ\s*લાગ|ધુમાડો\s*નીકળ|ગેસ\s*લીક|ગેસની\s*વાસ|શોર્ટ\s*સર્કિટ|વીજળીનો\s*ઝટકો|કરંટ\s*લાગ|સ્પાર્ક\s*થ|વાયર\s*બળ|પાઇપ\s*ફાટ|પાણી\s*ભરાઈ\s*ગયું|રૂમમાં\s*પાણી\s*ભરા|લિફ્ટમાં\s*ફસા|અંદર\s*ફસા|બહાર\s*લોક|એમ્બ્યુલન્સ\s*બોલા|ઇમરજન્સી\s*છે|ચોરી\s*થઈ|પોલીસ\s*બોલા|તાત્કાલિક\s*મદદ|બચાવો)/,
];

export function detectUrgentSafetyIssue(text) {
  const normalized = sanitizeText(text, 600);
  if (!normalized) return false;
  return URGENT_PHRASES.some((pattern) => pattern.test(normalized));
}

/**
 * Wrap untrusted free text (notices, tickets) explicitly as data for the model.
 */
export function wrapUntrustedText(text, maxLen = 240) {
  return sanitizeText(text, maxLen);
}
