/**
 * CapeSwap faster checkout (Build 1): the server address of the address check.
 *
 * POST /api/capeswap/checkout/address-check { street1, street2, city, state, zip }
 *
 * For a signed-in buyer, while CHECKOUT_FAST is on (404 while it is off). It asks the label
 * company (the one CapeSwap labels use) whether a US address is real and how the carrier writes
 * it. It runs only with the label company's TEST key (SHIPPO_API_TOKEN): without a usable key,
 * or when the label company does not answer, the answer is { checked: false } and checkout goes
 * on as if there were no check. It never stops a payment.
 *
 * Answers:
 *   { ok: true, checked: false }                       no check was made
 *   { ok: true, checked: true, valid: false }          the label company doesn't know the address
 *   { ok: true, checked: true, valid: true, suggestion: null }       fine as typed
 *   { ok: true, checked: true, valid: true, suggestion: { street1, street2, city, state, zip } }
 *     the carrier writes it differently in a way that matters (not just capitals, "Street" for
 *     "St" or the four extra digits of the ZIP code)
 *
 * The buyer's name and phone number are not sent. Nothing about the address is logged or saved.
 */
const configBuying = require('../../src/config/configCapeSwapBuying');
const { isBuyingOn } = require('../api-util/capeswapBuying/switches');
const { keyStatus } = require('../api-util/capeswapLabels/settings');
const { labelsShippo } = require('../api-util/capeswapLabels/setup');
const {
  createUserLimit,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const checkLimit = createUserLimit(configBuying.addressCheck);

const log = entry => {
  console.log(`[capeswap-checkout] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const text = (value, max) =>
  typeof value === 'string'
    ? value
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

// What the buyer typed, or null when there is not enough to check
const typedAddressOf = body => {
  const typed = {
    street1: text(body?.street1, 120),
    street2: text(body?.street2, 120),
    city: text(body?.city, 80),
    state: text(body?.state, 60),
    zip: text(body?.zip, 20),
  };
  return typed.street1 && typed.zip && (typed.city || typed.state) ? typed : null;
};

// The words carriers shorten, so "123 Main Street" and "123 MAIN ST" count as the same address
const SHORT_WORDS = {
  street: 'st',
  avenue: 'ave',
  av: 'ave',
  boulevard: 'blvd',
  road: 'rd',
  drive: 'dr',
  lane: 'ln',
  court: 'ct',
  place: 'pl',
  circle: 'cir',
  terrace: 'ter',
  highway: 'hwy',
  parkway: 'pkwy',
  square: 'sq',
  trail: 'trl',
  apartment: 'apt',
  suite: 'ste',
  building: 'bldg',
  floor: 'fl',
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
  northeast: 'ne',
  northwest: 'nw',
  southeast: 'se',
  southwest: 'sw',
};

const plain = value =>
  `${value == null ? '' : value}`
    .toLowerCase()
    .replace(/[.,#]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(word => SHORT_WORDS[word] || word)
    .join(' ');

// The first five digits of a ZIP code ("62701-1234" and "62701" are the same place to a buyer)
const zip5 = value => `${value == null ? '' : value}`.replace(/[^0-9]/g, '').slice(0, 5);

/**
 * Is the carrier's way of writing the address different in a way the buyer should see?
 */
const differsInAWayThatMatters = (typed, written) =>
  plain(typed.street1) !== plain(written.street1) ||
  plain(typed.street2) !== plain(written.street2) ||
  plain(typed.city) !== plain(written.city) ||
  // A state left empty and filled in by the carrier is not worth a question
  (typed.state !== '' && plain(typed.state) !== plain(written.state)) ||
  zip5(typed.zip) !== zip5(written.zip);

const pick = (answer, field, fallback) =>
  typeof answer?.[field] === 'string' && answer[field].trim() ? answer[field].trim() : fallback;

const addressCheck = async (req, res, { env = process.env, transport } = {}) => {
  if (!isBuyingOn('checkoutFast', env)) {
    return sendError(res, 'not-found');
  }
  const typed = typedAddressOf(req.body || {});
  if (!typed) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!checkLimit(res, who.userId)) {
    return null;
  }
  // Only with the label company's test key. A live key or no key: no check.
  if (keyStatus(env) !== 'ok') {
    return sendOk(res, { checked: false });
  }
  let answer;
  try {
    answer = await labelsShippo({ env, transport }).validateAddress(typed);
  } catch (e) {
    log({ event: 'address-check-skipped', reason: e?.code || 'no-answer' });
    return sendOk(res, { checked: false });
  }
  if (answer?.validation_results?.is_valid !== true) {
    return sendOk(res, { checked: true, valid: false, suggestion: null });
  }
  const written = {
    street1: pick(answer, 'street1', typed.street1),
    street2: typeof answer?.street2 === 'string' ? answer.street2.trim() : typed.street2,
    city: pick(answer, 'city', typed.city),
    state: pick(answer, 'state', typed.state),
    zip: pick(answer, 'zip', typed.zip),
  };
  return sendOk(res, {
    checked: true,
    valid: true,
    suggestion: differsInAWayThatMatters(typed, written) ? written : null,
  });
};

module.exports = { addressCheck, differsInAWayThatMatters, typedAddressOf };
