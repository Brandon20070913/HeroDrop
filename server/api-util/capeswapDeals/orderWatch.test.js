/**
 * CapeSwap deals (22 features, Batch 3): what happens after an order moves on.
 */
const watch = require('./orderWatch');
const lines = require('./lines');
const { expectMemberNotesPrivate } = require('../capeswapPrivate/publicTestHelpers');

const SELLER = '6b1260c9-5fc6-4123-ac37-32b8a7061aaa';
const CREATOR = '6b126070-0000-4000-8000-00000000000c';
const TX = '6b1267bb-d33b-4a46-ac2d-8db595742081';
const ID_B = '6b18d244-0000-4000-8000-000000000002';
const ID_C = '6b17c842-0000-4000-8000-000000000003';

const ALL_ON = {
  FEATURE_BUNDLES_ENABLED: 'true',
  FEATURE_SHOP_SALES_ENABLED: 'true',
  FEATURE_CREATOR_CODES_ENABLED: 'true',
  FEATURE_SELLER_INVITES_ENABLED: 'true',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret',
};

// Keeps users' and orders' metadata, and users' private data, like Sharetribe does
const fakeClient = ({ users = {}, txs = {} } = {}) => {
  const store = {
    users: JSON.parse(JSON.stringify(users)),
    txs: JSON.parse(JSON.stringify(txs)),
    privateData: {},
  };
  const posts = [];
  return {
    store,
    posts,
    get: async (path, query) => {
      if (path === 'users/show') {
        return {
          data: {
            id: query.id,
            attributes: {
              profile: {
                metadata: store.users[query.id] || {},
                privateData: store.privateData[query.id] || {},
              },
            },
          },
        };
      }
      if (path === 'transactions/show') {
        return { data: { id: query.id, attributes: { metadata: store.txs[query.id] || {} } } };
      }
      if (path === 'transactions/query') {
        return { data: [], included: [], meta: { totalPages: 1 } };
      }
      throw new Error(`unexpected ${path}`);
    },
    post: async (path, body) => {
      posts.push({ path, body });
      if (path === 'users/update_profile') {
        // Codes, credit and order IDs are nobody else's business
        expectMemberNotesPrivate(body, ['FIGUREFAN10', 'CAPEFAN', TX]);
        store.users[body.id] = { ...(store.users[body.id] || {}), ...body.metadata };
        store.privateData[body.id] = { ...(store.privateData[body.id] || {}), ...body.privateData };
      }
      if (path === 'transactions/update_metadata') {
        store.txs[body.id] = { ...(store.txs[body.id] || {}), ...body.metadata };
      }
      return { data: {} };
    },
  };
};

const keeperWith = codes => ({ read: async () => ({ codes }), update: async () => {} });

const event = (last, { lineItems = [], protectedData = {}, metadata = {} } = {}) => ({
  attributes: {
    eventType: 'transaction/transitioned',
    resourceId: TX,
    resource: {
      id: TX,
      attributes: { lastTransition: last, lineItems, protectedData, metadata },
      relationships: { provider: { data: { id: SELLER } } },
    },
  },
});
const line = code => ({ code, reversal: false });

const run = (client, events, { keeper = null, env = ALL_ON } = {}) =>
  watch.createOrderHandler({ client, keeper, env }).handle(events);

describe('CapeSwap order watcher: a bundle’s other items', () => {
  const bundleLines = [
    line('line-item/item'),
    line(`${lines.BUNDLE_ITEM_PREFIX}${ID_B}`),
    line(`${lines.BUNDLE_ITEM_PREFIX}${ID_C}`),
  ];

  it('go back in stock when the payment runs out, once', async () => {
    const client = fakeClient();
    const expired = event('transition/expire-payment', { lineItems: bundleLines });
    expect(await run(client, [expired])).toEqual({});
    const stock = client.posts.filter(p => p.path === 'stock_adjustments/create');
    expect(stock.map(p => p.body)).toEqual([
      { listingId: ID_B, quantity: 1 },
      { listingId: ID_C, quantity: 1 },
    ]);
    // The mark is saved before the stock changes
    expect(client.posts[0]).toEqual({
      path: 'transactions/update_metadata',
      body: { id: TX, metadata: { capeswapBundleStock: 'restored' } },
    });
    await run(client, [expired, event('transition/cancel', { lineItems: bundleLines })]);
    expect(client.posts.filter(p => p.path === 'stock_adjustments/create')).toHaveLength(2);
  });

  it('stay sold when the order is paid or completes, and while bundles are off', async () => {
    const client = fakeClient();
    await run(client, [
      event('transition/confirm-payment', { lineItems: bundleLines }),
      event('transition/auto-complete', { lineItems: bundleLines }),
    ]);
    await run(client, [event('transition/expire-payment', { lineItems: bundleLines })], {
      env: { ...ALL_ON, FEATURE_BUNDLES_ENABLED: 'false' },
    });
    expect(client.posts.filter(p => p.path === 'stock_adjustments/create')).toHaveLength(0);
  });

  it('does nothing for an order that is no bundle', async () => {
    const client = fakeClient();
    await run(client, [
      event('transition/expire-payment', { lineItems: [line('line-item/item')] }),
    ]);
    expect(client.posts).toHaveLength(0);
  });
});

describe('CapeSwap order watcher: a seller’s code', () => {
  const paid = event('transition/confirm-payment', {
    lineItems: [line('line-item/item'), line(lines.LINE_ITEM_SHOP_CODE)],
    protectedData: { capeswapDeal: { kind: 'shopCode', code: 'FIGUREFAN10' } },
  });

  it('is counted once per paid order', async () => {
    const client = fakeClient({
      users: { [SELLER]: { capeswapShopCodeUses: { FIGUREFAN10: 2 } } },
    });
    await run(client, [paid]);
    await run(client, [paid]);
    expect(client.store.privateData[SELLER].capeswapShopCodeUses).toEqual({ FIGUREFAN10: 3 });
    expect(client.store.privateData[SELLER].capeswapShopCodeSeen).toEqual([TX]);
  });

  it('is not counted from a note alone: the order needs the code’s price line', async () => {
    const client = fakeClient();
    const noLine = event('transition/confirm-payment', {
      lineItems: [line('line-item/item')],
      protectedData: { capeswapDeal: { kind: 'shopCode', code: 'FIGUREFAN10' } },
    });
    await run(client, [noLine]);
    expect(client.posts).toHaveLength(0);
  });
});

describe('CapeSwap order watcher: a creator’s code', () => {
  const creatorLines = [line('line-item/item'), line(lines.LINE_ITEM_CREATOR_CODE)];
  const keeper = keeperWith({ CAPEFAN: { u: CREATOR, c: 700 } });
  const paid = event('transition/confirm-payment', {
    lineItems: creatorLines,
    protectedData: { capeswapDeal: { kind: 'creatorCode', code: 'CAPEFAN' } },
  });
  const noted = { capeswapCreator: { code: 'CAPEFAN', u: CREATOR, c: 700 } };
  const completed = event('transition/auto-complete', { lineItems: creatorLines, metadata: noted });

  it('notes the creator on a paid order and shows them one order on its way', async () => {
    const client = fakeClient();
    await run(client, [paid], { keeper });
    await run(client, [paid], { keeper });
    expect(client.store.txs[TX]).toEqual(noted);
    expect(client.store.privateData[CREATOR].capeswapCreator).toEqual({
      pendingIds: [TX],
      pending: 1,
    });
  });

  it('gives the store credit when the order completes, once', async () => {
    const client = fakeClient({
      users: {
        [CREATOR]: { capeswapCreator: { codes: ['CAPEFAN'], pendingIds: [TX], pending: 1 } },
      },
    });
    await run(client, [completed], { keeper });
    await run(client, [completed], { keeper });
    expect(client.store.privateData[CREATOR].capeswapCreator).toEqual({
      codes: ['CAPEFAN'],
      pendingIds: [],
      pending: 0,
      creditedIds: [TX],
      uses: 1,
      creditCents: 700,
    });
  });

  it('gives nothing for a cancelled order', async () => {
    const client = fakeClient({
      users: { [CREATOR]: { capeswapCreator: { pendingIds: [TX], pending: 1 } } },
    });
    await run(client, [event('transition/cancel', { lineItems: creatorLines, metadata: noted })], {
      keeper,
    });
    expect(client.store.privateData[CREATOR].capeswapCreator).toEqual({
      pendingIds: [],
      pending: 0,
    });
  });

  it('gives nothing from a note the server did not write', async () => {
    const client = fakeClient();
    // No price line for a creator code: whatever the metadata says, no credit
    const fake = event('transition/auto-complete', {
      lineItems: [line('line-item/item')],
      metadata: noted,
    });
    // The price line, but no server note on the order
    const unnoted = event('transition/auto-complete', { lineItems: creatorLines });
    await run(client, [fake, unnoted], { keeper });
    expect(client.posts).toHaveLength(0);
  });
});

describe('CapeSwap order watcher: switches and failures', () => {
  it('is wanted only while a money feature is on', () => {
    const allOff = Object.keys(ALL_ON).reduce((env, name) => ({ ...env, [name]: 'false' }), {});
    expect(watch.orderWatchWanted(allOff)).toBe(false);
    expect(watch.orderWatchWanted({ ...allOff, FEATURE_SELLER_INVITES_ENABLED: 'true' })).toBe(
      true
    );
    // With no setting of its own on the server, the money features are on
    expect(watch.orderWatchWanted({})).toBe(true);
  });

  it('reports a failed step so the events are read again', async () => {
    const client = fakeClient();
    client.get = async () => {
      const error = new Error('down');
      error.status = 503;
      throw error;
    };
    const expired = event('transition/expire-payment', {
      lineItems: [line('line-item/item'), line(`${lines.BUNDLE_ITEM_PREFIX}${ID_B}`)],
    });
    expect(await run(client, [expired])).toEqual({ failed: 1 });
  });
});
