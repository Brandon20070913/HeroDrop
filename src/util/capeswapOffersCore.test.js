/**
 * CapeSwap offers (Build 6, OFFERS): the rules both the website and the server use.
 */
const core = require('./capeswapOffersCore');

const step = name => `transition/${name}`;
const HOUR = 60 * 60 * 1000;

describe('offers: the steps', () => {
  it('knows 46 steps, 3 rounds, and where each leads', () => {
    // 45 from Build 6 and "autopay-offer" from Build 6B
    expect(core.STEP_NAMES).toHaveLength(46);
    expect(core.STEPS[step('make-offer-1')]).toEqual({ from: null, to: 'offer-1-pending' });
    expect(core.STEPS[step('make-offer-2')]).toEqual({
      from: 'counter-1-pending',
      to: 'offer-2-pending',
    });
    expect(core.STEPS[step('counter-offer-3')].to).toBe('counter-3-pending');
    expect(core.STEPS[step('confirm-offer-payment')].to).toBe('purchased');
    expect(core.STEPS[step('autopay-offer')]).toEqual({ from: 'offer-accepted', to: 'purchased' });
  });

  it('tells an unpaid offer from a paid order', () => {
    expect(core.isUnpaidOfferStep(step('make-offer-1'))).toBe(true);
    expect(core.isUnpaidOfferStep(step('expire-offer-hold'))).toBe(true);
    expect(core.isUnpaidOfferStep(step('confirm-offer-payment'))).toBe(false);
    expect(core.isUnpaidOfferStep(step('confirm-payment'))).toBe(false);
    // Build 6B: an offer whose saved card was charged is a paid order like any other
    expect(core.isUnpaidOfferStep(step('autopay-offer'))).toBe(false);
    expect(core.standingOf(step('autopay-offer'))).toBe(null);
    expect(core.PAID_OFFER_STEPS).toEqual([step('confirm-offer-payment'), step('autopay-offer')]);
    expect(core.PAID_STEPS).toEqual([
      step('confirm-payment'),
      step('confirm-offer-payment'),
      step('autopay-offer'),
      // Klarna at checkout (CHECKOUT_KLARNA): paid with Klarna, finished by the buyer or by
      // CapeSwap's server
      step('confirm-klarna-payment'),
      step('operator-confirm-klarna-payment'),
    ]);
  });

  it('keeps every step that sets a price, holds stock or starts a payment for the server', () => {
    expect(core.SERVER_ONLY_STEPS).toHaveLength(20);
    ['make-offer-1', 'make-offer-3-auto-decline', 'accept-offer-2', 'accept-counter-1']
      .concat('counter-offer-3', 'request-payment-for-offer', 'autopay-offer')
      .forEach(name => expect(core.SERVER_ONLY_STEPS).toContain(step(name)));
    ['decline-offer-1', 'withdraw-offer-2', 'decline-counter-3', 'confirm-offer-payment'].forEach(
      name => expect(core.SERVER_ONLY_STEPS).not.toContain(step(name))
    );
  });

  it('says whose turn it is', () => {
    expect(core.standingOf(step('make-offer-2'))).toEqual({
      state: 'offer-2-pending',
      round: 2,
      turn: 'provider',
      open: true,
      onHold: false,
    });
    expect(core.standingOf(step('counter-offer-1')).turn).toBe('customer');
    expect(core.standingOf(step('accept-offer-1'))).toMatchObject({ open: true, onHold: true });
    expect(core.standingOf(step('request-payment-for-offer')).onHold).toBe(true);
    expect(core.standingOf(step('decline-offer-1')).open).toBe(false);
    expect(core.standingOf(step('confirm-payment'))).toBe(null);
  });

  it('gives each side its actions: one counter per side per round, 3 rounds', () => {
    expect(core.actionsFor(step('make-offer-1'), 'provider')).toEqual([
      'accept',
      'counter',
      'decline',
    ]);
    expect(core.actionsFor(step('make-offer-1'), 'customer')).toEqual(['withdraw']);
    expect(core.actionsFor(step('counter-offer-1'), 'customer')).toEqual([
      'accept',
      'counter',
      'decline',
    ]);
    expect(core.actionsFor(step('counter-offer-1'), 'provider')).toEqual([]);
    // After the third counter the buyer accepts or declines
    expect(core.actionsFor(step('counter-offer-3'), 'customer')).toEqual(['accept', 'decline']);
    // On hold: only the buyer, and only to pay
    expect(core.actionsFor(step('accept-counter-2'), 'customer')).toEqual(['pay']);
    expect(core.actionsFor(step('accept-counter-2'), 'provider')).toEqual([]);
    expect(core.actionsFor(step('expire-offer-1'), 'provider')).toEqual([]);
  });

  it('names the step for an action', () => {
    expect(core.stepFor(step('make-offer-2'), 'provider', 'accept')).toBe(step('accept-offer-2'));
    expect(core.stepFor(step('make-offer-2'), 'provider', 'counter')).toBe(step('counter-offer-2'));
    expect(core.stepFor(step('make-offer-2'), 'customer', 'withdraw')).toBe(
      step('withdraw-offer-2')
    );
    expect(core.stepFor(step('counter-offer-2'), 'customer', 'accept')).toBe(
      step('accept-counter-2')
    );
    expect(core.stepFor(step('counter-offer-2'), 'customer', 'decline')).toBe(
      step('decline-counter-2')
    );
    expect(core.stepFor(step('accept-offer-1'), 'customer', 'pay')).toBe(
      step('request-payment-for-offer')
    );
    // Not this side's turn, or nothing to do
    expect(core.stepFor(step('make-offer-2'), 'customer', 'accept')).toBe(null);
    expect(core.stepFor(step('counter-offer-2'), 'provider', 'accept')).toBe(null);
    expect(core.stepFor(step('decline-offer-1'), 'provider', 'accept')).toBe(null);
  });

  it('names the step for an amount the buyer sends', () => {
    expect(core.buyerOfferStep(null)).toBe(step('make-offer-1'));
    expect(core.buyerOfferStep(null, 'accept')).toBe(step('make-offer-1-auto-accept'));
    expect(core.buyerOfferStep(null, 'decline')).toBe(step('make-offer-1-auto-decline'));
    expect(core.buyerOfferStep(step('counter-offer-1'))).toBe(step('make-offer-2'));
    expect(core.buyerOfferStep(step('counter-offer-2'), 'accept')).toBe(
      step('make-offer-3-auto-accept')
    );
    expect(core.buyerOfferStep(step('counter-offer-3'))).toBe(null);
    expect(core.buyerOfferStep(step('make-offer-1'))).toBe(null);
  });
});

describe('offers: the amounts', () => {
  it('reads the lowest offer from the server setting, else 60%', () => {
    expect(core.minPercentOf({})).toBe(60);
    expect(core.minPercentOf({ OFFERS_MIN_PERCENT: '75' })).toBe(75);
    expect(core.minPercentOf({ OFFERS_MIN_PERCENT: ' 50 ' })).toBe(50);
    ['0', '100', '-5', 'abc', '60.5', ''].forEach(bad =>
      expect(core.minPercentOf({ OFFERS_MIN_PERCENT: bad })).toBe(60)
    );
  });

  it('takes an offer of at least 60% that is below the price', () => {
    const check = amountInCents =>
      core.offerProblem({ amountInCents, priceInCents: 10000, minPercent: 60 });
    expect(check(6000)).toBe(null);
    expect(check(9999)).toBe(null);
    expect(check(5999)).toBe('too-low');
    expect(check(10000)).toBe('not-below-price');
    expect(check(12000)).toBe('not-below-price');
    [0, -100, 60.5, '7000', null, undefined].forEach(bad => expect(check(bad)).toBe('amount'));
    // The lowest offer is rounded up to a whole cent
    expect(core.minOfferInCents(9999, 60)).toBe(6000);
  });

  it("takes a seller's counter above the offer and below the price", () => {
    const check = amountInCents =>
      core.counterProblem({ amountInCents, priceInCents: 10000, offerInCents: 7000 });
    expect(check(8000)).toBe(null);
    expect(check(7000)).toBe('not-above-offer');
    expect(check(6500)).toBe('not-above-offer');
    expect(check(10000)).toBe('not-below-price');
    expect(check(0)).toBe('amount');
  });

  it("takes a buyer's next offer above their last and below the counter", () => {
    const check = amountInCents =>
      core.nextOfferProblem({
        amountInCents,
        priceInCents: 10000,
        minPercent: 60,
        ownInCents: 7000,
        counterInCents: 9000,
      });
    expect(check(8000)).toBe(null);
    expect(check(7000)).toBe('not-above-own');
    expect(check(9000)).toBe('not-below-counter');
    expect(check(5000)).toBe('too-low');
    expect(check(10000)).toBe('not-below-price');
  });

  it("tidies the seller's hidden amounts", () => {
    const of = (auto, price = 10000) => core.autoAmountsOf({ capeswapOfferAuto: auto }, price);
    expect(of({ acceptInCents: 9000, declineInCents: 7000 })).toEqual({
      acceptInCents: 9000,
      declineInCents: 7000,
    });
    // At or above the price makes no sense; a decline amount above the accept amount is dropped
    expect(of({ acceptInCents: 10000, declineInCents: 7000 })).toEqual({
      acceptInCents: null,
      declineInCents: 7000,
    });
    expect(of({ acceptInCents: 8000, declineInCents: 8500 })).toEqual({
      acceptInCents: 8000,
      declineInCents: null,
    });
    expect(of('9000')).toEqual({ acceptInCents: null, declineInCents: null });
    expect(core.autoAmountsOf(undefined, 10000)).toEqual({
      acceptInCents: null,
      declineInCents: null,
    });
  });

  it('answers at once from the hidden amounts', () => {
    const auto = { acceptInCents: 9000, declineInCents: 7000 };
    expect(core.autoAnswerOf(9000, auto)).toBe('accept');
    expect(core.autoAnswerOf(9500, auto)).toBe('accept');
    expect(core.autoAnswerOf(6999, auto)).toBe('decline');
    expect(core.autoAnswerOf(7000, auto)).toBe(null);
    expect(core.autoAnswerOf(8000, auto)).toBe(null);
    expect(core.autoAnswerOf(8000, null)).toBe(null);
    expect(core.autoAnswerOf(8000, { acceptInCents: null, declineInCents: null })).toBe(null);
  });

  it('offers quick picks of 5%, 10% and 15% off, only the ones allowed', () => {
    expect(core.quickPicksOf(10000, 60)).toEqual([
      { percent: 5, amountInCents: 9500 },
      { percent: 10, amountInCents: 9000 },
      { percent: 15, amountInCents: 8500 },
    ]);
    expect(core.quickPicksOf(10000, 90).map(p => p.percent)).toEqual([5, 10]);
    expect(core.quickPicksOf(null, 60)).toEqual([]);
  });
});

describe('offers: what an order keeps', () => {
  const at = '2026-12-16T10:00:00.000Z';

  it('reads the note in one shape, whatever was saved', () => {
    expect(core.offerNoteOf(undefined)).toEqual({
      amounts: [],
      acceptedInCents: null,
      acceptedAt: null,
      autopayOk: false,
      autopay: null,
      autopayFailed: null,
    });
    const note = core.offerNoteOf({
      capeswapOffer: {
        amounts: [
          { by: 'customer', inCents: 7000, at },
          { by: 'someone', inCents: 1 },
          { by: 'provider', inCents: 'x' },
          { by: 'provider', inCents: 9000, at },
        ],
        acceptedInCents: 9000,
        acceptedAt: at,
      },
    });
    expect(note.amounts).toEqual([
      { by: 'customer', inCents: 7000, at },
      { by: 'provider', inCents: 9000, at },
    ]);
    expect(note.acceptedInCents).toBe(9000);
    expect(core.lastAmountOf(note).inCents).toBe(9000);
    expect(core.lastAmountBy(note, 'customer').inCents).toBe(7000);
  });

  it('adds an amount, and marks the last amount as the accepted price', () => {
    const first = core.noteWithAmount(null, { by: 'customer', inCents: 7000, at });
    const second = core.noteWithAmount(first, { by: 'provider', inCents: 9000, at });
    expect(second.amounts.map(a => a.inCents)).toEqual([7000, 9000]);
    expect(core.noteAccepted(second, at)).toEqual({
      amounts: second.amounts,
      acceptedInCents: 9000,
      acceptedAt: at,
    });
  });

  describe('Build 6B: the choice to pay automatically', () => {
    const choice = { forInCents: 8000, maxTotalInCents: 8599, addressId: 'a1', at };
    const chosen = core.noteWithAmount(
      { autopayOk: true },
      { by: 'customer', inCents: 8000, at },
      { autopay: choice }
    );

    it('keeps the choice with the amount it was made for', () => {
      expect(chosen).toEqual({
        amounts: [{ by: 'customer', inCents: 8000, at }],
        autopayOk: true,
        autopay: choice,
      });
      expect(core.autopayOf(chosen)).toEqual(choice);
      // Never a card or an address: only which saved address
      expect(Object.keys(core.autopayOf(chosen)).sort()).toEqual(
        ['addressId', 'at', 'forInCents', 'maxTotalInCents'].sort()
      );
    });

    it('ends the choice with any new amount, from either side', () => {
      const countered = core.noteWithAmount(chosen, { by: 'provider', inCents: 9000, at });
      expect(countered.autopay).toBeUndefined();
      expect(countered.autopayOk).toBe(true);
      expect(core.autopayOf(countered)).toBe(null);
      const again = core.noteWithAmount(countered, { by: 'customer', inCents: 8500, at });
      expect(core.autopayOf(again)).toBe(null);
    });

    it('does not count a choice made for another amount, or one the seller named', () => {
      expect(
        core.autopayOf({
          amounts: [{ by: 'customer', inCents: 8000, at }],
          autopay: { ...choice, forInCents: 7000 },
        })
      ).toBe(null);
      const forSeller = core.noteWithAmount(
        { autopayOk: true },
        { by: 'provider', inCents: 8000, at },
        { autopay: choice }
      );
      expect(core.autopayOf(forSeller)).toBe(null);
    });

    it('keeps the choice when the seller accepts that amount', () => {
      const accepted = core.noteAccepted(chosen, at);
      expect(accepted).toMatchObject({ acceptedInCents: 8000, autopayOk: true, autopay: choice });
    });

    it('notes a failed charge by its kind only, and the choice is over', () => {
      const accepted = core.noteAccepted(chosen, at);
      const failed = core.noteAutopayFailed(accepted, { at, reason: 'card' });
      expect(failed.autopayFailed).toEqual({ at, reason: 'card' });
      expect(failed.autopay).toBeUndefined();
      expect(failed.acceptedInCents).toBe(8000);
      // Whatever the bank said is never kept
      expect(
        core.noteAutopayFailed(accepted, { at, reason: 'Your card was declined' }).autopayFailed
      ).toEqual({ at, reason: 'error' });
      expect(core.offerNoteOf({ capeswapOffer: failed }).autopayFailed).toEqual({
        at,
        reason: 'card',
      });
    });
  });

  const order = (listing, lastTransition, names) => ({
    relationships: { listing: { data: { id: { uuid: listing } } } },
    attributes: { lastTransition, transitions: names.map(n => ({ transition: step(n) })) },
  });

  it('counts a buyer’s offers on a listing and their open offers', () => {
    const txs = [
      order('a', step('decline-offer-1'), ['make-offer-1', 'decline-offer-1']),
      order('a', step('make-offer-2'), ['make-offer-1', 'counter-offer-1', 'make-offer-2']),
      order('b', step('accept-offer-1'), ['make-offer-1', 'accept-offer-1']),
      order('c', step('confirm-payment'), ['request-payment', 'confirm-payment']),
    ];
    expect(core.buyerCountsOf(txs, 'a')).toEqual({
      onListing: 3,
      open: 2,
      openOnListing: 1,
      startedToday: 0,
    });
    expect(core.buyerCountsOf(txs, 'b')).toEqual({
      onListing: 1,
      open: 2,
      openOnListing: 1,
      startedToday: 0,
    });
    expect(core.buyerCountsOf(txs, 'z')).toEqual({
      onListing: 0,
      open: 2,
      openOnListing: 0,
      startedToday: 0,
    });
    expect(core.buyerCountsOf(null, 'a')).toEqual({
      onListing: 0,
      open: 0,
      openOnListing: 0,
      startedToday: 0,
    });
  });

  it('counts an offer the hidden amounts declined at once', () => {
    const txs = [order('a', step('make-offer-1-auto-decline'), ['make-offer-1-auto-decline'])];
    expect(core.buyerCountsOf(txs, 'a')).toEqual({
      onListing: 1,
      open: 0,
      openOnListing: 0,
      startedToday: 0,
    });
  });

  it('counts the offers a buyer started in the last 24 hours, on any listing', () => {
    const NOW = Date.parse('2026-12-18T12:00:00.000Z');
    const started = (listing, createdAt, names = ['make-offer-1', 'decline-offer-1']) => ({
      relationships: { listing: { data: { id: { uuid: listing } } } },
      attributes: {
        createdAt,
        lastTransition: step(names[names.length - 1]),
        transitions: names.map(n => ({ transition: step(n) })),
      },
    });
    const txs = [
      started('a', '2026-12-18T11:00:00.000Z'),
      started('b', new Date('2026-12-17T13:00:00.000Z')),
      // More than 24 hours ago
      started('c', '2026-12-17T11:59:00.000Z'),
      // An order bought at the listed price is not an offer
      started('d', '2026-12-18T11:00:00.000Z', ['request-payment', 'confirm-payment']),
      // No time known
      started('e', null),
    ];
    expect(core.buyerCountsOf(txs, 'a', { now: NOW }).startedToday).toBe(2);
  });

  it('holds a buyer to 20 new offers in 24 hours, but not the next offer of a thread', () => {
    const none = { onListing: 0, open: 0, openOnListing: 0, startedToday: 0 };
    expect(core.buyerLimitProblem({ ...none, startedToday: 19 })).toBe(null);
    expect(core.buyerLimitProblem({ ...none, startedToday: 20 })).toBe('limit-new-day');
    // The next offer after the seller's counter is part of an offer already started
    expect(
      core.buyerLimitProblem(
        { ...none, onListing: 1, openOnListing: 1, startedToday: 20 },
        { isNextRound: true }
      )
    ).toBe(null);
  });

  it('holds a buyer to 3 offers on a listing and 10 open offers', () => {
    const none = { onListing: 0, open: 0, openOnListing: 0 };
    expect(core.buyerLimitProblem(none)).toBe(null);
    expect(core.buyerLimitProblem({ ...none, onListing: 2 })).toBe(null);
    expect(core.buyerLimitProblem({ ...none, onListing: 3 })).toBe('limit-listing');
    expect(core.buyerLimitProblem({ ...none, open: 10 })).toBe('limit-open');
    expect(core.buyerLimitProblem({ onListing: 1, open: 1, openOnListing: 1 })).toBe(
      'already-open'
    );
    // The next offer of the same thread: only the 3 on the listing count
    const next = { isNextRound: true };
    expect(core.buyerLimitProblem({ onListing: 2, open: 10, openOnListing: 1 }, next)).toBe(null);
    expect(core.buyerLimitProblem({ onListing: 3, open: 1, openOnListing: 1 }, next)).toBe(
      'limit-listing'
    );
  });

  it('gives an offer 24 hours, and an accepted offer 24 hours from when it was accepted', () => {
    expect(
      core.deadlineOf({
        attributes: { lastTransition: step('make-offer-1'), lastTransitionedAt: at },
      })
    ).toBe('2026-12-17T10:00:00.000Z');
    expect(
      core.deadlineOf({
        attributes: { lastTransition: step('counter-offer-2'), lastTransitionedAt: new Date(at) },
      })
    ).toBe('2026-12-17T10:00:00.000Z');
    // Paying started 5 hours into the hold: the hold still ends 24 hours after the accept
    expect(
      core.deadlineOf({
        attributes: {
          lastTransition: step('request-payment-for-offer'),
          lastTransitionedAt: '2026-12-16T15:00:00.000Z',
          transitions: [
            { transition: step('make-offer-1'), createdAt: '2026-12-16T09:00:00.000Z' },
            { transition: step('accept-offer-1'), createdAt: at },
            {
              transition: step('request-payment-for-offer'),
              createdAt: '2026-12-16T15:00:00.000Z',
            },
          ],
        },
      })
    ).toBe('2026-12-17T10:00:00.000Z');
    // Without the step list, the note's time is used
    expect(
      core.deadlineOf({
        attributes: {
          lastTransition: step('request-payment-for-offer'),
          lastTransitionedAt: '2026-12-16T15:00:00.000Z',
          metadata: { capeswapOffer: { amounts: [], acceptedAt: at } },
        },
      })
    ).toBe('2026-12-17T10:00:00.000Z');
    expect(core.deadlineOf({ attributes: { lastTransition: step('decline-offer-1') } })).toBe(null);
    expect(core.deadlineOf({ attributes: { lastTransition: step('confirm-payment') } })).toBe(null);
  });

  it('reads the listing’s hold mark and the Allow offers switch', () => {
    const now = Date.parse(at);
    const until = new Date(now + HOUR).toISOString();
    expect(core.holdOf({ capeswapOfferHold: { until } }, now)).toBe(until);
    expect(core.holdOf({ capeswapOfferHold: { until } }, now + 2 * HOUR)).toBe(null);
    expect(core.holdOf({}, now)).toBe(null);
    expect(core.holdOf(undefined, now)).toBe(null);
    expect(core.holdUntilOf(at)).toBe('2026-12-17T10:00:00.000Z');
    // Offers are on unless the seller turned them off
    expect(core.offersAllowed({})).toBe(true);
    expect(core.offersAllowed(undefined)).toBe(true);
    expect(core.offersAllowed({ capeswapOffersOff: false })).toBe(true);
    expect(core.offersAllowed({ capeswapOffersOff: true })).toBe(false);
  });
});

describe('offers: Send offer to Hearts', () => {
  const now = Date.parse('2026-12-16T10:00:00.000Z');

  it('asks for at least 5% off', () => {
    expect(core.maxHeartsPriceInCents(10000)).toBe(9500);
    expect(core.maxHeartsPriceInCents(9999)).toBe(9499);
    const check = priceInCents =>
      core.heartsPriceProblem({ priceInCents, listPriceInCents: 10000 });
    expect(check(9500)).toBe(null);
    expect(check(5000)).toBe(null);
    expect(check(9501)).toBe('too-high');
    expect(check(0)).toBe('amount');
  });

  it('runs 48 hours', () => {
    const record = core.heartsRecordOf(9000, now);
    expect(record).toEqual({
      priceInCents: 9000,
      sentAt: '2026-12-16T10:00:00.000Z',
      until: '2026-12-18T10:00:00.000Z',
    });
    const data = { capeswapHeartsOffer: record };
    expect(core.heartsOfferOf(data, { now: now + HOUR })).toEqual(record);
    expect(core.heartsOfferOf(data, { now: now + 48 * HOUR })).toBe(null);
    // The listing's metadata has the times only
    const times = { capeswapHeartsOffer: { sentAt: record.sentAt, until: record.until } };
    expect(core.heartsOfferOf(times, { now: now + HOUR }).priceInCents).toBe(null);
    // The seller lowered the price to it, or below it, since: it no longer counts
    expect(core.heartsOfferOf(data, { now: now + HOUR, listPriceInCents: 9000 })).toBe(null);
    expect(core.heartsOfferOf(data, { now: now + HOUR, listPriceInCents: 9500 })).toEqual(record);
    expect(core.heartsOfferOf({}, { now })).toBe(null);
  });

  it('can be sent once in 7 days for one listing', () => {
    const sent = { capeswapHeartsOffer: { sentAt: '2026-12-16T10:00:00.000Z' } };
    expect(core.canSendHeartsOffer({}, now)).toEqual({ ok: true, nextAt: null });
    expect(core.canSendHeartsOffer(sent, now + 6 * 24 * HOUR)).toEqual({
      ok: false,
      nextAt: '2026-12-23T10:00:00.000Z',
    });
    expect(core.canSendHeartsOffer(sent, now + 7 * 24 * HOUR)).toEqual({ ok: true, nextAt: null });
  });

  it('reads a member’s hearts as tidy listing IDs', () => {
    expect(
      core.heartedIdsOf({
        favorites: ['0A0B0C0D-0000-4000-8000-000000000001', 'not-an-id', 7, null],
      })
    ).toEqual(['0a0b0c0d-0000-4000-8000-000000000001']);
    expect(core.heartedIdsOf(undefined)).toEqual([]);
    expect(core.heartedIdsOf({ favorites: 'x' })).toEqual([]);
  });
});
