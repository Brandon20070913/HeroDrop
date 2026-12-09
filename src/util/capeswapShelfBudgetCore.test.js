const {
  cleanBudgetCents,
  dollarsToCents,
  monthOf,
  spentInMonthCents,
  budgetStanding,
} = require('./capeswapShelfBudgetCore');

const order = (amount, transitions) => ({
  attributes: {
    payinTotal: { amount, currency: 'USD' },
    transitions: transitions.map(([transition, createdAt]) => ({ transition, createdAt })),
  },
});
const paid = (amount, at, ...more) =>
  order(amount, [['transition/request-payment', at], ['transition/confirm-payment', at], ...more]);

describe('Shelf Budget (11): budget math', () => {
  it('counts what was paid this calendar month, on the buyer’s clock', () => {
    const orders = [
      paid(11700, '2026-12-03T15:00:00Z'),
      paid(6300, '2026-12-07T10:00:00Z', ['transition/mark-delivered', '2026-12-08T10:00:00Z']),
      // Paid late on Nov 30 in New York: November there, December in UTC
      paid(5000, '2026-12-01T03:00:00Z'),
      paid(2000, '2026-11-20T12:00:00Z'),
    ];
    expect(spentInMonthCents(orders, '2026-12', 'America/New_York')).toBe(18000);
    expect(spentInMonthCents(orders, '2026-12', 'UTC')).toBe(23000);
  });

  it('leaves out cancelled or refunded orders, and orders not paid', () => {
    const orders = [
      paid(10000, '2026-12-03T15:00:00Z', ['transition/cancel', '2026-12-04T10:00:00Z']),
      paid(4000, '2026-12-03T15:00:00Z', ['transition/auto-cancel', '2026-12-17T10:00:00Z']),
      paid(3000, '2026-12-03T15:00:00Z', ['transition/dispute', '2026-12-06T10:00:00Z']),
      paid(2500, '2026-12-03T15:00:00Z', [
        'transition/cancel-from-disputed',
        '2026-12-08T10:00:00Z',
      ]),
      order(9900, [
        ['transition/request-payment', '2026-12-05T10:00:00Z'],
        ['transition/expire-payment', '2026-12-05T10:15:00Z'],
      ]),
    ];
    // Only the disputed order still counts (it may yet be kept)
    expect(spentInMonthCents(orders, '2026-12', 'UTC')).toBe(3000);
  });

  it('"$180 of $300 left", and how far over an order would go', () => {
    expect(budgetStanding({ budgetCents: 30000, spentCents: 12000 })).toEqual({
      leftCents: 18000,
      overCents: 0,
      afterOrderOverCents: 0,
    });
    // The $220 order puts the buyer $40 over
    expect(budgetStanding({ budgetCents: 30000, spentCents: 12000, orderCents: 22000 })).toEqual({
      leftCents: 18000,
      overCents: 0,
      afterOrderOverCents: 4000,
    });
    expect(budgetStanding({ budgetCents: 30000, spentCents: 32000, orderCents: 1000 })).toEqual({
      leftCents: 0,
      overCents: 2000,
      afterOrderOverCents: 3000,
    });
    expect(
      budgetStanding({ budgetCents: 30000, spentCents: 12000, orderCents: 18000 })
        .afterOrderOverCents
    ).toBe(0);
  });

  it('reads the typed budget, and the month', () => {
    expect(dollarsToCents('300')).toBe(30000);
    expect(dollarsToCents('$1,250.5')).toBe(125050);
    expect(dollarsToCents('0.50')).toBe(null);
    expect(dollarsToCents('lots')).toBe(null);
    expect(dollarsToCents('12.345')).toBe(null);
    expect(cleanBudgetCents(30000)).toBe(30000);
    expect(cleanBudgetCents(300.5)).toBe(null);
    expect(monthOf('2026-12-01T03:00:00Z', 'America/Los_Angeles')).toBe('2026-11');
  });
});
