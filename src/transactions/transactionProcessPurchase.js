/**
 * Transaction process graph for product orders:
 *   - default-purchase
 */

import {
  PAYMENT_METHOD_CARD,
  PAYMENT_METHOD_KLARNA,
  stripePaymentMethodInfo,
} from './paymentMethods';
// CapeSwap offers (Build 6, OFFERS): the offer steps and the states they lead to. They exist
// only in the process versions behind the aliases default-purchase/offers-1 and offers-2
// (ext/offers/default-purchase); the rules are in src/util/capeswapOffersCore.js.
import * as offersCore from '../util/capeswapOffersCore';
// Klarna at checkout (CHECKOUT_KLARNA): the Klarna steps. They exist only in the process
// version behind the alias default-purchase/klarna-1 (ext/klarna/default-purchase); the rules
// are in src/util/capeswapKlarnaCore.js.
import * as klarnaCore from '../util/capeswapKlarnaCore';
// Sealed item protection (SEALED_PROTECTION): the return check after a claim. The steps exist
// only in the process version behind default-purchase/claims-1 (ext/sealed-protection); the
// rules are in src/util/capeswapClaimsCore.js.
import * as claimsCore from '../util/capeswapClaimsCore';

// 'transition/make-offer-1' -> 'MAKE_OFFER_1', 'offer-1-pending' -> 'OFFER_1_PENDING'
const constantNameOf = name =>
  name
    .replace(/^transition\//, '')
    .replace(/-/g, '_')
    .toUpperCase();
const offerTransitions = offersCore.STEP_NAMES.reduce(
  (all, name) => ({ ...all, [constantNameOf(name)]: name }),
  {}
);
const offerStateNames = [
  ...new Set(
    offersCore.STEP_NAMES.map(name => offersCore.STEPS[name].to).filter(
      state => state !== offersCore.STATES.PURCHASED
    )
  ),
];
const offerStates = offerStateNames.reduce(
  (all, state) => ({ ...all, [constantNameOf(state)]: state }),
  {}
);
// Sealed item protection: OPERATOR_APPROVE_RETURN, ADD_RETURN_LABEL, ... and the return states
const claimsTransitions = claimsCore.STEP_NAMES.reduce(
  (all, name) => ({ ...all, [constantNameOf(name)]: name }),
  {}
);
const claimsStates = claimsCore.RETURN_STATES.reduce(
  (all, state) => ({ ...all, [constantNameOf(state)]: state }),
  {}
);
// { state: { on: { step: state } } } for the steps from "disputed" on
const claimsGraphStates = claimsCore.STEP_NAMES.reduce((all, name) => {
  const { from, to } = claimsCore.STEPS[name];
  return { ...all, [from]: { on: { ...(all[from]?.on || {}), [name]: to } } };
}, {});

/**
 * Transitions
 *
 * These strings must sync with values defined in Marketplace API,
 * since transaction objects given by API contain info about last transitions.
 * All the actions in API side happen in transitions,
 * so we need to understand what those strings mean.
 */

export const transitions = {
  // When a customer makes an order for a listing, a transaction is
  // created with the initial request-payment transition.
  // At this transition a PaymentIntent is created by Marketplace API.
  // After this transition, the actual payment must be made on client-side directly to Stripe.
  REQUEST_PAYMENT: 'transition/request-payment',

  // A customer can also initiate a transaction with an inquiry, and
  // then transition that with a request.
  INQUIRE: 'transition/inquire',
  REQUEST_PAYMENT_AFTER_INQUIRY: 'transition/request-payment-after-inquiry',

  // Stripe SDK might need to ask 3D security from customer, in a separate front-end step.
  // Therefore we need to make another transition to Marketplace API,
  // to tell that the payment is confirmed.
  CONFIRM_PAYMENT: 'transition/confirm-payment',

  // If the payment is not confirmed in the time limit set in transaction process (by default 15min)
  // the transaction will expire automatically.
  EXPIRE_PAYMENT: 'transition/expire-payment',

  // Provider or opeartor can mark the product shipped/delivered
  MARK_DELIVERED: 'transition/mark-delivered',
  OPERATOR_MARK_DELIVERED: 'transition/operator-mark-delivered',

  // Customer can mark the product received (e.g. picked up from provider)
  MARK_RECEIVED_FROM_PURCHASED: 'transition/mark-received-from-purchased',

  // Automatic cancellation happens if none marks the delivery happened
  AUTO_CANCEL: 'transition/auto-cancel',

  // Operator can cancel the purchase before product has been marked as delivered / received
  CANCEL: 'transition/cancel',

  // If provider has marked the product delivered (e.g. shipped),
  // customer can then mark the product received
  MARK_RECEIVED: 'transition/mark-received',

  // If customer doesn't mark the product received manually, it can happen automatically
  AUTO_MARK_RECEIVED: 'transition/auto-mark-received',

  // When provider has marked the product delivered, customer or operator can dispute the transaction
  DISPUTE: 'transition/dispute',
  OPERATOR_DISPUTE: 'transition/operator-dispute',

  // If nothing is done to disputed transaction it ends up to Canceled state
  AUTO_CANCEL_FROM_DISPUTED: 'transition/auto-cancel-from-disputed',

  // Operator can cancel disputed transaction manually
  CANCEL_FROM_DISPUTED: 'transition/cancel-from-disputed',

  // Operator can mark the disputed transaction as received
  MARK_RECEIVED_FROM_DISPUTED: 'transition/mark-received-from-disputed',

  // System moves transaction automatically from received state to complete state
  // This makes it possible to to add notifications to that single transition.
  AUTO_COMPLETE: 'transition/auto-complete',

  // Reviews are given through transaction transitions. Review 1 can be
  // by provider or customer, and review 2 will be the other party of
  // the transaction.
  REVIEW_1_BY_PROVIDER: 'transition/review-1-by-provider',
  REVIEW_2_BY_PROVIDER: 'transition/review-2-by-provider',
  REVIEW_1_BY_CUSTOMER: 'transition/review-1-by-customer',
  REVIEW_2_BY_CUSTOMER: 'transition/review-2-by-customer',
  EXPIRE_CUSTOMER_REVIEW_PERIOD: 'transition/expire-customer-review-period',
  EXPIRE_PROVIDER_REVIEW_PERIOD: 'transition/expire-provider-review-period',
  EXPIRE_REVIEW_PERIOD: 'transition/expire-review-period',

  // CapeSwap launch basics, Build 5: only in the prepared process version
  // (ext/launch-basics/default-purchase/, not live yet). CapeSwap's server makes the first one
  // when the carrier's tracking shows the order delivered.
  OPERATOR_MARK_CARRIER_DELIVERED: 'transition/operator-mark-carrier-delivered',
  MARK_RECEIVED_AFTER_CARRIER_DELIVERED: 'transition/mark-received-after-carrier-delivered',
  AUTO_MARK_RECEIVED_AFTER_CARRIER_DELIVERED:
    'transition/auto-mark-received-after-carrier-delivered',
  DISPUTE_AFTER_CARRIER_DELIVERED: 'transition/dispute-after-carrier-delivered',
  OPERATOR_DISPUTE_AFTER_CARRIER_DELIVERED: 'transition/operator-dispute-after-carrier-delivered',

  // CapeSwap offers (Build 6): MAKE_OFFER_1, ACCEPT_OFFER_1, COUNTER_OFFER_1, ...,
  // REQUEST_PAYMENT_FOR_OFFER, CONFIRM_OFFER_PAYMENT, EXPIRE_OFFER_HOLD, ...
  ...offerTransitions,

  // Klarna at checkout (CHECKOUT_KLARNA). The buyer picks Klarna: the item is held while they
  // pay on Klarna's own page.
  REQUEST_KLARNA_PAYMENT: klarnaCore.REQUEST_KLARNA_PAYMENT,
  // The buyer came back from Klarna and the payment went through
  CONFIRM_KLARNA_PAYMENT: klarnaCore.CONFIRM_KLARNA_PAYMENT,
  // The same, made by CapeSwap's server when the buyer paid and never came back
  OPERATOR_CONFIRM_KLARNA_PAYMENT: klarnaCore.OPERATOR_CONFIRM_KLARNA_PAYMENT,
  // Nobody paid in time, or CapeSwap's server ended the wait (the buyer pays another way)
  EXPIRE_KLARNA_PAYMENT: klarnaCore.EXPIRE_KLARNA_PAYMENT,
  CANCEL_KLARNA_PAYMENT: klarnaCore.CANCEL_KLARNA_PAYMENT,

  // Sealed item protection (SEALED_PROTECTION): CapeSwap approves a return, the seller adds
  // the prepaid label, the buyer ships it, the seller checks it. See src/util/capeswapClaimsCore.js.
  ...claimsTransitions,
};

/**
 * States
 *
 * These constants are only for making it clear how transitions work together.
 * You should not use these constants outside of this file.
 *
 * Note: these states are not in sync with states used transaction process definitions
 *       in Marketplace API. Only last transitions are passed along transaction object.
 */

export const states = {
  INITIAL: 'initial',
  INQUIRY: 'inquiry',
  PENDING_PAYMENT: 'pending-payment',
  PAYMENT_EXPIRED: 'payment-expired',
  PURCHASED: 'purchased',
  DELIVERED: 'delivered',
  // CapeSwap launch basics, Build 5: the carrier's tracking shows it delivered
  CARRIER_DELIVERED: 'carrier-delivered',
  RECEIVED: 'received',
  DISPUTED: 'disputed',
  CANCELED: 'canceled',
  COMPLETED: 'completed',
  REVIEWED: 'reviewed',
  REVIEWED_BY_CUSTOMER: 'reviewed-by-customer',
  REVIEWED_BY_PROVIDER: 'reviewed-by-provider',

  // CapeSwap offers (Build 6): OFFER_1_PENDING, COUNTER_1_PENDING, ..., OFFER_ACCEPTED,
  // OFFER_PENDING_PAYMENT, OFFER_DECLINED, OFFER_WITHDRAWN, OFFER_EXPIRED, OFFER_CLOSED,
  // OFFER_HOLD_EXPIRED
  ...offerStates,

  // Klarna at checkout (CHECKOUT_KLARNA): the buyer is at Klarna and has not paid yet
  KLARNA_PENDING_PAYMENT: klarnaCore.STATES.WAITING,

  // Sealed item protection: RETURN_LABEL_DUE, RETURN_REQUESTED, RETURN_SHIPPED,
  // RETURN_DELIVERED, RETURN_REVIEW
  ...claimsStates,
};

// CapeSwap offers (Build 6): the offer part of the graph, { state: { on: { step: state } } }.
// A step with no "from" starts an order.
const offerGraphStates = offersCore.STEP_NAMES.reduce((all, name) => {
  const { from, to } = offersCore.STEPS[name];
  const fromState = from || states.INITIAL;
  return { ...all, [fromState]: { on: { ...(all[fromState]?.on || {}), [name]: to } } };
}, offerStateNames.reduce((all, state) => ({ ...all, [state]: {} }), {}));

/**
 * Description of transaction process graph
 *
 * You should keep this in sync with transaction process defined in Marketplace API
 *
 * Note: we don't use yet any state machine library,
 *       but this description format is following Xstate (FSM library)
 *       https://xstate.js.org/docs/
 */
export const graph = {
  // id is defined only to support Xstate format.
  // However if you have multiple transaction processes defined,
  // it is best to keep them in sync with transaction process aliases.
  id: 'default-purchase/release-1',

  // This 'initial' state is a starting point for new transaction
  initial: states.INITIAL,

  // States
  states: {
    // CapeSwap offers (Build 6): every offer state and its steps
    ...offerGraphStates,
    [states.INITIAL]: {
      on: {
        [transitions.INQUIRE]: states.INQUIRY,
        [transitions.REQUEST_PAYMENT]: states.PENDING_PAYMENT,
        // CapeSwap offers (Build 6): a first offer starts an order too
        ...offerGraphStates[states.INITIAL].on,
        // Klarna at checkout (CHECKOUT_KLARNA): a Klarna order starts with its own step
        [transitions.REQUEST_KLARNA_PAYMENT]: states.KLARNA_PENDING_PAYMENT,
      },
    },
    [states.INQUIRY]: {
      on: {
        [transitions.REQUEST_PAYMENT_AFTER_INQUIRY]: states.PENDING_PAYMENT,
      },
    },

    [states.PENDING_PAYMENT]: {
      on: {
        [transitions.EXPIRE_PAYMENT]: states.PAYMENT_EXPIRED,
        [transitions.CONFIRM_PAYMENT]: states.PURCHASED,
      },
    },

    // Klarna at checkout (CHECKOUT_KLARNA)
    [states.KLARNA_PENDING_PAYMENT]: {
      on: {
        [transitions.CONFIRM_KLARNA_PAYMENT]: states.PURCHASED,
        [transitions.OPERATOR_CONFIRM_KLARNA_PAYMENT]: states.PURCHASED,
        [transitions.EXPIRE_KLARNA_PAYMENT]: states.PAYMENT_EXPIRED,
        [transitions.CANCEL_KLARNA_PAYMENT]: states.PAYMENT_EXPIRED,
      },
    },

    [states.PAYMENT_EXPIRED]: {},
    [states.PURCHASED]: {
      on: {
        [transitions.MARK_DELIVERED]: states.DELIVERED,
        [transitions.OPERATOR_MARK_DELIVERED]: states.DELIVERED,
        [transitions.MARK_RECEIVED_FROM_PURCHASED]: states.RECEIVED,
        [transitions.AUTO_CANCEL]: states.CANCELED,
        [transitions.CANCEL]: states.CANCELED,
      },
    },

    [states.CANCELED]: {},

    [states.DELIVERED]: {
      on: {
        [transitions.MARK_RECEIVED]: states.RECEIVED,
        [transitions.AUTO_MARK_RECEIVED]: states.RECEIVED,
        [transitions.DISPUTE]: states.DISPUTED,
        [transitions.OPERATOR_DISPUTE]: states.DISPUTED,
        [transitions.OPERATOR_MARK_CARRIER_DELIVERED]: states.CARRIER_DELIVERED,
      },
    },

    [states.CARRIER_DELIVERED]: {
      on: {
        [transitions.MARK_RECEIVED_AFTER_CARRIER_DELIVERED]: states.RECEIVED,
        [transitions.AUTO_MARK_RECEIVED_AFTER_CARRIER_DELIVERED]: states.RECEIVED,
        [transitions.DISPUTE_AFTER_CARRIER_DELIVERED]: states.DISPUTED,
        [transitions.OPERATOR_DISPUTE_AFTER_CARRIER_DELIVERED]: states.DISPUTED,
      },
    },

    [states.DISPUTED]: {
      on: {
        [transitions.AUTO_CANCEL_FROM_DISPUTED]: states.CANCELED,
        [transitions.CANCEL_FROM_DISPUTED]: states.CANCELED,
        [transitions.MARK_RECEIVED_FROM_DISPUTED]: states.RECEIVED,
        // Sealed item protection: CapeSwap approves a return
        ...claimsGraphStates[states.DISPUTED].on,
      },
    },
    // Sealed item protection: the return check
    ...claimsCore.RETURN_STATES.reduce(
      (all, state) => ({ ...all, [state]: claimsGraphStates[state] }),
      {}
    ),

    [states.RECEIVED]: {
      on: {
        [transitions.AUTO_COMPLETE]: states.COMPLETED,
      },
    },

    [states.COMPLETED]: {
      on: {
        [transitions.EXPIRE_REVIEW_PERIOD]: states.REVIEWED,
        [transitions.REVIEW_1_BY_CUSTOMER]: states.REVIEWED_BY_CUSTOMER,
        [transitions.REVIEW_1_BY_PROVIDER]: states.REVIEWED_BY_PROVIDER,
      },
    },

    [states.REVIEWED_BY_CUSTOMER]: {
      on: {
        [transitions.REVIEW_2_BY_PROVIDER]: states.REVIEWED,
        [transitions.EXPIRE_PROVIDER_REVIEW_PERIOD]: states.REVIEWED,
      },
    },
    [states.REVIEWED_BY_PROVIDER]: {
      on: {
        [transitions.REVIEW_2_BY_CUSTOMER]: states.REVIEWED,
        [transitions.EXPIRE_CUSTOMER_REVIEW_PERIOD]: states.REVIEWED,
      },
    },
    [states.REVIEWED]: { type: 'final' },
  },
};

// Whose step a past step is in the wording of the transition history (e.g. ActivityFeed), when
// that is not the one who ran it. Build 6B: CapeSwap's server pays an accepted offer with the
// buyer's saved card because the buyer asked for that, so it reads as the buyer's own order
// ("You placed an order"), the same as a payment made by hand. Null: go by who ran the step.
// Klarna at checkout (CHECKOUT_KLARNA): the same for an order CapeSwap's server finished because
// the buyer paid at Klarna and never came back. The buyer paid, so it is the buyer's order.
export const actorOfPastTransition = transition =>
  [transitions.AUTOPAY_OFFER, transitions.OPERATOR_CONFIRM_KLARNA_PAYMENT].includes(transition)
    ? offersCore.CUSTOMER
    : null;

// Check if a transition is the kind that should be rendered
// when showing transition history (e.g. ActivityFeed)
// The first transition and most of the expiration transitions made by system are not relevant
export const isRelevantPastTransition = transition => {
  return [
    transitions.CONFIRM_PAYMENT,
    // CapeSwap offers (Build 6): the payment of an accepted offer
    transitions.CONFIRM_OFFER_PAYMENT,
    // Build 6B: the same payment, made with the buyer's saved card
    transitions.AUTOPAY_OFFER,
    // Klarna at checkout (CHECKOUT_KLARNA): the Klarna payment
    transitions.CONFIRM_KLARNA_PAYMENT,
    transitions.OPERATOR_CONFIRM_KLARNA_PAYMENT,
    transitions.AUTO_CANCEL,
    transitions.CANCEL,
    transitions.MARK_DELIVERED,
    transitions.OPERATOR_MARK_DELIVERED,
    transitions.DISPUTE,
    transitions.OPERATOR_DISPUTE,
    transitions.OPERATOR_MARK_CARRIER_DELIVERED,
    transitions.DISPUTE_AFTER_CARRIER_DELIVERED,
    transitions.OPERATOR_DISPUTE_AFTER_CARRIER_DELIVERED,
    transitions.AUTO_COMPLETE,
    transitions.AUTO_CANCEL_FROM_DISPUTED,
    transitions.CANCEL_FROM_DISPUTED,
    // Sealed item protection: every step of the return check
    ...claimsCore.STEP_NAMES,
    transitions.REVIEW_1_BY_CUSTOMER,
    transitions.REVIEW_1_BY_PROVIDER,
    transitions.REVIEW_2_BY_CUSTOMER,
    transitions.REVIEW_2_BY_PROVIDER,
  ].includes(transition);
};
export const isCustomerReview = transition => {
  return [transitions.REVIEW_1_BY_CUSTOMER, transitions.REVIEW_2_BY_CUSTOMER].includes(transition);
};

export const isProviderReview = transition => {
  return [transitions.REVIEW_1_BY_PROVIDER, transitions.REVIEW_2_BY_PROVIDER].includes(transition);
};

// Check if the given transition is privileged.
//
// Privileged transitions need to be handled from a secure context,
// i.e. the backend. This helper is used to check if the transition
// should go through the local API endpoints, or if using JS SDK is
// enough.
export const isPrivileged = transition => {
  return [
    transitions.REQUEST_PAYMENT,
    transitions.REQUEST_PAYMENT_AFTER_INQUIRY,
    // CapeSwap offers (Build 6): every step that sets a price, holds stock or starts a payment
    ...offersCore.SERVER_ONLY_STEPS,
    // Klarna at checkout (CHECKOUT_KLARNA): the step that sets the price and holds the item
    transitions.REQUEST_KLARNA_PAYMENT,
  ].includes(transition);
};

/**
 * Client-side map of payment methods this process handles at checkout.
 *
 * Structure: supportedPayments[processor][methodId] = { paymentDirection }
 *
 * This does not create Stripe/Sharetribe support by itself. Support depends on the
 * transaction process saved to the Sharetribe backend (CLI): transitions and their
 * Stripe actions. Only declare methods your backend process is built for.
 *
 * paymentDirection:
 * - 'pull' — card-style: authorize now, capture later (e.g. when the provider accepts)
 * - 'push' — customer pays on confirm; funds are pushed (no preauthorization)
 *
 * Defaults come from paymentMethods.js via stripePaymentMethodInfo; override only if needed.
 */
export const supportedPayments = {
  stripe: {
    ...stripePaymentMethodInfo(PAYMENT_METHOD_CARD),
    // Klarna at checkout (CHECKOUT_KLARNA). Listed here so the process knows its steps; the
    // checkout page shows it only while the switch is on and the order fits
    // (src/util/capeswapKlarna.js).
    ...stripePaymentMethodInfo(PAYMENT_METHOD_KLARNA),
  },
};

/**
 * Resolve checkout transitions for a payment method and transaction state.
 *
 * @param {Object} params
 * @param {string} params.paymentProcessor - e.g. 'stripe'
 * @param {string} params.paymentMethod - e.g. 'card'
 * @param {string} [params.state='initial'] - current transaction state (from process.states)
 * @param {string} [params.unsupportedPaymentErrorMessage] - shared error message from transaction.js wrapper
 * @returns {{ requestPaymentTransition: string, confirmPaymentTransition: string }}
 * @throws {Error} when paymentProcessor/paymentMethod is not in supportedPayments
 */
export const getCheckoutPaymentTransitions = ({
  paymentProcessor,
  paymentMethod,
  state = 'initial',
  unsupportedPaymentErrorMessage,
}) => {
  const paymentConfig = supportedPayments[paymentProcessor]?.[paymentMethod];
  if (!paymentConfig) {
    const errorMessage =
      unsupportedPaymentErrorMessage ||
      `Unsupported payment: processor=${paymentProcessor}, method=${paymentMethod}`;
    throw new Error(errorMessage);
  }

  const isInquiry = state === states.INQUIRY;
  // CapeSwap offers (Build 6): paying an accepted offer has its own two steps
  if ([states.OFFER_ACCEPTED, states.OFFER_PENDING_PAYMENT].includes(state)) {
    return {
      requestPaymentTransition: transitions.REQUEST_PAYMENT_FOR_OFFER,
      confirmPaymentTransition: transitions.CONFIRM_OFFER_PAYMENT,
    };
  }

  // Klarna at checkout (CHECKOUT_KLARNA): a Klarna order has its own two steps. It is always
  // a new order (or one that already waits for its Klarna payment).
  if (paymentMethod === PAYMENT_METHOD_KLARNA) {
    // (an order that has not started has no step yet, so it has no state either)
    const isNewOrder = state == null || state === states.INITIAL;
    if (!isNewOrder && state !== states.KLARNA_PENDING_PAYMENT) {
      throw new Error(
        unsupportedPaymentErrorMessage ||
          `Unsupported payment: method=${paymentMethod}, state=${state}`
      );
    }
    return {
      requestPaymentTransition: transitions.REQUEST_KLARNA_PAYMENT,
      confirmPaymentTransition: transitions.CONFIRM_KLARNA_PAYMENT,
    };
  }

  return {
    requestPaymentTransition: isInquiry
      ? transitions.REQUEST_PAYMENT_AFTER_INQUIRY
      : transitions.REQUEST_PAYMENT,
    confirmPaymentTransition: transitions.CONFIRM_PAYMENT,
  };
};

// Check when transaction is completed (item is received and review notifications sent)
export const isCompleted = transition => {
  const txCompletedTransitions = [
    transitions.AUTO_COMPLETE,
    transitions.REVIEW_1_BY_CUSTOMER,
    transitions.REVIEW_1_BY_PROVIDER,
    transitions.REVIEW_2_BY_CUSTOMER,
    transitions.REVIEW_2_BY_PROVIDER,
    transitions.EXPIRE_REVIEW_PERIOD,
    transitions.EXPIRE_CUSTOMER_REVIEW_PERIOD,
    transitions.EXPIRE_PROVIDER_REVIEW_PERIOD,
  ];
  return txCompletedTransitions.includes(transition);
};

/**
 * Check if payment has expired (PAYMENT_EXPIRED state).
 * Payment expires automatically from PENDING_PAYMENT via EXPIRE_PAYMENT transition.
 *
 * @param {Object} tx transaction entity
 * @returns {boolean}
 */
export const hasPaymentExpired = tx => {
  return [
    transitions.EXPIRE_PAYMENT,
    // CapeSwap offers (Build 6): an accepted offer that was not paid in its 24 hours
    transitions.EXPIRE_OFFER_HOLD,
    transitions.EXPIRE_OFFER_PAYMENT,
    // Klarna at checkout (CHECKOUT_KLARNA): nobody paid at Klarna, or the buyer pays another way
    transitions.EXPIRE_KLARNA_PAYMENT,
    transitions.CANCEL_KLARNA_PAYMENT,
  ].includes(tx?.attributes?.lastTransition);
};

// Check when transaction is refunded (order did not happen)
// In these transitions action/stripe-refund-payment is called
export const isRefunded = transition => {
  const txRefundedTransitions = [
    transitions.EXPIRE_PAYMENT,
    // CapeSwap offers (Build 6): a payment that was started and not finished in the hold
    transitions.EXPIRE_OFFER_PAYMENT,
    transitions.CANCEL_OFFER_PAYMENT,
    // Klarna at checkout (CHECKOUT_KLARNA)
    transitions.EXPIRE_KLARNA_PAYMENT,
    transitions.CANCEL_KLARNA_PAYMENT,
    transitions.CANCEL,
    transitions.AUTO_CANCEL,
    transitions.AUTO_CANCEL_FROM_DISPUTED,
    transitions.CANCEL_FROM_DISPUTED,
    // Sealed item protection: refunded after the return check
    ...claimsCore.REFUND_STEPS,
  ];
  return txRefundedTransitions.includes(transition);
};

// (Sealed item protection: the seller adds the return label, and checks the return)
export const statesNeedingProviderAttention = [
  states.PURCHASED,
  states.RETURN_LABEL_DUE,
  states.RETURN_DELIVERED,
];
// (Sealed item protection: the buyer ships the return)
export const statesNeedingCustomerAttention = [states.RETURN_REQUESTED];

// CapeSwap offers (Build 6): offers that wait for an answer. Asked for only while OFFERS is on
// (src/ducks/user.duck.js), and counted apart from orders and sales.
export const offerStatesNeedingProviderAttention = offersCore.ROUNDS.map(offersCore.offerPending);
export const offerStatesNeedingCustomerAttention = [
  ...offersCore.ROUNDS.map(offersCore.counterPending),
  states.OFFER_ACCEPTED,
  states.OFFER_PENDING_PAYMENT,
];
