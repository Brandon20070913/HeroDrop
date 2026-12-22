/**
 * CapeSwap protection suite, Phase 4.2: holding a seller's payout on a flagged order.
 *
 * PREPARED ONLY. Nothing here runs by itself, and nothing in the site calls the parts that move
 * or hold money. They answer 'off' until all of these are true:
 *
 *   1. PROTECT_PAYOUT_HOLDS is "true" (after the developer review, never before);
 *   2. for a hold: the order is on the process version with the hold steps
 *      (ext/protection-suite, PROTECT_HOLDS_FROM_PROCESS_VERSION). Sharetribe itself makes the
 *      payout, in the step that ends an order, so a payout can only wait in a state without one;
 *   3. for taking money back: a restricted Stripe key with "write" on transfers.
 *
 * Three hooks:
 *   askForHold       notes on the order that its payout should wait, and why. Moves nothing.
 *   holdStepFor      which step of the prepared process holds or frees the payout of an order,
 *                    or stops it for a bank dispute (src/util/capeswapHoldStepsCore.js). The
 *                    caller runs it.
 *   takeBackPayout   takes a payout back from the seller's Stripe balance (a transfer
 *                    reversal), for a lost bank dispute after the seller was paid.
 *
 * Stripe's own "reserves" for connected accounts are a preview Stripe has to switch on, so they
 * aren't used.
 */
const suite = require('../../../src/config/configProtectionSuite');
const core = require('../../../src/util/capeswapOrderProtectionCore');
const steps = require('../../../src/util/capeswapHoldStepsCore');
const orders = require('../capeswapClaims/orders');
const { idOf } = require('../capeswapFirsts/integration');
const { isTrue } = require('./settings');

const H = suite.payoutHold;
const STRIPE_API = 'https://api.stripe.com/v1/';
const STRIPE_VERSION = '2024-06-20';
const TRANSFER_ID = /^tr_[A-Za-z0-9]{8,64}$/;

const log = entry => {
  // Never a person, an order or an amount
  console.log(`[capeswap-payout-hold] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const holdsAllowed = (env = process.env) => isTrue(env[H.setting]);

const holdsFromVersion = (env = process.env) => {
  const n = Number(`${env[H.versionSetting] || ''}`.trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * Notes on an order that its payout should wait. A hold that runs already stays as it is.
 *
 * @returns {Promise<{ saved: Object|null, problem: 'off'|'reason'|null }>}
 */
const askForHold = async ({ client, tx, why, by, env = process.env, now = new Date() }) => {
  if (!holdsAllowed(env)) {
    return { saved: null, problem: 'off' };
  }
  if (!H.reasons.includes(why)) {
    return { saved: null, problem: 'reason' };
  }
  const before = orders.metadataOf(tx)[H.key];
  if (before?.at && before.state !== 'released') {
    return { saved: before, problem: null };
  }
  const saved = { state: 'asked', why, by, at: now.toISOString() };
  await orders.writeMetadata(client, idOf(tx.id), { [H.key]: saved });
  log({ event: 'asked', why });
  return { saved, problem: null };
};

/**
 * The step to run on an order, or null: the order is on an older process, isn't in a state where
 * that is possible, or holds aren't allowed.
 *
 * @param {Object} params
 * @param {Object} params.tx
 * @param {'hold'|'release'|'bank-dispute'} params.want
 * @returns {string|null} a step of ext/protection-suite's process
 */
const holdStepFor = ({ tx, want, env = process.env }) => {
  const from = holdsFromVersion(env);
  const { processName, processVersion, lastTransition } = tx?.attributes || {};
  if (
    !holdsAllowed(env) ||
    !from ||
    processName !== 'default-purchase' ||
    !(processVersion >= from)
  ) {
    return null;
  }
  const state = steps.holdStateAfter(lastTransition) || core.orderStateOf(lastTransition);
  return want === 'bank-dispute'
    ? steps.bankDisputeStep(state)
    : steps.payoutHoldStep(state, { release: want === 'release' });
};

/**
 * Takes a payout back from the seller's Stripe balance. For a person's decision only.
 *
 * @param {Object} params
 * @param {string} params.transferId the Stripe transfer that paid the seller
 * @param {number} params.amountCents
 * @param {string} params.transactionId the order, so the same request never runs twice
 * @returns {Promise<{ done: boolean, problem: 'off'|'no-key'|'bad-request'|'refused'|null }>}
 */
const takeBackPayout = async ({
  transferId,
  amountCents,
  transactionId,
  env = process.env,
  transport = (url, options) => fetch(url, options),
}) => {
  if (!holdsAllowed(env)) {
    return { done: false, problem: 'off' };
  }
  const key = `${env[H.stripeKeySetting] || ''}`.trim();
  if (!/^(rk|sk)_(test|live)_/.test(key)) {
    return { done: false, problem: 'no-key' };
  }
  if (!TRANSFER_ID.test(`${transferId}`) || !Number.isInteger(amountCents) || amountCents <= 0) {
    return { done: false, problem: 'bad-request' };
  }
  const res = await transport(`${STRIPE_API}transfers/${transferId}/reversals`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Stripe-Version': STRIPE_VERSION,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': `capeswap-take-back-${transactionId}`,
    },
    body: new URLSearchParams({ amount: `${amountCents}` }).toString(),
  });
  log({ event: res.ok ? 'taken-back' : 'take-back-refused', status: res.status });
  return res.ok ? { done: true, problem: null } : { done: false, problem: 'refused' };
};

module.exports = { holdsAllowed, holdsFromVersion, askForHold, holdStepFor, takeBackPayout };
