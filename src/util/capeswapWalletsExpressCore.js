/**
 * CapeSwap Apple Pay and Google Pay on Stripe's Express Checkout Element
 * (CHECKOUT_WALLETS_EXPRESS): the button's rules, without a browser.
 *
 * It is the wallet button of Build 2 (capeswapWalletsCore.js), drawn by Stripe's newer element
 * instead of its older Payment Request Button. The rules of the button itself do not change:
 * only Apple Pay and Google Pay, on the page from the start, and a tap opens the wallet only
 * once the order has a complete shipping address. Those rules stay in capeswapWalletsCore.js.
 *
 * Stripe's pages for it:
 * https://docs.stripe.com/elements/express-checkout-element
 * https://docs.stripe.com/elements/express-checkout-element/migration
 */

const WALLETS = ['applePay', 'googlePay'];

// Stripe's name for the wallet a press or a payment came from -> the name used here
const WALLET_OF_TYPE = { apple_pay: 'applePay', google_pay: 'googlePay' };

/**
 * @param {string?} type Stripe's "expressPaymentType", e.g. 'apple_pay'
 * @returns {'applePay'|'googlePay'|null}
 */
export const walletOfExpressType = type => WALLET_OF_TYPE[type] || null;

/**
 * What Stripe is told about the payment the button will confirm. The payment itself is made
 * later, by Sharetribe's own Stripe action, when the order is started. Stripe confirms it with
 * this button only if what is said here is the same as that payment: the amount, the currency,
 * that the money is held first (captureMethod), that it is a card payment, and the seller's
 * account it is made on behalf of.
 *
 * @param {{ currency: string, total: { amount: number } }?} total from walletTotalOf()
 * @param {string?} account the seller's Stripe account, 'acct_…'
 * @param {Object} settings configCapeSwapBuying.wallets.express
 * @returns {Object|null} options for stripe.elements(); null while the total or the account
 *   is missing
 */
export const expressElementsOptionsOf = (total, account, settings) =>
  total && typeof account === 'string' && account.length > 0
    ? {
        mode: 'payment',
        amount: total.total.amount,
        currency: total.currency,
        captureMethod: settings.captureMethod,
        onBehalfOf: account,
        paymentMethodTypes: settings.paymentMethodTypes,
        appearance: { variables: { borderRadius: `${settings.borderRadius}px` } },
      }
    : null;

/**
 * How the button is drawn and what the wallet's sheet asks for. Apple Pay and Google Pay only:
 * everything else Stripe could draw here is switched off by name. The sheet is labelled with
 * the marketplace's name and never asks for a shipping address (that comes from the page).
 *
 * @param {string?} marketplaceName the name next to the total in the wallet's sheet
 * @param {Object} settings configCapeSwapBuying.wallets.express
 * @param {number} buttonHeight in pixels
 * @returns {Object} options for elements.create('expressCheckout', …)
 */
export const expressButtonOptionsOf = (marketplaceName, settings, buttonHeight) => ({
  paymentMethods: {
    ...WALLETS.reduce((all, name) => ({ ...all, [name]: settings.show?.[name] || 'auto' }), {}),
    // "never" wins: a name in both lists does not show
    ...(settings.never || []).reduce((all, name) => ({ ...all, [name]: 'never' }), {}),
  },
  buttonHeight,
  buttonType: settings.buttonType,
  buttonTheme: settings.buttonTheme,
  // One button under the other, each as wide as the form (a phone first)
  layout: { maxColumns: 1, overflow: 'never' },
  ...(typeof marketplaceName === 'string' && marketplaceName.trim()
    ? { business: { name: marketplaceName.trim() } }
    : {}),
  emailRequired: settings.emailRequired === true,
  billingAddressRequired: settings.billingAddressRequired === true,
  shippingAddressRequired: false,
  phoneNumberRequired: false,
});

/**
 * Which wallet buttons Stripe drew, from its "availablepaymentmethodschange" event (each name
 * with { available }) or its "ready" event (each name with true or false). Only Apple Pay and
 * Google Pay count.
 *
 * @param {Object?} event Stripe's event
 * @returns {Array<'applePay'|'googlePay'>} empty: this browser has no wallet
 */
export const walletsOfExpress = event => {
  const methods = event?.paymentMethods || event?.availablePaymentMethods || null;
  return WALLETS.filter(name => methods?.[name] === true || methods?.[name]?.available === true);
};

/**
 * Stripe's "confirm" event (the buyer approved the payment in the wallet's sheet), with the
 * complete() the rest of checkout already uses for a wallet payment. It works once.
 *
 * - 'fail': nothing was paid, and Stripe does not know yet (the order could not be started,
 *   the total changed). The wallet's sheet is told, so it closes with "not completed".
 * - 'success': Stripe took the payment and closes the sheet by itself.
 * - 'closed': Stripe itself refused (a declined card, details it would not take). It has shown
 *   that in the sheet already, so the sheet is told nothing more.
 *
 * @param {Object?} ev Stripe's event
 * @param {Function?} afterComplete called once, with the status
 * @returns {{ wallet: string|null, isCompleted: Function, complete: Function }}
 */
export const expressEventOf = (ev, afterComplete) => {
  let done = false;
  return {
    wallet: walletOfExpressType(ev?.expressPaymentType),
    isCompleted: () => done,
    complete: status => {
      if (done) {
        return;
      }
      done = true;
      if (status === 'fail' && typeof ev?.paymentFailed === 'function') {
        try {
          ev.paymentFailed({ reason: 'fail' });
        } catch (e) {
          // The sheet is already gone
        }
      }
      if (afterComplete) {
        afterComplete(status);
      }
    },
  };
};

// What the buyer is told next to the button when a wallet payment stops before Stripe is asked
// (the names of HeroDrop.checkoutWallets.problem.* in en.json). "cardOnly" is used for both of
// Stripe's buttons: the older Payment Request Button stops on the same orders.
export const EXPRESS_PROBLEM_NOT_STARTED = 'notStarted';
export const EXPRESS_PROBLEM_CARD_ONLY = 'cardOnly';

/**
 * An error that carries what the buyer is told next to the wallet button.
 *
 * @param {string} problem EXPRESS_PROBLEM_NOT_STARTED or EXPRESS_PROBLEM_CARD_ONLY
 * @param {string} message for the log
 * @returns {Error}
 */
export const expressProblemError = (problem, message) => {
  const error = new Error(message);
  error.capeswapWalletProblem = problem;
  return error;
};

/**
 * A payment that was set up to keep its card for later ("Save this card" was ticked when the
 * order was started with a typed card). A wallet's card is never saved, and Stripe confirms a
 * payment with this button only when both say the same about saving, so such an order is
 * finished with a card. The older Payment Request Button stops on such an order as well:
 * confirming it there would have Stripe keep the wallet's card.
 *
 * @param {Object?} paymentIntent Stripe's PaymentIntent, as the browser reads it
 * @returns {boolean}
 */
export const keepsCardForLater = paymentIntent => !!paymentIntent?.setup_future_usage;
