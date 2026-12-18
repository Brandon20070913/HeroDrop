import reducer, {
  FEATURED_LISTINGS_KEEP_MS,
  featuredListingsNeedFetch,
  fetchFeaturedListings,
  withoutCollectionItems,
} from './featuredListings.duck';

const listing = (id, listingType) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: { publicData: { listingType } },
});

describe('featured listings (home page shelves)', () => {
  it('CapeSwap: leaves collection items out, and keeps at most 10 listings', () => {
    const forSale = Array.from({ length: 12 }, (_, i) => listing(`s${i}`, 'sell-new-products'));
    const response = {
      data: {
        data: [
          listing('c1', 'capeswap-collection'),
          ...forSale,
          listing('c2', 'capeswap-collection'),
        ],
        included: [],
        meta: {},
      },
    };
    const result = withoutCollectionItems(response);
    const ids = result.data.data.map(l => l.id.uuid);
    expect(ids).toHaveLength(10);
    expect(ids).not.toContain('c1');
    expect(ids[0]).toBe('s0');
  });

  it('leaves an odd response as it is', () => {
    expect(withoutCollectionItems({})).toEqual({});
  });
});

// CapeSwap round 2, fix 3: a new listing shows on a home shelf within about a minute
describe('featured listings: how long a shelf keeps its listings', () => {
  const NOW = Date.parse('2026-12-18T12:00:00Z');

  it('keeps them a minute at most', () => {
    expect(FEATURED_LISTINGS_KEEP_MS).toBeLessThanOrEqual(60 * 1000);
  });

  it('asks when the shelf has none yet, or has had them for more than a minute', () => {
    expect(featuredListingsNeedFetch(undefined, NOW)).toBe(true);
    expect(featuredListingsNeedFetch({ fetched: false }, NOW)).toBe(true);
    expect(featuredListingsNeedFetch({ fetched: true, fetchedAt: NOW - 30 * 1000 }, NOW)).toBe(
      false
    );
    expect(featuredListingsNeedFetch({ fetched: true, fetchedAt: NOW - 61 * 1000 }, NOW)).toBe(
      true
    );
    // Loaded before this was kept: asked again
    expect(featuredListingsNeedFetch({ fetched: true }, NOW)).toBe(true);
  });

  it('never asks twice at once, nor again after an error', () => {
    expect(featuredListingsNeedFetch({ fetched: false, inProgress: true }, NOW)).toBe(false);
    expect(featuredListingsNeedFetch({ fetched: false, error: { status: 500 } }, NOW)).toBe(false);
  });

  it('keeps the moment the listings were loaded, and keeps the old ones while asking again', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    try {
      const allSections = [
        { sectionId: 'new', sectionType: 'listings', listingSelection: 'newest' },
      ];
      const arg = {
        sectionId: 'new',
        parentPage: 'landingPage',
        listingImageConfig: {},
        allSections,
      };
      const sdk = {
        listings: {
          query: jest.fn(() =>
            Promise.resolve({
              data: { data: [listing('l1', 'sell-new-products')], included: [], meta: {} },
            })
          ),
        },
      };
      const dispatched = [];
      const dispatch = action => {
        dispatched.push(action);
        return action;
      };
      await fetchFeaturedListings(arg)(dispatch, () => ({}), sdk);
      const state = dispatched
        .filter(a => a.type?.startsWith('featuredListings/'))
        .reduce(reducer, {});
      expect(state.landingPage.new).toMatchObject({
        fetched: true,
        fetchedAt: NOW,
        inProgress: false,
        error: null,
      });
      expect(state.landingPage.new.listingIds.map(id => id.uuid)).toEqual(['l1']);

      // Asking again: the shelf still has its listings meanwhile
      const pending = reducer(state, fetchFeaturedListings.pending('again', arg));
      expect(pending.landingPage.new.inProgress).toBe(true);
      expect(pending.landingPage.new.listingIds.map(id => id.uuid)).toEqual(['l1']);
    } finally {
      jest.restoreAllMocks();
    }
  });
});
