import { withoutCollectionItems } from './featuredListings.duck';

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
