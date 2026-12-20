/**
 * CapeSwap sealed item protection, Fix 3: the return steps of the purchase process, and the rules
 * around them. No Sharetribe calls, so they can be tested. Shared by the server (the steps it runs,
 * the admin claims page, the tracking watcher), the website (the order page) and the script that
 * writes the process file (ext/sealed-protection/tools/make-claims-process.js).
 *
 * The flow of a claim on the new process version (customer = buyer, provider = seller):
 *
 *   disputed            the buyer opened a claim; the seller answers, then CapeSwap decides
 *     -> operator-approve-return      CapeSwap: approved for a return
 *   return-label-due    the seller adds a prepaid return label (2 days)
 *     -> add-return-label             the seller (CapeSwap's server checks the label is saved)
 *     -> operator-add-return-label    CapeSwap adds it for the seller
 *     -> expire-return-label          no label in 2 days: CapeSwap reviews
 *   return-requested    the buyer ships it back with tracking (5 days)
 *     -> mark-return-shipped          the buyer (the server checks the tracking is saved)
 *     -> expire-return-shipping       not shipped in 5 days: claim closed, the seller is paid
 *   return-shipped      on its way back
 *     -> operator-mark-return-delivered   tracking shows it delivered (the server's watcher)
 *     -> mark-return-received         the seller says it arrived before tracking did
 *     -> expire-return-delivery       never delivered in 21 days: CapeSwap reviews
 *   return-delivered    the seller opens it on video and chooses (2 days)
 *     -> refund-after-return-check     "It matches what I sent": the buyer is refunded
 *     -> auto-refund-after-return-check   no answer in 2 days: the buyer is refunded
 *     -> decline-return               "It doesn't match" (with a video or photos): CapeSwap reviews
 *   return-review       CapeSwap compares the box photos, the unboxing video and the return video
 *     -> operator-deny-after-return   a swap or damage by the buyer: the seller is paid
 *     -> operator-refund-after-return the buyer is refunded
 *     -> auto-refund-from-return-review   no decision in 14 days: the buyer is refunded
 *
 * The seller's payout stays on hold the whole time: only the steps marked "payout" send it, and
 * only the steps marked "refund" refund the buyer.
 */
const configSealedProtection = require('../config/configSealedProtection');

const CUSTOMER = 'customer';
const PROVIDER = 'provider';
const OPERATOR = 'operator';
const TIMER = 'timer';

const STATES = {
  DISPUTED: 'disputed',
  RETURN_LABEL_DUE: 'return-label-due',
  RETURN_REQUESTED: 'return-requested',
  RETURN_SHIPPED: 'return-shipped',
  RETURN_DELIVERED: 'return-delivered',
  RETURN_REVIEW: 'return-review',
  RECEIVED: 'received',
  CANCELED: 'canceled',
};

const days = configSealedProtection.days;

/**
 * The new steps. `after` is the timer of a timed step: so many days after the order first
 * entered `from`. `money` is what the step does with the money.
 */
const STEPS = {
  'transition/operator-approve-return': {
    by: OPERATOR,
    from: STATES.DISPUTED,
    to: STATES.RETURN_LABEL_DUE,
  },
  'transition/add-return-label': {
    by: PROVIDER,
    privileged: true,
    from: STATES.RETURN_LABEL_DUE,
    to: STATES.RETURN_REQUESTED,
  },
  'transition/operator-add-return-label': {
    by: OPERATOR,
    from: STATES.RETURN_LABEL_DUE,
    to: STATES.RETURN_REQUESTED,
  },
  'transition/expire-return-label': {
    by: TIMER,
    after: days.returnLabel,
    from: STATES.RETURN_LABEL_DUE,
    to: STATES.RETURN_REVIEW,
  },
  'transition/mark-return-shipped': {
    by: CUSTOMER,
    privileged: true,
    from: STATES.RETURN_REQUESTED,
    to: STATES.RETURN_SHIPPED,
  },
  'transition/expire-return-shipping': {
    by: TIMER,
    after: days.returnShip,
    from: STATES.RETURN_REQUESTED,
    to: STATES.RECEIVED,
    money: 'payout',
  },
  'transition/operator-mark-return-delivered': {
    by: OPERATOR,
    from: STATES.RETURN_SHIPPED,
    to: STATES.RETURN_DELIVERED,
  },
  'transition/mark-return-received': {
    by: PROVIDER,
    privileged: true,
    from: STATES.RETURN_SHIPPED,
    to: STATES.RETURN_DELIVERED,
  },
  'transition/expire-return-delivery': {
    by: TIMER,
    after: days.returnDelivery,
    from: STATES.RETURN_SHIPPED,
    to: STATES.RETURN_REVIEW,
  },
  'transition/refund-after-return-check': {
    by: PROVIDER,
    privileged: true,
    from: STATES.RETURN_DELIVERED,
    to: STATES.CANCELED,
    money: 'refund',
  },
  'transition/auto-refund-after-return-check': {
    by: TIMER,
    after: days.returnCheck,
    from: STATES.RETURN_DELIVERED,
    to: STATES.CANCELED,
    money: 'refund',
  },
  'transition/decline-return': {
    by: PROVIDER,
    privileged: true,
    from: STATES.RETURN_DELIVERED,
    to: STATES.RETURN_REVIEW,
  },
  'transition/operator-deny-after-return': {
    by: OPERATOR,
    from: STATES.RETURN_REVIEW,
    to: STATES.RECEIVED,
    money: 'payout',
  },
  'transition/operator-refund-after-return': {
    by: OPERATOR,
    from: STATES.RETURN_REVIEW,
    to: STATES.CANCELED,
    money: 'refund',
  },
  'transition/auto-refund-from-return-review': {
    by: TIMER,
    after: days.returnReview,
    from: STATES.RETURN_REVIEW,
    to: STATES.CANCELED,
    money: 'refund',
  },
};
const STEP_NAMES = Object.keys(STEPS);

// Steps that were already in the process and become server-only on the new version, so
// CapeSwap's server can check them first (box photos before shipping, the video in a claim)
const CHECKED_OLD_STEPS = [
  'transition/mark-delivered',
  'transition/dispute',
  'transition/dispute-after-carrier-delivered',
];

// The steps a buyer or a seller runs through CapeSwap's server on the new version
const SERVER_RUN_STEPS = [
  ...CHECKED_OLD_STEPS,
  ...STEP_NAMES.filter(name => STEPS[name].privileged),
];

const stepsWith = money => STEP_NAMES.filter(name => STEPS[name].money === money);
// The new steps that refund the buyer in full
const REFUND_STEPS = stepsWith('refund');
// The new steps that send the seller's payout
const PAYOUT_STEPS = stepsWith('payout');
// Claims the buyer lost: the old "decided for the seller" step and the new ones
const CLAIM_LOST_STEPS = ['transition/mark-received-from-disputed', ...PAYOUT_STEPS];
// Every refund of a claim, old and new
const CLAIM_REFUND_STEPS = [
  'transition/cancel-from-disputed',
  'transition/auto-cancel-from-disputed',
  ...REFUND_STEPS,
];
// The steps that open a claim (the same names on every version)
const CLAIM_OPEN_STEPS = [
  'transition/dispute',
  'transition/operator-dispute',
  'transition/dispute-after-carrier-delivered',
  'transition/operator-dispute-after-carrier-delivered',
];

const RETURN_STATES = [
  STATES.RETURN_LABEL_DUE,
  STATES.RETURN_REQUESTED,
  STATES.RETURN_SHIPPED,
  STATES.RETURN_DELIVERED,
  STATES.RETURN_REVIEW,
];
// An open claim: waiting on someone
const OPEN_CLAIM_STATES = [STATES.DISPUTED, ...RETURN_STATES];

const isClaimsStep = name => Object.prototype.hasOwnProperty.call(STEPS, `${name}`);
const isServerRunStep = name => SERVER_RUN_STEPS.includes(name);

/**
 * The state an order is in after its last step, for the claim states only (null otherwise).
 *
 * @param {string?} lastTransition
 * @returns {string|null}
 */
const claimStateAfter = lastTransition => {
  if (CLAIM_OPEN_STEPS.includes(lastTransition)) {
    return STATES.DISPUTED;
  }
  const step = STEPS[lastTransition];
  return step && RETURN_STATES.includes(step.to) ? step.to : null;
};

/**
 * Is this order on a process version with the return steps?
 *
 * @param {Object?} attributes the order's attributes (processName, processVersion)
 * @param {number?} fromVersion CLAIMS_FROM_PROCESS_VERSION
 * @returns {boolean}
 */
const isClaimsOrder = (attributes, fromVersion) => {
  const { processName, processVersion } = attributes || {};
  return (
    processName === 'default-purchase' &&
    Number.isInteger(fromVersion) &&
    fromVersion > 0 &&
    Number.isInteger(processVersion) &&
    processVersion >= fromVersion
  );
};

/**
 * The number from CLAIMS_FROM_PROCESS_VERSION, or null.
 *
 * @param {string?} raw
 * @returns {number|null}
 */
const fromVersionOf = raw => {
  const value = `${raw == null ? '' : raw}`.trim();
  if (!/^[0-9]{1,4}$/.test(value)) {
    return null;
  }
  const n = parseInt(value, 10);
  return n > 0 ? n : null;
};

/**
 * The alias a new order starts on. While the switch is on, an order that would start on one of
 * the purchase aliases starts on the claims alias instead.
 *
 * @param {string?} alias what the order would start on
 * @param {Object} options { on: boolean, claimsAlias?: string }
 * @returns {string?}
 */
const startAliasFor = (alias, { on, claimsAlias } = {}) =>
  on && configSealedProtection.replacesAliases.includes(alias)
    ? claimsAlias || configSealedProtection.processAlias
    : alias;

module.exports = {
  CUSTOMER,
  PROVIDER,
  OPERATOR,
  TIMER,
  STATES,
  STEPS,
  STEP_NAMES,
  CHECKED_OLD_STEPS,
  SERVER_RUN_STEPS,
  REFUND_STEPS,
  PAYOUT_STEPS,
  CLAIM_LOST_STEPS,
  CLAIM_REFUND_STEPS,
  CLAIM_OPEN_STEPS,
  RETURN_STATES,
  OPEN_CLAIM_STATES,
  isClaimsStep,
  isServerRunStep,
  claimStateAfter,
  isClaimsOrder,
  fromVersionOf,
  startAliasFor,
};
