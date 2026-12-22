/**
 * CapeSwap protection suite: the order steps that hold a payout. PREPARED ONLY: they are in the
 * process files of ext/protection-suite, which aren't on any Sharetribe environment, and wait
 * for the developer review. The script that writes those files, the server's hooks
 * (server/api-util/capeswapProtection/payoutHold.js) and the tests read them from here.
 *
 * Sharetribe's own timers pay the seller or refund the buyer, and no server can stop a timer. A
 * payout or a refund can only wait in a state that has no such timer:
 *
 *   payout-hold      a flagged order after delivery (its weight is off, say). CapeSwap releases
 *                    the payout, or opens a claim. Left alone, the seller is paid after 60 days.
 *   bank-dispute     the buyer's bank opened a dispute: from every state a paid order can be in.
 *                    No timer at all. CapeSwap ends it when the bank has decided.
 *   bank-refunded    the bank gave the buyer the money back: no refund, no payout. The end.
 *
 * And one more step: a return whose weight doesn't match goes from "delivered back" to
 * CapeSwap's review, instead of being refunded after 2 days.
 */
const claimsCore = require('./capeswapClaimsCore');

const S = claimsCore.STATES;
const OPERATOR = 'operator';
const TIMER = 'timer';

const STATES = {
  PAYOUT_HOLD: 'payout-hold',
  BANK_DISPUTE: 'bank-dispute',
  BANK_REFUNDED: 'bank-refunded',
};
const HOLD_DAYS = 60;

const step = name => `transition/${name}`;

// Where a paid order can be when its bank dispute comes
const FREEZE_FROM = [
  'purchased',
  'delivered',
  'carrier-delivered',
  S.DISPUTED,
  ...claimsCore.RETURN_STATES,
  STATES.PAYOUT_HOLD,
];
const freezeStep = state => step(`operator-freeze-from-${state}`);
const HOLD_FROM = ['delivered', 'carrier-delivered'];
const holdStep = state => step(`operator-hold-payout-from-${state}`);
const RELEASE = step('operator-release-payout');

const operatorStep = (from, to, money) => ({ by: OPERATOR, from, to, ...(money ? { money } : {}) });

const STEPS = {
  // A return whose weight is off: CapeSwap looks first
  [step('operator-review-return')]: operatorStep(S.RETURN_DELIVERED, S.RETURN_REVIEW),
  // A flagged order: its payout waits
  ...HOLD_FROM.reduce(
    (all, state) => ({ ...all, [holdStep(state)]: operatorStep(state, STATES.PAYOUT_HOLD) }),
    {}
  ),
  [RELEASE]: operatorStep(STATES.PAYOUT_HOLD, S.RECEIVED, 'payout'),
  [step('operator-dispute-from-payout-hold')]: operatorStep(STATES.PAYOUT_HOLD, S.DISPUTED),
  [step('auto-release-payout')]: {
    by: TIMER,
    after: HOLD_DAYS,
    from: STATES.PAYOUT_HOLD,
    to: S.RECEIVED,
    money: 'payout',
  },
  // A bank dispute: everything stops
  ...FREEZE_FROM.reduce(
    (all, state) => ({ ...all, [freezeStep(state)]: operatorStep(state, STATES.BANK_DISPUTE) }),
    {}
  ),
  // The bank decided for CapeSwap: the seller is paid, or (an open claim was right) the buyer
  // is refunded
  [step('operator-pay-after-bank-dispute')]: operatorStep(
    STATES.BANK_DISPUTE,
    S.RECEIVED,
    'payout'
  ),
  [step('operator-refund-after-bank-dispute')]: operatorStep(
    STATES.BANK_DISPUTE,
    S.CANCELED,
    'refund'
  ),
  // The bank decided for the buyer, who has the money already
  [step('operator-close-lost-bank-dispute')]: operatorStep(
    STATES.BANK_DISPUTE,
    STATES.BANK_REFUNDED
  ),
};
const STEP_NAMES = Object.keys(STEPS);

/**
 * The state an order is in after one of these steps, or null.
 */
const holdStateAfter = lastTransition => {
  const to = STEPS[lastTransition]?.to;
  return Object.values(STATES).includes(to) ? to : null;
};

/**
 * The step that holds the payout of an order in this state (or frees it), or null.
 */
const payoutHoldStep = (state, { release = false } = {}) =>
  release
    ? state === STATES.PAYOUT_HOLD
      ? RELEASE
      : null
    : HOLD_FROM.includes(state)
    ? holdStep(state)
    : null;

/** The step that stops an order for a bank dispute, or null (it is over, or stopped already). */
const bankDisputeStep = state => (FREEZE_FROM.includes(state) ? freezeStep(state) : null);

module.exports = {
  STATES,
  STEPS,
  STEP_NAMES,
  HOLD_DAYS,
  FREEZE_FROM,
  HOLD_FROM,
  holdStateAfter,
  payoutHoldStep,
  bankDisputeStep,
};
