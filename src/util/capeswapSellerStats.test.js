import {
  badgeProgressOf,
  needsReviewsForRating,
  sellerRatingOf,
  shipDaysOf,
  statsLineParts,
  successfulSalesOf,
  qualifyingSalesOf,
} from './capeswapSellerStats';
import { OLD_TRUST_LOOK, withTrustSwitches } from './testHelpers';

// These tests check the look before Stage 3 (Trusted Seller badge, stars), which the trust
// switches can bring back
withTrustSwitches(OLD_TRUST_LOOK);

const seller = metadata => ({ attributes: { profile: { metadata, publicData: {} } } });
const review = (rating, type = 'ofProvider', state = 'public') => ({
  attributes: { rating, type, state },
});

describe('seller rating', () => {
  it('uses the rating the server saved, one decimal', () => {
    const user = seller({ sellerRating: { average: 4.86, count: 38 } });
    expect(sellerRatingOf(user, [])).toEqual({ average: 4.9, count: 38 });
    expect(needsReviewsForRating(user)).toBe(false);
  });

  it('works it out from the reviews buyers left when the server has not saved one', () => {
    const reviews = [review(5), review(5), review(4), review(1, 'ofCustomer')];
    expect(sellerRatingOf(seller({}), reviews)).toEqual({ average: 4.7, count: 3 });
    expect(needsReviewsForRating(seller({}))).toBe(true);
  });

  it('is null ("No ratings yet") with no ratings', () => {
    expect(sellerRatingOf(seller({}), [])).toBeNull();
    expect(sellerRatingOf(seller({}), [review(2, 'ofCustomer')])).toBeNull();
    expect(sellerRatingOf(seller({}), undefined)).toBeNull();
  });

  it('ignores a saved rating that makes no sense', () => {
    expect(sellerRatingOf(seller({ sellerRating: { average: 9, count: 2 } }), [])).toBeNull();
  });
});

describe('badge progress (fix #36: qualifying sales)', () => {
  it('0, 7 and 42 qualifying sales', () => {
    const progress = (qualifyingSales, sellerStatus = 'new-seller') =>
      badgeProgressOf(seller({ successfulSales: 50, qualifyingSales, sellerStatus }));
    expect(progress(0)).toEqual({ earned: false, sales: 0, needed: 10 });
    expect(progress(7)).toEqual({ earned: false, sales: 7, needed: 10 });
    expect(progress(42, 'trusted-seller')).toEqual({ earned: true, sales: 42, needed: 10 });
  });

  it('does not invent a count the server has not made', () => {
    expect(successfulSalesOf(seller({}))).toBeNull();
    // Counted before fix #36: successful sales only, so the progress waits for a recount
    expect(qualifyingSalesOf(seller({ successfulSales: 9 }))).toBeNull();
    expect(badgeProgressOf(seller({ successfulSales: 9 })).sales).toBeNull();
  });
});

describe('stats line', () => {
  const ids = parts => parts.map(p => p.id.replace('HeroDrop.profile.stats.', ''));

  it('a new seller with nothing: only "No ratings yet"', () => {
    const parts = statsLineParts({
      user: seller({ successfulSales: 0 }),
      reviews: [],
      forSaleCount: 0,
      collectionCount: 0,
    });
    expect(ids(parts)).toEqual(['noRatings']);
  });

  it('9 sales: no Trusted Seller, the sales count', () => {
    const parts = statsLineParts({
      user: seller({ successfulSales: 9, sellerStatus: 'new-seller' }),
      reviews: [],
      forSaleCount: 3,
      collectionCount: 0,
    });
    expect(ids(parts)).toEqual(['noRatings', 'forSale', 'sales']);
  });

  it('42 sales, 38 ratings and shipping in about 2 days: every part, in order', () => {
    const parts = statsLineParts({
      user: seller({
        successfulSales: 42,
        sellerStatus: 'trusted-seller',
        sellerRating: { average: 4.9, count: 38 },
        shipDays: { average: 2.2, orders: 20 },
      }),
      reviews: [],
      forSaleCount: 3,
      collectionCount: 38,
    });
    expect(ids(parts)).toEqual(['trusted', 'rating', 'forSale', 'collection', 'sales', 'ships']);
    expect(parts[1].values).toEqual({ average: '4.9', count: 38 });
    expect(parts[5].values).toEqual({ days: 2 });
  });

  it('hides the shipping time until 3 orders', () => {
    expect(shipDaysOf(seller({ shipDays: { average: 2, orders: 2 } }))).toBeNull();
    expect(shipDaysOf(seller({ shipDays: { average: 0.3, orders: 3 } }))).toBe(1);
  });
});
