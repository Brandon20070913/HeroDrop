const { createPriceHelp } = require('./index');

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
          { id: { uuid: 'l1' }, attributes: { state: 'closed' } },
          { id: { uuid: 'l2' }, attributes: { state: 'published' } },
          { id: { uuid: 'l3' }, attributes: { state: 'draft' } },
        ],
      };
    }
    if (path === 'transactions/query') {
      const byListing = { l1: [completed(4000), completed(4500)], l2: [completed(5000)] };
      return { data: byListing[query.listingId] || [] };
    }
    throw new Error(path);
  });
  return { client: { get }, calls };
};

describe('price help lookup (fix #37)', () => {
  it('finds listings by item number, skips drafts and sums up their completed sales', async () => {
    const { client, calls } = fakeClient();
    const help = createPriceHelp({ getClient: () => client });
    const sales = await help.salesFor('75192');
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
    await Promise.all([help.salesFor('75192'), help.salesFor('75192')]);
    expect(client.get).toHaveBeenCalledTimes(3);
    t = 7 * 3600 * 1000;
    await help.salesFor('75192');
    expect(client.get).toHaveBeenCalledTimes(6);
  });

  it('no Integration API keys or no number: null', async () => {
    expect(await createPriceHelp({ getClient: () => null }).salesFor('75192')).toBeNull();
    const { client } = fakeClient();
    expect(await createPriceHelp({ getClient: () => client }).salesFor(' ')).toBeNull();
  });
});
