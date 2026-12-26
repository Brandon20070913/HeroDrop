/**
 * CapeSwap deals (22 features, Batch 3): what the server finds out about an order.
 */
jest.unmock('../../../src/config/heroDropPromo');

const { types } = require('sharetribe-flex-sdk');
const resolve = require('./resolve');
const lines = require('./lines');
const { isBundleError } = require('./errors');
const heroDropPromo = require('../heroDropPromo');
const { transactionLineItems } = require('../lineItems');

const { Money, UUID } = types;

const SELLER = '6b1260c9-5fc6-4123-ac37-32b8a7061aaa';
const BUYER = '6b126070-7743-46ae-ae02-e562907cb120';
const CREATOR = '6b126070-0000-4000-8000-00000000000c';
const ID_A = '6b190789-554f-43a0-8ef8-fdd6eff553f7';
const ID_B = '6b18d244-0000-4000-8000-000000000002';
const ID_C = '6b17c842-0000-4000-8000-000000000003';
const now = new Date('2026-12-15T20:00:00Z');

const OFF = {
  FEATURE_BUNDLES_ENABLED: 'false',
  FEATURE_SHOP_SALES_ENABLED: 'false',
  FEATURE_CREATOR_CODES_ENABLED: 'false',
  FEATURE_SELLER_INVITES_ENABLED: 'false',
};
const on = (...names) =>
  names.reduce((env, name) => ({ ...env, [`FEATURE_${name}_ENABLED`]: 'true' }), OFF);

const listing = (id, priceInCents, publicData = {}, extra = {}) => ({
  id: new UUID(id),
  type: 'listing',
  attributes: {
    title: 'Item',
    state: 'published',
    deleted: false,
    price: new Money(priceInCents, 'USD'),
    publicData: {
      unitType: 'item',
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: 800,
      ...publicData,
    },
  },
  relationships: {
    author: { data: { id: new UUID(extra.sellerId || SELLER), type: 'user' } },
    currentStock: { data: { id: new UUID(id), type: 'stock' } },
  },
});
const stock = (id, quantity) => ({ id: new UUID(id), type: 'stock', attributes: { quantity } });

const seller = (profile = {}) => ({
  id: new UUID(SELLER),
  type: 'user',
  attributes: { profile: { publicData: {}, metadata: {}, ...profile } },
});

const buyerSdk = ({ orders = [], listings = [], included = [], userId = BUYER } = {}) => ({
  currentUser: { show: jest.fn(async () => ({ data: { data: { id: new UUID(userId) } } })) },
  transactions: {
    query: jest.fn(async () => ({ data: { data: orders, meta: { totalPages: 1 } } })),
  },
  listings: { query: jest.fn(async () => ({ data: { data: listings, included } })) },
});

// Plain functions: the test runner empties jest.fn() stand-ins made outside a test
const keeperWith = codes => ({ read: async () => ({ codes }) });
const clientWith = (privateData, metadata = {}) => ({
  get: jest.fn(async () => ({ data: { attributes: { profile: { privateData, metadata } } } })),
});

const orderData = { stockReservationQuantity: 1, deliveryMethod: 'shipping' };
const base = { listing: listing(ID_A, 10000), author: seller(), orderData, code: null, now };

const reasonOf = async promise => {
  try {
    await promise;
    return null;
  } catch (e) {
    return heroDropPromo.isPromoError(e)
      ? e.data.heroDropPromoError
      : isBundleError(e)
      ? `bundle:${e.data.capeswapBundleError}`
      : `other:${e.message}`;
  }
};

describe('CapeSwap deals: every money feature switched off', () => {
  it('answers null and asks nothing', async () => {
    const sdk = buyerSdk();
    expect(resolve.anyOn(OFF)).toBe(false);
    expect(await resolve.resolveDeals({ ...base, sdk, env: OFF })).toBe(null);
    expect(await resolve.resolveDeals({ ...base, sdk, env: OFF, code: 'ANYTHING' })).toBe(null);
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
    expect(resolve.listingQuery(ID_A, OFF)).toEqual({ id: ID_A });
    expect(resolve.codeForDeals('FIGUREFAN10', OFF)).toBe(null);
  });

  // The owner switched the money features on on Dec 9, 2026
  it('is on when the server has no setting of its own', () => {
    expect(resolve.anyOn({})).toBe(true);
    expect(resolve.codeForDeals('FIGUREFAN10', {})).toBe('FIGUREFAN10');
  });

  it('asks for the seller once a money feature is on', () => {
    expect(resolve.listingQuery(ID_A, on('SELLER_INVITES'))).toEqual({
      id: ID_A,
      include: ['author'],
    });
    expect(resolve.codeForDeals('FIGUREFAN10', on('SHOP_SALES'))).toBe('FIGUREFAN10');
    // The grand opening's own code keeps its own check
    expect(resolve.codeForDeals('grandopening', on('SHOP_SALES', 'CREATOR_CODES'))).toBe(null);
    expect(resolve.codeForDeals(null, on('SHOP_SALES'))).toBe(null);
  });

  it('finds the seller in an answer', () => {
    const item = listing(ID_A, 10000);
    expect(resolve.sellerOf(item, [seller()]).id.uuid).toBe(SELLER);
    expect(resolve.sellerOf(item, [])).toBe(null);
    expect(resolve.sellerOf({ relationships: {} }, [seller()])).toBe(null);
  });
});

describe('CapeSwap deals: the seller’s fee and sales', () => {
  it('reads the invite reward from the seller’s metadata only', async () => {
    const author = seller({
      metadata: { capeswapFeeBreak: { until: '2027-01-15T00:00:00.000Z' } },
      publicData: { capeswapFeeBreak: { until: '2099-01-01T00:00:00.000Z' } },
    });
    const env = on('SELLER_INVITES');
    const deals = await resolve.resolveDeals({ ...base, author, sdk: buyerSdk(), env });
    expect(deals.feePercent).toBe(5);
    const inPublicOnly = seller({ publicData: { capeswapFeeBreak: { until: '2099-01-01' } } });
    const none = await resolve.resolveDeals({
      ...base,
      author: inPublicOnly,
      sdk: buyerSdk(),
      env,
    });
    expect(none.feePercent).toBe(null);
    const off = await resolve.resolveDeals({
      ...base,
      author,
      sdk: buyerSdk(),
      env: on('BUNDLES'),
    });
    expect(off.feePercent).toBe(null);
  });

  it('reads a running sale from the listing', async () => {
    const sale = { percent: 20, startsAt: '2026-12-10', endsAt: '2026-12-20' };
    const item = listing(ID_A, 10000, { capeswapSale: sale });
    const env = on('SHOP_SALES');
    const deals = await resolve.resolveDeals({ ...base, listing: item, sdk: buyerSdk(), env });
    expect(deals.salePercents).toEqual({ [ID_A]: 20 });
    const later = new Date('2026-12-25T20:00:00Z');
    const ended = await resolve.resolveDeals({
      ...base,
      listing: item,
      sdk: buyerSdk(),
      env,
      now: later,
    });
    expect(ended.salePercents).toEqual({});
    const tooMuch = listing(ID_A, 10000, { capeswapSale: { ...sale, percent: 95 } });
    const refused = await resolve.resolveDeals({ ...base, listing: tooMuch, sdk: buyerSdk(), env });
    expect(refused.salePercents).toEqual({});
  });
});

describe('CapeSwap deals: a typed code', () => {
  const codes = [{ code: 'FIGUREFAN10', percent: 10, endsAt: '2026-12-31', limit: 3 }];
  const env = on('SHOP_SALES', 'CREATOR_CODES');
  const keeper = keeperWith({ CAPEFAN: { u: CREATOR, c: 700 } });

  it('finds the seller’s code in the seller’s private data', async () => {
    const client = clientWith({ capeswapShopCodes: codes });
    const deals = await resolve.resolveDeals({
      ...base,
      sdk: buyerSdk(),
      env,
      client,
      keeper,
      code: 'figurefan10',
    });
    expect(deals.shopCode).toEqual(codes[0]);
    expect(deals.creatorCode).toBe(null);
    expect(client.get).toHaveBeenCalledWith('users/show', { id: SELLER });
  });

  it('refuses a code that is unknown, over or used up', async () => {
    const ask = (client, code, when = now) =>
      reasonOf(
        resolve.resolveDeals({ ...base, sdk: buyerSdk(), env, client, keeper, code, now: when })
      );
    expect(await ask(clientWith({ capeswapShopCodes: codes }), 'NOPE')).toBe('invalid');
    expect(await ask(clientWith({}), 'FIGUREFAN10')).toBe('invalid');
    expect(await ask(null, 'FIGUREFAN10')).toBe('invalid');
    expect(
      await ask(clientWith({ capeswapShopCodes: codes }), 'FIGUREFAN10', new Date('2027-01-02'))
    ).toBe('ended');
    expect(
      await ask(
        clientWith({ capeswapShopCodes: codes, capeswapShopCodeUses: { FIGUREFAN10: 3 } }),
        'FIGUREFAN10'
      )
    ).toBe('usedUp');
    // Counted before the counts were kept private
    expect(
      await ask(
        clientWith({ capeswapShopCodes: codes }, { capeswapShopCodeUses: { FIGUREFAN10: 3 } }),
        'FIGUREFAN10'
      )
    ).toBe('usedUp');
  });

  it('accepts a creator code on a first order', async () => {
    const sdk = buyerSdk();
    const deals = await resolve.resolveDeals({
      ...base,
      sdk,
      env,
      client: clientWith({}),
      keeper,
      code: 'capefan',
      transition: 'transition/request-payment',
    });
    expect(deals.creatorCode).toEqual({ code: 'CAPEFAN', creatorId: CREATOR, creditCents: 700 });
    expect(deals.shopCode).toBe(null);
  });

  it('refuses a creator code for a buyer who has bought before, and for its own creator', async () => {
    const paid = {
      id: new UUID(ID_B),
      attributes: {
        lastTransition: 'transition/confirm-payment',
        transitions: [{ transition: 'transition/confirm-payment' }],
      },
    };
    const ask = sdk =>
      reasonOf(
        resolve.resolveDeals({ ...base, sdk, env, client: clientWith({}), keeper, code: 'CAPEFAN' })
      );
    expect(await ask(buyerSdk({ orders: [paid] }))).toBe('used');
    expect(await ask(buyerSdk({ userId: CREATOR }))).toBe('ownCode');
    const open = {
      id: new UUID(ID_C),
      attributes: {
        lastTransition: 'transition/request-payment',
        transitions: [{ transition: 'transition/request-payment' }],
        lineItems: [{ code: lines.LINE_ITEM_CREATOR_CODE }],
      },
    };
    expect(await ask(buyerSdk({ orders: [open] }))).toBe('pending');
  });

  it('uses the seller’s code of the same name when the creator code can’t be used', async () => {
    const paid = {
      id: new UUID(ID_B),
      attributes: {
        lastTransition: 'transition/confirm-payment',
        transitions: [{ transition: 'transition/confirm-payment' }],
      },
    };
    const sameName = [{ code: 'CAPEFAN', percent: 15, endsAt: null, limit: null }];
    const deals = await resolve.resolveDeals({
      ...base,
      sdk: buyerSdk({ orders: [paid] }),
      env,
      client: clientWith({ capeswapShopCodes: sameName }),
      keeper,
      code: 'CAPEFAN',
    });
    expect(deals.shopCode.percent).toBe(15);
    expect(deals.creatorCode).toBe(null);
  });

  it('does not look at creator codes while they are off', async () => {
    const read = jest.fn(async () => ({ codes: { CAPEFAN: { u: CREATOR, c: 700 } } }));
    const reason = await reasonOf(
      resolve.resolveDeals({
        ...base,
        sdk: buyerSdk(),
        env: on('SHOP_SALES'),
        client: clientWith({}),
        keeper: { read },
        code: 'CAPEFAN',
      })
    );
    expect(reason).toBe('invalid');
    expect(read).not.toHaveBeenCalled();
  });
});

describe('CapeSwap deals: did the typed code win?', () => {
  const PROVIDER_COMMISSION = { percentage: 10 };
  const NO_DEALS = {
    feePercent: null,
    salePercents: {},
    shopCode: null,
    creatorCode: null,
    bundle: null,
  };
  const price = (amount, options) =>
    transactionLineItems(
      listing(ID_A, amount),
      { ...orderData, currency: 'USD' },
      PROVIDER_COMMISSION,
      null,
      options
    );
  const reason = (lineItems, options) => {
    try {
      resolve.assertCodeLine(lineItems, options);
      return null;
    } catch (e) {
      return e.data.heroDropPromoError;
    }
  };

  it('passes when the code’s own line is there', () => {
    const deals = { ...NO_DEALS, shopCode: { code: 'FIGUREFAN10', percent: 10 } };
    expect(reason(price(10000, { deals }), { deals, code: 'FIGUREFAN10' })).toBe(null);
  });

  it('says so when a sale saves more than the code', () => {
    const deals = {
      ...NO_DEALS,
      shopCode: { code: 'FIGUREFAN10', percent: 10 },
      salePercents: { [ID_A]: 20 },
    };
    expect(reason(price(10000, { deals }), { deals, code: 'FIGUREFAN10' })).toBe('dealBetter');
  });

  it('says so when a creator code needs a larger order, or Gold saves more', () => {
    const deals = { ...NO_DEALS, creatorCode: { code: 'CAPEFAN', creatorId: CREATOR } };
    expect(reason(price(3000, { deals }), { deals, code: 'CAPEFAN' })).toBe('minOrder');
    // Gold's 3% of $500 is $15, more than the code's $5
    expect(reason(price(50000, { deals, goldBuyer: true }), { deals, code: 'CAPEFAN' })).toBe(
      'goldBetter'
    );
  });

  it('checks the grand opening the same way, and as before while deals are off', () => {
    const sale = { ...NO_DEALS, salePercents: { [ID_A]: 30 } };
    const withSale = price(10000, { deals: sale, heroDropPromo: true });
    expect(reason(withSale, { deals: sale, code: null })).toBe('dealBetter');
    const promo = price(10000, { heroDropPromo: true });
    expect(reason(promo, { deals: null, code: null })).toBe(null);
    expect(reason(price(10000, {}), { deals: null, code: null })).toBe('notApplicable');
  });
});

describe('CapeSwap deals: a bundle', () => {
  const env = on('BUNDLES');
  const author = seller({
    publicData: { capeswapBundle: { percent: 10, extraShippingCents: 200 } },
  });
  const others = [listing(ID_B, 5000), listing(ID_C, 3000)];
  const included = [stock(ID_B, 1), stock(ID_C, 1)];
  const data = { ...orderData, bundleListingIds: [ID_B, ID_C] };
  const ask = (overrides = {}) =>
    resolve.resolveDeals({
      ...base,
      author,
      orderData: data,
      sdk: buyerSdk({ listings: others, included }),
      env,
      client: {},
      keeper: null,
      ...overrides,
    });

  it('is read and checked by the server', async () => {
    const sdk = buyerSdk({ listings: others, included });
    const deals = await ask({ sdk });
    expect(deals.bundle.listings.map(l => l.id.uuid)).toEqual([ID_B, ID_C]);
    expect(deals.bundle.percent).toBe(10);
    expect(deals.bundle.extraShippingCents).toBe(200);
    expect(deals.bundle.stock).toEqual({ [ID_B]: 1, [ID_C]: 1 });
    expect(sdk.listings.query).toHaveBeenCalledWith({
      ids: [ID_B, ID_C],
      include: ['author', 'currentStock'],
      perPage: 100,
    });
  });

  it('is refused when an item is sold, closed, another seller’s or does not ship', async () => {
    const tryWith = (list, inc = included) =>
      reasonOf(ask({ sdk: buyerSdk({ listings: list, included: inc }) }));
    expect(await tryWith(others, [stock(ID_B, 0), stock(ID_C, 1)])).toBe('bundle:unavailable');
    expect(await tryWith([others[0]])).toBe('bundle:unavailable');
    const closed = listing(ID_C, 3000);
    closed.attributes.state = 'closed';
    expect(await tryWith([others[0], closed])).toBe('bundle:unavailable');
    const theirs = listing(ID_C, 3000, {}, { sellerId: BUYER });
    expect(await tryWith([others[0], theirs])).toBe('bundle:unavailable');
    const pickupOnly = listing(ID_C, 3000, { shippingEnabled: false });
    expect(await tryWith([others[0], pickupOnly])).toBe('bundle:unavailable');
  });

  it('is refused when the seller offers none, or the list makes no sense', async () => {
    expect(await reasonOf(ask({ author: seller() }))).toBe('bundle:notOffered');
    expect(await reasonOf(ask({ client: null }))).toBe('bundle:notOffered');
    expect(await reasonOf(ask({ orderData: { ...data, deliveryMethod: 'pickup' } }))).toBe(
      'bundle:notOffered'
    );
    expect(await reasonOf(ask({ orderData: { ...data, bundleListingIds: [ID_A] } }))).toBe(
      'bundle:invalid'
    );
    expect(await reasonOf(ask({ orderData: { ...data, bundleListingIds: [ID_B, ID_B] } }))).toBe(
      'bundle:invalid'
    );
    expect(await reasonOf(ask({ orderData: { ...data, bundleListingIds: 'all' } }))).toBe(
      'bundle:invalid'
    );
  });

  it('never becomes a plain order when bundles are off', async () => {
    expect(await reasonOf(ask({ env: on('SHOP_SALES') }))).toBe('bundle:notOffered');
    const plain = await ask({ env: on('SHOP_SALES'), orderData });
    expect(plain.bundle).toBe(null);
    // A later step of an existing order never starts a bundle
    const later = await ask({ allowBundle: false });
    expect(later.bundle).toBe(null);
  });
});
