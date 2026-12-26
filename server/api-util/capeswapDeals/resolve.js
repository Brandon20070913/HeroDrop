/**
 * CapeSwap deals (22 features, Batch 3): what the server finds out about an order before its
 * price lines are made, when at least one of the four money features is switched on:
 *
 *   - Seller invite reward (29): the seller's lower fee, from the seller's metadata
 *   - Shop sales (14): each item's running sale, from the listing's own data
 *   - Shop codes (14): the seller's code the buyer typed, from the seller's private data
 *   - Creator codes (28): the creator code the buyer typed, from the admin notebook, and
 *     whether this is the buyer's first order
 *   - Bundle and save (7): the other listings in the order and the seller's bundle settings
 *
 * While all four are off, resolveDeals answers null and asks Sharetribe nothing extra: every
 * order's lines are then made exactly as before.
 *
 * The browser only sends a typed code and the IDs of the listings in a bundle. Every price,
 * percent and fee is read by the server.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const promoSettings = require('../../../src/config/heroDropPromo');
const promoCore = require('../../../src/util/heroDropPromoCore');
const core = require('../../../src/util/capeswapDealsCore');
const { isFeature22On } = require('../capeswapFeatures22/switches');
const { getIntegrationClient } = require('../capeswapIntegration');
const { readNote } = require('../capeswapPrivate/memberNotes');
const { getKeeper } = require('../capeswapSafety/keeper');
const heroDropPromo = require('../heroDropPromo');
const { LINE_ITEM_GOLD_SAVINGS, itemTotalInCents } = require('../capeswapMoney');
const { calculateLineTotal } = require('../lineItemHelpers');
const bundles = require('./bundles');
const creatorStore = require('./creatorStore');
const lines = require('./lines');

const MONEY_FEATURES = ['bundles', 'shopSales', 'creatorCodes', 'sellerInvites'];

// More answers for the checkout page's code box, next to heroDropPromo.js's own
// The code's last day has passed (from src/util/capeswapDealsCore.js)
const REASON_ENDED = 'ended';
// The code's order limit is reached
const REASON_USED_UP = 'usedUp';
// Another discount on this order saves more, and an order gets one discount
const REASON_DEAL_BETTER = 'dealBetter';
// A creator code needs a larger order
const REASON_MIN_ORDER = 'minOrder';
// A creator can't use their own code
const REASON_OWN_CODE = 'ownCode';

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * Is at least one of the four money features on?
 */
const anyOn = (env = process.env) => MONEY_FEATURES.some(id => isFeature22On(id, env));

const codesOn = (env = process.env) =>
  isFeature22On('shopSales', env) || isFeature22On('creatorCodes', env);

/**
 * A typed code that is not the grand opening's, while seller or creator codes are on: the
 * code this file looks up. null otherwise (the grand opening check then runs as before).
 *
 * @param {string|null} promoCode from heroDropPromo.getRequestedPromoCode
 * @param {Object?} env
 * @returns {string|null}
 */
const codeForDeals = (promoCode, env = process.env) =>
  promoCode && codesOn(env) && !promoCore.matchesPromoCode(promoSettings, promoCode)
    ? promoCode
    : null;

/**
 * How to ask for the order's listing: with its seller while a money feature is on.
 */
const listingQuery = (id, env = process.env) => (anyOn(env) ? { id, include: ['author'] } : { id });

/**
 * A listing's seller (or an order's seller), from the "included" part of an answer.
 */
const sellerOf = (resource, included, relationship = 'author') => {
  const sellerId = idOf(resource?.relationships?.[relationship]?.data?.id);
  return (
    (included || []).find(i => i?.type === 'user' && !!sellerId && idOf(i.id) === sellerId) || null
  );
};

/**
 * The seller's own code the buyer typed, from the seller's private data.
 *
 * @returns {Promise<{ code: Object|null, problem: string|null }>}
 */
const findSellerCode = async ({ client, sellerId, typed, settings, now }) => {
  if (!client || !sellerId) {
    return { code: null, problem: heroDropPromo.REASON_INVALID };
  }
  const seller = (await client.get('users/show', { id: sellerId }))?.data;
  return core.findShopCode(
    seller?.attributes?.profile?.privateData?.[core.SHOP_CODES_KEY],
    readNote(seller, core.SHOP_CODE_USES_KEY).value,
    typed,
    settings,
    now
  );
};

/**
 * The creator code the buyer typed, checked for this buyer: it exists, the buyer is not its
 * creator, and this is the buyer's first order.
 *
 * @returns {Promise<{ code: Object|null, problem: string|null }>}
 */
const findCreatorCode = async ({ sdk, keeper, typed, transition, currentTransactionId }) => {
  const code = await creatorStore.findCode(keeper, typed);
  if (!code) {
    return { code: null, problem: heroDropPromo.REASON_INVALID };
  }
  if (transition && !heroDropPromo.REQUEST_PAYMENT_TRANSITIONS.includes(transition)) {
    return { code: null, problem: heroDropPromo.REASON_NOT_APPLICABLE };
  }
  let buyerId = null;
  try {
    const me = await sdk.currentUser.show();
    buyerId = idOf(me?.data?.data?.id);
  } catch (e) {
    if (!(e && (e.status === 401 || e.status === 403))) {
      throw e;
    }
  }
  if (!buyerId) {
    return { code: null, problem: heroDropPromo.REASON_LOGIN };
  }
  if (buyerId === code.creatorId) {
    return { code: null, problem: REASON_OWN_CODE };
  }
  const history = await heroDropPromo.fetchBuyerHistoryProblem(sdk, currentTransactionId);
  return history ? { code: null, problem: history } : { code, problem: null };
};

/**
 * What the server found out about an order. null while every money feature is off.
 *
 * @param {Object} params
 * @param {Object} params.sdk the buyer's own SDK
 * @param {Object} params.listing the listing the order is for
 * @param {Object|null} params.author its seller, with the public profile and metadata
 * @param {Object?} params.orderData what the browser sent (only bundleListingIds is read)
 * @param {string|null} params.code from codeForDeals
 * @param {string?} params.transition the order step being taken
 * @param {string?} params.currentTransactionId the order, when it already exists
 * @param {boolean?} params.allowBundle false for steps that can't start a bundle
 * @param {Object?} params.env
 * @param {Date?} params.now
 * @param {Object?} params.client the Integration API client (tests pass their own)
 * @param {Object?} params.keeper the admin notebook (tests pass their own)
 * @returns {Promise<Object|null>} { feePercent, salePercents, shopCode, creatorCode, bundle }
 */
const resolveDeals = async params => {
  const { sdk, listing, author, orderData, code, transition, currentTransactionId } = params;
  const { allowBundle = true, env = process.env, now = new Date() } = params;
  if (!anyOn(env)) {
    return null;
  }
  const settings = configFeatures22;
  const client = params.client !== undefined ? params.client : getIntegrationClient();
  const keeper = params.keeper !== undefined ? params.keeper : getKeeper(env);
  const deals = {
    feePercent: null,
    salePercents: {},
    shopCode: null,
    creatorCode: null,
    bundle: null,
  };

  if (isFeature22On('sellerInvites', env)) {
    deals.feePercent = core.feeBreakPercent(author?.attributes?.profile?.metadata, settings, now);
  }

  if (allowBundle && isFeature22On('bundles', env)) {
    deals.bundle = await bundles.resolveBundle({
      sdk,
      listing,
      author,
      orderData,
      hasWatcher: !!client,
      settings,
    });
  } else if (allowBundle && bundles.requestedBundleIds(orderData, idOf(listing?.id)).length > 0) {
    // Never start a plain order for one listing when the buyer asked for a bundle
    throw bundles.createBundleError(bundles.REASON_NOT_OFFERED);
  }

  if (isFeature22On('shopSales', env)) {
    [listing, ...(deals.bundle ? deals.bundle.listings : [])].forEach(item => {
      const percent = core.activeSalePercent(item?.attributes?.publicData, settings, now);
      if (percent > 0) {
        deals.salePercents[idOf(item.id)] = percent;
      }
    });
  }

  if (code) {
    const noCode = { code: null, problem: heroDropPromo.REASON_INVALID };
    const creator = isFeature22On('creatorCodes', env)
      ? await findCreatorCode({ sdk, keeper, typed: code, transition, currentTransactionId })
      : noCode;
    // A seller's own code of the same name still works for a buyer the creator code refuses
    const shop =
      !creator.code && isFeature22On('shopSales', env)
        ? await findSellerCode({ client, sellerId: idOf(author?.id), typed: code, settings, now })
        : noCode;
    if (creator.code) {
      deals.creatorCode = creator.code;
    } else if (shop.code) {
      deals.shopCode = shop.code;
    } else {
      // The more telling of the two answers: "invalid" only when neither knows the code
      const reason =
        creator.problem !== heroDropPromo.REASON_INVALID ? creator.problem : shop.problem;
      throw heroDropPromo.createPromoError(reason || heroDropPromo.REASON_INVALID);
    }
  }
  return deals;
};

/**
 * After the lines are made: did the code the buyer typed give the order its discount? If
 * not, the buyer gets an answer and nothing is charged, so no one pays a price they did not
 * see.
 *
 * @param {Array<Object>} lineItems the order's final lines
 * @param {Object} options
 * @param {Object|null} options.deals from resolveDeals
 * @param {string|null} options.code from codeForDeals (null: the grand opening's code)
 * @param {Object?} options.settings defaults to src/config/configFeatures22.js
 */
const assertCodeLine = (lineItems, { deals, code, settings = configFeatures22 }) => {
  if (!deals) {
    return heroDropPromo.assertDiscountLine(lineItems);
  }
  const wanted = !code
    ? heroDropPromo.LINE_ITEM_DISCOUNT
    : deals.creatorCode
    ? lines.LINE_ITEM_CREATOR_CODE
    : lines.LINE_ITEM_SHOP_CODE;
  const all = lineItems || [];
  if (all.some(item => item.code === wanted)) {
    return undefined;
  }
  if (all.some(item => item.code === LINE_ITEM_GOLD_SAVINGS)) {
    throw heroDropPromo.createPromoError(heroDropPromo.REASON_GOLD_BETTER);
  }
  if (lines.dealOfLines(all)) {
    throw heroDropPromo.createPromoError(REASON_DEAL_BETTER);
  }
  const bundleTotal = all
    .filter(lines.isBundleItemLine)
    .reduce((sum, item) => sum + calculateLineTotal(item).amount, 0);
  const itemTotal = itemTotalInCents(all) + bundleTotal;
  const tooSmall = !!deals.creatorCode && core.creatorCodeOffInCents(settings, itemTotal) === 0;
  throw heroDropPromo.createPromoError(
    tooSmall ? REASON_MIN_ORDER : heroDropPromo.REASON_NOT_APPLICABLE
  );
};

module.exports = {
  MONEY_FEATURES,
  REASON_ENDED,
  REASON_USED_UP,
  REASON_DEAL_BETTER,
  REASON_MIN_ORDER,
  REASON_OWN_CODE,
  anyOn,
  codesOn,
  codeForDeals,
  listingQuery,
  sellerOf,
  findSellerCode,
  findCreatorCode,
  resolveDeals,
  assertCodeLine,
};
