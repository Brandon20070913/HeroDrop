const core = require('./core');

const NOW = Date.parse('2026-12-08T12:00:00Z');
const ID = '11111111-1111-4111-8111-111111111111';

describe('away mode rules (fix #34)', () => {
  it('takes a date in the next 90 days, with its own midnight', () => {
    expect(
      core.checkAwayRequest({ until: '2027-01-05', reopenAt: '2027-01-05T05:00:00.000Z' }, NOW)
    ).toEqual({ ok: true, until: '2027-01-05', reopenAt: '2027-01-05T05:00:00.000Z' });
    expect(
      core.checkAwayRequest({ until: '2026-12-08', reopenAt: '2026-12-08T05:00:00Z' }, NOW)
    ).toEqual({ ok: false, error: 'date-passed' });
    expect(
      core.checkAwayRequest({ until: '2027-06-01', reopenAt: '2027-06-01T04:00:00Z' }, NOW)
    ).toEqual({ ok: false, error: 'too-far' });
    // The moment must belong to the date
    expect(
      core.checkAwayRequest({ until: '2027-01-05', reopenAt: '2027-02-05T05:00:00Z' }, NOW)
    ).toEqual({ ok: false, error: 'bad-date' });
    expect(core.checkAwayRequest({ until: 'soon' }, NOW).ok).toBe(false);
  });

  it('never opens a listing the site keeps closed', () => {
    const listing = metadata => ({ attributes: { state: 'closed', metadata } });
    expect(core.shouldReopen(listing({}))).toBe(true);
    expect(
      core.shouldReopen(
        listing({ capeswapReview: { state: 'open', closedByReview: true, flags: [] } })
      )
    ).toBe(false);
    expect(core.shouldReopen(listing({ inHandBlock: { closed: true } }))).toBe(false);
    expect(core.shouldReopen({ attributes: { state: 'published', metadata: {} } })).toBe(false);
  });

  it('finds sellers whose date has come', () => {
    const user = (publicData, privateData = {}) => ({
      attributes: { profile: { publicData, privateData } },
    });
    expect(
      core.isDue(user({ awayUntil: '2026-12-08', awayReopenAt: '2026-12-08T05:00:00Z' }), NOW)
    ).toBe(true);
    expect(
      core.isDue(user({ awayUntil: '2027-01-05', awayReopenAt: '2027-01-05T05:00:00Z' }), NOW)
    ).toBe(false);
    expect(core.isDue(user({}), NOW)).toBe(false);
    // A list left without a date is cleaned up
    expect(core.isDue(user({}, { capeswapAway: { listingIds: [ID] } }), NOW)).toBe(true);
  });

  it('keeps only real listing IDs', () => {
    expect(core.listingIdsOf({ capeswapAway: { listingIds: [ID, ID, 'x', 7] } })).toEqual([ID]);
    expect(core.listingIdsOf({})).toEqual([]);
  });
});
