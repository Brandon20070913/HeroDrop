/**
 * CapeSwap anti-scam layers: the browser's calls to this site's server
 * (server/api/capeswapAntiScam.js). Each answers { ok, ... } or { ok: false, error, reason }.
 */
import { firstsFetch } from './capeswapFirsts';

const enc = encodeURIComponent;

/**
 * Layer 1: a weight from a drop-off receipt, or the seller's scale when a return arrives.
 *
 * @param {{ transactionId: string, side: 'outbound'|'return', weight: string }} params
 */
export const saveWeight = ({ transactionId, side, weight }) =>
  firstsFetch('/api/capeswap/anti-scam/weight', { transactionId, side, weight });

/**
 * Layer 4: the seller (or an admin) makes the CapeSwap return label. parcel only when the order
 * has no box to use ({ lengthIn, widthIn, heightIn, weightLb }).
 */
export const makeReturnLabel = ({ transactionId, parcel = null }) =>
  firstsFetch('/api/capeswap/anti-scam/return-label', {
    transactionId,
    ...(parcel ? { parcel } : {}),
  });

/**
 * Layer 3: after the buyer's bank said yes and before the payment is taken. { ok: true } lets
 * the checkout go on; { ok: false, error: 'review' } stops it (the account is under review).
 */
export const checkPaymentForReview = transactionId =>
  firstsFetch('/api/capeswap/anti-scam/check-payment', { transactionId });

/**
 * Layer 5: starts the buyer's one-time ID check. { ok, url } (Stripe's page) or
 * { ok, verified: true }.
 */
export const startBuyerIdCheck = returnPath =>
  firstsFetch('/api/capeswap/anti-scam/id-check/start', { returnPath });

// Admins: which layers run, the banned list's size and the stopped checkouts
export const fetchAntiScamStatus = () =>
  firstsFetch(`/api/capeswap/admin/anti-scam?at=${enc(Date.now())}`);

/**
 * A refusal at checkout: { kind: 'review' } or { kind: 'idCheck', state, minCents }, from the
 * error's statusText (server/api-util/capeswapAntiScam/checkout.js), or null.
 */
export const antiScamRefusalOf = error => {
  const text = `${error?.statusText || ''}`;
  if (text === 'capeswapAccountReview') {
    return { kind: 'review' };
  }
  if (text.indexOf('capeswapBuyerIdCheck/') === 0) {
    const [state, cents] = text.slice('capeswapBuyerIdCheck/'.length).split('/');
    return { kind: 'idCheck', state, minCents: parseInt(cents, 10) || null };
  }
  return null;
};
