/**
 * CapeSwap Apple Pay and Google Pay (Build 2): what the wallet button asks the server and
 * remembers in the browser. The rules are in capeswapWalletsCore.js.
 */
import configBuying from '../config/configCapeSwapBuying';
import { firstsFetch } from './capeswapFirsts';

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
/**
 * How the page moves to the wallet button or to a wallet's message: smoothly, or at once for
 * a buyer who has asked their device for less motion.
 *
 * @returns {'smooth'|'auto'}
 */
export const walletScrollBehavior = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  } catch (e) {
    // A browser without that question: as before
    return 'smooth';
  }
};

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
