import { normalizeText } from './queue.js';

// Starter list for French, English and Darija (Latin and Arabic script). Whole words only, to avoid false positives.
const BLOCKED = new Set(['pute', 'putain', 'salope', 'connard', 'connasse', 'encule', 'enculer', 'nique', 'niquer', 'ntm', 'fdp', 'batard', 'pd', 'fuck', 'fucking', 'fucker', 'bitch', 'cunt', 'whore', 'slut', 'nigger', 'nigga', 'faggot', 'zamel', 'zaml', '9ahba', 'qahba', 'kahba', '9a7ba', 'tabon', 'taboun', 'zebi', 'zebbi', 'قحبة', 'قحبه', 'زامل', 'طبون', 'زبي', 'شرموطة']);
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|ma|io|me|co|ly|fr)\b)/i;
const PHONE = /(?:\+?\d[\s.-]?){9,}/;

export function isInappropriate(text?: string | null) {
  if (!text) return false;
  if (LINK.test(text) || PHONE.test(text)) return true;
  return normalizeText(text).split(' ').some((w) => BLOCKED.has(w));
}
