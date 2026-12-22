const { planSearchFields, applySearchFields } = require('./backfill');

const listing = (id, publicData) => ({ id, attributes: { publicData } });

describe('maker and grade of older listings (RR-12)', () => {
  const { changes, counts } = planSearchFields([
    listing('lego', { categoryLevel1: 'lego-sets' }),
    listing('figure', { categoryLevel1: 'action-figures', itemIdentity: { brand: 'Hasbro' } }),
    listing('comic', {
      categoryLevel1: 'comics',
      itemIdentity: { brand: 'Marvel' },
      gradingCompany: 'cgc',
      gradeScore: '9.8',
    }),
    listing('done', { categoryLevel1: 'lego-sets', maker: 'lego' }),
    listing('no-answer', { categoryLevel1: 'statues' }),
    listing('changed', { categoryLevel1: 'apparel', maker: 'lego' }),
    listing('mine', { listingType: 'capeswap-collection', categoryLevel1: 'lego-sets' }),
  ]);

  it('takes both from what the seller saved, and leaves the rest alone', () => {
    expect(changes).toEqual([
      { id: 'lego', publicData: { maker: 'lego' } },
      { id: 'figure', publicData: { maker: 'hasbro' } },
      { id: 'comic', publicData: { gradeTimes10: 98 } },
      { id: 'changed', publicData: { maker: null } },
    ]);
    expect(counts).toEqual({
      read: 7,
      collectionItems: 1,
      alreadyRight: 2,
      makers: { lego: 1, hasbro: 1 },
      grades: 1,
      emptied: 1,
    });
  });

  it('goes on after one that fails', async () => {
    const post = jest.fn((path, { id }) =>
      id === 'figure' ? Promise.reject(new Error('no')) : Promise.resolve({})
    );
    expect(await applySearchFields({ post }, changes)).toEqual({ updated: 3, failed: 1 });
    expect(post).toHaveBeenCalledWith('listings/update', changes[0]);
  });
});
