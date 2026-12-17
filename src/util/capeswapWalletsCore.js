/**
 * CapeSwap Apple Pay and Google Pay (Build 2): the wallet button's rules, without a browser.
 *
 * The button is Stripe's Payment Request Button, as in Sharetribe's guide. It shows only Apple
 * Pay or Google Pay, and only once the order has a complete shipping address.
 */

// What an order that is shipped cannot do without (the same fields the card form asks for)
const NEEDED_ADDRESS_FIELDS = [
  'recipientName',
  'recipientAddressLine1',
  'recipientPostal',
  'recipientCity',
  'recipientCountry',
];

const filled = value => typeof value === 'string' && value.trim().length > 0;

/**
 * Is the shipping address in the checkout form complete? (A saved address that was chosen, or a
 * typed one with no message left under any of its fields.)
 *
 * @param {Object?} values the form's values
 * @param {Object?} errors the form's messages by field name
 * @returns {boolean}
 */
export const shippingAddressReady = (values, errors) =>
  NEEDED_ADDRESS_FIELDS.every(field => filled(values?.[field])) &&
  !Object.keys(errors || {}).some(field => field.startsWith('recipient') && !!errors[field]);

/**
 * Which wallet this browser has, from Stripe's canMakePayment() answer. Only Apple Pay and
 * Google Pay count: Link and cards saved in the browser never show.
 *
 * @param {Object?} result e.g. { applePay: false, googlePay: true, link: false }
 * @returns {'applePay'|'googlePay'|null}
 */
export const walletOf = result =>
  result?.applePay === true ? 'applePay' : result?.googlePay === true ? 'googlePay' : null;

/**
 * The order total the wallet shows and charges, from the order's own total.
 *
 * @param {Object?} payinTotal Money: { amount (in cents), currency }
 * @param {string} label the name next to the amount in the wallet's sheet
 * @returns {{ currency: string, total: { label: string, amount: number } }|null}
 */
export const walletTotalOf = (payinTotal, label) =>
  Number.isInteger(payinTotal?.amount) && payinTotal.amount > 0 && filled(payinTotal?.currency)
    ? {
        currency: payinTotal.currency.toLowerCase(),
        total: { label, amount: payinTotal.amount },
      }
    : null;

/**
 * Stripe's "paymentmethod" event, with a complete() that works once. Whatever happens to the
 * order, the wallet's sheet is told exactly one time how it went.
 *
 * @param {Object} ev Stripe's event
 * @param {Function?} afterComplete called once the sheet was told
 * @returns {Object} { paymentMethod, complete, isCompleted }
 */
export const completeOnce = (ev, afterComplete) => {
  let done = false;
  return {
    paymentMethod: ev.paymentMethod,
    isCompleted: () => done,
    complete: status => {
      if (done) {
        return;
      }
      done = true;
      ev.complete(status);
      if (afterComplete) {
        afterComplete(status);
      }
    },
  };
};
