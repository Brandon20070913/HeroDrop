/**
 * CapeSwap Apple Pay and Google Pay (Build 2): what the wallet button asks the server and
 * remembers in the browser. The rules are in capeswapWalletsCore.js.
 */
import configBuying from '../config/configCapeSwapBuying';
import { firstsFetch } from './capeswapFirsts';

const WALLETS = ['applePay', 'googlePay'];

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
 * is kept free for it, so the card form below does not jump when the button arrives.
 *
 * @returns {'applePay'|'googlePay'|null}
 */
export const readWalletSeen = () => {
  try {
    const seen = window.localStorage.getItem(configBuying.wallets.seenKey);
    return WALLETS.includes(seen) ? seen : null;
  } catch (e) {
    return null;
  }
};

/**
 * @param {'applePay'|'googlePay'|null} wallet what this browser has now
 */
export const rememberWalletSeen = wallet => {
  try {
    if (WALLETS.includes(wallet)) {
      window.localStorage.setItem(configBuying.wallets.seenKey, wallet);
    } else {
      window.localStorage.removeItem(configBuying.wallets.seenKey);
    }
  } catch (e) {
    // Private windows may refuse: then nothing is remembered
  }
};
