/**
 * Klarna at checkout (CHECKOUT_KLARNA), in the browser: the small things the checkout and the
 * "back from Klarna" page share. The rules are in capeswapKlarnaCore.js.
 */
import * as core from './capeswapKlarnaCore';
import { firstsFetch } from './capeswapFirsts';

/**
 * What Klarna is told about the buyer when they are sent to its page: the email of their
 * CapeSwap account and the country (Stripe needs both for Klarna), and their name. Klarna asks
 * for everything else on its own page.
 *
 * @param {Object?} currentUser
 * @returns {{ email: string|undefined, name: string|undefined, address: { country: string } }}
 */
export const klarnaBillingDetailsOf = currentUser => {
  const { firstName, lastName } = currentUser?.attributes?.profile || {};
  const name = [firstName, lastName]
    .map(part => `${part || ''}`.trim())
    .filter(Boolean)
    .join(' ');
  const email = currentUser?.attributes?.email;
  return {
    ...(email ? { email } : {}),
    ...(name ? { name } : {}),
    address: { country: core.countryOf() },
  };
};

/**
 * Is the shipping country one Klarna is offered for? An address that has no country yet passes
 * (the server checks the real address before a Klarna order starts).
 *
 * @param {string?} country e.g. 'US'
 * @returns {boolean}
 */
export const klarnaShipsTo = country =>
  !country || `${country}`.trim().toUpperCase() === core.countryOf();

/**
 * The secret Stripe needs to read how an order's payment stands. Sharetribe puts it on the
 * order when the payment is prepared; only the buyer (and the marketplace) can read it.
 *
 * @param {Object?} transaction
 * @returns {string|null}
 */
export const paymentSecretOf = transaction =>
  transaction?.attributes?.protectedData?.stripePaymentIntents?.default
    ?.stripePaymentIntentClientSecret || null;

// Where Stripe may send the buyer to finish a Klarna payment: Stripe's own pages or Klarna's
const SAFE_HOSTS = /(^|\.)(stripe\.com|klarna\.com)$/i;

/**
 * The address of the page where the buyer finishes a payment that is not finished yet, from
 * what Stripe says about the payment. Only an https address at Stripe or Klarna is taken.
 *
 * @param {Object?} paymentIntent Stripe's PaymentIntent
 * @returns {string|null}
 */
export const klarnaPageOf = paymentIntent => {
  const address = paymentIntent?.next_action?.redirect_to_url?.url;
  if (typeof address !== 'string') {
    return null;
  }
  try {
    const parsed = new URL(address);
    return parsed.protocol === 'https:' && SAFE_HOSTS.test(parsed.hostname) ? address : null;
  } catch (e) {
    return null;
  }
};

/**
 * How a Klarna payment stands, from Stripe's own word for it.
 *
 * @param {string?} status the PaymentIntent's status
 * @returns {'paid'|'open'|'failed'} paid: the money is on its way, the order can be finished.
 *   open: the buyer has not finished on Klarna's page. failed: Klarna said no, or the buyer
 *   stopped; nothing was charged.
 */
export const klarnaPaymentStanding = status => {
  if (['succeeded', 'processing', 'requires_capture'].includes(status)) {
    return 'paid';
  }
  if (status === 'requires_action') {
    return 'open';
  }
  return 'failed';
};

/**
 * "Pay with a card instead": the server ends the wait for Klarna, so the item is free again
 * (server/api/capeswapKlarna.js). If the Klarna payment went through after all, the order is
 * paid and nothing is ended.
 *
 * @param {string} orderId
 * @returns {Promise<'paid'|'ended'|null>} null when the server could not do it
 */
export const payAnotherWay = orderId =>
  firstsFetch('/api/capeswap/klarna/pay-another-way', { id: orderId })
    .then(answer => (answer?.ok && ['paid', 'ended'].includes(answer.state) ? answer.state : null))
    .catch(() => null);

export const isWaitingForKlarna = transaction =>
  core.isWaitingKlarnaStep(transaction?.attributes?.lastTransition);
