/**
 * CapeSwap Apple Pay and Google Pay on Stripe's Express Checkout Element
 * (CHECKOUT_WALLETS_EXPRESS): the button as the payment form uses it. The rules are in
 * capeswapWalletsExpressCore.js.
 */
import configBuying from '../config/configCapeSwapBuying';
import {
  expressButtonOptionsOf,
  expressElementsOptionsOf,
  walletOfExpressType,
  walletsOfExpress,
} from './capeswapWalletsExpressCore';

/**
 * Make Stripe's wallet button for one checkout. Nothing is paid or created at Stripe here: the
 * button only collects the buyer's approval. The payment it later confirms is the one
 * Sharetribe makes when the order is started.
 *
 * @param {Object} params
 * @param {Object} params.stripe the page's own Stripe.js object
 * @param {{ currency: string, total: { amount: number } }} params.total from walletTotalOf()
 * @param {string} params.account the seller's Stripe account, 'acct_…'
 * @param {string} params.marketplaceName the name next to the total in the wallet's sheet
 * @param {Function} params.onWallets (Array<'applePay'|'googlePay'>) => void. Which buttons
 *   Stripe drew. Called when Stripe knows, and again if that changes.
 * @param {Function} params.onPress ('applePay'|'googlePay'|null) => boolean. A press on a
 *   button: true opens the wallet's sheet, anything else keeps it closed. Stripe waits one
 *   second for the answer, so it has to come at once.
 * @param {Function} params.onConfirm (event) => void. The buyer approved in the sheet.
 * @param {Function} params.onCancel () => void. The sheet was closed.
 * @returns {Object|null} null: Stripe would not make a button for this order. Otherwise
 *   { elements, mount(el), unmount(), setTotal(total), amount(), currency(), focus(),
 *   destroy() }
 */
export const createExpressButton = ({
  stripe,
  total,
  account,
  marketplaceName,
  onWallets,
  onPress,
  onConfirm,
  onCancel,
}) => {
  const settings = configBuying.wallets.express;
  const options = expressElementsOptionsOf(total, account, settings);
  if (!stripe || !options) {
    return null;
  }

  let elements;
  let element;
  try {
    elements = stripe.elements(options);
    element = elements.create(
      'expressCheckout',
      expressButtonOptionsOf(marketplaceName, settings, configBuying.wallets.buttonHeight)
    );
  } catch (e) {
    // Stripe has no wallet payment for this order (a currency or a country without one)
    return null;
  }

  let amount = options.amount;
  let currency = options.currency;
  let mounted = false;
  let gone = false;
  let told = false;

  // A Stripe.js that does not know one of these events refuses the name: the others still work
  const listen = (name, handler) => {
    try {
      element.on(name, handler);
    } catch (e) {
      // No such event here
    }
  };

  listen('availablepaymentmethodschange', event => {
    told = true;
    if (!gone) {
      onWallets(walletsOfExpress(event));
    }
  });
  // "ready" says the same once, at the start. It only counts where the event above is missing.
  listen('ready', event => {
    if (!gone && !told) {
      onWallets(walletsOfExpress(event));
    }
  });
  listen('loaderror', () => {
    if (!gone && !told) {
      onWallets([]);
    }
  });
  listen('click', event => {
    let open = false;
    try {
      open = !gone && onPress(walletOfExpressType(event?.expressPaymentType)) === true;
    } catch (e) {
      open = false;
    }
    if (open) {
      event.resolve();
    } else if (typeof event?.reject === 'function') {
      event.reject();
    }
    // (without reject(), Stripe keeps the sheet closed by itself when resolve() never comes)
  });
  listen('confirm', event => {
    if (!gone) {
      onConfirm(event);
    }
  });
  listen('cancel', () => {
    if (!gone) {
      onCancel();
    }
  });

  return {
    // What the payment is confirmed with (stripe.confirmPayment({ elements, … }))
    elements,
    /**
     * @param {Element} el where the buttons are drawn
     * @returns {boolean} drawn there
     */
    mount: el => {
      if (gone || mounted || !el) {
        return mounted;
      }
      try {
        element.mount(el);
        mounted = true;
      } catch (e) {
        // Stripe could not draw here: the card form goes on as always
      }
      return mounted;
    },
    unmount: () => {
      if (mounted) {
        try {
          element.unmount();
        } catch (e) {
          // Stripe.js is already gone
        }
        mounted = false;
      }
    },
    /**
     * Keep the total in the wallet's sheet the same as the order total on the page.
     *
     * @param {{ currency: string, total: { amount: number } }?} next from walletTotalOf()
     * @returns {boolean} the button now has this total
     */
    setTotal: next => {
      if (gone || !next) {
        return false;
      }
      if (next.total.amount === amount && next.currency === currency) {
        return true;
      }
      try {
        elements.update({ amount: next.total.amount, currency: next.currency });
        amount = next.total.amount;
        currency = next.currency;
        return true;
      } catch (e) {
        // Stripe refused: a press on the button checks the total again and stays closed
        return false;
      }
    },
    amount: () => amount,
    currency: () => currency,
    // Put the keyboard on the button (the first one, when there are two)
    focus: () => {
      if (!gone && mounted && typeof element.focus === 'function') {
        try {
          element.focus();
        } catch (e) {
          // Nothing to focus yet
        }
      }
    },
    destroy: () => {
      gone = true;
      try {
        if (mounted) {
          element.unmount();
        }
        if (typeof element.destroy === 'function') {
          element.destroy();
        }
      } catch (e) {
        // Stripe.js is already gone: nothing to tidy up
      }
      mounted = false;
    },
  };
};
