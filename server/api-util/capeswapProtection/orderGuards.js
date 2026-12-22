/**
 * CapeSwap protection suite, Phases 2 and 3: what an order still needs, and what each person sees
 * of it. The claims routes (server/api/capeswapClaims.js) ask before a step runs.
 */
const suite = require('../../../src/config/configProtectionSuite');
const claimsCore = require('../../../src/util/capeswapClaimsCore');
const core = require('../../../src/util/capeswapOrderProtectionCore');
const antiSwapCore = require('../../../src/util/capeswapAntiSwapCore');
const { INSURANCE_MAX_CENTS } = require('../../../src/util/capeswapLabelsCore');
const storage = require('../capeswapFirsts/privateStorage');
const { isProtectionOn, numberOf } = require('./settings');

const linkOf = key => (key ? storage.privatePhotoLink(key) : null);

/**
 * 2.2: must the seller photograph the factory stamp before this order ships?
 *
 * @param {Object} params { sealed, pickup, itemCents }
 */
const lotCodeNeededFor = ({ sealed, pickup, itemCents }, env = process.env) =>
  core.needsLotCode({
    on: isProtectionOn('lotCode', env),
    sealed,
    pickup,
    itemCents,
    minCents: numberOf('lotCodeMinCents', env),
  });

/**
 * 2.2: does a return on this order still wait for the buyer's photo of the stamp?
 */
const returnStampMissing = (tx, env = process.env) => {
  if (!isProtectionOn('lotCode', env)) {
    return false;
  }
  const state = claimsCore.claimStateAfter(tx?.attributes?.lastTransition);
  const stamp = core.returnStampStateOf(tx?.attributes?.metadata, state);
  return stamp.needed && !stamp.saved;
};

/**
 * What one person sees of the buyer's stamp photo. The buyer sees their own photo and that it
 * was received, never how the comparison came out. Null when the order has nothing of it.
 *
 * @param {Object?} check from stampChecks.readStampCheck. Without it a saved photo is 'unsure'.
 */
const returnStampViewOf = (meta, state, role, env = process.env, check = null) => {
  const stamp = core.returnStampStateOf(meta, state);
  if (!stamp.needed || (!isProtectionOn('lotCode', env) && !stamp.saved)) {
    return null;
  }
  const saved = meta?.[suite.lotCode.returnKey] || {};
  const view = {
    saved: stamp.saved,
    open: stamp.open && !stamp.saved,
    at: saved.photo?.at || null,
    url: linkOf(saved.photo?.photoKey),
  };
  if (role === claimsCore.CUSTOMER) {
    return view;
  }
  const result = stamp.saved ? check?.result || 'unsure' : null;
  return {
    ...view,
    beforeUrl: linkOf(core.outboundStampOf(meta)?.photoKey),
    result,
    mismatch: result === 'mismatch',
    why: check?.why || null,
    reason: check?.reason || '',
    beforeCode: check?.beforeCode || null,
    afterCode: check?.afterCode || null,
  };
};

/**
 * 2.3: a bank dispute froze this order. Also when the switch was turned off since: a frozen
 * order must not be refunded a second time.
 */
const isFrozen = tx => core.isFrozenByChargeback(tx?.attributes?.metadata);

/**
 * What one person sees of a bank dispute: the buyer and the seller only that there is one.
 *
 * @param {Object?} details from chargebacks.disputeOfOrder: the reason, the amount, the bank's
 *   date and what was sent. They are in private storage, because both can read the order.
 */
const chargebackViewOf = (tx, role, dayMs, details = null) => {
  const meta = tx?.attributes?.metadata;
  const saved = core.chargebackOf(meta);
  if (!saved) {
    return null;
  }
  const view = { stage: core.chargebackStage(meta), frozen: core.isFrozenByChargeback(meta) };
  if (role !== 'admin') {
    return view;
  }
  return {
    ...view,
    id: saved.id,
    status: saved.status,
    reason: details?.reason || null,
    amount: details?.amount ?? null,
    currency: details?.currency || 'USD',
    openedAt: details?.openedAt || null,
    dueBy: details?.dueBy || null,
    test: details?.test === true,
    stateBefore: saved.stateBefore || null,
    payoutHeld: !!saved.hold?.step,
    sent: details?.sent || null,
    nextTimer: core.nextTimerOf(tx.attributes, dayMs),
  };
};

const isPickup = tx => tx?.attributes?.protectedData?.deliveryMethod === 'pickup';

/**
 * 3.1: does this order ship on a CapeSwap label only? Typed tracking numbers are refused then:
 * a number from another parcel to the same ZIP code would count as delivered.
 */
const shipsOnCapeswapLabel = (tx, env = process.env) =>
  core.needsCapeswapLabel({
    on: isProtectionOn('labelsOnly', env),
    pickup: isPickup(tx),
    itemCents: antiSwapCore.itemCentsOf(tx),
    minCents: numberOf('labelsOnlyMinCents', env),
    maxCents: INSURANCE_MAX_CENTS,
    metadata: tx?.attributes?.metadata,
  });

/**
 * 3.2: the signature at delivery on this order (deliveryLockOf).
 */
const deliveryLockFor = (tx, env = process.env) =>
  core.deliveryLockOf({
    on: isProtectionOn('deliveryLock', env),
    pickup: isPickup(tx),
    itemCents: antiSwapCore.itemCentsOf(tx),
    minCents: numberOf('deliveryLockMinCents', env),
    requiredCents: numberOf('deliveryLockRequiredCents', env),
    metadata: tx?.attributes?.metadata,
  });

/**
 * 3.3: is this return stopped for its weight? Until an admin looked at it.
 */
const isWeightHeld = (tx, env = process.env) => {
  const audit = tx?.attributes?.metadata?.[suite.weight.key];
  return (
    isProtectionOn('weightAudit', env) && audit?.flag === suite.weight.flag && !audit.clearedAt
  );
};

/**
 * What the seller and admins see of it. The pages show the buyer nothing. (The two weights are on
 * the order since the anti-scam layer, where the buyer could read them: this adds no secret.)
 */
const weightAuditViewOf = (tx, role, env = process.env) => {
  const audit = tx?.attributes?.metadata?.[suite.weight.key];
  if (!audit?.flag || role === claimsCore.CUSTOMER) {
    return null;
  }
  return {
    flag: audit.flag,
    outboundOz: audit.outboundOz,
    returnOz: audit.returnOz,
    diffOz: audit.diffOz,
    diffPercent: audit.diffPercent,
    at: audit.at || null,
    clearedAt: audit.clearedAt || null,
    held: isWeightHeld(tx, env),
  };
};

module.exports = {
  shipsOnCapeswapLabel,
  deliveryLockFor,
  isWeightHeld,
  weightAuditViewOf,
  lotCodeNeededFor,
  returnStampMissing,
  returnStampViewOf,
  isFrozen,
  chargebackViewOf,
};
