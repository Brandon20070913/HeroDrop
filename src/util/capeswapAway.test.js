import { awayDateBounds, awayUntilOf, formatAwayDate, reopenAtFor } from './capeswapAway';

const userWith = publicData => ({ attributes: { profile: { publicData } } });
const NOW = Date.parse('2026-12-08T12:00:00Z');

describe('away mode in the browser (fix #34)', () => {
  it('reads "away until" while the date is still ahead', () => {
    const away = userWith({ awayUntil: '2027-01-05', awayReopenAt: '2027-01-05T05:00:00.000Z' });
    expect(awayUntilOf(away, NOW)).toBe('2027-01-05');
    expect(awayUntilOf(away, Date.parse('2027-01-05T06:00:00Z'))).toBeNull();
    expect(awayUntilOf(userWith({}), NOW)).toBeNull();
    expect(awayUntilOf(userWith({ awayUntil: 'soon' }), NOW)).toBeNull();
  });

  it('writes the date as "Jan 5", with the year when it is next year', () => {
    const intl = { formatDate: (d, o) => `${o.month}/${o.day}/${o.year || ''}/${d.toISOString()}` };
    expect(formatAwayDate(intl, '2026-12-20', NOW)).toBe('short/numeric//2026-12-20T12:00:00.000Z');
    expect(formatAwayDate(intl, '2027-01-05', NOW)).toMatch(/^short\/numeric\/numeric\//);
  });

  it('offers tomorrow up to 90 days ahead, and opens at the start of the day', () => {
    expect(awayDateBounds(new Date(2026, 11, 8, 15, 0))).toEqual({
      min: '2026-12-09',
      max: '2027-03-08',
    });
    expect(reopenAtFor('2027-01-05')).toBe(new Date(2027, 0, 5).toISOString());
    expect(reopenAtFor('nope')).toBeNull();
  });
});
