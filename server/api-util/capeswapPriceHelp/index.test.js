const { createPriceHelp } = require('./index');
const { itemKeyOf } = require('../../../src/util/capeswapRecentSalesCore');

// A LEGO set: the maker is fixed, the set number is the answer
const LEGO = { categoryLevel1: 'lego-sets', itemNumber: '75192', itemIdentity: { brand: 'LEGO' } };
const listingOf = (uuid, state, publicData) => ({
  id: { uuid },
  attributes: { state, publicData },
});
const LEGO_KEY = itemKeyOf(listingOf('mine', 'draft', LEGO));

const completed = cents => ({
  attributes: {
    lastTransition: 'transition/auto-complete',
    transitions: [
      { transition: 'transition/confirm-payment' },
      { transition: 'transition/auto-complete' },
    ],
    lineItems: [{ code: 'line-item/item', unitPrice: { amount: cents, currency: 'USD' } }],
  },
});

const fakeClient = () => {
  const calls = [];
  const get = jest.fn(async (path, query) => {
    calls.push([path, query]);
    if (path === 'listings/query') {
      return {
        data: [
          listingOf('l1', 'closed', LEGO),
          listingOf('l2', 'published', LEGO),
          listingOf('l3', 'draft', LEGO),
          // The same number, but another item: a statue from another maker
          listingOf('l4', 'closed', {
            categoryLevel1: 'statues',
            itemNumber: '75192',
            itemIdentity: { brand: 'Acme Statues', line: 'Gallery' },
          }),
          // The same number, but the seller never said what the item is
          listingOf('l5', 'closed', { categoryLevel1: 'lego-sets', itemNumber: '75192' }),
        ],
      };
    }
    if (path === 'transactions/query') {
      const byListing = {
        l1: [completed(4000), completed(4500)],
        l2: [completed(5000)],
        l4: [completed(90000)],
        l5: [completed(100)],
      };
      return { data: byListing[query.listingId] || [] };
    }
    throw new Error(path);
  });
  return { client: { get }, calls };
};

describe('price help lookup (fix #37)', () => {
  it('matches the same item, not the number alone, skips drafts and sums up the sales', async () => {
    expect(LEGO_KEY).toBe('lego-sets#lego||75192|');
    const { client, calls } = fakeClient();
    const help = createPriceHelp({ getClient: () => client });
    const sales = await help.salesFor('75192', LEGO_KEY);
    expect(sales).toEqual({ count: 3, lowCents: 4000, highCents: 5000, middleCents: 4500 });
    expect(calls[0]).toEqual(['listings/query', { pub_itemNumber: '75192', perPage: 50 }]);
    expect(calls.filter(c => c[0] === 'transactions/query').map(c => c[1].listingId)).toEqual([
      'l1',
      'l2',
    ]);
  });

  it('keeps the answer for an item number and shares it', async () => {
    const { client } = fakeClient();
    let t = 0;
    const help = createPriceHelp({ getClient: () => client, now: () => t });
    await Promise.all([help.salesFor('75192', LEGO_KEY), help.salesFor('75192', LEGO_KEY)]);
    expect(client.get).toHaveBeenCalledTimes(3);
    t = 7 * 3600 * 1000;
    await help.salesFor('75192', LEGO_KEY);
    expect(client.get).toHaveBeenCalledTimes(6);
  });

  it('no Integration API keys, no number or no "What is this item?" answers: null', async () => {
    expect(await createPriceHelp({ getClient: () => null }).salesFor('75192', LEGO_KEY)).toBeNull();
    const { client } = fakeClient();
    const help = createPriceHelp({ getClient: () => client });
    expect(await help.salesFor(' ', LEGO_KEY)).toBeNull();
    // A number without the answers is never matched on its own
    expect(await help.salesFor('75192')).toBeNull();
    expect(await help.salesFor('75192', null)).toBeNull();
    expect(
      itemKeyOf(listingOf('mine', 'draft', { categoryLevel1: 'lego-sets', itemNumber: '75192' }))
    ).toBeNull();
    expect(client.get).not.toHaveBeenCalled();
  });

  it('keeps a different item with the same number apart', async () => {
    const { client } = fakeClient();
    const help = createPriceHelp({ getClient: () => client });
    const statueKey = itemKeyOf(
      listingOf('mine', 'draft', {
        categoryLevel1: 'statues',
        itemNumber: '75192',
        itemIdentity: { brand: 'Acme Statues', line: 'Gallery' },
      })
    );
    expect(statueKey).not.toBe(LEGO_KEY);
    expect(await help.salesFor('75192', statueKey)).toEqual({ count: 1 });
  });
});
