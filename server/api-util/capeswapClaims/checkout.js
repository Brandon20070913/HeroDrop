/**
 * CapeSwap sealed item protection at checkout (server side). Nothing here changes a price, a fee
 * or a line item. While SEALED_PROTECTION is off, every function hands back what it got.
 *
 *   withClaimsAlias      a new order starts on the claims process version (Fix 3)
 *   checkedCheckout      Fix 5: "Only sell to trusted buyers" ($500 and up) is enforced here,
 *                        from the buyer's own orders, never from the browser. Fix 1: a sealed
 *                        item needs the buyer's "I'll film an unbroken unboxing video" box.
 *   saveSealedAck        Fix 1: the "yes" and its time are written on the order (metadata, which
 *                        only this server writes), to use as evidence later.
 */
const settings = require('../../../src/config/configSealedProtection');
const sealedCore = require('../../../src/util/capeswapSealedCore');
const { isAntiSwapOn, isSealedProtectionOn, startAliasFor } = require('./switches');
const { fetchOwnOrders } = require('../capeswapNew12/buyerPause');

const K = settings.keys;
const TRUSTED_PREFIX = 'capeswapTrustedOnly/';
const SEALED_PREFIX = 'capeswapSealedAck/';
// The steps that start paying for an item
const PAYING_STEPS = [
  'transition/request-payment',
  'transition/request-payment-after-inquiry',
  'transition/request-klarna-payment',
  'transition/request-payment-for-offer',
];
// The exact words the buyer agreed to (en.json CapeSwapSealed.checkout.checkbox)
const ACK_TEXT =
  "I'll film an unbroken unboxing video. Without it, I can't claim missing parts, damage or a wrong item.";

const log = entry => {
  console.log(`[capeswap-sealed-checkout] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const errorOf = (text, status, data) => {
  const error = new Error(text);
  error.status = status;
  error.statusText = text;
  error.data = data;
  error.isCapeSwapSealedCheckoutError = true;
  return error;
};
const isSealedCheckoutError = e => !!e && e.isCapeSwapSealedCheckoutError === true;

/**
 * The claim, ship and return steps run only through /api/capeswap/claims/step, where the
 * server checks the box photos, the video and the return. Never through
 * /api/transition-privileged.
 */
const notHereError = () =>
  errorOf('capeswapClaims/use-claims-step', 400, { capeswapClaims: 'use-claims-step' });

/**
 * The statusText of a "trusted buyers only" refusal: capeswapTrustedOnly/<purchases still
 * needed>/<1 when the buyer lost a claim>. The checkout page reads it.
 */
const trustedErrorText = gap =>
  `${TRUSTED_PREFIX}${gap.purchasesNeeded}/${gap.hasLostClaim ? 1 : 0}`;

/**
 * @param {Object} bodyParams the initiate request's body params
 * @returns {Object} the same, on the claims alias while the switch is on
 */
const withClaimsAlias = (bodyParams, env = process.env) => {
  if (!bodyParams || !bodyParams.processAlias) {
    return bodyParams;
  }
  const alias = startAliasFor(bodyParams.processAlias, env);
  return alias === bodyParams.processAlias ? bodyParams : { ...bodyParams, processAlias: alias };
};

const withoutAckKey = bodyParams => {
  const protectedData = bodyParams?.params?.protectedData;
  if (!protectedData || !(K.sealedAckProtected in protectedData)) {
    return bodyParams;
  }
  const { [K.sealedAckProtected]: dropped, ...kept } = protectedData;
  return { ...bodyParams, params: { ...bodyParams.params, protectedData: kept } };
};

/**
 * Checks a paying step. Answers the body params to send on (the sealed "yes" kept only on a
 * sealed item), or throws a refusal for the buyer.
 *
 * @param {Object} params
 * @param {Object} params.sdk the buyer's SDK (their own orders)
 * @param {Object} params.listing the listing (Marketplace API shape: attributes.publicData,
 *   attributes.price)
 * @param {Object} params.bodyParams
 * @param {string} params.transition
 * @param {boolean} params.isSpeculative a price preview: the trusted check still answers, the
 *   sealed box is not needed yet
 * @param {Function?} params.ownOrders tests
 */
const checkedCheckout = async ({
  sdk,
  listing,
  bodyParams,
  transition,
  isSpeculative,
  env = process.env,
  ownOrders = fetchOwnOrders,
}) => {
  if (!isSealedProtectionOn(env) || !PAYING_STEPS.includes(transition)) {
    return withoutAckKey(bodyParams);
  }
  const attributes = listing?.attributes || {};
  // (anti-swap round 2: from $150 while ANTI_SWAP_PLUS is on, else from $500)
  if (sealedCore.trustedOnlyApplies(attributes, { antiSwap: isAntiSwapOn(env) })) {
    const txs = await ownOrders(sdk);
    const record = sealedCore.buyerRecordOf(txs);
    if (!sealedCore.isTrustedRecord(record)) {
      const gap = sealedCore.trustedGapOf(record);
      log({ event: 'not-trusted', speculative: !!isSpeculative });
      throw errorOf(trustedErrorText(gap), 403, { capeswapTrustedOnly: gap });
    }
  }
  if (!sealedCore.isFactorySealed(attributes.publicData)) {
    return withoutAckKey(bodyParams);
  }
  const said = bodyParams?.params?.protectedData?.[K.sealedAckProtected] === true;
  if (!said && !isSpeculative) {
    log({ event: 'sealed-box-missing' });
    throw errorOf(`${SEALED_PREFIX}missing`, 409, { capeswapSealedAck: 'missing' });
  }
  if (!said) {
    return withoutAckKey(bodyParams);
  }
  return {
    ...bodyParams,
    params: {
      ...bodyParams.params,
      protectedData: { ...(bodyParams.params?.protectedData || {}), [K.sealedAckProtected]: true },
    },
  };
};

/**
 * After a sealed order started: the buyer's "yes", its time and the words, on the order's
 * metadata. Errors are logged only (the order itself already carries the "yes").
 */
const saveSealedAck = async ({ client, transactionId, bodyParams, now = Date.now() }) => {
  if (!client || !transactionId) {
    return;
  }
  if (bodyParams?.params?.protectedData?.[K.sealedAckProtected] !== true) {
    return;
  }
  try {
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: {
        [K.sealedAck]: { sealed: true, checkedAt: new Date(now).toISOString(), text: ACK_TEXT },
      },
    });
  } catch (e) {
    log({ event: 'ack-save-failed', status: e?.status || null });
  }
};

/**
 * The refusal the checkout page reads, from an error's statusText or message.
 *   { kind: 'trusted', purchasesNeeded, hasLostClaim } | { kind: 'sealed' } | null
 */
const refusalOfText = text => {
  const value = `${text || ''}`;
  if (value.indexOf(TRUSTED_PREFIX) === 0) {
    const [needed, lost] = value.slice(TRUSTED_PREFIX.length).split('/');
    return {
      kind: 'trusted',
      purchasesNeeded: parseInt(needed, 10) || 0,
      hasLostClaim: lost === '1',
    };
  }
  return value.indexOf(SEALED_PREFIX) === 0 ? { kind: 'sealed' } : null;
};

module.exports = {
  ACK_TEXT,
  PAYING_STEPS,
  checkedCheckout,
  isSealedCheckoutError,
  notHereError,
  refusalOfText,
  saveSealedAck,
  trustedErrorText,
  withClaimsAlias,
};
