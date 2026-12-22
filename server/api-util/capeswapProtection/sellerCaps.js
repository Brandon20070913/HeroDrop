/**
 * CapeSwap protection suite, Phase 4.2: limits for new sellers (PROTECT_SELLER_CAPS).
 *
 * Until a seller's first orders finished cleanly, they can have only so many open orders, and so
 * much money in them, at once (the numbers are in src/config/configProtectionSuite.js). The
 * limit ends by itself with the seller's own sales count; a founding seller has none.
 *
 * It is asked when an order starts (before the buyer pays) and when an offer is accepted. An
 * accepted offer counts as open from then on, so paying for it is never refused afterwards: the
 * buyer would get a failed deal for something the seller did.
 *
 * It changes no price, fee or payout. When Sharetribe can't be read, the order goes on.
 */
const suite = require('../../../src/config/configProtectionSuite');
const core = require('../../../src/util/capeswapOrderProtectionCore');
const { salesOf, isFoundingSeller } = require('../../../src/util/capeswapSafetyCore');
const claimsCore = require('../../../src/util/capeswapClaimsCore');
const offersCore = require('../../../src/util/capeswapOffersCore');
const { itemPriceCentsOf } = require('../../../src/util/capeswapShipPhotoCore');
const { idOf } = require('../capeswapFirsts/integration');
const { isProtectionOn, numberOf } = require('./settings');

const T = name => `transition/${name}`;
// The steps that start a payment for a new order. Paying for an accepted offer isn't one.
const START_STEPS = [
  T('request-payment'),
  T('request-payment-after-inquiry'),
  T('request-klarna-payment'),
];
// An order whose last step is one of these is open: the buyer is paying, or paid, and it isn't
// received, refunded or over yet.
// A checkout that isn't paid counts too, for the 15 minutes until Sharetribe ends it: a buyer
// could otherwise start any number of checkouts first and then pay for all of them.
const OPEN_STEPS = [
  ...START_STEPS,
  ...offersCore.ACCEPT_STEPS,
  offersCore.REQUEST_PAYMENT_FOR_OFFER,
  ...offersCore.PAID_STEPS,
  T('mark-delivered'),
  T('operator-mark-delivered'),
  T('operator-mark-carrier-delivered'),
  ...claimsCore.CLAIM_OPEN_STEPS,
  ...Object.keys(claimsCore.STEPS).filter(name =>
    claimsCore.RETURN_STATES.includes(claimsCore.STEPS[name].to)
  ),
];

const REFUSAL = 'capeswapSellerCap';

const log = entry => {
  // Never a person or an amount
  console.log(`[capeswap-seller-caps] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const ruleOf = env => ({
  endsAtSales: numberOf('capEndsAtSales', env),
  maxOrders: numberOf('capMaxOrders', env),
  maxCents: numberOf('capMaxCents', env),
});

/**
 * The price of the items on line items that aren't saved yet (no line totals), without shipping,
 * fees and discounts.
 */
const itemCentsOfLines = lineItems =>
  itemPriceCentsOf({
    attributes: {
      lineItems: (lineItems || []).map(line => ({
        ...line,
        lineTotal: line.lineTotal || {
          amount: (line.unitPrice?.amount || 0) * Number(line.quantity ?? 1),
        },
      })),
    },
  });

/**
 * Has this seller room for an order of addCents?
 *
 * @param {Object} params { client, sellerId, addCents, exceptId: an order not to count }
 * @returns {Promise<Object>} core.sellerCapOf's answer. Never throws.
 */
const sellerRoom = async ({ client, sellerId, addCents, exceptId = null, env = process.env }) => {
  const free = { capped: false, hasRoom: true, why: null, orders: 0, cents: 0, salesToGo: 0 };
  if (!isProtectionOn('sellerCaps', env) || !client || !sellerId) {
    return free;
  }
  try {
    const rule = ruleOf(env);
    const shown = await client.get('users/show', { id: sellerId });
    const metadata = shown?.data?.attributes?.profile?.metadata;
    const about = {
      on: true,
      sales: salesOf(metadata),
      founding: isFoundingSeller(metadata),
      addCents,
      rule,
    };
    if (!core.sellerCapOf(about).capped) {
      return free;
    }
    const open = await client.get('transactions/query', {
      providerId: sellerId,
      lastTransitions: OPEN_STEPS.join(','),
      perPage: 100,
    });
    return core.sellerCapOf({
      ...about,
      openCents: (open?.data || [])
        .filter(
          tx => OPEN_STEPS.includes(tx.attributes?.lastTransition) && idOf(tx.id) !== exceptId
        )
        .map(itemPriceCentsOf),
    });
  } catch (e) {
    log({ event: 'read-failed', status: e?.status || null });
    return free;
  }
};

/**
 * Stops a checkout when the seller has no room. Throws the refusal the checkout page explains
 * (statusText 'capeswapSellerCap').
 */
const assertSellerHasRoom = async ({ transition, lineItems, isSpeculative, ...params }) => {
  if (!START_STEPS.includes(transition)) {
    return;
  }
  const room = await sellerRoom({ ...params, addCents: itemCentsOfLines(lineItems) });
  if (!room.hasRoom) {
    log({ event: 'checkout-stopped', why: room.why, speculative: !!isSpeculative });
    throw Object.assign(new Error(REFUSAL), {
      status: 409,
      statusText: REFUSAL,
      data: { capeswapSellerCap: true },
      isCapeSwapSellerCapError: true,
    });
  }
};

const isSellerCapError = e => !!e && e.isCapeSwapSellerCapError === true;

module.exports = {
  START_STEPS,
  OPEN_STEPS,
  REFUSAL,
  sellerRoom,
  assertSellerHasRoom,
  itemCentsOfLines,
  isSellerCapError,
  foundingKey: suite.caps.foundingKey,
};
