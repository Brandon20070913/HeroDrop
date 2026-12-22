/**
 * CapeSwap protection suite, Phase 3.2: the delivery lock (PROTECT_DELIVERY_LOCK).
 *
 *   deliveryLockNote   what a bought label really asks the carrier for, kept on the order
 *   setWanted          the buyer or the seller asks for a signature on an order where it isn't
 *                      required
 */
const suite = require('../../../src/config/configProtectionSuite');
const { deliveryLockFor } = require('./orderGuards');

const KEY = suite.delivery.key;
const idOf = id => (typeof id === 'string' ? id : id?.uuid || null);

/**
 * @param {Object} tx the order
 * @param {Object} label the bought label ({ carrier, service, extras })
 * @returns {Object|null} a metadata patch, or null when the order has no delivery lock
 */
const deliveryLockNote = (tx, label, { env = process.env, now = new Date() } = {}) => {
  const lock = deliveryLockFor(tx, env);
  if (!lock.level) {
    return null;
  }
  const signature = label.extras?.signature || null;
  return {
    [KEY]: {
      ...(tx.attributes?.metadata?.[KEY] || {}),
      applied: {
        level: lock.level === 'required' ? 'required' : lock.signature ? 'asked-for' : 'none',
        carrier: label.carrier,
        service: label.service,
        signature,
        // Not offered by the label company (configProtectionSuite.js says why)
        noReroute: false,
        at: now.toISOString(),
      },
    },
  };
};

/**
 * Asks for the signature, or takes the wish back (only the person who asked can).
 *
 * @param {Object} params { client, tx, role: 'customer' or 'provider', wanted, env, now }
 * @returns {Promise<{ saved: Object }|{ problem: 'not-open'|'not-yours' }>}
 */
const setWanted = async ({ client, tx, role, wanted, env = process.env, now = new Date() }) => {
  const lock = deliveryLockFor(tx, env);
  if (lock.level !== 'offered' || lock.applied) {
    return { problem: 'not-open' };
  }
  if (!wanted && lock.wantedBy && lock.wantedBy !== role) {
    return { problem: 'not-yours' };
  }
  // The first person who asked stays the one who asked
  const saved = wanted
    ? lock.wantedBy
      ? tx.attributes.metadata[KEY]
      : { wanted: true, wantedBy: role, wantedAt: now.toISOString() }
    : { wanted: false };
  await client.post('transactions/update_metadata', {
    id: idOf(tx.id),
    metadata: { [KEY]: saved },
  });
  return { saved };
};

module.exports = { KEY, deliveryLockNote, setWanted };
