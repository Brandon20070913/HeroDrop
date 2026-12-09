const { mergeStats, viewsLast30Days, countHearts } = require('./core');

const NOW = Date.parse('2026-12-08T12:00:00Z');
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('listing stats rules (fix #33)', () => {
  it('adds new views by day and drops days older than 30', () => {
    const saved = { views: { '2026-12-08': 2, '2026-11-01': 9 }, aiQuestions: 1 };
    const pending = { views: { '2026-12-08': 3, '2026-12-07': 1 }, aiQuestions: 2 };
    expect(mergeStats(saved, pending, NOW)).toEqual({
      views: { '2026-12-08': 5, '2026-12-07': 1 },
      aiQuestions: 3,
    });
    expect(mergeStats(null, { views: {}, aiQuestions: 0 }, NOW)).toEqual({
      views: {},
      aiQuestions: 0,
    });
  });

  it('counts views of the last 30 days only', () => {
    const stats = { views: { '2026-12-08': 4, '2026-11-09': 1, '2026-11-08': 50 } };
    expect(viewsLast30Days(stats, NOW)).toBe(5);
    expect(viewsLast30Days(undefined, NOW)).toBe(0);
  });

  it('counts each user once per listing, from their favorites', () => {
    const user = favorites => ({ attributes: { profile: { privateData: { favorites } } } });
    const hearts = countHearts([
      user([A, A, B.toUpperCase()]),
      user([A, 'not-an-id']),
      user(null),
      {},
    ]);
    expect(hearts.get(A)).toBe(2);
    expect(hearts.get(B)).toBe(1);
    expect(hearts.size).toBe(2);
  });
});
