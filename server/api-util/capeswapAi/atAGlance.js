/**
 * CapeSwap one-tap feature 14: Shipping and returns at a glance.
 *
 * The facts come from the listing's real settings, the seller's shop answers and CapeSwap's
 * shipping rules (src/util/capeswapAtAGlanceCore.js). The page shows them in plain words with
 * no AI at all. The AI only smooths that wording.
 *
 * The AI never sees the listing: it gets the facts alone (true, false, a number of days), so
 * nothing a seller writes can reach it. Every line it writes is checked against the facts:
 * it must keep the number of days, the price, "$500", and a "no" where the fact is no, and it
 * may add no other number. A line that fails the check is dropped and the plain line shows.
 *
 * The wording is kept by the facts, not by listing, so listings with the same settings share
 * it and a change to a listing's settings gives it fresh wording.
 */
const { callClaude } = require('./claudeClient');
const settings = require('./settings');
const { nullable } = require('./listingTools');

const LINE_IDS = ['ship', 'pickup', 'signature', 'international', 'returns'];
const MAX_LINE = 110;
const PRICE_TOKEN = '{price}';
const PRICE_KINDS = ['paid', 'free', 'unknown'];

const SCHEMA = {
  type: 'object',
  properties: LINE_IDS.reduce((all, id) => ({ ...all, [id]: nullable({ type: 'string' }) }), {}),
  required: LINE_IDS,
  additionalProperties: false,
};

const SYSTEM_RULES = [
  'You write the short lines of a CapeSwap listing page\'s "Shipping and returns" box, one line per fact you are given.',
  '',
  'Rules:',
  `- One plain, friendly sentence per fact, at most ${MAX_LINE} characters. Sentence case. No exclamation marks.`,
  '- Say only what the fact says. Add nothing: no carriers, no dates, no promises, no other numbers.',
  `- ship: say the item ships within the number of business days given. When price is "paid", write the token ${PRICE_TOKEN} exactly once where the shipping price goes (the page puts the price there). When price is "free", say shipping is free. When price is "unknown", say nothing about the price.`,
  '- pickup: say local pickup is available.',
  '- signature: say orders over $500 need a signature on delivery and are insured for the full price. Write "$500".',
  '- international: true means it ships outside the United States; false means it ships only within the United States. Write "United States" either way.',
  '- returns: true means the seller takes change-of-mind returns; false means the seller does not. Write "change-of-mind" either way.',
  '- Give null for a fact that is missing.',
  '- Never say an item is authentic, verified or genuine. Never mention the CapeSwap Guarantee: the page has its own line for it.',
].join('\n');

const NEGATION = /\b(no|not|only|never|doesn't|does not|don't|do not|isn't|won't)\b|n't\b/i;

/**
 * The facts the AI may see, from a browser's request. Anything else is dropped.
 *
 * @param {Object} raw { days, price, pickup, signature, international, returns }
 * @returns {Object|null} null when the facts make no sense
 */
const readFacts = raw => {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const yesNoOrNull = v => (v === true || v === false ? v : null);
  const days = raw.days === null || raw.days === undefined ? null : Number(raw.days);
  if (days !== null && !(Number.isInteger(days) && days >= 1 && days <= 3)) {
    return null;
  }
  const price = days === null ? null : PRICE_KINDS.includes(raw.price) ? raw.price : 'unknown';
  return {
    days,
    price,
    pickup: raw.pickup === true,
    signature: days !== null && raw.signature === true,
    international: days === null ? null : yesNoOrNull(raw.international),
    returns: yesNoOrNull(raw.returns),
  };
};

/**
 * The key the wording is kept by.
 */
const factsKey = facts =>
  JSON.stringify([
    facts.days,
    facts.price,
    facts.pickup,
    facts.signature,
    facts.international,
    facts.returns,
  ]);

/**
 * Which lines the facts call for.
 */
const wantedIds = facts =>
  LINE_IDS.filter(id => {
    if (id === 'ship') {
      return facts.days !== null;
    }
    if (id === 'pickup' || id === 'signature') {
      return facts[id] === true;
    }
    return facts[id] === true || facts[id] === false;
  });

const numbersIn = text => text.replace(PRICE_TOKEN, '').match(/\d+/g) || [];

/**
 * Checks one line against its fact. Returns the cleaned line, or null to use the plain one.
 */
const checkLine = (id, value, facts) => {
  if (typeof value !== 'string') {
    return null;
  }
  const line = value.replace(/\s+/g, ' ').trim();
  if (line.length < 8 || line.length > MAX_LINE) {
    return null;
  }
  if (/authentic|verified|genuine|guarantee|https?:|www\.|@|!/i.test(line)) {
    return null;
  }
  const priceTokens = line.split(PRICE_TOKEN).length - 1;
  const numbers = numbersIn(line);
  const has = re => re.test(line);

  if (id === 'ship') {
    const priceOk =
      facts.price === 'paid'
        ? priceTokens === 1
        : facts.price === 'free'
        ? priceTokens === 0 && has(/\bfree\b/i)
        : priceTokens === 0 && !has(/\bfree\b/i);
    const daysOk = numbers.length === 1 && Number(numbers[0]) === facts.days;
    return priceOk && daysOk && has(/business day/i) && !has(NEGATION) ? line : null;
  }
  if (priceTokens > 0) {
    return null;
  }
  if (id === 'pickup') {
    return numbers.length === 0 && has(/pick ?up/i) && !has(NEGATION) ? line : null;
  }
  if (id === 'signature') {
    const onlyLimit = numbers.length === 1 && numbers[0] === '500';
    return onlyLimit && has(/\$500\b/) && has(/signature/i) && has(/insur/i) && !has(NEGATION)
      ? line
      : null;
  }
  if (numbers.length > 0) {
    return null;
  }
  if (id === 'international') {
    if (!has(/United States/i)) {
      return null;
    }
    return facts.international
      ? !has(NEGATION) && has(/outside|international/i)
        ? line
        : null
      : has(NEGATION)
      ? line
      : null;
  }
  if (id === 'returns') {
    if (!has(/change-of-mind/i)) {
      return null;
    }
    return facts.returns === has(NEGATION) ? null : line;
  }
  return null;
};

/**
 * Keeps the lines that pass the check, for the facts that call for them.
 *
 * @returns {Object} { ship?, pickup?, signature?, international?, returns? }
 */
const checkLines = (answer, facts) =>
  wantedIds(facts).reduce((all, id) => {
    const line = checkLine(id, answer ? answer[id] : null, facts);
    return line ? { ...all, [id]: line } : all;
  }, {});

/**
 * The AI's wording for the facts. Only the facts are sent: no listing text.
 *
 * @returns {Promise<Object>} the lines that passed the check
 */
const smoothWording = async facts => {
  const wanted = wantedIds(facts);
  if (wanted.length === 0) {
    return {};
  }
  const given = wanted.reduce((all, id) => {
    if (id === 'ship') {
      return { ...all, ship: { businessDays: facts.days, price: facts.price } };
    }
    return { ...all, [id]: facts[id] };
  }, {});
  const answer = await callClaude({
    feature: 'atAGlance',
    system: SYSTEM_RULES,
    content: [{ type: 'text', text: `The facts:\n${JSON.stringify(given)}` }],
    maxTokens: 400,
    effort: 'low',
    schema: SCHEMA,
    timeoutMs: settings.TIMEOUTS_MS.atAGlance,
  });
  return checkLines(answer, facts);
};

module.exports = {
  readFacts,
  factsKey,
  wantedIds,
  checkLine,
  checkLines,
  smoothWording,
  PRICE_TOKEN,
  SYSTEM_RULES,
};
