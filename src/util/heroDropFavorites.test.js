import {
  MAX_FAVORITES,
  applyFavoriteChanges,
  cleanIdList,
  favoriteIdsOf,
} from './heroDropFavorites';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

// "count" different listing IDs
const manyIds = count =>
  Array.from({ length: count }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);

describe('HeroDrop favorites helpers', () => {
  it('keeps the limit at 100 or under, the most Sharetribe hands back for one list of IDs', () => {
    expect(MAX_FAVORITES).toBeGreaterThan(0);
    expect(MAX_FAVORITES).toBeLessThanOrEqual(100);
  });

  describe('cleanIdList', () => {
    it('gives an empty list for anything that is not a list', () => {
      expect(cleanIdList(undefined)).toEqual([]);
      expect(cleanIdList(null)).toEqual([]);
      expect(cleanIdList('abc')).toEqual([]);
      expect(cleanIdList({ 0: A })).toEqual([]);
    });

    it('keeps only real listing IDs, each one once', () => {
      const junk = [A, 5, null, 'not-an-id', { id: B }, A.toUpperCase(), B, '<script>', [C]];
      expect(cleanIdList(junk)).toEqual([A, B]);
    });

    it('keeps the newest ones when the list is too long', () => {
      const ids = manyIds(MAX_FAVORITES + 3);
      const cleaned = cleanIdList(ids);
      expect(cleaned).toHaveLength(MAX_FAVORITES);
      expect(cleaned[cleaned.length - 1]).toEqual(ids[ids.length - 1]);
      expect(cleaned).not.toContain(ids[0]);
    });
  });

  describe('favoriteIdsOf', () => {
    it('reads the list from the user’s private data', () => {
      const user = { attributes: { profile: { privateData: { favorites: [A, B] } } } };
      expect(favoriteIdsOf(user)).toEqual([A, B]);
    });

    it('gives an empty list when there is no user or no list', () => {
      expect(favoriteIdsOf(null)).toEqual([]);
      expect(favoriteIdsOf({ attributes: { profile: {} } })).toEqual([]);
      expect(
        favoriteIdsOf({ attributes: { profile: { privateData: { favorites: 'x' } } } })
      ).toEqual([]);
    });
  });

  describe('applyFavoriteChanges', () => {
    it('adds a listing at the end and removes one', () => {
      expect(applyFavoriteChanges([A], [{ listingId: B, save: true }])).toEqual([A, B]);
      expect(applyFavoriteChanges([A, B], [{ listingId: A, save: false }])).toEqual([B]);
    });

    it('applies clicks in order', () => {
      const changes = [
        { listingId: B, save: true },
        { listingId: A, save: false },
        { listingId: C, save: true },
        { listingId: B, save: false },
      ];
      expect(applyFavoriteChanges([A], changes)).toEqual([C]);
    });

    it('changes nothing when the same click is applied twice', () => {
      expect(
        applyFavoriteChanges([A, B], [{ listingId: A, save: true }, { listingId: C, save: false }])
      ).toEqual([A, B]);
    });

    it('does not go over the limit', () => {
      const full = manyIds(MAX_FAVORITES);
      expect(applyFavoriteChanges(full, [{ listingId: A, save: true }])).toEqual(full);
      // After one is removed there is room again
      const after = applyFavoriteChanges(full, [
        { listingId: full[0], save: false },
        { listingId: A, save: true },
      ]);
      expect(after).toHaveLength(MAX_FAVORITES);
      expect(after[after.length - 1]).toEqual(A);
    });

    it('skips a click with no real listing ID', () => {
      expect(applyFavoriteChanges([A], [{ listingId: 'nope', save: true }, null])).toEqual([A]);
    });
  });
});
