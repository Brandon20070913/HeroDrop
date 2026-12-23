/**
 * CapeSwap (Rival Radar, finding 17): "3 hearts" and "2 people have this in their cart" on the
 * item page, seen from the browser. The server counts (server/api-util/capeswapInterest): the
 * browser reads totals, and says when the signed-in member's own lists changed.
 */
import { firstsFetch } from './capeswapFirsts';

// Sent to the page once the server has read the member's changed lists
export const INTEREST_CHANGED_EVENT = 'capeswap-interest-changed';

const countOf = n => (Number.isInteger(n) && n > 0 ? n : 0);

/**
 * @param {string} listingId
 * @returns {Promise<{ hearts: number, carts: number }>} 0 for a total that isn't known. It never
 *   fails.
 */
export const fetchInterest = listingId =>
  firstsFetch(`/api/capeswap/interest?listingId=${encodeURIComponent(listingId)}`)
    .then(answer => ({
      hearts: answer?.ok ? countOf(answer.hearts) : 0,
      carts: answer?.ok ? countOf(answer.carts) : 0,
    }))
    .catch(() => ({ hearts: 0, carts: 0 }));

/**
 * The signed-in member's hearts or cart are saved: the server reads them again (from Sharetribe,
 * nothing is sent along), and the totals on the page follow. Nobody waits for it, and it never
 * fails.
 */
export const announceInterestChange = () => {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }
  return firstsFetch('/api/capeswap/interest/changed', {})
    .then(answer => {
      if (answer?.ok) {
        window.dispatchEvent(new CustomEvent(INTEREST_CHANGED_EVENT));
      }
    })
    .catch(() => null);
};
