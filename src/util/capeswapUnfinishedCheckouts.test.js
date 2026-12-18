const {
  NEVER_PAID_STEPS,
  UNFINISHED_CHECKOUT_STEPS,
  UNFINISHED_KEEP_HOURS,
  isNeverPaidCheckout,
  isShownUnfinishedCheckout,
  isUnfinishedCheckout,
  isUnfinishedView,
  withoutNeverPaidSteps,
  withoutUnfinishedCheckoutSteps,
} = require('./capeswapUnfinishedCheckouts');
const pauseCore = require('./capeswapBuyerPauseCore');
const { FAILED_DEAL_TRANSITIONS } = require('./capeswapBuyerBadgesCore');
const { graph, states } = require('../transactions/transactionProcessPurchase');

const NOW = Date.parse('2026-12-18T08:00:00Z');
const HOUR = 60 * 60 * 1000;
const tx = (lastTransition, lastTransitionedAt) => ({
  id: { uuid: 'tx' },
  type: 'transaction',
  attributes: { lastTransition, lastTransitionedAt },
});

// CapeSwap pre-launch fix 1
describe('unfinished checkouts', () => {
  it('are the orders that ended as "Payment expired", in the purchase process too', () => {
    const endsExpired = Object.values(graph.states).flatMap(state =>
      Object.entries(state.on || {})
        .filter(([, to]) => to === states.PAYMENT_EXPIRED)
        .map(([transition]) => transition)
    );
    expect(endsExpired.length).toBeGreaterThan(0);
    expect([...UNFINISHED_CHECKOUT_STEPS].sort()).toEqual([...new Set(endsExpired)].sort());
    expect(isUnfinishedCheckout(tx('transition/expire-payment'))).toBe(true);
    expect(isUnfinishedCheckout(tx('transition/confirm-payment'))).toBe(false);
    expect(isUnfinishedCheckout(tx('transition/request-payment'))).toBe(false);
    expect(isUnfinishedCheckout(null)).toBe(false);
  });

  it('never count as a failed deal: not for the buyer pause, not for a clean record', () => {
    UNFINISHED_CHECKOUT_STEPS.forEach(step => {
      // An admin cannot mark one "buyer at fault" on /admin/review
      expect(pauseCore.canMarkOrder(tx(step, new Date(NOW)))).toBe(false);
      expect(pauseCore.CANCEL_TRANSITIONS).not.toContain(step);
      expect(pauseCore.OFFER_UNPAID_TRANSITIONS).not.toContain(step);
      // The Good Citizen badge, the Hero and Legend ranks and the leaderboards
      expect(FAILED_DEAL_TRANSITIONS).not.toContain(step);
    });
    // Six of them in a row leave the buyer free to buy
    const six = Array.from({ length: 6 }, (_, i) => ({
      id: { uuid: `tx-${i}` },
      attributes: { lastTransition: 'transition/expire-payment', metadata: {} },
    }));
    const state = pauseCore.pauseStateOf(pauseCore.notesOfOrders(six), { now: NOW });
    expect(state).toMatchObject({ count: 0, paused: false });
  });

  it('show under the link for 24 hours after they expired', () => {
    expect(UNFINISHED_KEEP_HOURS).toBe(24);
    const expired = hoursAgo => tx('transition/expire-payment', new Date(NOW - hoursAgo * HOUR));
    expect(isShownUnfinishedCheckout(expired(0), NOW)).toBe(true);
    expect(isShownUnfinishedCheckout(expired(23.9), NOW)).toBe(true);
    expect(isShownUnfinishedCheckout(expired(24), NOW)).toBe(false);
    expect(isShownUnfinishedCheckout(expired(100), NOW)).toBe(false);
    // A time as text (the server's shape) works the same
    expect(
      isShownUnfinishedCheckout(tx('transition/expire-payment', '2026-12-18T07:00:00Z'), NOW)
    ).toBe(true);
    // Never a paid order, and never an order without a time
    expect(isShownUnfinishedCheckout(tx('transition/confirm-payment', new Date(NOW)), NOW)).toBe(
      false
    );
    expect(isShownUnfinishedCheckout(tx('transition/expire-payment', null), NOW)).toBe(false);
  });

  it('are left out of the steps Purchases asks for', () => {
    const steps = ['transition/confirm-payment', ...UNFINISHED_CHECKOUT_STEPS, 'transition/cancel'];
    expect(withoutUnfinishedCheckoutSteps(steps)).toEqual([
      'transition/confirm-payment',
      'transition/cancel',
    ]);
    expect(withoutUnfinishedCheckoutSteps(null)).toEqual([]);
  });

  it('have their own view of Purchases', () => {
    expect(isUnfinishedView({ view: 'unfinished' })).toBe(true);
    expect(isUnfinishedView({ view: 'other' })).toBe(false);
    expect(isUnfinishedView({})).toBe(false);
    expect(isUnfinishedView(null)).toBe(false);
  });
});

// Fix round 2, fix 1: a checkout that was never paid is not a sale
describe('checkouts that were never paid', () => {
  it('are the ones waiting for their payment and the ones that ended without one', () => {
    [
      'transition/request-payment',
      'transition/request-payment-after-inquiry',
      'transition/request-klarna-payment',
      ...UNFINISHED_CHECKOUT_STEPS,
    ].forEach(step => {
      expect(isNeverPaidCheckout(tx(step, NOW))).toBe(true);
    });
    [
      'transition/confirm-payment',
      'transition/confirm-klarna-payment',
      'transition/operator-confirm-klarna-payment',
      'transition/confirm-offer-payment',
      'transition/autopay-offer',
      'transition/mark-delivered',
      'transition/cancel',
    ].forEach(step => {
      expect(isNeverPaidCheckout(tx(step, NOW))).toBe(false);
    });
    expect(isNeverPaidCheckout(null)).toBe(false);
  });

  it('every step that leads from them goes to a paid state or to "Payment expired"', () => {
    // So no other way out of an unpaid checkout is missed
    const from = [states.PENDING_PAYMENT, states.KLARNA_PENDING_PAYMENT];
    from.forEach(state => {
      Object.values(graph.states[state].on).forEach(to => {
        expect([states.PURCHASED, states.PAYMENT_EXPIRED]).toContain(to);
      });
    });
    const intoExpired = Object.values(graph.states)
      .flatMap(s => Object.entries(s.on || {}))
      .filter(([, to]) => to === states.PAYMENT_EXPIRED)
      .map(([step]) => step);
    intoExpired.forEach(step => expect(NEVER_PAID_STEPS).toContain(step));
  });

  it('are left out of the steps a Sales list asks for, and nothing else is', () => {
    const steps = ['transition/confirm-payment', ...NEVER_PAID_STEPS, 'transition/cancel'];
    expect(withoutNeverPaidSteps(steps)).toEqual([
      'transition/confirm-payment',
      'transition/cancel',
    ]);
    expect(withoutNeverPaidSteps(null)).toEqual([]);
  });
});
