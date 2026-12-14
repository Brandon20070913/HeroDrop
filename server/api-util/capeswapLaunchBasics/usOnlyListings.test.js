const { STATES, US_ONLY_UPDATE, planUsOnly, applyUsOnly } = require('./usOnlyListings');

const listing = (id, publicData) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: { state: 'published', publicData },
});

describe('setting every listing to United States only', () => {
  it('reads every state a listing can be in', () => {
    expect(STATES).toBe('draft,pendingApproval,published,closed');
  });

  it('writes the same two keys as the sell form does for "United States only"', () => {
    expect(US_ONLY_UPDATE).toEqual({ shipsTo: 'us-only', shipsInternationally: 'no' });
  });

  it('changes the listings that ship outside the United States today, and counts the rest', () => {
    const { ids, counts } = planUsOnly([
      listing('no-choice', { shippingEnabled: true }),
      listing('us-only', { shipsTo: 'us-only', shipsInternationally: 'no' }),
      listing('us-canada', { shipsTo: 'us-canada', shipsInternationally: 'yes' }),
      listing('worldwide', { shipsTo: 'worldwide', shipsInternationally: 'yes' }),
      listing('older-yes', { shipsInternationally: 'yes' }),
      listing('older-no', { shipsInternationally: 'no' }),
      // "United States only" with an older yes left over: the older answer is fixed too
      listing('leftover', { shipsTo: 'us-only', shipsInternationally: 'yes' }),
      listing('collection', { listingType: 'capeswap-collection', shipsInternationally: 'yes' }),
      { attributes: { publicData: {} } },
    ]);
    expect(ids).toEqual(['us-canada', 'worldwide', 'older-yes', 'leftover']);
    expect(counts).toEqual({
      read: 8,
      collectionItems: 1,
      alreadyUsOnly: 3,
      usCanada: 1,
      worldwide: 1,
      olderYes: 2,
    });
  });

  it('writes United States only on each listing and counts what failed', async () => {
    const post = jest.fn((path, body) =>
      body.id === 'b' ? Promise.reject(new Error('409')) : Promise.resolve({ data: {} })
    );
    const result = await applyUsOnly({ post }, ['a', 'b', 'c']);
    expect(result).toEqual({ updated: 2, failed: 1 });
    expect(post).toHaveBeenCalledWith('listings/update', { id: 'a', publicData: US_ONLY_UPDATE });
    expect(post).toHaveBeenCalledTimes(3);
  });
});
