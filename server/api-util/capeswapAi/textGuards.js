/**
 * CapeSwap AI features: checks on every text the AI writes, done in code so they hold even if
 * the AI slips or a listing tries to talk it into something.
 *
 * - No claim that an item is authentic, genuine or verified.
 * - No email addresses, phone numbers, links or deals outside CapeSwap.
 * - No invitation to ask or message the seller: CapeSwap has no private messages before a
 *   purchase. (Public questions go through the item page's "Questions and answers", which the
 *   page points to itself.)
 */

// Words that claim (or deny) authenticity. CapeSwap never says either.
const AUTHENTICITY = /\b(authentic\w*|genuine\w*|verified|verify|verification|legit\w*|certified authentic|counterfeit[- ]free|100% real|not a (fake|knock-?off|bootleg))\b/i;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|co|io|shop|store|me|ly|uk|ca)\b(?:\/\S*)?/gi;
// A run of digits, spaces and dashes; it counts as a phone number only with 10 or more digits,
// so set numbers (75192) and years (1989-2019) are left alone.
const DIGIT_RUN = /\+?\d[\d\s().-]{6,}\d/g;
const OFF_PLATFORM = /\b(pay ?pal|venmo|zelle|cash ?app|whats ?app|telegram|wechat|discord|snapchat|instagram|facebook|text me|call me|email me|e-mail me|dm me|message me (on|at|via)|contact me (on|at|via)|outside (of )?capeswap|off (of )?capeswap|off the site|off-site)\b/i;
// A sentence asking buyers to get in touch ("Ask if you'd like more views", "Message me with any
// questions"). CapeSwap has no private messages before a purchase (public questions and photo
// requests have their own place on the item page), so a listing never invites them.
const INVITES_CONTACT = /\b(?:(?:ask|message|contact|reach out|get in touch|write to|dm|inbox|e-?mail)\b[^.!?\n]*\b(?:me|us|the seller|if you|questions?|more (?:photos|pictures|pics|views|images))\b|let me know|feel free to|any questions|questions (?:are )?welcome|(?:happy|glad) to (?:send|take|share|answer|provide)|(?:more|extra|additional) (?:photos|pictures|pics|views|images) (?:are )?(?:available|on request|upon request))/i;

const isPhoneNumber = text => (text.match(/\d/g) || []).length >= 10;

const splitSentences = text =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);

/**
 * Does the text claim (or deny) that an item is authentic?
 */
const mentionsAuthenticity = text => AUTHENTICITY.test(`${text || ''}`);

/**
 * Does the text carry contact details or point to a deal outside CapeSwap?
 */
const mentionsContactOrOffPlatform = text => {
  const value = `${text || ''}`;
  EMAIL.lastIndex = 0;
  LINK.lastIndex = 0;
  const hasPhone = (value.match(DIGIT_RUN) || []).some(isPhoneNumber);
  return EMAIL.test(value) || LINK.test(value) || hasPhone || OFF_PLATFORM.test(value);
};

/**
 * Takes out email addresses, phone numbers and links, and drops sentences that point to deals
 * outside CapeSwap. Used on imported eBay descriptions and on what the AI writes.
 */
const removeContactDetails = text => {
  const value = `${text || ''}`
    .replace(EMAIL, '')
    .replace(LINK, '')
    .replace(DIGIT_RUN, match => (isPhoneNumber(match) ? '' : match));
  // Keep line breaks between paragraphs; drop only the sentences that point elsewhere.
  return value
    .split('\n')
    .map(line =>
      splitSentences(line)
        .filter(sentence => !OFF_PLATFORM.test(sentence))
        .join(' ')
    )
    .join('\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

/**
 * Does the text invite the buyer to ask, message or contact the seller?
 */
const invitesContact = text => INVITES_CONTACT.test(`${text || ''}`);

/**
 * Drops every sentence that invites the buyer to get in touch.
 */
const removeContactInvitations = text =>
  `${text || ''}`
    .split('\n')
    .map(line =>
      splitSentences(line)
        .filter(sentence => !invitesContact(sentence))
        .join(' ')
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * Drops every sentence that mentions authenticity.
 */
const removeAuthenticityClaims = text =>
  `${text || ''}`
    .split('\n')
    .map(line =>
      splitSentences(line)
        .filter(sentence => !mentionsAuthenticity(sentence))
        .join(' ')
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * A description the AI wrote, made safe to show.
 */
const cleanDescription = (text, maxLength = 3000) => {
  const cleaned = removeAuthenticityClaims(removeContactInvitations(removeContactDetails(text)));
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength).trim()}` : cleaned;
};

// The authenticity words with what usually goes in front of them ("100% authentic")
const AUTHENTICITY_PHRASE = new RegExp(
  `(?:\\b(?:100%|fully|guaranteed|certified|officially)\\s+)?${AUTHENTICITY.source}`,
  'gi'
);
// Small words a title shouldn't end on after it is cut short
const DANGLING = /(?:\s+(?:in|on|with|and|or|of|the|a|an|for|from|by|to|&|\+))+$/i;

/**
 * A title the AI wrote, made safe to show and cut to the form's 60 characters at a word break.
 */
const cleanTitle = (text, maxLength = 60) => {
  const words = removeContactDetails(text)
    .replace(AUTHENTICITY_PHRASE, ' ')
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean);
  let title = '';
  for (const word of words) {
    const next = title ? `${title} ${word}` : word;
    if (next.length > maxLength) {
      break;
    }
    title = next;
  }
  // Don't end on a dangling dash, comma or small word
  return title
    .replace(/[\s,;:–—-]+$/, '')
    .replace(DANGLING, '')
    .replace(/[\s,;:–—-]+$/, '')
    .trim();
};

module.exports = {
  mentionsAuthenticity,
  mentionsContactOrOffPlatform,
  invitesContact,
  removeContactDetails,
  removeContactInvitations,
  removeAuthenticityClaims,
  cleanDescription,
  cleanTitle,
};
