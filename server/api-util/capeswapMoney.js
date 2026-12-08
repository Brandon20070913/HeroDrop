/**
 * CapeSwap money: the server's side.
 *
 * The numbers are in src/config/configMoney.js and the math in src/util/capeswapMoneyCore.js,
 * which the website reads too. This file turns them into an order's price lines:
 *
 * - No buyer fee: while the buyer fee in configMoney.js is 0, Console's customer commission is
 *   never used, so no buyer fee line is ever made.
 * - One discount per order: Gold member savings or the grand opening discount, whichever saves
 *   more (a tie goes to the grand opening).
 * - The discount is never more than CapeSwap's fee on the order, so the buyer always pays at
 *   least what the seller gets and the seller's money never changes.
 *
 * Who is Gold and whether the grand opening applies are decided by the server only
 * (heroDropGold.js and heroDropPromo.js). Nothing the browser sends is read here.
 */
const { types } = require('sharetribe-flex-sdk');
const moneySettings = require('../../src/config/configMoney');
const core = require('../../src/util/capeswapMoneyCore');
const {
  calculateLineTotal,
  calculateTotalForCustomer,
  calculateTotalForProvider,
} = require('./lineItemHelpers');

const { Money } = types;

// The buyer's "Gold member savings (3%)" line. It lowers what the buyer pays only.
const LINE_ITEM_GOLD_SAVINGS = 'line-item/gold-member-savings';
// The buyer's "Grand opening discount" line (the same code as before, so old orders still read).
const LINE_ITEM_GRAND_OPENING_DISCOUNT = 'line-item/grand-opening-discount';
// The lines a discount is worked out from: the item price. Shipping is never discounted.
// (CapeSwap has no offers today; an accepted offer's price line would count the same way.)
const ITEM_LINE_CODES = ['line-item/item', 'line-item/offer'];

/**
 * The buyer commission to hand to the line item maker: Console's, only while the settings
 * allow a buyer fee. With a buyer fee of 0 this is always null, so no buyer fee line exists.
 *
 * @param {Object?} customerCommission from Console
 * @param {Object?} settings defaults to src/config/configMoney.js
 * @returns {Object|null}
 */
const customerCommissionToUse = (customerCommission, settings = moneySettings) =>
  core.allowsBuyerFee(settings) ? customerCommission || null : null;

/**
 * The item price of an order in cents (price times quantity), from its price lines.
 *
 * @param {Array<Object>} lineItems
 * @returns {number}
 */
const itemTotalInCents = lineItems => {
  const itemLine = (lineItems || []).find(item => ITEM_LINE_CODES.includes(item.code));
  return itemLine ? calculateLineTotal(itemLine).amount : 0;
};

/**
 * CapeSwap's fee on an order in cents: what the buyer pays minus what the seller gets.
 *
 * @param {Array<Object>} lineItems the order's lines before any discount
 * @returns {number}
 */
const feeInOrderInCents = lineItems => {
  const payin = calculateTotalForCustomer(lineItems).amount;
  const payout = calculateTotalForProvider(lineItems).amount;
  return Math.max(0, payin - payout);
};

/**
 * The one discount line of an order, if it gets one.
 *
 * @param {Array<Object>} lineItems the order's normal lines (item, shipping, commissions)
 * @param {string} currency for example 'USD'
 * @param {Object} buyer what the server found out about the buyer
 * @param {boolean} buyer.isGold a Gold member (heroDropGold.fetchIsGoldBuyer)
 * @param {boolean} buyer.grandOpening the grand opening was accepted (heroDropPromo)
 * @param {Object?} settings defaults to src/config/configMoney.js
 * @returns {Array<Object>} no line or one line
 */
const discountLineItems = (lineItems, currency, buyer = {}, settings = moneySettings) => {
  const itemTotal = itemTotalInCents(lineItems);
  if (itemTotal <= 0) {
    return [];
  }
  const { kind, amountInCents } = core.chooseDiscount(settings, {
    itemTotalInCents: itemTotal,
    feeInCents: feeInOrderInCents(lineItems),
    isGold: buyer.isGold === true,
    grandOpening: buyer.grandOpening === true,
  });
  if (!kind || amountInCents <= 0) {
    return [];
  }

  const discountLine = {
    code: kind === 'gold' ? LINE_ITEM_GOLD_SAVINGS : LINE_ITEM_GRAND_OPENING_DISCOUNT,
    unitPrice: new Money(amountInCents, currency),
    quantity: -1,
    includeFor: ['customer'],
  };

  // A safety check that can only fail if the rules above were broken: Sharetribe needs the
  // buyer to pay more than 0 and at least what the seller gets.
  const all = [...lineItems, discountLine];
  const payin = calculateTotalForCustomer(all).amount;
  const payout = calculateTotalForProvider(all).amount;
  return payin > 0 && payin >= payout ? [discountLine] : [];
};

/**
 * @param {Array<Object>} lineItems
 * @param {string} code
 * @returns {boolean}
 */
const hasLine = (lineItems, code) => (lineItems || []).some(item => item.code === code);

module.exports = {
  LINE_ITEM_GOLD_SAVINGS,
  LINE_ITEM_GRAND_OPENING_DISCOUNT,
  customerCommissionToUse,
  itemTotalInCents,
  feeInOrderInCents,
  discountLineItems,
  hasLine,
};
