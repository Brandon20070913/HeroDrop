// CapeSwap: when an order is complete, in one sentence. The same sentence shows everywhere the
// site says it: the Customer Service page, the Seller help page, the CapeSwap Guarantee panel
// by the Buy button, the Seller Protection page and the rules Ask CapeSwap follows.
//
// Which sentence shows follows the order process the server runs:
// - launch basics Build 5 on (src/config/configLaunchBasics.js, id "payoutAfterDelivery", and
//   the order process with the "carrier delivered" step): ORDER_COMPLETES_AFTER_DELIVERY;
// - Build 5 off: ORDER_COMPLETES.
//
// The numbers come from the files the order process follows, so the sentence never says a
// different number from what really happens:
// - configPayoutAfterDelivery.js, afterDeliveryDays (the "P3D" in the order process)
// - configCapeSwapPayouts.js, autoReceivedDays (the "P14D" in the order process)
//
// The Fees and Returns and refunds pages are written in Console (Build > Content > Pages). They
// can't switch, so they carry the sentence of the order process that environment runs.
//
// (The file ends with "module.exports" on purpose: the server reads it too.)
const payouts = require('./configCapeSwapPayouts');
const afterDelivery = require('./configPayoutAfterDelivery');

// A number of days as the sentences write it: 1 day, 3 days
const days = n => (n === 1 ? '1 day' : `${n} days`);

// While Build 5 is on: complete when the buyer marks it received, or some days after the
// carrier's tracking shows it delivered; without that, some days after "marked shipped".
const ORDER_COMPLETES_AFTER_DELIVERY = `An order is complete when the buyer marks it received, or ${days(
  afterDelivery.afterDeliveryDays
)} after tracking shows it delivered, whichever comes first. If tracking never shows it delivered, it's complete ${days(
  payouts.autoReceivedDays
)} after the seller marks it shipped.`;

// While Build 5 is off: complete when the buyer marks it received, or some days after
// "marked shipped".
const ORDER_COMPLETES = `An order is complete when the buyer marks it received, or ${days(
  payouts.autoReceivedDays
)} after the seller marks it shipped, whichever comes first.`;

/**
 * The sentence for the rules that are on.
 *
 * @param {boolean} afterDeliveryOn true while launch basics Build 5 is on
 * @returns {string}
 */
const orderCompletesSentence = afterDeliveryOn =>
  afterDeliveryOn === true ? ORDER_COMPLETES_AFTER_DELIVERY : ORDER_COMPLETES;

module.exports = { ORDER_COMPLETES, ORDER_COMPLETES_AFTER_DELIVERY, orderCompletesSentence };
