/**
 * CapeSwap price help (fix #37): GET /api/capeswap/price-help?listingId=...
 *
 * For the seller's own listing (signed in), the CapeSwap sales of the same item number:
 * { ok, itemNumber: true|false, sales: { count, lowCents, highCents, middleCents } | { count } |
 * null }. Prices come only with 3 or more sales. No AI.
 */
const { getSdk, handleError } = require('../api-util/sdk');
const { types } = require('sharetribe-flex-sdk');
const { priceHelp } = require('../api-util/capeswapPriceHelp');
const { ITEM_NUMBER_FIELD } = require('../../src/util/capeswapExactItemCore');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sales = async (req, res) => {
  const listingId = `${req.query?.listingId || ''}`;
  if (!UUID_PATTERN.test(listingId)) {
    return res.status(400).json({ ok: false, error: 'bad-request' });
  }
  let listing;
  try {
    const sdk = getSdk(req, res);
    const shown = await sdk.ownListings.show({
      id: new types.UUID(listingId),
      'fields.listing': ['publicData'],
    });
    listing = shown?.data?.data;
  } catch (e) {
    const status = e?.status;
    if (status === 401 || status === 403) {
      return res.status(401).json({ ok: false, error: 'login' });
    }
    if (status === 404) {
      return res.status(404).json({ ok: false, error: 'not-found' });
    }
    return handleError(res, e);
  }
  const itemNumber = listing?.attributes?.publicData?.[ITEM_NUMBER_FIELD];
  const number =
    typeof itemNumber === 'string' || typeof itemNumber === 'number' ? `${itemNumber}`.trim() : '';
  if (!number) {
    return res
      .status(200)
      .set('Cache-Control', 'no-store')
      .json({ ok: true, itemNumber: false, sales: null });
  }
  const found = await priceHelp().salesFor(number);
  return res
    .status(200)
    .set('Cache-Control', 'no-store')
    .json({ ok: true, itemNumber: true, sales: found });
};

module.exports = { sales };
