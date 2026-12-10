/**
 * CapeSwap trust rebuild (1-6): public questions and answers on a listing.
 *
 * Shared by the server (which alone writes them) and the website (which reads them).
 *
 * Where they live (owner's OK, 2026-12-10):
 *   - listing metadata "capeswapQuestions": the public list, newest first:
 *       [{ id, q, at, a?, aAt? }]   q = question, a = answer, at and aAt = ISO times
 *     Only CapeSwap's server can write listing metadata, so nobody can change a question or
 *     answer someone else wrote, and only the seller's answer is saved as an answer.
 *   - listing privateData "capeswapQuestionAskers": { <question id>: <asker's user ID> }.
 *     Private data is read only by the seller and the server, so the public never sees who
 *     asked. The seller sees the asker with their buyer badges.
 *
 * Contact details are hidden before anything is saved (hideContactDetails): phone numbers,
 * emails, links and social handles become "[hidden]"; a sentence that still points off
 * CapeSwap after that (a number in words, "zelle me", "text me") is hidden whole. The words
 * typed are never stored anywhere.
 *
 * A plain CommonJS file, so the server can read it without a build step.
 */
const settings = require('../config/configCapeSwapTrust');
const { findOffsite } = require('./capeswapDealBlockerCore');

const QUESTIONS_KEY = 'capeswapQuestions';
const ASKERS_KEY = 'capeswapQuestionAskers';
const HIDDEN = '[hidden]';
const QUESTION_ID = /^q[a-z0-9]{8,24}$/;

const rules = () => settings.questions || {};

// The "publicQuestions" switch in configCapeSwapTrust.js
const isPublicQuestionsOn = () => settings.switches?.publicQuestions === true;

// ================ Hiding contact details ================ //

// name@site.com, also "name (at) site (dot) com". "name at gmail dot com" is found by the
// deal blocker's words below, and its sentence is hidden whole.
const EMAIL = /[a-z0-9._%+-]+(?:@|\s*[([]at[)\]]\s*)[a-z0-9-]+(?:(?:\.|\s*[([]dot[)\]]\s*)[a-z0-9-]+)+/gi;
const URL_LIKE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const BARE_DOMAIN = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|gg|biz|xyz|me|ly|co|us|info|app|link|co\.uk)(?:\/[^\s<>"']*)?/gi;
// @name (a dot only inside the name, so "@name. Thanks" keeps the "Thanks")
const HANDLE = /(^|[^a-z0-9._%+-])@[a-z0-9](?:[a-z0-9_]|\.(?=[a-z0-9_])){2,29}/gi;
// 7 or more digits, with spaces, dots, dashes or brackets between them
const PHONE = /(?:\+?\d[\s().-]*){7,}\d?/g;

const hostOf = text => {
  const m = /^(?:https?:\/\/)?(?:www\.)?([^/\s?#]+)/i.exec(text);
  return m ? m[1].toLowerCase() : '';
};
const isAllowedHost = (text, allowedHosts) => {
  const host = hostOf(text);
  return allowedHosts.some(h => host === h || host.endsWith(`.${h}`));
};

// Sentences, each with its own end mark and the spaces after it
const sentencesOf = text => text.match(/[^.!?\n]+[.!?\n]*\s*|[.!?\n]+\s*/g) || [];

/**
 * Hide phone numbers, emails, links and handles. A sentence that still points off CapeSwap is
 * hidden whole; if the text as a whole still does (a trick spread over sentences), all of it.
 *
 * @param {string} text
 * @param {Object?} options
 * @param {Array<string>?} options.allowedLinkHosts links to these sites stay
 * @returns {{ text: string, hidden: boolean }}
 */
const hideContactDetails = (text, { allowedLinkHosts = [] } = {}) => {
  const original = typeof text === 'string' ? text : '';
  const hosts = allowedLinkHosts.map(h => `${h}`.toLowerCase());
  const keepAllowed = match => (isAllowedHost(match, hosts) ? match : HIDDEN);
  let masked = original
    .replace(EMAIL, HIDDEN)
    .replace(URL_LIKE, keepAllowed)
    .replace(BARE_DOMAIN, keepAllowed)
    .replace(HANDLE, (match, before) => `${before}${HIDDEN}`)
    .replace(PHONE, match => (match.replace(/\D/g, '').length >= 7 ? HIDDEN : match));

  const check = part =>
    findOffsite(part.split(HIDDEN).join(' '), { allowedLinkHosts: hosts }).blocked;
  if (check(masked)) {
    // Sentence by sentence: keep the ones that are fine
    masked = sentencesOf(masked)
      .map(sentence => (check(sentence) ? `${HIDDEN} ` : sentence))
      .join('')
      .trim();
    if (check(masked)) {
      masked = HIDDEN;
    }
  }
  // "[hidden] [hidden]" reads as one
  masked = masked.replace(/\[hidden\](?:[\s,;:/|&+-]*\[hidden\])+/g, HIDDEN);
  return { text: masked, hidden: masked !== original };
};

// ================ Text ================ //

/**
 * The text as it is saved: spaces tidied, at most 2 line breaks in a row, cut to the length.
 */
const cleanText = (text, maxLength) =>
  (typeof text === 'string' ? text : '')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLength);

/**
 * What's wrong with a question or an answer: 'empty', 'short' or 'long', or null.
 */
const textError = (text, maxLength, minLength = 3) => {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) {
    return 'empty';
  }
  if (trimmed.length < minLength) {
    return 'short';
  }
  return trimmed.length > maxLength ? 'long' : null;
};

// ================ The list ================ //

const isIsoTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const isText = value => typeof value === 'string' && value.trim().length > 0;

/**
 * The saved list, checked item by item, newest question first. Anything not well formed is
 * left out.
 *
 * @param {Object?} metadata the listing's metadata
 * @returns {Array<{ id, q, at, a?, aAt? }>}
 */
const savedQuestionsOf = metadata => {
  const saved = metadata?.[QUESTIONS_KEY];
  return (Array.isArray(saved) ? saved : [])
    .filter(item => item && QUESTION_ID.test(item.id) && isText(item.q) && isIsoTime(item.at))
    .map(item => ({
      id: item.id,
      q: item.q,
      at: item.at,
      ...(isText(item.a) && isIsoTime(item.aAt) ? { a: item.a, aAt: item.aAt } : {}),
    }))
    .sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
};

/**
 * The list as the page shows it.
 *
 * @returns {Array<{ id, question, askedAt, answer, answeredAt }>}
 */
const questionsOf = metadata =>
  savedQuestionsOf(metadata).map(item => ({
    id: item.id,
    question: item.q,
    askedAt: item.at,
    answer: item.a || null,
    answeredAt: item.aAt || null,
  }));

const unansweredCountOf = metadata => savedQuestionsOf(metadata).filter(item => !item.a).length;

// Bytes once saved (a little over for some emoji, which is the safe side)
const sizeOf = value => {
  const text = JSON.stringify(value);
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
  }
  return bytes;
};

/**
 * Add a question. Past the most kept on a listing, the oldest answered ones drop off; when all
 * of them are still waiting for the seller, no more can be asked for now.
 *
 * @param {Object} params
 * @param {Array<Object>} params.list from savedQuestionsOf
 * @param {Object} params.askers { <question id>: <user ID> }
 * @param {string} params.askerId
 * @param {string} params.id the new question's ID
 * @param {string} params.question cleaned and with contact details hidden
 * @param {string} params.at ISO time
 * @returns {Object} { ok: true, list, askers } or { ok: false, error: 'open' | 'full' }
 */
const addQuestion = ({ list, askers, askerId, id, question, at }) => {
  const r = rules();
  const openByAsker = list.filter(item => !item.a && askers[item.id] === askerId).length;
  if (openByAsker >= r.maxOpenPerAsker) {
    return { ok: false, error: 'open' };
  }
  let next = [{ id, q: question, at }, ...list];
  // Too many, or too big for the listing's metadata: drop the oldest answered ones
  const tooMany = items => items.length > r.maxPerListing || sizeOf(items) > r.maxBytes;
  while (tooMany(next)) {
    const oldestAnswered = [...next].reverse().find(item => item.a);
    if (!oldestAnswered) {
      return { ok: false, error: 'full' };
    }
    next = next.filter(item => item !== oldestAnswered);
  }
  const keptIds = new Set(next.map(item => item.id));
  const nextAskers = Object.entries({ ...askers, [id]: askerId })
    .filter(([qid]) => keptIds.has(qid))
    .reduce((acc, [qid, uid]) => ({ ...acc, [qid]: uid }), {});
  return { ok: true, list: next, askers: nextAskers };
};

/**
 * The seller's answer. Each question is answered once.
 *
 * @returns {Object} { ok: true, list } or { ok: false, error: 'not-found' | 'answered' }
 */
const answerQuestion = ({ list, id, answer, at }) => {
  const item = list.find(q => q.id === id);
  if (!item) {
    return { ok: false, error: 'not-found' };
  }
  if (item.a) {
    return { ok: false, error: 'answered' };
  }
  return {
    ok: true,
    list: list.map(q => (q.id === id ? { ...q, a: answer, aAt: at } : q)),
  };
};

/**
 * The askers map as saved, with only well formed entries
 */
const askersOf = privateData => {
  const saved = privateData?.[ASKERS_KEY];
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return {};
  }
  return Object.entries(saved)
    .filter(([qid, uid]) => QUESTION_ID.test(qid) && typeof uid === 'string' && uid.length > 0)
    .reduce((acc, [qid, uid]) => ({ ...acc, [qid]: uid }), {});
};

/**
 * The text split around "[hidden]", for the page to draw the hidden parts as a label
 *
 * @returns {Array<{ hidden: boolean, text: string }>}
 */
const partsOf = text =>
  (typeof text === 'string' ? text : '')
    .split(/(\[hidden\])/)
    .filter(part => part.length > 0)
    .map(part => (part === HIDDEN ? { hidden: true, text: '' } : { hidden: false, text: part }));

module.exports = {
  QUESTIONS_KEY,
  ASKERS_KEY,
  HIDDEN,
  QUESTION_ID,
  isPublicQuestionsOn,
  hideContactDetails,
  cleanText,
  textError,
  savedQuestionsOf,
  questionsOf,
  unansweredCountOf,
  addQuestion,
  answerQuestion,
  askersOf,
  partsOf,
};
