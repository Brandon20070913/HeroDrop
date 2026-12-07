import { MAX_WISHLIST_ITEMS, wishlistOf, withWish, withoutWish } from './capeswapWishlist';

const makeId = () => 'w1';

describe('wishlist', () => {
  it('adds a wish with a title, a category and the most the owner would pay', () => {
    const list = withWish(
      [],
      { title: ' First appearance ', category: 'comics', maxAmount: 15000, currency: 'USD' },
      makeId
    );
    expect(list).toEqual([
      {
        id: 'w1',
        title: 'First appearance',
        category: 'comics',
        maxPrice: { amount: 15000, currency: 'USD' },
      },
    ]);
  });

  it('needs a title, and stops at the limit', () => {
    expect(withWish([], { title: '  ', currency: 'USD' }, makeId)).toBeNull();
    const full = Array.from({ length: MAX_WISHLIST_ITEMS }, (_, i) => ({ id: `${i}`, title: 't' }));
    expect(withWish(full, { title: 'one more', currency: 'USD' }, makeId)).toBeNull();
  });

  it('removes a wish', () => {
    expect(withoutWish([{ id: 'a' }, { id: 'b' }], 'a')).toEqual([{ id: 'b' }]);
  });

  it('reads only the signed-in user’s own private wishlist, cleaned', () => {
    const currentUser = {
      attributes: {
        profile: {
          privateData: {
            wishlist: [
              { id: 'a', title: 'Ok', category: null, maxPrice: null },
              { nonsense: true },
            ],
          },
        },
      },
    };
    expect(wishlistOf(currentUser)).toEqual([
      { id: 'a', title: 'Ok', category: null, maxPrice: null },
    ]);
    expect(wishlistOf(null)).toEqual([]);
  });
});
