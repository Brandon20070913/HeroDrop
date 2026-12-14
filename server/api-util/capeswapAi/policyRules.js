/**
 * CapeSwap AI features: the shipping and refund rules "Ask about this item" may use, in short.
 *
 * Taken from the site's "Shipping rules" and "Returns and refunds" pages (December 2026).
 * When those pages change in Console, change this text too, so answers stay true. Contact
 * details and links are left out on purpose: the answers never give any.
 *
 * The claim numbers come from src/config/configCapeSwapGuarantee.js (fix #23 of the "50 fixes"
 * job), like the Guarantee panel on the item page.
 */

const guarantee = require('../../../src/config/configCapeSwapGuarantee');
const payouts = require('../../../src/config/configCapeSwapPayouts');
const afterDelivery = require('../../../src/config/configPayoutAfterDelivery');
const { isLaunchBasicOn } = require('../capeswapLaunchBasics/switches');

const days = n => (n === 1 ? '1 day' : `${n} days`);

const SHIPPING_RULES = `CapeSwap shipping rules:
- Sellers ship every order themselves and set the shipping price on their listing. The shipping price is shown on the listing.
- Sellers ship within 3 business days of the order being paid, with tracking on every order. The buyer gets the tracking number when the order ships.
- Any order with an item price over $500 ships with signature confirmation and insurance for the full price.
- Packing: comics in a bag and board between two pieces of cardboard; graded slabs in bubble wrap inside a box; statues double boxed.
- Shipping outside the United States is the seller's choice, and the listing says so. On international orders the buyer pays any customs fees.
- If an order has not shipped after 3 business days, the buyer can ask CapeSwap support to cancel it for a full refund.
- If tracking shows no delivery 10 days after it shipped, the buyer reports it from the order page.`;

// When an order completes. Launch basics, Build 5 counts it from delivery while it is on.
const COMPLETES_LINE = `An order completes ${payouts.autoReceivedDays} days after the seller marks it shipped.`;
const COMPLETES_LINE_AFTER_DELIVERY = `An order completes ${days(
  afterDelivery.afterDeliveryDays
)} after tracking shows it delivered, or ${
  payouts.autoReceivedDays
} days after the seller marks it shipped if tracking never shows it delivered.`;

const refundRulesWith = completesLine => `CapeSwap refund rules (the CapeSwap Guarantee):
- The buyer gets a full refund if the item never arrives (tracking shows no delivery 10 days after it shipped), is fake or a bootleg, is not what the listing said (wrong item, damage that was not shown, or missing parts), or arrives broken. Except when it never arrived, the buyer sends the item back first and the seller pays the return shipping.
- A full refund is everything the buyer paid: the item price and the shipping. Buyers pay no CapeSwap fee.
- Problems are reported from the order page within ${days(
  guarantee.reportDays
)} of delivery, and before the buyer marks the order received. ${completesLine} A completed sale is final.
- A change of mind is not covered: if nothing is wrong with the item, the sale is final, unless the seller accepts returns and says so on the listing. Then the buyer pays the return shipping.
- CapeSwap does not do exchanges or partial refunds. Items paid for outside CapeSwap are not covered.`;

/**
 * The refund rules, with when an order completes under the rules that are on.
 *
 * @param {Object?} env the environment (tests)
 * @returns {string}
 */
const refundRules = (env = process.env) =>
  refundRulesWith(
    isLaunchBasicOn('payoutAfterDelivery', env) ? COMPLETES_LINE_AFTER_DELIVERY : COMPLETES_LINE
  );

const REFUND_RULES = refundRules();

// The short versions, for answers written in code
const RETURNS_SHORT =
  'If your item never arrives, arrives broken, is fake, or is not what the listing said, you get a full refund under the CapeSwap Guarantee. Every other sale is final unless the seller accepts returns.';

module.exports = { SHIPPING_RULES, REFUND_RULES, RETURNS_SHORT, refundRules };
