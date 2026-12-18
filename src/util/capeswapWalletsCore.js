/**
 * CapeSwap Apple Pay and Google Pay (Build 2): the wallet button's rules, without a browser.
 *
 * The button is Stripe's Payment Request Button, as in Sharetribe's guide. It shows only Apple
 * Pay or Google Pay. It is on the page from the start; a tap opens the wallet only once the
 * order has what a press on Pay needs too (a complete shipping address first of all).
 */
import { usStateCodeOf, usesUsStates, usZipOk } from './capeswapUsStates';

// What an order that is shipped cannot do without. These are the fields the address form itself
// asks for (ShippingDetails.js): a test keeps this list and the form the same. The state is
// one of them for a US address (picked from the list in capeswapUsStates.js), and a US ZIP code
// needs 5 digits.
export const NEEDED_ADDRESS_FIELDS = [
  'recipientName',
  'recipientAddressLine1',
  'recipientPostal',
  'recipientCity',
  'recipientState',
  'recipientCountry',
];

// The card form's own fields. A wallet brings its card, the name on it and its billing address,
// so a wallet payment never waits for these.
const CARD_ONLY_FIELDS = [
  'name',
  'addressLine1',
  'addressLine2',
  'postal',
  'city',
  'state',
  'country',
];

const filled = value => typeof value === 'string' && value.trim().length > 0;
// A needed field that has what it needs: a US address has a state from the list ("CA" or
// "California") and a 5-digit ZIP code; an address in another country may leave its state
// empty and has any postal code
const hasNeeded = (values, field) => {
  const us = usesUsStates(values?.recipientCountry);
  if (field === 'recipientState') {
    return !us || !!usStateCodeOf(values?.recipientState);
  }
  if (field === 'recipientPostal' && us) {
    return usZipOk(values?.recipientPostal);
  }
  return filled(values?.[field]);
};
const withMessage = errors => Object.keys(errors || {}).filter(field => !!errors[field]);
const isAddressField = field => field.startsWith('recipient');

/**
 * The shipping address fields that are still empty or wrong. The rules are the address form's
 * own: a field counts when the form has a message for it, which is what a press on Pay goes
 * by. (A needed field with nothing in it counts even before the form has looked at it. So does
 * a US address without a state or with a ZIP code that is not 5 digits.)
 *
 * @param {Object?} values the form's values
 * @param {Object?} errors the form's messages by field name
 * @returns {Array<string>} field names, the ones with a message first
 */
export const missingAddressFields = (values, errors) => {
  const wrong = withMessage(errors).filter(isAddressField);
  const empty = NEEDED_ADDRESS_FIELDS.filter(
    field => !hasNeeded(values, field) && !wrong.includes(field)
  );
  return [...wrong, ...empty];
};

/**
 * Is the shipping address in the checkout form complete? (A saved address that was chosen, or a
 * typed one with no message left under any of its fields.)
 *
 * @param {Object?} values the form's values
 * @param {Object?} errors the form's messages by field name
 * @returns {boolean}
 */
export const shippingAddressReady = (values, errors) =>
  missingAddressFields(values, errors).length === 0;

/**
 * What still stands between a tap on the wallet button and the wallet's sheet: everything a
 * press on Pay waits for, except the card's own fields. The shipping address comes first.
 *
 * @param {Object} form
 * @param {Object?} form.values the form's values
 * @param {Object?} form.errors the form's messages by field name
 * @param {boolean} form.askShippingDetails the order is shipped and has no address yet
 * @returns {{ reason: 'address'|'fields', fields: Array<string> }|null} null: nothing is missing
 */
export const walletBlockOf = ({ values, errors, askShippingDetails }) => {
  const address = askShippingDetails ? missingAddressFields(values, errors) : [];
  if (address.length > 0) {
    return { reason: 'address', fields: address };
  }
  const others = withMessage(errors).filter(
    field => !isAddressField(field) && !CARD_ONLY_FIELDS.includes(field)
  );
  return others.length > 0 ? { reason: 'fields', fields: others } : null;
};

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
