const {
  cleanHistory,
  completedAtOf,
  editionComparisonOf,
  historyEditionChanged,
  isOrderCompleted,
  nextHistoryOf,
} = require('./capeswapHistoryCore');

describe('CapeSwap History (17)', () => {
  it('knows a completed order and when it was completed', () => {
    expect(isOrderCompleted('transition/auto-complete')).toBe(true);
    expect(isOrderCompleted('transition/review-1-by-customer')).toBe(true);
    expect(isOrderCompleted('transition/mark-received')).toBe(false);
    expect(
      completedAtOf([
        { transition: 'transition/mark-received', createdAt: '2027-02-01T10:00:00Z' },
        { transition: 'transition/auto-complete', createdAt: '2027-02-08T10:00:00Z' },
        { transition: 'transition/review-1-by-customer', createdAt: '2027-03-01T10:00:00Z' },
      ])
    ).toBe('2027-02-08T10:00:00.000Z');
    expect(completedAtOf([])).toBe(null);
  });

  it('adds the finished order to the earlier listing’s history, with no price or people', () => {
    const history = nextHistoryOf({
      earlierHistory: [{ monthYear: '2025-06', conditionThen: 'new-sealed', editionNumber: 123 }],
      earlierPublicData: {
        condition: 'like-new',
        editionNumber: 123,
        editionSize: 1000,
        brand: 'Any',
      },
      completedAt: '2027-02-08T10:00:00.000Z',
    });
    expect(history).toEqual([
      { monthYear: '2025-06', conditionThen: 'new-sealed', editionNumber: 123 },
      { monthYear: '2027-02', conditionThen: 'like-new', editionNumber: 123 },
    ]);
    expect(nextHistoryOf({ earlierHistory: null, earlierPublicData: {}, completedAt: null })).toBe(
      null
    );
  });

  it('keeps only well-formed entries, at most 20', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      monthYear: `20${10 + i}-01`,
      conditionThen: 'good',
      editionNumber: 5,
      price: 100,
      seller: '@someone',
    }));
    const clean = cleanHistory([{ monthYear: 'Feb 2027' }, 'x', ...many]);
    expect(clean).toHaveLength(20);
    expect(clean[0]).toEqual({ monthYear: '2015-01', conditionThen: 'good', editionNumber: 5 });
    expect(cleanHistory({})).toEqual([]);
  });

  it('compares the edition number then with the listing’s now', () => {
    const entry = { monthYear: '2027-02', conditionThen: null, editionNumber: 123 };
    expect(editionComparisonOf(entry, { editionNumber: 123 })).toBe('same');
    expect(editionComparisonOf(entry, { editionNumber: 124 })).toBe('changed');
    expect(editionComparisonOf(entry, {})).toBe('changed');
    expect(editionComparisonOf({ ...entry, editionNumber: null }, { editionNumber: 5 })).toBe(null);
    expect(historyEditionChanged([entry], { editionNumber: 124 })).toBe(true);
    expect(historyEditionChanged([entry], { editionNumber: 123 })).toBe(false);
    expect(historyEditionChanged([], { editionNumber: 123 })).toBe(false);
  });
});
