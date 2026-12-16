/**
 * CapeSwap labels, Build 2: is a seller's "Ship from" address a real United States address?
 *
 * The label company checks it (its address check), and only an address it says is valid is
 * saved. What is saved is the address as the label company wrote it back (for example
 * "123 MAIN ST"), so labels use the carrier's own spelling. Nothing here is logged.
 */
const { checkShipFrom } = require('../../../src/util/capeswapLabelsCore');

const pick = (answer, field, fallback) =>
  typeof answer?.[field] === 'string' && answer[field].trim() ? answer[field].trim() : fallback;

/**
 * @param {Object} shippo a label client (setup.js labelsShippo)
 * @param {Object} address from checkShipFrom (already the right shape)
 * @param {Date?} now
 * @returns {Promise<{ ok: true, address: Object }|{ ok: false, reason: string }>} reason:
 *   'address-not-found' (the label company says it isn't a real address) or 'not-us'
 * @throws {LabelError} when the label company doesn't answer
 */
const confirmShipFrom = async (shippo, address, now = new Date()) => {
  const answer = await shippo.validateAddress({
    name: address.name,
    street1: address.street1,
    street2: address.street2 || '',
    city: address.city,
    state: address.state,
    zip: address.zip,
    ...(address.phone ? { phone: address.phone } : {}),
  });
  if (answer?.validation_results?.is_valid !== true) {
    return { ok: false, reason: 'address-not-found' };
  }
  if (pick(answer, 'country', 'US').toUpperCase() !== 'US') {
    return { ok: false, reason: 'not-us' };
  }
  // The address as the label company wrote it, still checked against our own rules
  const written = checkShipFrom({
    name: address.name,
    phone: address.phone,
    street1: pick(answer, 'street1', address.street1),
    street2: typeof answer?.street2 === 'string' ? answer.street2 : address.street2,
    city: pick(answer, 'city', address.city),
    state: pick(answer, 'state', address.state),
    zip: pick(answer, 'zip', address.zip),
  });
  const saved = written.ok ? written.address : address;
  return { ok: true, address: { ...saved, checkedAt: now.toISOString() } };
};

module.exports = { confirmShipFrom };
