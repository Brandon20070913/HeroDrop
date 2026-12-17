import { getProcess, isStripePushPaymentMethod } from './transaction';
import {
  PAYMENT_METHOD_CARD,
  PAYMENT_METHOD_KLARNA,
  getCheckoutPaymentOptions,
} from './paymentMethods';
import * as klarnaCore from '../util/capeswapKlarnaCore';

// Klarna at checkout (CHECKOUT_KLARNA): what the website knows about the purchase process's
// Klarna steps. The steps themselves are checked against the process file in
// server/api-util/capeswapKlarna/klarnaProcess.test.js.

const process = getProcess('default-purchase');
const { transitions, states } = process;

const txAfter = (...steps) => ({
  attributes: {
    processName: 'default-purchase',
    lastTransition: steps[steps.length - 1],
    transitions: steps.map(transition => ({ transition, by: 'customer', createdAt: new Date() })),
  },
});

describe('the purchase process, as the website sees it, with Klarna', () => {
  it('names the five Klarna steps and the waiting state the way the rules file does', () => {
    expect(transitions.REQUEST_KLARNA_PAYMENT).toBe(klarnaCore.REQUEST_KLARNA_PAYMENT);
    expect(transitions.CONFIRM_KLARNA_PAYMENT).toBe(klarnaCore.CONFIRM_KLARNA_PAYMENT);
    expect(transitions.OPERATOR_CONFIRM_KLARNA_PAYMENT).toBe(
      klarnaCore.OPERATOR_CONFIRM_KLARNA_PAYMENT
    );
    expect(transitions.EXPIRE_KLARNA_PAYMENT).toBe(klarnaCore.EXPIRE_KLARNA_PAYMENT);
    expect(transitions.CANCEL_KLARNA_PAYMENT).toBe(klarnaCore.CANCEL_KLARNA_PAYMENT);
    expect(states.KLARNA_PENDING_PAYMENT).toBe(klarnaCore.STATES.WAITING);
  });

  it('follows a Klarna order from start to paid', () => {
    expect(process.getState(txAfter(transitions.REQUEST_KLARNA_PAYMENT))).toBe(
      states.KLARNA_PENDING_PAYMENT
    );
    expect(
      process.getState(
        txAfter(transitions.REQUEST_KLARNA_PAYMENT, transitions.CONFIRM_KLARNA_PAYMENT)
      )
    ).toBe(states.PURCHASED);
    expect(
      process.getState(
        txAfter(transitions.REQUEST_KLARNA_PAYMENT, transitions.OPERATOR_CONFIRM_KLARNA_PAYMENT)
      )
    ).toBe(states.PURCHASED);
  });

  it('ends an unpaid Klarna order where an unpaid card order ends', () => {
    [transitions.EXPIRE_KLARNA_PAYMENT, transitions.CANCEL_KLARNA_PAYMENT].forEach(end => {
      const tx = txAfter(transitions.REQUEST_KLARNA_PAYMENT, end);
      expect(process.getState(tx)).toBe(states.PAYMENT_EXPIRED);
      // "Not charged", not "Refund", in the price box
      expect(process.hasPaymentExpired(tx)).toBe(true);
      expect(process.isRefunded(end)).toBe(true);
    });
  });

  it('is an order like any other once it is paid', () => {
    const paid = txAfter(transitions.REQUEST_KLARNA_PAYMENT, transitions.CONFIRM_KLARNA_PAYMENT);
    const shipped = txAfter(
      transitions.REQUEST_KLARNA_PAYMENT,
      transitions.OPERATOR_CONFIRM_KLARNA_PAYMENT,
      transitions.MARK_DELIVERED
    );
    expect(process.getState(shipped)).toBe(states.DELIVERED);
    expect(process.hasPaymentExpired(paid)).toBe(false);
    // The activity feed tells "placed an order" for both ways it can be finished
    expect(process.isRelevantPastTransition(transitions.CONFIRM_KLARNA_PAYMENT)).toBe(true);
    expect(process.isRelevantPastTransition(transitions.OPERATOR_CONFIRM_KLARNA_PAYMENT)).toBe(
      true
    );
  });

  it('starts a Klarna order on the server only', () => {
    expect(process.isPrivileged(transitions.REQUEST_KLARNA_PAYMENT)).toBe(true);
    // The buyer's own "I am back" step is not a price step
    expect(process.isPrivileged(transitions.CONFIRM_KLARNA_PAYMENT)).toBe(false);
  });
});

describe('the steps checkout uses', () => {
  // The order so far: none yet (a new order), or one that stands after these steps
  const NEW_ORDER = null;
  const cardStarted = txAfter(transitions.REQUEST_PAYMENT);
  const klarnaStarted = txAfter(transitions.REQUEST_KLARNA_PAYMENT);
  const inquiry = txAfter(transitions.INQUIRE);
  const paid = txAfter(transitions.REQUEST_PAYMENT, transitions.CONFIRM_PAYMENT);
  const offerAccepted = txAfter('transition/make-offer-1', 'transition/accept-offer-1');
  const steps = (paymentMethod, tx = NEW_ORDER) =>
    process.getCheckoutPaymentTransitions(tx, { paymentProcessor: 'stripe', paymentMethod });

  it('keeps the card steps exactly as they were', () => {
    expect(steps(PAYMENT_METHOD_CARD)).toEqual({
      requestPaymentTransition: 'transition/request-payment',
      confirmPaymentTransition: 'transition/confirm-payment',
    });
    expect(steps(PAYMENT_METHOD_CARD, cardStarted)).toEqual({
      requestPaymentTransition: 'transition/request-payment',
      confirmPaymentTransition: 'transition/confirm-payment',
    });
    expect(steps(PAYMENT_METHOD_CARD, inquiry).requestPaymentTransition).toBe(
      'transition/request-payment-after-inquiry'
    );
  });

  it('gives Klarna its own two steps, for a new order', () => {
    const klarnaSteps = {
      requestPaymentTransition: 'transition/request-klarna-payment',
      confirmPaymentTransition: 'transition/confirm-klarna-payment',
    };
    expect(steps(PAYMENT_METHOD_KLARNA)).toEqual(klarnaSteps);
    // Checkout's own "no order yet": an empty order with no step
    expect(steps(PAYMENT_METHOD_KLARNA, { id: null, type: 'transaction', attributes: {} })).toEqual(
      klarnaSteps
    );
    // An order that already waits for its Klarna payment goes on with the same two steps
    expect(steps(PAYMENT_METHOD_KLARNA, klarnaStarted)).toEqual(klarnaSteps);
  });

  it('never continues an order that was started with a card (or after an inquiry) with Klarna', () => {
    [cardStarted, inquiry, paid].forEach(tx => {
      expect(() => steps(PAYMENT_METHOD_KLARNA, tx)).toThrow();
    });
  });

  it('keeps the offer steps for an accepted offer, whatever way to pay is named', () => {
    expect(process.getState(offerAccepted)).toBe(states.OFFER_ACCEPTED);
    expect(steps(PAYMENT_METHOD_KLARNA, offerAccepted)).toEqual(
      steps(PAYMENT_METHOD_CARD, offerAccepted)
    );
    expect(steps(PAYMENT_METHOD_CARD, offerAccepted).requestPaymentTransition).toBe(
      'transition/request-payment-for-offer'
    );
  });

  it('knows Klarna sends the buyer away to pay, and a card does not', () => {
    expect(isStripePushPaymentMethod(process, PAYMENT_METHOD_KLARNA)).toBe(true);
    expect(isStripePushPaymentMethod(process, PAYMENT_METHOD_CARD)).toBe(false);
  });

  it('lists Klarna for US dollars only', () => {
    const valuesOf = currency => getCheckoutPaymentOptions({ process, currency }).map(o => o.value);
    expect(valuesOf('USD')).toEqual([PAYMENT_METHOD_CARD, PAYMENT_METHOD_KLARNA]);
    expect(valuesOf('EUR')).toEqual([PAYMENT_METHOD_CARD]);
  });
});
