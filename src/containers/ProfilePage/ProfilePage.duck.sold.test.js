import { configureStore } from '@reduxjs/toolkit';

import { types as sdkTypes } from '../../util/sdkLoader';
import { getDefaultConfiguration } from '../../util/testHelpers';
import { queryUserListings } from './ProfilePage.duck';

const { UUID } = sdkTypes;

// User friction #22: a sold item is not shown in a shop's "For sale" tab, as in search
const listing = (id, stockId) => ({
  id: new UUID(id),
  type: 'listing',
  attributes: { title: id, state: 'published', deleted: false, publicData: {} },
  relationships: stockId
    ? { currentStock: { data: { id: new UUID(stockId), type: 'stock' } } }
    : {},
});
const stock = (id, quantity) => ({ id: new UUID(id), type: 'stock', attributes: { quantity } });

const answer = (listings, included, totalItems) =>
  Promise.resolve({ data: { data: listings, included, meta: { totalItems } } });

const run = (sdk, ownProfileOnly) => {
  const store = configureStore({
    reducer: { marketplaceData: (state = { entities: {} }) => state },
    middleware: getDefault =>
      getDefault({ thunk: { extraArgument: sdk }, serializableCheck: false }),
  });
  return store.dispatch(
    queryUserListings(new UUID('seller'), getDefaultConfiguration(), ownProfileOnly)
  );
};

describe("a shop's For sale tab", () => {
  it('asks only for items still in stock for a visitor', async () => {
    const query = jest.fn(() => answer([listing('live', 's1')], [stock('s1', 1)], 1));
    const result = await run({ listings: { query } }, false);
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({ minStock: 1, stockMode: 'match-undefined' })
    );
    expect(result.payload.listingRefs.map(r => r.id.uuid)).toEqual(['live']);
    expect(result.payload.forSaleCount).toBe(1);
  });

  it("leaves the sold ones out of the owner's own view, and out of the count", async () => {
    const query = jest.fn(() =>
      answer(
        [listing('live', 's1'), listing('sold', 's2'), listing('no-stock-kept')],
        [stock('s1', 1), stock('s2', 0)],
        3
      )
    );
    const result = await run({ ownListings: { query } }, true);
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({ include: expect.arrayContaining(['currentStock']) })
    );
    expect(result.payload.listingRefs.map(r => r.id.uuid)).toEqual(['live', 'no-stock-kept']);
    expect(result.payload.forSaleCount).toBe(2);
  });
});
