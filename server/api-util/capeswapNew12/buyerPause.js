/**
 * CapeSwap "the new 12 features", 10: the buyer pause, on the server.
 *
 * - assertBuyerNotPaused: when an order starts (/api/initiate-privileged, and
 *   /api/transition-privileged for paying after an inquiry), a paused buyer is refused. Every
 *   way to pay in CapeSwap's purchase process is a privileged step, so it can only start here.
 *   The buyer's own orders are read with their own session (Marketplace API), straight from
 *   Sharetribe: nothing from the request body decides it, and the buyer can't change an order's
 *   metadata. One read per order-start request (more only for a buyer with over 100 orders); no
 *   Integration API call, so the checkout never waits behind its one-read-a-second pace.
 *   If the check can't be made (Sharetribe slow or down), the order goes on: a pause must never
 *   take the whole checkout down.
 * - fetchBuyerOrders: any buyer's orders with the Integration API, for the admin tools.
 *
 * The rules are in src/util/capeswapBuyerPauseCore.js. Nothing here changes a price, a payout
 * or an order's steps, and no email is sent.
 */
const core = require('../../../src/util/capeswapBuyerPauseCore');
const { isNew12On } = require('./switches');

const CHECK_TIMEOUT_MS = 3000;
const PER_PAGE = 100;
const MAX_PAGES = 10;

const log = entry => {
  // What happened only. Never a person or an order.
  console.log(`[capeswap-buyer-pause] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const lastPageOf = meta => {
  const totalPages = meta?.totalPages || 1;
  return meta?.paginationLimit ? Math.min(totalPages, meta.paginationLimit) : totalPages;
};

/**
 * The signed-in member's own orders (as the buyer), read with their own session.
 *
 * @param {Object} sdk the member's SDK
 * @returns {Promise<Array<Object>>}
 */
const fetchOwnOrders = async sdk => {
  const txs = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await sdk.transactions.query({ only: 'order', perPage: PER_PAGE, page });
    const data = res?.data?.data || [];
    data.forEach(tx => txs.push(tx));
    if (page >= lastPageOf(res?.data?.meta) || data.length === 0) {
      break;
    }
  }
  return txs;
};

/**
 * Any buyer's orders, with the Integration API (admin tools only).
 *
 * @param {Object} client the Integration API client
 * @param {string} buyerId
 * @param {Object?} options { include: e.g. 'listing' }
 * @returns {Promise<{ txs: Array<Object>, included: Array<Object> }>}
 */
const fetchBuyerOrders = async (client, buyerId, { include } = {}) => {
  const txs = [];
  const included = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('transactions/query', {
      customerId: buyerId,
      ...(include ? { include } : {}),
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).forEach(tx => txs.push(tx));
    (res?.included || []).forEach(r => included.push(r));
    if (page >= lastPageOf(res?.meta) || (res?.data || []).length === 0) {
      break;
    }
  }
  return { txs, included };
};

/**
 * The refusal the checkout page reads (its statusText starts with "capeswapBuyerPause/").
 *
 * @param {Object} state from core.pauseStateOf
 * @returns {Error}
 */
const createPausedError = state => {
  const text = core.pausedErrorTextOf(state);
  const error = new Error(text);
  error.status = 403;
  error.statusText = text;
  error.data = {
    capeswapBuyerPause: {
      state: state?.state || core.STATE_UNTIL_CONTACT,
      until: state?.until || null,
    },
  };
  error.isCapeSwapBuyerPauseError = true;
  return error;
};

const isPausedError = error => !!error && error.isCapeSwapBuyerPauseError === true;

/**
 * Stops an order when the signed-in buyer is paused. Asks nothing while the feature is off, and
 * nothing for steps that don't start a purchase.
 *
 * @param {Object} params
 * @param {Object} params.sdk the buyer's SDK
 * @param {string} params.transition the step asked for
 * @param {boolean?} params.isOn the feature's switch (default: NEW12_BUYER_PAUSE_ENABLED / config)
 * @param {number?} params.now tests
 * @param {number?} params.timeoutMs tests
 * @returns {Promise<void>} rejects with createPausedError() when the buyer is paused
 */
const assertBuyerNotPaused = async ({
  sdk,
  transition,
  isOn = isNew12On('buyerPause'),
  now = Date.now(),
  timeoutMs = CHECK_TIMEOUT_MS,
}) => {
  if (!isOn || !sdk || !core.isBuyingTransition(transition)) {
    return;
  }
  let state = null;
  let timer = null;
  try {
    state = await Promise.race([
      fetchOwnOrders(sdk).then(txs => core.pauseStateOf(core.notesOfOrders(txs), { now })),
      new Promise(resolve => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    if (state === null) {
      log({ event: 'check-timed-out' });
    }
  } catch (e) {
    // A signed-out visitor is answered by the order code right after this
    if (!(e && (e.status === 401 || e.status === 403))) {
      log({ event: 'check-failed', status: e?.status || null });
    }
  } finally {
    clearTimeout(timer);
  }
  if (state?.paused) {
    log({ event: 'order-stopped', state: state.state });
    throw createPausedError(state);
  }
};

module.exports = {
  CHECK_TIMEOUT_MS,
  assertBuyerNotPaused,
  createPausedError,
  fetchBuyerOrders,
  fetchOwnOrders,
  isPausedError,
};
