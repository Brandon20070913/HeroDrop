const { getSdk, handleError } = require('../api-util/sdk');
const heroDropPromo = require('../api-util/heroDropPromo');
const capeswapDeals = require('../api-util/capeswapDeals');

/**
 * HeroDrop grand opening offer: the "Apply" button on the checkout page asks here whether
 * the signed-in buyer may use a promo code.
 *
 * The answer is { valid: true } or { valid: false, reason }, where reason is one of
 * 'invalid', 'expired', 'used', 'pending' or 'login'.
 *
 * This answer only decides what the checkout page shows. The same check runs again, on the
 * server, when the price is worked out and when the payment is requested
 * (initiate-privileged.js and transition-privileged.js), so skipping this call gains nothing.
 *
 * CapeSwap deals (22 features, 14 and 28): while seller codes or creator codes are switched
 * on, a code that is not the grand opening's is looked up as one of those, for the seller of
 * the listing in the request. More reasons can then come back: 'ended', 'usedUp', 'ownCode'.
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const checkDealsCode = async (sdk, code, { listingId, currentTransactionId }) => {
  if (typeof listingId !== 'string' || !UUID_PATTERN.test(listingId)) {
    return { valid: false, reason: heroDropPromo.REASON_INVALID };
  }
  try {
    const response = await sdk.listings.show(capeswapDeals.listingQuery(listingId));
    const listing = response.data.data;
    await capeswapDeals.resolveDeals({
      sdk,
      listing,
      author: capeswapDeals.sellerOf(listing, response.data.included),
      orderData: {},
      code,
      currentTransactionId,
      allowBundle: false,
    });
    return { valid: true };
  } catch (e) {
    if (heroDropPromo.isPromoError(e)) {
      return { valid: false, reason: e.data.heroDropPromoError };
    }
    throw e;
  }
};

module.exports = (req, res) => {
  const { code, transactionId, listingId } = req.body || {};
  const sdk = getSdk(req, res);

  const typedCode = typeof code === 'string' ? code : '';
  const currentTransactionId =
    typeof transactionId === 'string' ? transactionId : transactionId?.uuid;
  const dealsCode = capeswapDeals.codeForDeals(
    heroDropPromo.getRequestedPromoCode({ promoCode: code })
  );
  const check = dealsCode
    ? checkDealsCode(sdk, dealsCode, { listingId, currentTransactionId })
    : heroDropPromo.checkPromoForBuyer(sdk, typedCode, { currentTransactionId });

  check
    .then(result => {
      res
        .status(200)
        .json(result)
        .end();
    })
    .catch(e => {
      handleError(res, e);
    });
};
