/**
 * HeroDrop grand opening offer: the server's side.
 *
 * Everything that decides whether a buyer gets the discount, and how much, happens here.
 * The browser only asks. It cannot set the discount itself:
 * - the code, the last day, the percent and the cap come from src/config/heroDropPromo.js
 *   (which reads its numbers from src/config/configMoney.js),
 * - "first order only" is read from the buyer's own order history at Sharetribe,
 * - the discount line is written by the server, through a privileged transition
 *   (server/api-util/capeswapMoney.js: one discount per order, never more than CapeSwap's fee).
 */
const settings = require('../../src/config/heroDropPromo');
const core = require('../../src/util/heroDropPromoCore');
const { unitDivisor } = require('./currency');
const { calculateLineTotal } = require('./lineItemHelpers');
const { LINE_ITEM_GOLD_SAVINGS } = require('./capeswapMoney');

// What the buyer sees: "Grand opening discount -$10.50". It lowers what the buyer pays.
const LINE_ITEM_DISCOUNT = 'line-item/grand-opening-discount';
// The discounts that are for a buyer's first order: the grand opening and, when Creator codes
// (22 features, 28) is on, a creator's code (server/api-util/capeswapDeals/lines.js). A
// checkout that is open with one of them makes a second one wait.
const FIRST_ORDER_LINES = [LINE_ITEM_DISCOUNT, 'line-item/creator-code'];
// Old orders only. Before the money rules of December 2026 a discount could be larger than
// CapeSwap's fee, and this seller-only line said "CapeSwap owes the seller $7.50". New orders
// never get it: a discount is never more than CapeSwap's fee now.
const LINE_ITEM_OWED_TO_SELLER = 'line-item/herodrop-owes-seller';

// The key of the note saved on the order (in its protected data).
const PROTECTED_DATA_KEY = 'heroDropPromo';

// Reasons a code is not accepted. The checkout page has one message for each.
const REASON_INVALID = 'invalid';
const REASON_EXPIRED = 'expired';
const REASON_USED = 'used';
const REASON_PENDING = 'pending';
const REASON_LOGIN = 'login';
// The code is fine, but this order cannot take it (not a product order, or nothing to take off).
const REASON_NOT_APPLICABLE = 'notApplicable';
// The code is fine, but the buyer is a Gold member and Gold saves more on this order.
// An order gets one discount, so the Gold savings stay.
const REASON_GOLD_BETTER = 'goldBetter';

const ERROR_PREFIX = 'heroDropPromo/';
const MAX_CODE_LENGTH = 64;
// The buyer's orders are read 100 at a time. A first-time buyer has one short page.
const ORDERS_PER_PAGE = 100;
const MAX_ORDER_PAGES = 20;

// The two steps of the purchase process that set an order's price lines.
const REQUEST_PAYMENT_TRANSITIONS = [
  'transition/request-payment',
  'transition/request-payment-after-inquiry',
  // CapeSwap offers (Build 6): paying an accepted offer
  'transition/request-payment-for-offer',
  // Klarna at checkout (CHECKOUT_KLARNA): the buyer asks to pay with Klarna
  'transition/request-klarna-payment',
];
const CONFIRM_PAYMENT_TRANSITIONS = [
  'transition/confirm-payment',
  // CapeSwap offers (Build 6): the payment of an accepted offer
  'transition/confirm-offer-payment',
  // Build 6B: the same payment, made with the buyer's saved card
  'transition/autopay-offer',
  // Klarna at checkout (CHECKOUT_KLARNA): a Klarna payment, by the buyer or finished by
  // CapeSwap's server
  'transition/confirm-klarna-payment',
  'transition/operator-confirm-klarna-payment',
];
// An order that ended here got its money back in full.
const REFUNDED_TRANSITIONS = [
  'transition/cancel',
  'transition/auto-cancel',
  'transition/cancel-from-disputed',
  'transition/auto-cancel-from-disputed',
  'transition/decline',
  'transition/operator-decline',
  'transition/expire',
  // Sealed item protection (ext/sealed-protection): refunded after the return check
  'transition/refund-after-return-check',
  'transition/auto-refund-after-return-check',
  'transition/operator-refund-after-return',
  'transition/auto-refund-from-return-review',
];

/**
 * An error the checkout page can read: its statusText is "heroDropPromo/<reason>".
 *
 * @param {string} reason one of the REASON_ values
 * @returns {Error}
 */
const createPromoError = reason => {
  const statusText = `${ERROR_PREFIX}${reason}`;
  const error = new Error(statusText);
  error.status = 400;
  error.statusText = statusText;
  error.data = { heroDropPromoError: reason };
  error.isHeroDropPromoError = true;
  return error;
};

const isPromoError = error => !!error && error.isHeroDropPromoError === true;

/**
 * The promo code the checkout page sent with the order, if any.
 *
 * @param {Object?} orderData the "orderData" part of the request
 * @returns {string|null} the code as typed, or null when none was sent
 */
const getRequestedPromoCode = orderData => {
  const code = orderData ? orderData.promoCode : null;
  if (typeof code !== 'string' || code.trim() === '') {
    return null;
  }
  return code.trim().slice(0, MAX_CODE_LENGTH);
};

/**
 * Check the code itself: is it the offer's code, and is the offer running right now?
 * The moment is the server's own clock, not the buyer's.
 *
 * @param {string} code what the buyer typed
 * @param {Object?} options
 * @param {Date?} options.now the moment to check. Defaults to the current time
 * @param {Object?} options.promoSettings defaults to src/config/heroDropPromo.js
 * @returns {string|null} a reason the code is refused, or null when it is fine
 */
const codeProblem = (code, options = {}) => {
  const { now = new Date(), promoSettings = settings } = options;
  if (!core.matchesPromoCode(promoSettings, code)) {
    return REASON_INVALID;
  }
  const state = core.promoState(promoSettings, now);
  if (state === 'ended') {
    return REASON_EXPIRED;
  }
  // 'off': the switch is off or a setting cannot be read. Nobody should learn the code exists.
  return state === 'on' ? null : REASON_INVALID;
};

const hasDiscountLine = transaction => {
  const lineItems = transaction?.attributes?.lineItems || [];
  return lineItems.some(item => FIRST_ORDER_LINES.includes(item.code) && !item.reversal);
};

/**
 * Look at a buyer's earlier orders and say whether they may still use the code.
 *
 * - An order whose payment went through means this is not a first order: refused ("used").
 *   An order that was later cancelled and fully refunded does not count.
 * - A checkout with the code that is still waiting for its payment blocks a second one
 *   ("pending"), so two open checkouts cannot both get the discount.
 *
 * @param {Array<Object>} transactions the buyer's own orders, as the Marketplace API returns them
 * @param {string?} currentTransactionId the order being paid right now (it never counts against itself)
 * @returns {string|null} a reason the buyer is refused, or null when the buyer is a first-time buyer
 */
const buyerHistoryProblem = (transactions, currentTransactionId) => {
  let pending = false;

  for (const tx of transactions || []) {
    const id = tx?.id?.uuid;
    if (currentTransactionId && id === currentTransactionId) {
      continue;
    }
    const { lastTransition, transitions = [] } = tx?.attributes || {};
    const names = transitions.map(t => t.transition);
    const wasPaid = names.some(name => CONFIRM_PAYMENT_TRANSITIONS.includes(name));
    const wasRefunded = REFUNDED_TRANSITIONS.includes(lastTransition);

    if (wasPaid && !wasRefunded) {
      return REASON_USED;
    }
    if (REQUEST_PAYMENT_TRANSITIONS.includes(lastTransition) && hasDiscountLine(tx)) {
      pending = true;
    }
  }

  return pending ? REASON_PENDING : null;
};

/**
 * Read the buyer's own orders from Sharetribe and check them.
 *
 * @param {Object} sdk the SDK for the signed-in buyer (from getSdk)
 * @param {string?} currentTransactionId the order being paid right now
 * @returns {Promise<string|null>} a reason the buyer is refused, or null
 */
const fetchBuyerHistoryProblem = async (sdk, currentTransactionId) => {
  let pending = false;

  for (let page = 1; page <= MAX_ORDER_PAGES; page++) {
    let response;
    try {
      response = await sdk.transactions.query({
        only: 'order',
        perPage: ORDERS_PER_PAGE,
        page,
        'fields.transaction': ['lastTransition', 'transitions', 'lineItems'],
      });
    } catch (e) {
      if (e && (e.status === 401 || e.status === 403)) {
        // Not signed in: there is no order history to check, so no discount.
        return REASON_LOGIN;
      }
      throw e;
    }

    const transactions = response?.data?.data || [];
    const problem = buyerHistoryProblem(transactions, currentTransactionId);
    if (problem === REASON_USED) {
      return REASON_USED;
    }
    pending = pending || problem === REASON_PENDING;

    const totalPages = response?.data?.meta?.totalPages || 1;
    if (page >= totalPages || transactions.length === 0) {
      return pending ? REASON_PENDING : null;
    }
  }

  // More orders than this function reads: certainly not a first-time buyer.
  return REASON_USED;
};

/**
 * The full check, for the "Apply" button: the code, the date and the buyer.
 *
 * @param {Object} sdk the SDK for the signed-in buyer (from getSdk)
 * @param {string} code what the buyer typed
 * @param {Object?} options
 * @param {string?} options.currentTransactionId the order being paid right now
 * @param {string?} options.transition the step being taken. Only a payment request can carry the code
 * @param {Date?} options.now
 * @param {Object?} options.promoSettings
 * @returns {Promise<{valid: boolean, reason?: string}>}
 */
const checkPromoForBuyer = async (sdk, code, options = {}) => {
  const problemWithCode = codeProblem(code, options);
  if (problemWithCode) {
    return { valid: false, reason: problemWithCode };
  }
  const { transition } = options;
  if (transition && !REQUEST_PAYMENT_TRANSITIONS.includes(transition)) {
    return { valid: false, reason: REASON_NOT_APPLICABLE };
  }
  const problemWithBuyer = await fetchBuyerHistoryProblem(sdk, options.currentTransactionId);
  return problemWithBuyer ? { valid: false, reason: problemWithBuyer } : { valid: true };
};

/**
 * The same check for a price preview or a payment. It gives true, or stops the request with
 * an error the checkout page can read. A payment is never made at a different price than shown.
 *
 * @returns {Promise<boolean>} true when the discount may be given
 */
const assertPromoForBuyer = async (sdk, code, options = {}) => {
  const result = await checkPromoForBuyer(sdk, code, options);
  if (!result.valid) {
    throw createPromoError(result.reason);
  }
  return true;
};

/**
 * A code was sent and accepted, so the order must really carry the discount line.
 * If it does not, stop: the buyer must never be told "code applied" and then pay a price
 * without it. The checkout page then takes the code off and says why:
 * - the buyer is a Gold member and Gold saves more on this order ("goldBetter"),
 * - or the order cannot take it, for example nothing to take off ("notApplicable").
 *
 * @param {Array<Object>} lineItems the order's final price lines
 */
const assertDiscountLine = lineItems => {
  const lines = lineItems || [];
  if (lines.some(item => item.code === LINE_ITEM_DISCOUNT)) {
    return;
  }
  const goldWon = lines.some(item => item.code === LINE_ITEM_GOLD_SAVINGS);
  throw createPromoError(goldWon ? REASON_GOLD_BETTER : REASON_NOT_APPLICABLE);
};

const lineAmount = (lineItems, code) => {
  const line = (lineItems || []).find(item => item.code === code);
  return line ? Math.abs(calculateLineTotal(line).amount) : 0;
};

/**
 * The note about the offer that is saved on the order, so the owner can see it in Console
 * (Manage > Transactions > the order > Protected data).
 *
 * The amounts in it are a copy for reading. The price lines are what counts.
 *
 * An order without the discount gets no note, and a note a browser tried to send by itself
 * is taken out.
 *
 * @param {Object?} protectedData the protected data the checkout page sent
 * @param {Array<Object>} lineItems the order's final price lines
 * @param {Object?} promoSettings defaults to src/config/heroDropPromo.js
 * @returns {Object} {} when nothing needs to change, else { protectedData }
 */
const promoProtectedDataMaybe = (protectedData, lineItems, promoSettings = settings) => {
  const discount = lineAmount(lineItems, LINE_ITEM_DISCOUNT);
  const hasNoteFromBrowser =
    !!protectedData && Object.prototype.hasOwnProperty.call(protectedData, PROTECTED_DATA_KEY);

  if (discount <= 0 && !hasNoteFromBrowser) {
    return {};
  }

  const { [PROTECTED_DATA_KEY]: ignored, ...rest } = protectedData || {};
  if (discount <= 0) {
    return { protectedData: rest };
  }

  const discountLine = lineItems.find(item => item.code === LINE_ITEM_DISCOUNT);
  const currency = discountLine.unitPrice.currency;
  // "7.50 USD": the amount in the currency's own units (dollars), for reading in Console.
  const readable = amount => {
    try {
      const divisor = unitDivisor(currency);
      const decimals = String(divisor).length - 1;
      return `${(amount / divisor).toFixed(decimals)} ${currency}`;
    } catch (e) {
      // A currency this site has no table entry for. A note must never stop a checkout.
      return `${amount} ${currency} (in the smallest unit)`;
    }
  };

  return {
    protectedData: {
      ...rest,
      [PROTECTED_DATA_KEY]: {
        code: core.normalizeCode(promoSettings.code),
        discount: readable(discount),
        note: "The discount comes out of CapeSwap's fee. The seller is paid in full.",
      },
    },
  };
};

module.exports = {
  REQUEST_PAYMENT_TRANSITIONS,
  LINE_ITEM_DISCOUNT,
  LINE_ITEM_OWED_TO_SELLER,
  REASON_INVALID,
  REASON_EXPIRED,
  REASON_USED,
  REASON_PENDING,
  REASON_LOGIN,
  REASON_NOT_APPLICABLE,
  REASON_GOLD_BETTER,
  createPromoError,
  isPromoError,
  getRequestedPromoCode,
  codeProblem,
  buyerHistoryProblem,
  fetchBuyerHistoryProblem,
  checkPromoForBuyer,
  assertPromoForBuyer,
  assertDiscountLine,
  promoProtectedDataMaybe,
};
