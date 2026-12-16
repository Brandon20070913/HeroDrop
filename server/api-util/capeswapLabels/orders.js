/**
 * CapeSwap labels, Build 3: the order a label is for, read with the Integration API.
 *
 * The buyer's address (the order's protectedData.shippingDetails, from checkout) is used only to
 * make the label: it goes to the label company and nowhere else, and is never logged.
 */
const { idOf } = require('../capeswapFirsts/integration');
const core = require('../../../src/util/capeswapLabelsCore');

// The note on every shipment and label, so a price from one order can't buy another's label
const ORDER_NOTE_PREFIX = 'capeswap-order:';
const orderNote = txId => `${ORDER_NOTE_PREFIX}${txId}`;

const textOf = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/**
 * The order and its listing.
 *
 * @param {Object} client the Integration API client
 * @param {string} txId
 * @param {string?} include the order's people and listing to read along
 * @returns {Promise<{ tx: Object|null, listing: Object|null }>}
 */
const loadOrder = async (client, txId, include = 'provider,listing') => {
  const shown = await client.get('transactions/show', { id: txId, include });
  const tx = shown?.data || null;
  const listingId = idOf(tx?.relationships?.listing?.data?.id);
  const listing =
    (shown?.included || []).find(i => i?.type === 'listing' && idOf(i.id) === listingId) || null;
  return { tx, listing };
};

const sellerIdOf = tx => idOf(tx?.relationships?.provider?.data?.id);
const buyerIdOf = tx => idOf(tx?.relationships?.customer?.data?.id);

/**
 * The buyer's address, for the label company (address_to).
 */
const toAddressOf = tx => {
  const details = tx?.attributes?.protectedData?.shippingDetails || {};
  const a = details.address || {};
  const phone = core.cleanPhone(details.phoneNumber);
  return {
    name: textOf(details.name),
    street1: textOf(a.line1),
    street2: textOf(a.line2),
    city: textOf(a.city),
    state: textOf(a.state),
    zip: textOf(a.postalCode),
    country: 'US',
    ...(phone ? { phone } : {}),
  };
};

/**
 * The seller's "Ship from" address, for the label company (address_from). USPS refuses a
 * sender with no phone and email, so it carries the Ship from phone and the seller's account
 * email (only the label company and the carrier get them; nothing here is logged).
 *
 * @param {Object} shipFrom from shipFromOf
 * @param {Object?} contact { email: the seller's account email }
 */
const fromAddressOf = (shipFrom, { email = null } = {}) => ({
  name: shipFrom.name,
  street1: shipFrom.street1,
  street2: shipFrom.street2 || '',
  city: shipFrom.city,
  state: shipFrom.state,
  zip: shipFrom.zip,
  country: 'US',
  ...(shipFrom.phone ? { phone: shipFrom.phone } : {}),
  ...(typeof email === 'string' && email.trim() ? { email: email.trim() } : {}),
});

/**
 * Saves the label on the order (metadata, which only this server writes). Other metadata keys
 * stay as they are. Tries twice.
 *
 * @returns {Promise<boolean>}
 */
const saveLabelOnOrder = async (client, txId, label) => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await client.post('transactions/update_metadata', {
        id: txId,
        metadata: { [core.LABEL_KEY]: label },
      });
      return true;
    } catch (e) {
      // try once more
    }
  }
  return false;
};

module.exports = {
  ORDER_NOTE_PREFIX,
  orderNote,
  loadOrder,
  sellerIdOf,
  buyerIdOf,
  toAddressOf,
  fromAddressOf,
  saveLabelOnOrder,
};
