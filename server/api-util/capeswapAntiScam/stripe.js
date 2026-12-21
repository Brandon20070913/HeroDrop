/**
 * CapeSwap anti-scam layers: the few Stripe calls they make, as plain HTTPS with Node's own
 * fetch (no new package). Keys are only put in the request header to Stripe, never logged.
 *
 *   cardFingerprintOfPaymentMethod   layer 3: a saved card's fingerprint (pm_...)
 *   cardFingerprintOfPaymentIntent   layer 3: the fingerprint of the card that paid (pi_...)
 *   createIdCheck / readIdCheck      layer 5: a Stripe Identity check (VerificationSession)
 *
 * A card fingerprint is Stripe's own code for a card number: the same card always has the same
 * fingerprint in one Stripe account. It is never the number itself, and CapeSwap only keeps a
 * keyed hash of it (identifiers.js).
 */
const STRIPE_API = 'https://api.stripe.com/v1/';
const STRIPE_VERSION = '2024-06-20';
const PM_ID = /^pm_[A-Za-z0-9]{8,64}$/;
const PI_ID = /^pi_[A-Za-z0-9]{8,64}$/;
const VS_ID = /^vs_[A-Za-z0-9]{8,64}$/;

const defaultTransport = (url, options) => fetch(url, options);

const stripeCall = async ({ key, method = 'GET', path, form = null, transport }) => {
  const send = transport || defaultTransport;
  const body = form ? new URLSearchParams(form).toString() : undefined;
  const res = await send(`${STRIPE_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Stripe-Version': STRIPE_VERSION,
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    ...(body ? { body } : {}),
  });
  if (!res.ok) {
    const error = new Error(`Stripe answered ${res.status}`);
    error.status = res.status;
    throw error;
  }
  return res.json();
};

const fingerprintOf = paymentMethod => {
  const card = paymentMethod?.card;
  // Apple Pay and Google Pay pay with a card too
  return typeof card?.fingerprint === 'string' ? card.fingerprint : null;
};

/**
 * @returns {Promise<string|null>} the card's fingerprint, or null (not a card, or no such id)
 */
const cardFingerprintOfPaymentMethod = async ({ key, paymentMethodId, transport }) => {
  if (!PM_ID.test(`${paymentMethodId}`)) {
    return null;
  }
  const pm = await stripeCall({ key, path: `payment_methods/${paymentMethodId}`, transport });
  return fingerprintOf(pm);
};

/**
 * @returns {Promise<{ fingerprint: string|null, status: string|null }>}
 */
const cardFingerprintOfPaymentIntent = async ({ key, paymentIntentId, transport }) => {
  if (!PI_ID.test(`${paymentIntentId}`)) {
    return { fingerprint: null, status: null };
  }
  const pi = await stripeCall({
    key,
    path: `payment_intents/${paymentIntentId}?expand[]=payment_method`,
    transport,
  });
  return {
    fingerprint: fingerprintOf(pi?.payment_method),
    status: typeof pi?.status === 'string' ? pi.status : null,
  };
};

/**
 * Layer 5: starts a one-time ID check (a photo ID and a selfie). The person finishes it on
 * Stripe's own page and comes back to returnUrl; CapeSwap never sees the ID itself.
 *
 * @returns {Promise<{ id: string, url: string }>}
 */
const createIdCheck = async ({ key, userId, returnUrl, transport }) => {
  const session = await stripeCall({
    key,
    method: 'POST',
    path: 'identity/verification_sessions',
    form: {
      type: 'document',
      'options[document][require_matching_selfie]': 'true',
      'metadata[capeswapUserId]': userId,
      'metadata[purpose]': 'capeswap-first-buyer-id-check',
      ...(returnUrl ? { return_url: returnUrl } : {}),
    },
    transport,
  });
  if (!VS_ID.test(`${session?.id}`) || !/^https:\/\/[a-z.]*stripe\.com\//.test(`${session?.url}`)) {
    throw new Error('Stripe answered without a check');
  }
  return { id: session.id, url: session.url };
};

/**
 * Layer 5: where one ID check stands.
 *
 * @returns {Promise<{ status: string|null, userId: string|null }>} status 'verified',
 *   'processing', 'requires_input' or 'canceled'
 */
const readIdCheck = async ({ key, sessionId, transport }) => {
  if (!VS_ID.test(`${sessionId}`)) {
    return { status: null, userId: null };
  }
  const session = await stripeCall({
    key,
    path: `identity/verification_sessions/${sessionId}`,
    transport,
  });
  return {
    status: typeof session?.status === 'string' ? session.status : null,
    userId:
      typeof session?.metadata?.capeswapUserId === 'string'
        ? session.metadata.capeswapUserId
        : null,
  };
};

module.exports = {
  cardFingerprintOfPaymentMethod,
  cardFingerprintOfPaymentIntent,
  createIdCheck,
  readIdCheck,
  PI_ID,
  VS_ID,
};
