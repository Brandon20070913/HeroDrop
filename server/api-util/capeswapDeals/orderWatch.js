/**
 * CapeSwap deals (22 features, Batch 3): what happens after an order moves on. One handler
 * for the shared event watcher (server/api-util/capeswapEvents/), which reads Sharetribe's
 * events feed and remembers where it left off.
 *
 *   - Bundle and save (7): when a payment runs out or an order is cancelled, the bundle's
 *     other items go back in stock.
 *   - Shop codes (14): when an order is paid, the seller's code is counted as used once.
 *   - Creator codes (28): when an order is paid, the creator is noted on the order; when it
 *     completes, the creator earns their store credit; when it is cancelled, nothing.
 *   - Seller invite reward (29): when an invited seller's order completes, their sales are
 *     counted, and at the 3rd both sellers get the lower fee.
 *
 * Every step is safe to run twice for the same order: each one leaves its own "done" mark in the
 * same save as its change (on the order in its metadata; on a member in their private data,
 * capeswapPrivate/memberNotes.js).
 *
 * What an order got is read from its price lines, which only the server can make. The name of
 * a code is read from the order's note when the order is paid, before a buyer could change it.
 */
const core = require('../../../src/util/capeswapDealsCore');
const { COMPLETED_TRANSITIONS } = require('../../../src/util/capeswapSellerStatsCore');
const { isFeature22On } = require('../capeswapFeatures22/switches');
const { oneAtATime } = require('../capeswapMembership/members');
const { noteChanges, readNote } = require('../capeswapPrivate/memberNotes');
const bundles = require('./bundles');
const creatorStore = require('./creatorStore');
const invites = require('./invites');
const lines = require('./lines');
const { MONEY_FEATURES } = require('./resolve');

// (CapeSwap offers, Build 6: an accepted offer's payment is a paid step too)
const PAID_TRANSITIONS = require('../../../src/util/capeswapOffersCore').PAID_STEPS;
// The steps after which an order's items go back to the seller
const UNDONE_TRANSITIONS = [
  'transition/expire-payment',
  // Klarna at checkout (CHECKOUT_KLARNA): nobody paid at Klarna, or the buyer paid another way
  'transition/expire-klarna-payment',
  'transition/cancel-klarna-payment',
  'transition/cancel',
  'transition/auto-cancel',
  'transition/cancel-from-disputed',
  'transition/auto-cancel-from-disputed',
  // Sealed item protection (ext/sealed-protection): refunded after the return check
  'transition/refund-after-return-check',
  'transition/auto-refund-after-return-check',
  'transition/operator-refund-after-return',
  'transition/auto-refund-from-return-review',
];
// On the order: 'restored' once a bundle's other items went back in stock
const BUNDLE_STOCK_KEY = 'capeswapBundleStock';
// On the order: { code, u: creator's user ID, c: credit in cents }
const ORDER_CREATOR_KEY = 'capeswapCreator';
// On the seller: the last orders whose code was counted
const CODE_SEEN_KEY = 'capeswapShopCodeSeen';
const MAX_SEEN = 40;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  console.log(`[capeswap-orders] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const hasLine = (tx, code) =>
  (tx?.attributes?.lineItems || []).some(item => item?.code === code && !item.reversal);

const withId = (list, id) => [...(list || []).filter(x => x !== id), id].slice(-MAX_SEEN);

/**
 * Bundle and save (7): give the bundle's other items back to their listings' stock, once.
 */
const restoreBundleStock = async ({ client, tx, txId }) => {
  const listingIds = lines.bundleListingIds(tx?.attributes?.lineItems);
  if (listingIds.length === 0) {
    return null;
  }
  const fresh = await client.get('transactions/show', { id: txId });
  if (fresh?.data?.attributes?.metadata?.[BUNDLE_STOCK_KEY] === 'restored') {
    return null;
  }
  // The mark first: an item that is given back twice could be sold twice
  await client.post('transactions/update_metadata', {
    id: txId,
    metadata: { [BUNDLE_STOCK_KEY]: 'restored' },
  });
  const restored = await bundles.restoreExtraStock(client, listingIds);
  return { event: 'bundle-stock-restored', items: listingIds.length, restored };
};

/**
 * Shop codes (14): count one use of the seller's code, once per order.
 */
const countShopCode = async ({ client, tx, txId }) => {
  const code = core.normalizeCode(tx?.attributes?.protectedData?.[core.DEAL_KEY]?.code);
  const sellerId = idOf(tx?.relationships?.provider?.data?.id);
  if (!hasLine(tx, lines.LINE_ITEM_SHOP_CODE) || !code || !sellerId) {
    return null;
  }
  return oneAtATime(sellerId, async () => {
    const seller = (await client.get('users/show', { id: sellerId }))?.data;
    const savedSeen = readNote(seller, CODE_SEEN_KEY).value;
    const seen = Array.isArray(savedSeen) ? savedSeen : [];
    if (seen.includes(txId)) {
      return null;
    }
    const uses = readNote(seller, core.SHOP_CODE_USES_KEY).value || {};
    await client.post('users/update_profile', {
      id: sellerId,
      ...noteChanges(seller, {
        [core.SHOP_CODE_USES_KEY]: {
          ...uses,
          [code]: (Number.isInteger(uses[code]) ? uses[code] : 0) + 1,
        },
        [CODE_SEEN_KEY]: withId(seen, txId),
      }),
    });
    return { event: 'shop-code-counted' };
  });
};

/**
 * Creator codes (28), when an order is paid: note the creator and the credit on the order
 * (so a later change to the code changes nothing for this order), and show the creator one
 * more order on its way.
 */
const noteCreator = async ({ client, keeper, tx, txId, env }) => {
  if (!hasLine(tx, lines.LINE_ITEM_CREATOR_CODE)) {
    return null;
  }
  const found = await creatorStore.findCode(
    keeper,
    tx?.attributes?.protectedData?.[core.DEAL_KEY]?.code
  );
  if (!found) {
    return { event: 'creator-code-unknown' };
  }
  const fresh = await client.get('transactions/show', { id: txId });
  if (!fresh?.data?.attributes?.metadata?.[ORDER_CREATOR_KEY]) {
    await client.post('transactions/update_metadata', {
      id: txId,
      metadata: {
        [ORDER_CREATOR_KEY]: { code: found.code, u: found.creatorId, c: found.creditCents },
      },
    });
  }
  const { totals } = await creatorStore.saveCreator(
    client,
    found.creatorId,
    saved =>
      saved.pendingIds.includes(txId) || saved.creditedIds.includes(txId)
        ? null
        : { pendingIds: withId(saved.pendingIds, txId) },
    { keeper, env }
  );
  await creatorStore.copyTotals(keeper, found.creatorId, totals);
  return { event: 'creator-order-noted' };
};

/**
 * Creator codes (28), when an order completes: the creator earns the store credit, once.
 * When it is cancelled instead, the order stops counting as "on its way".
 */
const settleCreator = async ({ client, keeper, tx, txId, completed, env }) => {
  const noted = tx?.attributes?.metadata?.[ORDER_CREATOR_KEY];
  if (!noted || !creatorStore.isUuid(noted.u) || !hasLine(tx, lines.LINE_ITEM_CREATOR_CODE)) {
    return null;
  }
  const credit = Number.isInteger(noted.c) && noted.c >= 0 ? noted.c : 0;
  const change = saved => {
    const pendingIds = saved.pendingIds.filter(id => id !== txId);
    if (!completed) {
      return pendingIds.length === saved.pendingIds.length ? null : { pendingIds };
    }
    return saved.creditedIds.includes(txId)
      ? null
      : {
          pendingIds,
          creditedIds: withId(saved.creditedIds, txId),
          uses: saved.uses + 1,
          creditCents: saved.creditCents + credit,
        };
  };
  const { changed, totals } = await creatorStore.saveCreator(client, noted.u, change, {
    keeper,
    env,
  });
  // The admin page's copy of the numbers, brought up to date even when this order was
  // counted on an earlier read
  await creatorStore.copyTotals(keeper, noted.u, totals);
  return changed ? { event: completed ? 'creator-credited' : 'creator-order-dropped' } : null;
};

/**
 * Is there anything to watch orders for?
 */
const orderWatchWanted = (env = process.env) => MONEY_FEATURES.some(id => isFeature22On(id, env));

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Object|null} options.keeper the admin notebook
 * @param {Object?} options.env
 * @returns {{ name, eventTypes, handle }} a handler for the event watcher
 */
const createOrderHandler = ({ client, keeper, env = process.env }) => ({
  name: 'orders',
  eventTypes: ['transaction/transitioned'],
  handle: async events => {
    let failed = 0;
    for (const event of events) {
      const tx = event?.attributes?.resource;
      const txId = idOf(tx?.id) || idOf(event?.attributes?.resourceId);
      const last = tx?.attributes?.lastTransition;
      if (!txId || typeof last !== 'string') {
        continue;
      }
      const paid = PAID_TRANSITIONS.includes(last);
      const undone = UNDONE_TRANSITIONS.includes(last);
      const completed = COMPLETED_TRANSITIONS.includes(last);
      const steps = [
        undone && isFeature22On('bundles', env) ? restoreBundleStock : null,
        paid && isFeature22On('shopSales', env) ? countShopCode : null,
        paid && isFeature22On('creatorCodes', env) ? noteCreator : null,
        (completed || undone) && isFeature22On('creatorCodes', env) ? settleCreator : null,
      ].filter(Boolean);
      for (const step of steps) {
        try {
          const done = await step({ client, keeper, tx, txId, completed, env });
          if (done) {
            log(done);
          }
        } catch (e) {
          failed += 1;
          log({ event: 'step-failed', step: step.name, status: e?.status || null });
        }
      }
      const sellerId = idOf(tx?.relationships?.provider?.data?.id);
      if (completed && sellerId && isFeature22On('sellerInvites', env)) {
        try {
          await invites.onSaleCompleted({ client, keeper, sellerId, env });
        } catch (e) {
          failed += 1;
          log({ event: 'step-failed', step: 'inviteReward', status: e?.status || null });
        }
      }
    }
    return failed > 0 ? { failed } : {};
  },
});

module.exports = {
  BUNDLE_STOCK_KEY,
  ORDER_CREATOR_KEY,
  CODE_SEEN_KEY,
  UNDONE_TRANSITIONS,
  restoreBundleStock,
  countShopCode,
  noteCreator,
  settleCreator,
  orderWatchWanted,
  createOrderHandler,
};
