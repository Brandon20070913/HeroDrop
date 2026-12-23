/**
 * CapeSwap Apple Pay and Google Pay (Build 2): what the wallet button asks the server and
 * remembers in the browser. The rules are in capeswapWalletsCore.js.
 */
import configBuying from '../config/configCapeSwapBuying';
import { firstsFetch } from './capeswapFirsts';
import { walletOf } from './capeswapWalletsCore';

const WALLETS = ['applePay', 'googlePay'];
// Stripe was asked, and this browser had no wallet
const NO_WALLET = 'none';

// Safari can say at once whether the device has Apple Pay at all. (Chrome has no such quick
// answer for Google Pay.)
const hasApplePayDevice = () => {
  try {
    return !!window.ApplePaySession && window.ApplePaySession.canMakePayments() === true;
  } catch (e) {
    return false;
  }
};

/**
 * Ask the server for the Stripe account of a listing's seller. The wallet button needs it
 * (server/api/capeswapCheckoutWallets.js).
 *
 * @param {string} listingId
 * @returns {Promise<string|null>} 'acct_…', or null when there is no wallet button for this
 *   listing. It never fails.
 */
export const fetchWalletAccount = listingId =>
  listingId
    ? firstsFetch('/api/capeswap/checkout/wallet-account', { listingId })
        .then(answer => (answer?.ok && typeof answer.account === 'string' ? answer.account : null))
        .catch(() => null)
    : Promise.resolve(null);

/**
 * Which wallet this browser had at its last checkout. While the page loads, the button's place
 * is kept free for it, so the card form below does not jump when the button arrives. On a first
 * visit the place is kept free on a device that has Apple Pay.
 *
 * @returns {'applePay'|'googlePay'|null}
 */
export const readWalletSeen = () => {
  let seen = null;
  try {
    seen = window.localStorage.getItem(configBuying.wallets.seenKey);
  } catch (e) {
    return null;
  }
  if (WALLETS.includes(seen)) {
    return seen;
  }
  return seen !== NO_WALLET && hasApplePayDevice() ? 'applePay' : null;
};

/**
 * @param {'applePay'|'googlePay'|null} wallet what this browser has now
 */
export const rememberWalletSeen = wallet => {
  try {
    window.localStorage.setItem(
      configBuying.wallets.seenKey,
      WALLETS.includes(wallet) ? wallet : NO_WALLET
    );
  } catch (e) {
    // Private windows may refuse: then nothing is remembered
  }
};

// One question to Stripe per page load: the answer is the browser's, not the item's
let walletAsked = null;

/**
 * Ask Stripe which wallet this browser has, before checkout: for the payment icons on the item
 * page. It is the question checkout's own button asks (the same country and currency, the same
 * wallets left out). It shows nothing, and it starts no payment.
 *
 * @param {Object} params
 * @param {string} params.publishableKey the site's Stripe key for browsers
 * @param {string} params.country the marketplace's Stripe country, e.g. 'US'
 * @param {{ amount: number, currency: string }} params.price a price in cents (Money)
 * @returns {Promise<'applePay'|'googlePay'|null>} null: no wallet, or Stripe did not say. It
 *   never fails.
 */
export const askWallet = ({ publishableKey, country, price }) => {
  if (walletAsked) {
    return walletAsked;
  }
  if (typeof window.Stripe !== 'function' || !publishableKey || !(price?.amount > 0)) {
    return Promise.resolve(null);
  }
  walletAsked = Promise.resolve()
    .then(() =>
      window
        .Stripe(publishableKey)
        .paymentRequest({
          country,
          currency: price.currency.toLowerCase(),
          total: { label: 'CapeSwap', amount: price.amount },
          disableWallets: configBuying.wallets.disableWallets,
        })
        .canMakePayment()
    )
    .then(walletOf)
    .catch(() => null);
  return walletAsked;
};
