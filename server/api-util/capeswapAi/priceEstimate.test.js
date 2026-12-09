const { checkRange, aboutListing, SYSTEM_RULES } = require('./priceEstimate');

describe('AI price range (fix #37)', () => {
  it('keeps a sensible range in whole dollars', () => {
    expect(checkRange({ lowUsd: 40.4, highUsd: 59.6 })).toEqual({
      lowCents: 4000,
      highCents: 6000,
    });
  });

  it('gives no range when the AI is unsure or the range makes no sense', () => {
    expect(checkRange({ lowUsd: null, highUsd: null })).toBeNull();
    expect(checkRange({ lowUsd: 60, highUsd: 40 })).toBeNull();
    expect(checkRange({ lowUsd: 10, highUsd: 500 })).toBeNull();
    expect(checkRange({ lowUsd: 0, highUsd: 2 })).toBeNull();
    expect(checkRange({ lowUsd: 50000, highUsd: 200000 })).toBeNull();
    expect(checkRange(null)).toBeNull();
  });

  it("never sends the seller's price, and never claims CapeSwap sales", () => {
    const listing = {
      attributes: {
        title: 'Spider-Man figure',
        description: 'Loose, complete.',
        price: { amount: 99900, currency: 'USD' },
        publicData: {},
      },
    };
    const about = aboutListing(listing, { categories: [], fields: [] });
    expect(JSON.stringify(about)).not.toContain('999');
    expect(SYSTEM_RULES).toContain('Never mention CapeSwap sales');
  });
});
