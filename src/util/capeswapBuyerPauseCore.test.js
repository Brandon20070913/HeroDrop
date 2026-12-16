/**
 * CapeSwap new 12, feature 10: the buyer pause rules (the Terms, 13.4).
 */
const core = require('./capeswapBuyerPauseCore');

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse('2026-12-01T12:00:00.000Z');
const iso = ms => new Date(ms).toISOString();
const RULES = { pauseAt: 3, pauseDays: 30, untilContactAt: 5 };

// n marks, one a day from START; the newest is at START + (n - 1) days
const marks = n =>
  Array.from({ length: n }, (_, i) => ({
    id: `order-${i + 1}`,
    markedAt: iso(START + i * DAY),
    liftedAt: null,
  }));
const newestOf = n => START + (n - 1) * DAY;
const stateAt = (notes, now) => core.pauseStateOf(notes, { now, rules: RULES });

describe('buyer pause: the numbers', () => {
  it('reads 3 marks, 30 days and 5 marks from the config', () => {
    expect(core.rulesOf()).toEqual({ pauseAt: 3, pauseDays: 30, untilContactAt: 5 });
  });
});

describe('buyer pause: count to pause', () => {
  it.each([
    [0, 'none'],
    [1, 'none'],
    [2, 'none'],
    [3, 'days'],
    [4, 'days'],
    [5, 'until-contact'],
    [6, 'until-contact'],
  ])('%i marks, the day after the newest: %s', (n, expected) => {
    const now = (n > 0 ? newestOf(n) : START) + DAY;
    const state = stateAt(marks(n), now);
    expect(state.count).toBe(n);
    expect(state.state).toBe(expected);
    expect(state.paused).toBe(expected !== 'none');
  });

  it('pauses 30 days from the 3rd mark, then buying is back on by itself', () => {
    const until = newestOf(3) + 30 * DAY;
    expect(stateAt(marks(3), until - 1)).toMatchObject({ state: 'days', until: iso(until) });
    expect(stateAt(marks(3), until)).toMatchObject({ state: 'none', paused: false, until: null });
    expect(stateAt(marks(3), until + 100 * DAY).state).toBe('none');
  });

  it('counts from the 3rd mark by when it was marked, whatever order the list is in', () => {
    const notes = marks(3).reverse();
    expect(stateAt(notes, newestOf(3) + DAY).until).toBe(iso(newestOf(3) + 30 * DAY));
  });

  it('starts the 30 days again from a 4th mark (a pick to confirm)', () => {
    const now = newestOf(4) + 31 * DAY;
    // The 3rd mark's 30 days are over, the 4th mark's are not... once it is made
    const three = [...marks(3)];
    expect(stateAt(three, now).state).toBe('none');
    const four = [...three, { id: 'late', markedAt: iso(now - DAY), liftedAt: null }];
    expect(stateAt(four, now)).toMatchObject({ state: 'days', until: iso(now - DAY + 30 * DAY) });
  });

  it('keeps 5 marks paused until someone turns buying back on, however long ago', () => {
    expect(stateAt(marks(5), newestOf(5) + 400 * DAY)).toMatchObject({
      state: 'until-contact',
      paused: true,
      until: null,
    });
  });
});

describe('buyer pause: turned back on', () => {
  const liftAt = newestOf(5) + 2 * DAY;
  const lifted = () => {
    const notes = marks(5);
    notes[4] = { ...notes[4], liftedAt: iso(liftAt) };
    return notes;
  };

  it('ends the pause for every mark made before it; the marks stay', () => {
    const state = stateAt(lifted(), liftAt + DAY);
    expect(state).toMatchObject({ count: 5, state: 'none', paused: false, liftedAt: iso(liftAt) });
  });

  it('also ends the 30 days of those marks (no pause right after turning back on)', () => {
    expect(stateAt(lifted(), liftAt + 1).state).toBe('none');
  });

  it('pauses again until contact at a mark made after it (6 marks)', () => {
    const notes = [...lifted(), { id: 'order-6', markedAt: iso(liftAt + DAY), liftedAt: null }];
    expect(stateAt(notes, liftAt + 2 * DAY)).toMatchObject({ count: 6, state: 'until-contact' });
  });

  it('does nothing when it was before the newest mark', () => {
    const notes = marks(5);
    notes[0] = { ...notes[0], liftedAt: iso(START - DAY) };
    expect(stateAt(notes, newestOf(5) + DAY).state).toBe('until-contact');
  });
});

describe('buyer pause: marking and undoing', () => {
  const AT = '2026-12-15T10:00:00.000Z';
  const LATER = '2026-12-16T10:00:00.000Z';

  it('saves a mark, keeps the first time on a second mark, and takes it away on undo', () => {
    const marked = core.nextNote({ markedAt: null, liftedAt: null }, 'mark', AT);
    expect(marked).toEqual({ markedAt: AT });
    expect(core.nextNote(core.faultNoteOf({ capeswapBuyerFault: marked }), 'mark', LATER)).toEqual({
      markedAt: AT,
    });
    expect(core.nextNote(core.faultNoteOf({ capeswapBuyerFault: marked }), 'undo', LATER)).toBe(
      null
    );
  });

  it('keeps "turned back on" when that order\'s mark is undone', () => {
    const note = { markedAt: AT, liftedAt: LATER };
    expect(core.nextNote(note, 'undo', LATER)).toEqual({ liftedAt: LATER });
    expect(core.nextNote({ markedAt: AT, liftedAt: null }, 'lift', LATER)).toEqual({
      markedAt: AT,
      liftedAt: LATER,
    });
  });

  it('an undone mark no longer counts: 3 marks less one is not paused', () => {
    const notes = marks(3);
    const now = newestOf(3) + DAY;
    expect(stateAt(notes, now).state).toBe('days');
    notes[2] = { ...notes[2], ...core.faultNoteOf({ capeswapBuyerFault: null }) };
    expect(stateAt(notes, now)).toMatchObject({ count: 2, state: 'none' });
  });

  it('reads notes from both answer shapes and leaves out anything else', () => {
    const tx = (id, metadata) => ({ id, type: 'transaction', attributes: { metadata } });
    const notes = core.notesOfOrders([
      tx({ uuid: 'a' }, { capeswapBuyerFault: { markedAt: AT } }),
      tx('b', { capeswapBuyerFault: { liftedAt: LATER } }),
      tx('c', { capeswapBuyerFault: { markedAt: 'yesterday' } }),
      tx('d', { capeswapBuyerFault: 'marked' }),
      tx('e', {}),
      null,
    ]);
    expect(notes).toEqual([
      { id: 'a', markedAt: AT, liftedAt: null },
      { id: 'b', markedAt: null, liftedAt: LATER },
    ]);
  });
});

describe('buyer pause: which orders can be marked', () => {
  const order = transitions => ({
    attributes: {
      transitions: transitions.map((t, i) => ({
        transition: t,
        createdAt: iso(START + i * DAY),
      })),
    },
  });

  it('allows cancelled orders and orders with a claim', () => {
    expect(core.canMarkOrder(order(['transition/request-payment', 'transition/cancel']))).toBe(
      true
    );
    expect(core.canMarkOrder(order(['transition/mark-delivered', 'transition/dispute']))).toBe(
      true
    );
    expect(
      core.whatHappenedOf(order(['transition/dispute', 'transition/mark-received-from-disputed']))
    ).toEqual({ what: 'claim', at: iso(START) });
    expect(
      core.whatHappenedOf(order(['transition/dispute', 'transition/cancel-from-disputed']))
    ).toEqual({ what: 'cancelled', at: iso(START + DAY) });
  });

  it('refuses unpaid, open and finished orders without a claim', () => {
    expect(
      core.canMarkOrder(order(['transition/request-payment', 'transition/expire-payment']))
    ).toBe(false);
    expect(core.canMarkOrder(order(['transition/confirm-payment']))).toBe(false);
    expect(core.canMarkOrder(order(['transition/mark-received']))).toBe(false);
    expect(core.canMarkOrder({ attributes: { lastTransition: 'transition/auto-cancel' } })).toBe(
      true
    );
  });

  it('checks only the steps that start a purchase', () => {
    expect(core.isBuyingTransition('transition/request-payment')).toBe(true);
    expect(core.isBuyingTransition('transition/request-payment-after-inquiry')).toBe(true);
    expect(core.isBuyingTransition('transition/inquire')).toBe(false);
    expect(core.isBuyingTransition('transition/make-offer')).toBe(false);
    expect(core.isBuyingTransition(undefined)).toBe(false);
  });
});

describe('buyer pause: the refusal checkout reads', () => {
  it('carries the end date, or "until contact"', () => {
    const until = '2027-01-14T12:00:00.000Z';
    const days = core.pausedErrorTextOf({ state: 'days', until });
    expect(days).toBe(`capeswapBuyerPause/days/${until}`);
    expect(core.pauseOfError({ statusText: days })).toEqual({ state: 'days', until });
    const contact = core.pausedErrorTextOf({ state: 'until-contact', until: null });
    expect(contact).toBe('capeswapBuyerPause/until-contact');
    expect(core.pauseOfError({ statusText: contact, message: 'Local API request failed' })).toEqual(
      { state: 'until-contact', until: null }
    );
  });

  it('is not read into other errors', () => {
    expect(core.pauseOfError(null)).toBe(null);
    expect(core.pauseOfError({ statusText: 'capeswapSafety/blocked' })).toBe(null);
    expect(core.pauseOfError({ statusText: 'capeswapBuyerPause/days/never' })).toBe(null);
    expect(core.pauseOfError({ status: 409, statusText: 'Payin total has changed' })).toBe(null);
  });
});
