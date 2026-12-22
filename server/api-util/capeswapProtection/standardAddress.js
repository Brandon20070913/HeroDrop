/**
 * CapeSwap protection suite, Phase 4.1: an address the way USPS writes it, so "12 Oak Street
 * Unit 5" and "12 OAK ST APT 5" are one address. The label company looks it up (its US address
 * check). Without CapeSwap labels, or when the check doesn't answer in time, only the address as
 * typed is compared (src/util/capeswapAntiScamCore.js already evens out the usual spellings).
 */
const core = require('../../../src/util/capeswapAntiScamCore');
const { labelsShippo, isLabelsOn } = require('../capeswapLabels/setup');

const WAIT_MS = 3000;
const REMEMBER_MS = 60 * 60 * 1000;
const REMEMBER_MAX = 1000;
const known = new Map(); // the typed address as one text => { at, address or null }

const askOnce = async (address, { env, transport }) => {
  const answer = await labelsShippo({ env, transport }).validateAddress({
    name: 'Address check',
    street1: `${address.line1 || ''}`.slice(0, 100),
    street2: `${address.line2 || ''}`.slice(0, 100),
    city: `${address.city || ''}`.slice(0, 60),
    state: `${address.state || ''}`.slice(0, 20),
    zip: `${address.postalCode || ''}`.slice(0, 10),
  });
  return answer?.validation_results?.is_valid === true && answer.street1
    ? { line1: answer.street1, line2: answer.street2 || '', postalCode: answer.zip || '' }
    : null;
};

/**
 * @param {Object} address { line1, line2, city, state, postalCode }
 * @returns {Promise<Object|null>} { line1, line2, postalCode }, or null. Never throws.
 */
const standardAddressOf = async (
  address,
  { env = process.env, transport, now = Date.now(), waitMs = WAIT_MS } = {}
) => {
  const typed = core.normalizedAddressOf(address);
  if (!typed || !isLabelsOn(env)) {
    return null;
  }
  const before = known.get(typed);
  if (before && now - before.at < REMEMBER_MS) {
    return before.address;
  }
  let timer = null;
  try {
    const late = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('slow')), waitMs);
    });
    const found = await Promise.race([askOnce(address, { env, transport }), late]);
    if (known.size >= REMEMBER_MAX) {
      known.clear();
    }
    known.set(typed, { at: now, address: found });
    return found;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * The addresses, and each of them again as USPS writes it.
 */
const withStandardAddresses = async (addresses = [], options) => {
  const usable = addresses.filter(a => core.normalizedAddressOf(a));
  const standard = await Promise.all(usable.map(a => standardAddressOf(a, options)));
  return [...usable, ...standard.filter(Boolean)];
};

const clearForTests = () => known.clear();

module.exports = { standardAddressOf, withStandardAddresses, clearForTests };
