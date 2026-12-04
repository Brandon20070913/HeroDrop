const { getSdk, handleError } = require('../api-util/sdk');
const heroDropPromo = require('../api-util/heroDropPromo');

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
 */
module.exports = (req, res) => {
  const { code, transactionId } = req.body || {};
  const sdk = getSdk(req, res);

  const typedCode = typeof code === 'string' ? code : '';
  const currentTransactionId =
    typeof transactionId === 'string' ? transactionId : transactionId?.uuid;

  heroDropPromo
    .checkPromoForBuyer(sdk, typedCode, { currentTransactionId })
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
