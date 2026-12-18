/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the server's side, with a fake Sharetribe. Every
 * order, listing and person here is made up for the test only.
 *
 * The fake answers the way the Integration API does for this server: IDs are plain text, and
 * what is written to an order's or a listing's metadata is kept, so "run it twice" is tested
 * against what Sharetribe would hold after the first run.
 */
const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapPriceCheckCore');
const {
  COMPLETED_TRANSITIONS,
  CANCEL_OR_REFUND_TRANSITIONS,
  PAID_TRANSITIONS,
} = require('../../../src/util/capeswapSellerStatsCore');
const { setIntegrationClientForTests } = require('../capeswapIntegration');
const { buyingSwitches } = require('../capeswapBuying/switches');
const {
  PHOTO_VARIANT,
  isPriceCheckOn,
  soldEntries,
  forgetSoldEntries,
  saveForOrder,
  tidySoldRecords,
  refreshSoldRecords,
  createSoldHandler,
  createPriceHistoryHandler,
  priceCheckWanted,
  startPriceCheck,
  clearForTests,
} = require('./index');

const DAY = 86400000;
const SOLD_KEY = settings.priceCheck.soldKey;
const HISTORY_KEY = settings.priceCheck.historyKey;
const KEY_VARS = ['SHARETRIBE_INTEGRATION_CLIENT_ID', 'SHARETRIBE_INTEGRATION_CLIENT_SECRET'];

const usd = amount => ({ amount, currency: 'USD' });
const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;
const PLAIN = id => id;
const UUID = id => ({ uuid: id });
const daysAgo = days => new Date(Date.now() - days * DAY).toISOString();
const notFound = () => Object.assign(new Error('not found'), { status: 404 });

const BUYER = '00000000-0000-4000-8000-0000000000b1';
const SELLER = '00000000-0000-4000-8000-0000000000c1';
const PEOPLE = [BUYER, SELLER, 'Jane Buyer', 'jane.buyer@example.com', '1 Hero Lane', '90210'];

const COMIC = {
  categoryLevel1: 'comics',
  itemIdentity: { brand: 'Marvel', line: 'The Amazing Spider-Man (1963)', edition: '' },
  itemNumber: '300',
  universe: 'marvel',
  condition: 'very-good',
};
const COMIC_KEY = core.priceCheckKeyOf({ attributes: { publicData: COMIC } });

// An order that was paid, shipped and then ended with `ending` (one step or several)
const order = (id, listingId, cents, days, options = {}) => {
  const { ending = 'transition/auto-complete', metadata, ref = PLAIN, lineItems } = options;
  const endings = Array.isArray(ending) ? ending : [ending];
  const steps = [
    { transition: 'transition/confirm-payment', createdAt: daysAgo(days + 16) },
    { transition: 'transition/mark-delivered', createdAt: daysAgo(days + 14) },
    ...endings.map((transition, i) => ({ transition, createdAt: daysAgo(days - i) })),
  ];
  return {
    id: ref(id),
    type: 'transaction',
    attributes: {
      lastTransition: steps[steps.length - 1].transition,
      transitions: steps,
      lineItems: lineItems || [
        { code: 'line-item/item', unitPrice: usd(cents), quantity: 1, lineTotal: usd(cents) },
        { code: 'line-item/shipping-fee', unitPrice: usd(800), quantity: 1, lineTotal: usd(800) },
      ],
      payinTotal: usd(cents + 800),
      protectedData: {
        buyerEmail: 'jane.buyer@example.com',
        shippingDetails: {
          name: 'Jane Buyer',
          address: { line1: '1 Hero Lane', postalCode: '90210' },
        },
      },
      metadata: metadata || {},
    },
    relationships: {
      listing: { data: { id: ref(listingId), type: 'listing' } },
      customer: { data: { id: ref(BUYER), type: 'user' } },
      provider: { data: { id: ref(SELLER), type: 'user' } },
    },
  };
};

const soldListing = (id, publicData = COMIC, options = {}) => {
  const { title = 'Amazing Spider-Man #300 first Venom', images = [`image-of-${id}`] } = options;
  const { ref = PLAIN } = options;
  return {
    id: ref(id),
    type: 'listing',
    attributes: { title, state: 'closed', price: usd(5000), publicData, metadata: {} },
    relationships: { images: { data: images.map(image => ({ id: ref(image), type: 'image' })) } },
  };
};

const photoUrl = imageId => `https://cdn.example.test/${imageId}/card.jpg`;
const image = (id, { url = photoUrl(id), ref = PLAIN } = {}) => ({
  id: ref(id),
  type: 'image',
  attributes: {
    variants: { [PHOTO_VARIANT]: { url, width: 400, height: 400, name: PHOTO_VARIANT } },
  },
});

// A listing with its one photo, as the orders' "included" list holds them
const withPhoto = (id, publicData, options) => [
  soldListing(id, publicData, options),
  image(`image-of-${id}`, options),
];

const mergeMetadata = (resource, metadata) => {
  const merged = { ...(resource.attributes.metadata || {}) };
  Object.entries(metadata || {}).forEach(([key, value]) => {
    if (value === null) {
      delete merged[key];
    } else {
      merged[key] = value;
    }
  });
  resource.attributes.metadata = merged;
};

const fakeSharetribe = ({ orders = [], included = [], listings = [], perPage = null } = {}) => {
  const includedFor = tx => {
    const listingId = idOf(tx?.relationships?.listing?.data?.id);
    const listing = included.find(r => r.type === 'listing' && idOf(r.id) === listingId);
    const imageIds = (listing?.relationships?.images?.data || []).map(r => idOf(r.id));
    const images = included.filter(r => r.type === 'image' && imageIds.includes(idOf(r.id)));
    return listing ? [listing, ...images] : [];
  };
  const client = {
    orders,
    listings,
    failPosts: 0,
    get: jest.fn(async (path, params = {}) => {
      if (path === 'transactions/query') {
        if (!perPage) {
          return { data: orders, included, meta: { totalPages: 1 } };
        }
        const page = params.page || 1;
        const data = orders.slice((page - 1) * perPage, page * perPage);
        return {
          data,
          included: data.flatMap(includedFor),
          meta: { totalPages: Math.ceil(orders.length / perPage), page },
        };
      }
      if (path === 'transactions/show') {
        const tx = orders.find(o => idOf(o.id) === idOf(params.id));
        if (!tx) {
          throw notFound();
        }
        return { data: tx, included: includedFor(tx) };
      }
      if (path === 'listings/show') {
        const listing = listings.find(l => idOf(l.id) === idOf(params.id));
        if (!listing) {
          throw notFound();
        }
        return { data: listing };
      }
      throw new Error(`unexpected GET ${path}`);
    }),
    post: jest.fn(async (path, body = {}) => {
      if (client.failPosts > 0) {
        client.failPosts -= 1;
        throw Object.assign(new Error('too many'), { status: 429 });
      }
      const list =
        path === 'transactions/update_metadata'
          ? orders
          : path === 'listings/update'
          ? listings
          : null;
      if (!list) {
        throw new Error(`unexpected POST ${path}`);
      }
      const resource = list.find(r => idOf(r.id) === idOf(body.id));
      if (!resource) {
        throw notFound();
      }
      mergeMetadata(resource, body.metadata);
      return { data: resource };
    }),
  };
  return client;
};

const callsOf = (mock, path) => mock.mock.calls.filter(([p]) => p === path);
const writes = client => callsOf(client.post, 'transactions/update_metadata').map(([, b]) => b);
const reads = client => callsOf(client.get, 'transactions/query');
const RECORD_FIELDS = [
  'category',
  'facts',
  'key',
  'photo',
  'priceCents',
  'savedAt',
  'soldAt',
  'title',
  'universe',
  'v',
];

// A sold record as an order's metadata keeps it
const keptRecord = (cents, days, changes = {}) => ({
  v: 1,
  key: COMIC_KEY,
  title: 'Amazing Spider-Man #300 as it sold',
  category: 'comics',
  universe: 'marvel',
  facts: { condition: 'very-good' },
  priceCents: cents,
  soldAt: daysAgo(days),
  photo: { id: 'image-then', url: 'https://cdn.example.test/image-then/card.jpg' },
  savedAt: daysAgo(days),
  ...changes,
});

let logged;
let envBefore;
beforeEach(() => {
  clearForTests();
  logged = jest.spyOn(console, 'log').mockImplementation(() => {});
  envBefore = { PRICE_CHECK: process.env.PRICE_CHECK };
  KEY_VARS.forEach(name => {
    envBefore[name] = process.env[name];
  });
});
afterEach(() => {
  logged.mockRestore();
  setIntegrationClientForTests(undefined);
  clearForTests();
  Object.entries(envBefore).forEach(([name, value]) => {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  });
  jest.useRealTimers();
});

const withoutKeys = () => {
  KEY_VARS.forEach(name => {
    delete process.env[name];
  });
  setIntegrationClientForTests(null);
};

// ================ The switch ================ //

describe('Price Check: the switch', () => {
  it('is off unless PRICE_CHECK is exactly the word true', () => {
    expect(isPriceCheckOn({})).toBe(false);
    expect(isPriceCheckOn({ PRICE_CHECK: 'true' })).toBe(true);
    ['false', 'yes', 'on', '1', '', ' ', 'truee', 'tru', 'true!', '"true"', 'null'].forEach(v => {
      expect(isPriceCheckOn({ PRICE_CHECK: v })).toBe(false);
    });
    expect(isPriceCheckOn({ PRICE_CHECK: undefined })).toBe(false);
    expect(isPriceCheckOn({ PRICE_CHECK: null })).toBe(false);
  });

  it('takes the word in any case, with spaces around it', () => {
    ['TRUE', 'True', ' true ', '  TRUE\n', 'tRuE'].forEach(v => {
      expect(isPriceCheckOn({ PRICE_CHECK: v })).toBe(true);
    });
  });

  it("is not turned on by another build's switch", () => {
    expect(isPriceCheckOn({ CHECKOUT_FAST: 'true', CHECKOUT_WALLETS: 'true' })).toBe(false);
    expect(isPriceCheckOn({ PRICE_CHECK_ENABLED: 'true', BUYER_PRICE_CHECK: 'true' })).toBe(false);
  });

  it("reads the server's own settings by default", () => {
    delete process.env.PRICE_CHECK;
    expect(isPriceCheckOn()).toBe(false);
    expect(priceCheckWanted()).toBe(false);
    process.env.PRICE_CHECK = 'true';
    expect(isPriceCheckOn()).toBe(true);
    expect(priceCheckWanted()).toBe(true);
    process.env.PRICE_CHECK = 'false';
    expect(isPriceCheckOn()).toBe(false);
    expect(priceCheckWanted()).toBe(false);
  });

  it('gives the event watcher work only while it is on', () => {
    expect(priceCheckWanted({})).toBe(false);
    expect(priceCheckWanted({ PRICE_CHECK: 'false' })).toBe(false);
    expect(priceCheckWanted({ PRICE_CHECK: 'true' })).toBe(true);
    expect(priceCheckWanted({ PRICE_CHECK: ' True ' })).toBe(true);
  });

  it('tells the browser the same, and turns on no other build', () => {
    expect(buyingSwitches({}).buyerPriceCheck).toBe(false);
    expect(buyingSwitches({ PRICE_CHECK: 'yes' }).buyerPriceCheck).toBe(false);
    const on = buyingSwitches({ PRICE_CHECK: 'true' });
    expect(on.buyerPriceCheck).toBe(true);
    expect(Object.keys(on).filter(id => on[id])).toEqual(['buyerPriceCheck']);
    const others = buyingSwitches({ CHECKOUT_FAST: 'true', CHECKOUT_WALLETS: 'true' });
    expect(others.buyerPriceCheck).toBe(false);
  });
});

// ================ The list of sales ================ //

describe('Price Check: the list of sales', () => {
  it('builds an entry for each completed order, from the listing and its photo', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 10), order('order-2', 'listing-2', 6400, 30)],
      included: [
        ...withPhoto('listing-1', COMIC),
        ...withPhoto('listing-2', { ...COMIC, condition: 'good' }, { title: 'ASM 300' }),
      ],
    });
    const entries = await soldEntries(client);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      v: 1,
      key: COMIC_KEY,
      title: 'Amazing Spider-Man #300 first Venom',
      category: 'comics',
      universe: 'marvel',
      facts: { condition: 'very-good' },
      priceCents: 5000,
      soldAt: client.orders[0].attributes.transitions[2].createdAt,
      photo: { id: 'image-of-listing-1', url: photoUrl('image-of-listing-1') },
      savedAt: expect.any(String),
      txId: 'order-1',
      saved: false,
      valueKey: expect.any(String),
      // The moment the buyer paid: the day the "Sold" list shows
      paidAt: client.orders[0].attributes.transitions[0].createdAt,
      // Round 2, fix 3: so the home shelf can leave out a listing it shows for sale
      listingId: 'listing-1',
    });
    expect(entries[1]).toMatchObject({
      key: COMIC_KEY,
      title: 'ASM 300',
      facts: { condition: 'good' },
      priceCents: 6400,
      photo: { id: 'image-of-listing-2', url: photoUrl('image-of-listing-2') },
      txId: 'order-2',
      saved: false,
    });
  });

  it('asks Sharetribe for each order with its listing and one card-size photo', async () => {
    const client = fakeSharetribe({ orders: [], included: [] });
    await soldEntries(client);
    const [, params] = reads(client)[0];
    expect(params.include.split(',')).toEqual(
      expect.arrayContaining(['listing', 'listing.images'])
    );
    expect(params['fields.image']).toContain(`variants.${PHOTO_VARIANT}`);
    expect(params[`imageVariant.${PHOTO_VARIANT}`]).toEqual(expect.any(String));
    // Far enough back for an order that completed 12 months ago
    const from = Date.parse(params.createdAtStart);
    expect(from).toBeLessThanOrEqual(Date.now() - 365 * DAY);
  });

  it('never asks Sharetribe for the buyer or the seller', async () => {
    const client = fakeSharetribe({ orders: [], included: [] });
    await soldEntries(client);
    reads(client).forEach(([, params]) => {
      expect(JSON.stringify(params)).not.toMatch(/customer|provider|author|user|profile/i);
    });
  });

  it('holds nothing about who bought or sold', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 10)],
      included: withPhoto('listing-1', COMIC),
    });
    const text = JSON.stringify(await soldEntries(client));
    PEOPLE.forEach(person => expect(text).not.toContain(person));
    expect(JSON.stringify(client.orders)).toContain('Jane Buyer');
  });

  it('reads the IDs both as plain text and as { uuid }', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 10, { ref: UUID })],
      included: withPhoto('listing-1', COMIC, { ref: UUID }),
    });
    const [entry] = await soldEntries(client);
    expect(entry).toMatchObject({
      txId: 'order-1',
      priceCents: 5000,
      photo: { id: 'image-of-listing-1', url: photoUrl('image-of-listing-1') },
      saved: false,
      listingId: 'listing-1',
    });
  });

  it('takes the first photo of the listing, and only one', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 10)],
      included: [
        soldListing('listing-1', COMIC, { images: ['image-b', 'image-a'] }),
        image('image-a'),
        image('image-b'),
      ],
    });
    const [entry] = await soldEntries(client);
    expect(entry.photo).toEqual({ id: 'image-b', url: photoUrl('image-b') });
  });

  it('has no photo for a listing without one, or with one that is not https', async () => {
    const client = fakeSharetribe({
      orders: [
        order('order-1', 'listing-1', 5000, 10),
        order('order-2', 'listing-2', 5100, 11),
        order('order-3', 'listing-3', 5200, 12),
      ],
      included: [
        soldListing('listing-1', COMIC, { images: [] }),
        ...withPhoto('listing-2', COMIC, { url: 'http://cdn.example.test/plain/card.jpg' }),
        // The photo did not come along
        soldListing('listing-3', COMIC),
      ],
    });
    const entries = await soldEntries(client);
    expect(entries.map(e => e.priceCents)).toEqual([5000, 5100, 5200]);
    expect(entries.map(e => e.photo)).toEqual([null, null, null]);
  });

  it('takes the kept record of an order over the listing as it is now', async () => {
    const kept = keptRecord(4100, 40);
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 9900, 40, { metadata: { [SOLD_KEY]: kept } })],
      included: withPhoto(
        'listing-1',
        { ...COMIC, itemNumber: '301', condition: 'fair' },
        { title: 'Relisted as something else' }
      ),
    });
    const [entry] = await soldEntries(client);
    expect(entry).toMatchObject({ ...kept, txId: 'order-1', saved: true });
    expect(entry.title).toBe('Amazing Spider-Man #300 as it sold');
    expect(entry.priceCents).toBe(4100);
  });

  it('keeps a recorded sale whose listing no longer comes along', async () => {
    const kept = keptRecord(4100, 40);
    const client = fakeSharetribe({
      orders: [
        order('order-1', 'listing-gone', 4100, 40, { metadata: { [SOLD_KEY]: kept } }),
        order('order-2', 'listing-gone-too', 5000, 10),
      ],
      included: [],
    });
    const entries = await soldEntries(client);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ txId: 'order-1', saved: true, priceCents: 4100 });
    // Round 2, fix 3: the order still names its listing, in small letters
    expect(entries[0].listingId).toBe('listing-gone');
  });

  it('lists a cancelled or refunded order only to have its record removed, and a paid one to show', async () => {
    const kept = keptRecord(4100, 40);
    const client = fakeSharetribe({
      orders: [
        order('order-1', 'listing-1', 5000, 10),
        order('order-2', 'listing-1', 5000, 12, {
          ending: ['transition/auto-complete', 'transition/cancel'],
          metadata: { [SOLD_KEY]: kept },
        }),
        order('order-3', 'listing-1', 5000, 13, {
          ending: ['transition/auto-complete', 'transition/cancel'],
        }),
        order('order-4', 'listing-1', 5000, 14, { ending: 'transition/expire-payment' }),
        order('order-5', 'listing-1', 5000, 15, { ending: [] }),
        order('order-6', 'listing-1', 5000, 16, {
          ending: ['transition/complete', 'transition/operator-refund'],
          metadata: { [SOLD_KEY]: kept },
        }),
      ],
      included: withPhoto('listing-1', COMIC),
    });
    const entries = await soldEntries(client);
    expect(entries).toEqual([
      expect.objectContaining({ txId: 'order-1', saved: false, priceCents: 5000 }),
      { txId: 'order-2', remove: true },
      // Paid and not completed yet: only for the "Sold" list (pre-launch fix 2)
      expect.objectContaining({ txId: 'order-5', paidOnly: true, key: null, priceCents: 5000 }),
      { txId: 'order-6', remove: true },
    ]);
  });

  it('leaves out bundles and orders that were not in US dollars', async () => {
    const eur = { amount: 5000, currency: 'EUR' };
    const client = fakeSharetribe({
      orders: [
        order('order-1', 'listing-1', 5000, 10, {
          lineItems: [
            { code: 'line-item/item', unitPrice: usd(5000) },
            { code: 'line-item/bundle-item-1', unitPrice: usd(2000) },
          ],
        }),
        order('order-2', 'listing-1', 5000, 11, {
          lineItems: [{ code: 'line-item/item', unitPrice: eur }],
        }),
        order('order-3', 'listing-1', 5000, 12),
      ],
      included: withPhoto('listing-1', COMIC),
    });
    expect((await soldEntries(client)).map(e => e.txId)).toEqual(['order-3']);
  });

  it('lists a sold item without a key too, with no key', async () => {
    const hoodie = { categoryLevel1: 'apparel', universe: 'dc', condition: 'good' };
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 3500, 10)],
      included: withPhoto('listing-1', hoodie, { title: 'Batman hoodie' }),
    });
    const [entry] = await soldEntries(client);
    expect(entry).toMatchObject({ key: null, title: 'Batman hoodie', category: 'apparel' });
  });

  it('reads every page of orders', async () => {
    const orders = Array.from({ length: 7 }, (_, i) =>
      order(`order-${i + 1}`, 'listing-1', 5000 + i, 10 + i)
    );
    const client = fakeSharetribe({ orders, included: withPhoto('listing-1', COMIC), perPage: 3 });
    const entries = await soldEntries(client);
    expect(reads(client).map(([, params]) => params.page)).toEqual([1, 2, 3]);
    expect(entries.map(e => e.txId)).toEqual(orders.map(o => o.id));
  });

  it('reads the orders once for many asks, and again when told to forget', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 10)],
      included: withPhoto('listing-1', COMIC),
    });
    const first = await soldEntries(client);
    const second = await soldEntries(client);
    expect(second).toBe(first);
    expect(reads(client)).toHaveLength(1);
    forgetSoldEntries();
    await soldEntries(client);
    expect(reads(client)).toHaveLength(2);
  });

  it('answers null without the Integration API keys', async () => {
    withoutKeys();
    expect(await soldEntries()).toBeNull();
    expect(await soldEntries(null)).toBeNull();
    expect(await refreshSoldRecords()).toBeNull();
    expect(() => forgetSoldEntries()).not.toThrow();
  });

  it('uses the shared client by default', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 10)],
      included: withPhoto('listing-1', COMIC),
    });
    setIntegrationClientForTests(client);
    expect(await soldEntries()).toHaveLength(1);
    expect(reads(client)).toHaveLength(1);
  });
});

// ================ Writing and removing sold records ================ //

describe('Price Check: writing the sold records (backfill)', () => {
  const world = () =>
    fakeSharetribe({
      orders: [
        order('order-1', 'listing-1', 5000, 10),
        order('order-2', 'listing-1', 6400, 30, { metadata: { [SOLD_KEY]: keptRecord(6400, 30) } }),
        order('order-3', 'listing-1', 7000, 50, {
          ending: ['transition/auto-complete', 'transition/cancel'],
          metadata: { [SOLD_KEY]: keptRecord(7000, 50), capeswapSale: { priceCents: 7000 } },
        }),
        order('order-4', 'listing-2', 3500, 70),
      ],
      included: [
        ...withPhoto('listing-1', COMIC),
        ...withPhoto('listing-2', { categoryLevel1: 'apparel', condition: 'good' }),
      ],
    });

  it('writes ONLY the record for an order that has none yet', async () => {
    const client = world();
    const entries = await soldEntries(client);
    await tidySoldRecords(client, entries);
    const written = writes(client).filter(body => body.metadata[SOLD_KEY] !== null);
    expect(written.map(body => body.id)).toEqual(['order-1', 'order-4']);
    written.forEach(body => {
      expect(Object.keys(body).sort()).toEqual(['id', 'metadata']);
      expect(Object.keys(body.metadata)).toEqual([SOLD_KEY]);
      expect(Object.keys(body.metadata[SOLD_KEY]).sort()).toEqual(RECORD_FIELDS);
    });
    const [first] = written;
    expect(first.metadata[SOLD_KEY]).toEqual({
      v: 1,
      key: COMIC_KEY,
      title: 'Amazing Spider-Man #300 first Venom',
      category: 'comics',
      universe: 'marvel',
      facts: { condition: 'very-good' },
      priceCents: 5000,
      soldAt: client.orders[0].attributes.transitions[2].createdAt,
      photo: { id: 'image-of-listing-1', url: photoUrl('image-of-listing-1') },
      savedAt: expect.any(String),
    });
    ['txId', 'saved', 'valueKey', 'remove', 'listingId'].forEach(field => {
      expect(first.metadata[SOLD_KEY]).not.toHaveProperty(field);
    });
  });

  it('writes nothing about who bought or sold', async () => {
    const client = world();
    await tidySoldRecords(client, await soldEntries(client));
    const text = JSON.stringify(client.post.mock.calls);
    PEOPLE.forEach(person => expect(text).not.toContain(person));
  });

  it('removes the record of a cancelled order, and nothing else of it', async () => {
    const client = world();
    await tidySoldRecords(client, await soldEntries(client));
    const removed = writes(client).filter(body => body.metadata[SOLD_KEY] === null);
    expect(removed).toEqual([{ id: 'order-3', metadata: { [SOLD_KEY]: null } }]);
    expect(client.orders[2].attributes.metadata).toEqual({ capeswapSale: { priceCents: 7000 } });
  });

  it('leaves an order that already has its record alone', async () => {
    const client = world();
    const before = JSON.stringify(client.orders[1].attributes.metadata);
    await tidySoldRecords(client, await soldEntries(client));
    expect(writes(client).map(body => body.id)).not.toContain('order-2');
    expect(JSON.stringify(client.orders[1].attributes.metadata)).toBe(before);
    expect(client.orders[1].attributes.metadata[SOLD_KEY]).toMatchObject({
      title: 'Amazing Spider-Man #300 as it sold',
      priceCents: 6400,
    });
  });

  it('says what it did', async () => {
    const client = world();
    const done = await tidySoldRecords(client, await soldEntries(client));
    expect(done).toEqual({ saved: 2, removed: 1, failed: 0, waiting: 0 });
    expect(await tidySoldRecords(client, [])).toEqual({
      saved: 0,
      removed: 0,
      failed: 0,
      waiting: 0,
    });
    expect(await tidySoldRecords(client, null)).toEqual({
      saved: 0,
      removed: 0,
      failed: 0,
      waiting: 0,
    });
  });

  it('writes what the next read then finds: nothing is written twice', async () => {
    const client = world();
    expect(await refreshSoldRecords(client)).toEqual({
      saved: 2,
      removed: 1,
      failed: 0,
      waiting: 0,
    });
    expect(writes(client)).toHaveLength(3);
    // The second read finds the records in Sharetribe and the cancelled order without one
    expect(await refreshSoldRecords(client)).toEqual({
      saved: 0,
      removed: 0,
      failed: 0,
      waiting: 0,
    });
    expect(writes(client)).toHaveLength(3);
    expect(reads(client)).toHaveLength(2);
    const entries = await soldEntries(client);
    expect(entries.map(e => [e.txId, e.saved])).toEqual([
      ['order-1', true],
      ['order-2', true],
      ['order-4', true],
    ]);
  });

  it('writes at most backfillPerPass in one go, and the rest the next time', async () => {
    const limit = settings.priceCheck.backfillPerPass;
    expect(limit).toBeGreaterThan(0);
    const orders = Array.from({ length: limit + 5 }, (_, i) =>
      order(`order-${i + 1}`, 'listing-1', 5000 + i, 5 + i)
    );
    const client = fakeSharetribe({ orders, included: withPhoto('listing-1', COMIC) });
    const entries = await soldEntries(client);
    expect(await tidySoldRecords(client, entries)).toEqual({
      saved: limit,
      removed: 0,
      failed: 0,
      waiting: 5,
    });
    expect(writes(client)).toHaveLength(limit);
    expect(await tidySoldRecords(client, entries)).toEqual({
      saved: 5,
      removed: 0,
      failed: 0,
      waiting: 0,
    });
    const ids = writes(client).map(body => body.id);
    expect(ids).toHaveLength(limit + 5);
    expect(new Set(ids).size).toBe(limit + 5);
    orders.forEach(o => expect(o.attributes.metadata[SOLD_KEY]).toMatchObject({ v: 1 }));
  });

  it('carries on after a write that failed, and tries that one again next time', async () => {
    const client = world();
    const entries = await soldEntries(client);
    client.failPosts = 1;
    expect(await tidySoldRecords(client, entries)).toEqual({
      saved: 1,
      removed: 1,
      failed: 1,
      waiting: 0,
    });
    expect(client.orders[0].attributes.metadata[SOLD_KEY]).toBeUndefined();
    expect(await tidySoldRecords(client, entries)).toMatchObject({ saved: 1, failed: 0 });
    expect(client.orders[0].attributes.metadata[SOLD_KEY]).toMatchObject({ priceCents: 5000 });
  });

  it('answers null, not an error, when the orders can not be read', async () => {
    const client = fakeSharetribe();
    client.get.mockImplementation(async () => {
      throw Object.assign(new Error('down'), { status: 503 });
    });
    expect(await refreshSoldRecords(client)).toBeNull();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('logs counts only: never an order, a title, a person or a price', async () => {
    const client = world();
    await refreshSoldRecords(client);
    expect(logged).toHaveBeenCalled();
    const text = logged.mock.calls.map(args => args.join(' ')).join('\n');
    expect(text).toContain('[capeswap-price-check]');
    expect(text).not.toMatch(/order-\d|listing-\d|Spider|5000|6400|3500|cdn\.example/);
    PEOPLE.forEach(person => expect(text).not.toContain(person));
  });
});

describe('Price Check: writing the record of one order', () => {
  it('writes the record of a completed order from the listing as it is', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 0)],
      included: withPhoto('listing-1', COMIC),
    });
    expect(await saveForOrder(client, 'order-1')).toBe(true);
    const [, params] = callsOf(client.get, 'transactions/show')[0];
    expect(params.id).toBe('order-1');
    expect(params.include.split(',')).toEqual(
      expect.arrayContaining(['listing', 'listing.images'])
    );
    expect(writes(client)).toEqual([
      {
        id: 'order-1',
        metadata: {
          [SOLD_KEY]: expect.objectContaining({
            key: COMIC_KEY,
            priceCents: 5000,
            photo: { id: 'image-of-listing-1', url: photoUrl('image-of-listing-1') },
          }),
        },
      },
    ]);
    expect(Object.keys(writes(client)[0].metadata[SOLD_KEY]).sort()).toEqual(RECORD_FIELDS);
  });

  it('does nothing for an order that already has one', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 0)],
      included: withPhoto('listing-1', COMIC),
    });
    expect(await saveForOrder(client, 'order-1')).toBe(true);
    expect(await saveForOrder(client, 'order-1')).toBe(false);
    expect(writes(client)).toHaveLength(1);
  });

  it('does nothing for an order that is not a successful sale', async () => {
    const client = fakeSharetribe({
      orders: [
        order('order-1', 'listing-1', 5000, 0, { ending: [] }),
        order('order-2', 'listing-1', 5000, 0, {
          ending: ['transition/auto-complete', 'transition/cancel'],
        }),
        order('order-3', 'listing-gone', 5000, 0),
      ],
      included: withPhoto('listing-1', COMIC),
    });
    expect(await saveForOrder(client, 'order-1')).toBe(false);
    expect(await saveForOrder(client, 'order-2')).toBe(false);
    expect(await saveForOrder(client, 'order-3')).toBe(false);
    expect(client.post).not.toHaveBeenCalled();
  });
});

// ================ The event watcher: orders ================ //

const transitioned = (tx, sequenceId = 1) => ({
  id: `event-${sequenceId}`,
  type: 'event',
  attributes: {
    eventType: 'transaction/transitioned',
    sequenceId,
    createdAt: new Date().toISOString(),
    resourceId: tx.id,
    resourceType: 'transaction',
    // What the order looked like when the step happened
    resource: JSON.parse(JSON.stringify(tx)),
    previousValues: { attributes: { lastTransition: 'transition/mark-delivered' } },
  },
});

describe('Price Check: the order handler', () => {
  const completedWorld = (ending = 'transition/auto-complete', options = {}) =>
    fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 0, { ending, ...options })],
      included: withPhoto('listing-1', COMIC, options),
    });

  it('listens to order steps', () => {
    const handler = createSoldHandler({ client: fakeSharetribe() });
    expect(handler.name).toEqual(expect.any(String));
    expect(handler.eventTypes).toEqual(['transaction/transitioned']);
    expect(handler.handle).toEqual(expect.any(Function));
  });

  it.each(COMPLETED_TRANSITIONS)(
    'writes the sold record when an order ends with %s',
    async step => {
      const client = completedWorld(step);
      const handler = createSoldHandler({ client });
      expect(await handler.handle([transitioned(client.orders[0])])).toEqual({});
      expect(writes(client)).toEqual([
        {
          id: 'order-1',
          metadata: {
            [SOLD_KEY]: {
              v: 1,
              key: COMIC_KEY,
              title: 'Amazing Spider-Man #300 first Venom',
              category: 'comics',
              universe: 'marvel',
              facts: { condition: 'very-good' },
              priceCents: 5000,
              soldAt: client.orders[0].attributes.transitions[2].createdAt,
              photo: { id: 'image-of-listing-1', url: photoUrl('image-of-listing-1') },
              savedAt: expect.any(String),
            },
          },
        },
      ]);
    }
  );

  it('writes nothing about who bought or sold', async () => {
    const client = completedWorld();
    await createSoldHandler({ client }).handle([transitioned(client.orders[0])]);
    const text = JSON.stringify(client.post.mock.calls);
    PEOPLE.forEach(person => expect(text).not.toContain(person));
  });

  it('reads { uuid } IDs too', async () => {
    const client = completedWorld('transition/auto-complete', { ref: UUID });
    await createSoldHandler({ client }).handle([transitioned(client.orders[0])]);
    expect(writes(client)).toHaveLength(1);
    expect(writes(client)[0].id).toBe('order-1');
    expect(writes(client)[0].metadata[SOLD_KEY].photo.id).toBe('image-of-listing-1');
  });

  it('does not write twice when the same event comes again', async () => {
    const client = completedWorld();
    const handler = createSoldHandler({ client });
    const event = transitioned(client.orders[0]);
    await handler.handle([event]);
    const first = client.orders[0].attributes.metadata[SOLD_KEY];
    expect(await handler.handle([event])).toEqual({});
    await handler.handle([event, event]);
    expect(writes(client)).toHaveLength(1);
    expect(client.orders[0].attributes.metadata[SOLD_KEY]).toBe(first);
  });

  it('does not write over a record the order already has', async () => {
    const kept = keptRecord(4100, 0);
    const client = completedWorld('transition/auto-complete', { metadata: { [SOLD_KEY]: kept } });
    await createSoldHandler({ client }).handle([transitioned(client.orders[0])]);
    expect(client.post).not.toHaveBeenCalled();
    expect(client.orders[0].attributes.metadata[SOLD_KEY]).toEqual(kept);
  });

  it.each(['transition/cancel', 'transition/cancel-from-disputed', 'transition/operator-refund'])(
    'removes the record when an order that has one ends with %s',
    async step => {
      const kept = keptRecord(5000, 1);
      const client = completedWorld(['transition/auto-complete', step], {
        metadata: { [SOLD_KEY]: kept, capeswapSale: { priceCents: 5000 } },
      });
      const handler = createSoldHandler({ client });
      const event = transitioned(client.orders[0]);
      expect(await handler.handle([event])).toEqual({});
      expect(writes(client)).toEqual([{ id: 'order-1', metadata: { [SOLD_KEY]: null } }]);
      expect(client.orders[0].attributes.metadata).toEqual({ capeswapSale: { priceCents: 5000 } });
      // The same event again leaves the order without a record
      expect(await handler.handle([event])).toEqual({});
      expect(client.orders[0].attributes.metadata).toEqual({ capeswapSale: { priceCents: 5000 } });
      writes(client).forEach(body => expect(body.metadata).toEqual({ [SOLD_KEY]: null }));
    }
  );

  it.each(CANCEL_OR_REFUND_TRANSITIONS)(
    'does nothing when an order without a record ends with %s',
    async step => {
      const client = completedWorld(step);
      await createSoldHandler({ client }).handle([transitioned(client.orders[0])]);
      expect(client.post).not.toHaveBeenCalled();
    }
  );

  it.each([
    'transition/request-payment',
    'transition/confirm-payment',
    'transition/mark-delivered',
    'transition/operator-mark-delivered',
    'transition/dispute',
  ])('does nothing for %s', async step => {
    const client = completedWorld(step);
    expect(await createSoldHandler({ client }).handle([transitioned(client.orders[0])])).toEqual(
      {}
    );
    expect(client.get).not.toHaveBeenCalled();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('leaves the record alone when a review comes in after the order completed', async () => {
    const kept = keptRecord(5000, 1);
    const client = completedWorld(['transition/auto-complete', 'transition/review-1-by-customer'], {
      metadata: { [SOLD_KEY]: kept },
    });
    await createSoldHandler({ client }).handle([transitioned(client.orders[0])]);
    expect(client.post).not.toHaveBeenCalled();
    expect(client.orders[0].attributes.metadata[SOLD_KEY]).toEqual(kept);
  });

  it('writes no record for a completed bundle or an order not in US dollars', async () => {
    const eur = { amount: 5000, currency: 'EUR' };
    const client = fakeSharetribe({
      orders: [
        order('order-1', 'listing-1', 5000, 0, {
          lineItems: [
            { code: 'line-item/item', unitPrice: usd(5000) },
            { code: 'line-item/bundle-item-1', unitPrice: usd(2000) },
          ],
        }),
        order('order-2', 'listing-1', 5000, 0, {
          lineItems: [{ code: 'line-item/item', unitPrice: eur }],
        }),
      ],
      included: withPhoto('listing-1', COMIC),
    });
    const events = client.orders.map((o, i) => transitioned(o, i + 1));
    expect(await createSoldHandler({ client }).handle(events)).toEqual({});
    expect(client.post).not.toHaveBeenCalled();
  });

  it('handles every event of a batch, also events without an order', async () => {
    const client = fakeSharetribe({
      orders: [
        order('order-1', 'listing-1', 5000, 0),
        order('order-2', 'listing-1', 6400, 0, { ending: [] }),
        order('order-3', 'listing-1', 7000, 0, { ending: 'transition/complete' }),
      ],
      included: withPhoto('listing-1', COMIC),
    });
    const events = [
      null,
      { attributes: {} },
      { attributes: { resource: { id: 'order-9', attributes: {} } } },
      ...client.orders.map((o, i) => transitioned(o, i + 1)),
    ];
    expect(await createSoldHandler({ client }).handle(events)).toEqual({});
    expect(writes(client).map(body => [body.id, body.metadata[SOLD_KEY].priceCents])).toEqual([
      ['order-1', 5000],
      ['order-3', 7000],
    ]);
  });

  it('says a write failed, so the watcher tries the event again', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 0), order('order-2', 'listing-1', 6400, 0)],
      included: withPhoto('listing-1', COMIC),
    });
    const handler = createSoldHandler({ client });
    const events = client.orders.map((o, i) => transitioned(o, i + 1));
    client.failPosts = 1;
    expect(await handler.handle(events)).toEqual({ failed: 1 });
    expect(client.orders.map(o => !!o.attributes.metadata[SOLD_KEY])).toEqual([false, true]);
    // The second try writes the one that failed, and only that one
    expect(await handler.handle(events)).toEqual({});
    expect(client.orders.map(o => !!o.attributes.metadata[SOLD_KEY])).toEqual([true, true]);
    // Asked three times in all: the write that failed, order 2, then order 1 again
    expect(writes(client).map(body => body.id)).toEqual(['order-1', 'order-2', 'order-1']);
  });

  it('has the list of sales read again after a change', async () => {
    const client = completedWorld();
    expect((await soldEntries(client))[0].saved).toBe(false);
    await createSoldHandler({ client }).handle([transitioned(client.orders[0])]);
    const entries = await soldEntries(client);
    expect(reads(client)).toHaveLength(2);
    expect(entries[0]).toMatchObject({ txId: 'order-1', saved: true });
  });

  it('stops counting a recorded sale as soon as its order is cancelled', async () => {
    const client = completedWorld('transition/auto-complete', {
      metadata: { [SOLD_KEY]: keptRecord(5000, 1) },
    });
    expect(core.salesOfKey(COMIC_KEY, await soldEntries(client))).toHaveLength(1);
    // The order is refunded: Sharetribe now holds the cancel step
    const [tx] = client.orders;
    tx.attributes.transitions.push({
      transition: 'transition/cancel',
      createdAt: new Date().toISOString(),
    });
    tx.attributes.lastTransition = 'transition/cancel';
    await createSoldHandler({ client }).handle([transitioned(tx)]);
    expect(core.salesOfKey(COMIC_KEY, await soldEntries(client))).toEqual([]);
    expect(tx.attributes.metadata[SOLD_KEY]).toBeUndefined();
  });
  // waits for the backfill, or its write failed) and is then cancelled or refunded. The handler
  // only acts when the order has a record, so the list in memory is not read again and the
  // cancelled order goes on counting as a sale until the next timed read (refreshHours, 6 hours).
  // The rule: remove refunded or cancelled orders.
  it('stops counting a sale without a written record when its order is cancelled', async () => {
    const client = completedWorld();
    // In the list, but its record is still waiting for the next backfill
    const before = await soldEntries(client);
    expect(before[0]).toMatchObject({ txId: 'order-1', saved: false });
    expect(core.salesOfKey(COMIC_KEY, before)).toHaveLength(1);
    const [tx] = client.orders;
    tx.attributes.transitions.push({
      transition: 'transition/cancel',
      createdAt: new Date().toISOString(),
    });
    tx.attributes.lastTransition = 'transition/cancel';
    await createSoldHandler({ client }).handle([transitioned(tx)]);
    expect(core.salesOfKey(COMIC_KEY, await soldEntries(client))).toEqual([]);
  });
});

// ================ Paid, not completed yet (pre-launch fix 2) ================ //

describe('Price Check: an order that is paid and has not completed yet', () => {
  // order-1 completed 10 days ago. order-2 was paid for and is on its way.
  const world = () =>
    fakeSharetribe({
      orders: [
        order('order-1', 'listing-1', 5000, 10),
        order('order-2', 'listing-2', 4200, 0, { ending: [] }),
      ],
      included: [...withPhoto('listing-1', COMIC), ...withPhoto('listing-2', COMIC)],
    });
  const paidStep = tx => {
    tx.attributes.transitions = [
      { transition: 'transition/request-payment', createdAt: daysAgo(0.01) },
      { transition: 'transition/confirm-payment', createdAt: new Date().toISOString() },
    ];
    tx.attributes.lastTransition = 'transition/confirm-payment';
    return tx;
  };

  it('is in the list for the "Sold" page, with the price and the moment it was paid for', async () => {
    const client = world();
    const entries = await soldEntries(client);
    expect(entries).toHaveLength(2);
    expect(entries[1]).toEqual({
      key: null,
      title: 'Amazing Spider-Man #300 first Venom',
      category: 'comics',
      universe: 'marvel',
      facts: { condition: 'very-good' },
      priceCents: 4200,
      soldAt: client.orders[1].attributes.transitions[0].createdAt,
      paidAt: client.orders[1].attributes.transitions[0].createdAt,
      photo: { id: 'image-of-listing-2', url: photoUrl('image-of-listing-2') },
      txId: 'order-2',
      paidOnly: true,
      listingId: 'listing-2',
    });
    const shown = core.soldPageOf(entries, {});
    expect(shown.total).toBe(2);
    // Newest first by the day each was paid for: order-2 16 days ago, order-1 26 days ago
    expect(shown.items.map(item => item.amount)).toEqual([4200, 5000]);
  });

  it('is never matched by Price Check or by the collection estimate', async () => {
    const entries = await soldEntries(world());
    expect(entries[1].key).toBeNull();
    expect(entries[1]).not.toHaveProperty('valueKey');
    expect(core.salesOfKey(COMIC_KEY, entries).map(sale => sale.txId)).toEqual(['order-1']);
  });

  it('holds nothing about who bought or sold', async () => {
    const entries = await soldEntries(world());
    const text = JSON.stringify(entries[1]);
    PEOPLE.forEach(person => expect(text).not.toContain(person));
  });

  it('gets nothing written into the order: not by the backfill, not on its own', async () => {
    const client = world();
    const done = await tidySoldRecords(client, await soldEntries(client));
    expect(done).toEqual({ saved: 1, removed: 0, failed: 0, waiting: 0 });
    expect(writes(client).map(body => body.id)).toEqual(['order-1']);
    expect(await saveForOrder(client, 'order-2')).toBe(false);
    expect(writes(client)).toHaveLength(1);
    expect(client.orders[1].attributes.metadata).toEqual({});
  });

  it('never writes the paid moment into a completed order either', async () => {
    const client = world();
    await tidySoldRecords(client, await soldEntries(client));
    const record = client.orders[0].attributes.metadata[SOLD_KEY];
    expect(Object.keys(record).sort()).toEqual(RECORD_FIELDS);
  });

  it('is counted apart in the log, in numbers only', async () => {
    const logged = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await refreshSoldRecords(world());
      const lines = logged.mock.calls.map(([line]) => line).join('\n');
      expect(lines).toContain('"sales":1');
      expect(lines).toContain('"paidNotCompleted":1');
      expect(lines).not.toMatch(/order-|Spider-Man|4200/);
    } finally {
      logged.mockRestore();
    }
  });

  it('shows as soon as the buyer paid: the paid step has the list read again', async () => {
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 10)],
      included: [...withPhoto('listing-1', COMIC), ...withPhoto('listing-2', COMIC)],
    });
    expect(await soldEntries(client)).toHaveLength(1);
    // A buyer pays for another item
    const fresh = paidStep(order('order-2', 'listing-2', 4200, 0, { ending: [] }));
    client.orders.push(fresh);
    // Without the event the list in memory is still the old one
    expect(await soldEntries(client)).toHaveLength(1);
    const handler = createSoldHandler({ client });
    expect(await handler.handle([transitioned(fresh)])).toEqual({});
    const entries = await soldEntries(client);
    expect(reads(client)).toHaveLength(2);
    expect(entries.map(entry => entry.txId)).toEqual(['order-1', 'order-2']);
    expect(entries[1]).toMatchObject({ paidOnly: true, priceCents: 4200 });
    // Nothing was written anywhere
    expect(client.post).not.toHaveBeenCalled();
  });

  it.each(PAID_TRANSITIONS)('reads the list again after %s', async step => {
    const client = world();
    await soldEntries(client);
    const [, tx] = client.orders;
    tx.attributes.transitions = [{ transition: step, createdAt: new Date().toISOString() }];
    tx.attributes.lastTransition = step;
    await createSoldHandler({ client }).handle([transitioned(tx)]);
    await soldEntries(client);
    expect(reads(client)).toHaveLength(2);
    expect(client.post).not.toHaveBeenCalled();
  });

  it.each(['transition/cancel', 'transition/auto-cancel', 'transition/operator-refund'])(
    'leaves the "Sold" list as soon as the order ends with %s',
    async step => {
      const client = world();
      expect(core.soldPageOf(await soldEntries(client), {}).total).toBe(2);
      const [, tx] = client.orders;
      tx.attributes.transitions.push({ transition: step, createdAt: new Date().toISOString() });
      tx.attributes.lastTransition = step;
      await createSoldHandler({ client }).handle([transitioned(tx)]);
      const entries = await soldEntries(client);
      expect(entries.map(entry => entry.txId)).toEqual(['order-1']);
      expect(core.soldPageOf(entries, {}).total).toBe(1);
      expect(client.post).not.toHaveBeenCalled();
    }
  );

  it('becomes a counted sale, with its record, once the order completes', async () => {
    const client = world();
    expect(core.salesOfKey(COMIC_KEY, await soldEntries(client))).toHaveLength(1);
    const [, tx] = client.orders;
    tx.attributes.transitions.push({
      transition: 'transition/auto-complete',
      createdAt: new Date().toISOString(),
    });
    tx.attributes.lastTransition = 'transition/auto-complete';
    await createSoldHandler({ client }).handle([transitioned(tx)]);
    const entries = await soldEntries(client);
    expect(entries[1]).toMatchObject({ txId: 'order-2', saved: true, key: COMIC_KEY });
    expect(entries[1]).not.toHaveProperty('paidOnly');
    expect(core.salesOfKey(COMIC_KEY, entries)).toHaveLength(2);
    // The "Sold" list still shows the day it was paid for
    expect(entries[1].paidAt).toBe(tx.attributes.transitions[0].createdAt);
    expect(core.soldPageOf(entries, {}).total).toBe(2);
  });
});

// ================ The event watcher: price changes ================ //

const LISTING = 'listing-live';
const liveListing = (metadata = {}, publicData = COMIC) => ({
  id: LISTING,
  type: 'listing',
  attributes: { title: 'ASM 300', state: 'published', price: usd(4500), publicData, metadata },
});

const priceEvent = (options = {}) => {
  const {
    id = LISTING,
    from = 5000,
    to = 4500,
    at = '2026-12-10T10:00:00.000Z',
    state = 'published',
    publicData = COMIC,
    previous = { attributes: { price: usd(from) } },
    price = usd(to),
  } = options;
  return {
    id: `event-${at}`,
    type: 'event',
    attributes: {
      eventType: 'listing/updated',
      createdAt: at,
      resourceId: id,
      resourceType: 'listing',
      resource: { id, type: 'listing', attributes: { title: 'ASM 300', state, price, publicData } },
      previousValues: previous,
    },
  };
};

describe('Price Check: the price change handler', () => {
  const historyWrites = client => callsOf(client.post, 'listings/update').map(([, body]) => body);
  const keptHistory = client => client.listings[0].attributes.metadata[HISTORY_KEY];

  it('listens to listing updates', () => {
    const handler = createPriceHistoryHandler({ client: fakeSharetribe() });
    expect(handler.name).toEqual(expect.any(String));
    expect(handler.eventTypes).toEqual(['listing/updated']);
  });

  it("adds the day and both prices of a live listing's price change", async () => {
    const client = fakeSharetribe({ listings: [liveListing()] });
    const handler = createPriceHistoryHandler({ client });
    expect(await handler.handle([priceEvent({ from: 5000, to: 4500 })])).toEqual({});
    expect(historyWrites(client)).toEqual([
      {
        id: LISTING,
        metadata: { [HISTORY_KEY]: [{ at: '2026-12-10T10:00:00.000Z', from: 5000, to: 4500 }] },
      },
    ]);
  });

  it('adds to the changes the listing already keeps, and touches nothing else', async () => {
    const before = [{ at: '2026-11-01T09:00:00.000Z', from: 6000, to: 5000 }];
    const stats = { views: 12 };
    const client = fakeSharetribe({
      listings: [liveListing({ [HISTORY_KEY]: before, capeswapStats: stats })],
    });
    await createPriceHistoryHandler({ client }).handle([priceEvent({ from: 5000, to: 4500 })]);
    expect(Object.keys(historyWrites(client)[0].metadata)).toEqual([HISTORY_KEY]);
    expect(client.listings[0].attributes.metadata).toEqual({
      capeswapStats: stats,
      [HISTORY_KEY]: [...before, { at: '2026-12-10T10:00:00.000Z', from: 5000, to: 4500 }],
    });
  });

  it('keeps a raise as well as a drop', async () => {
    const client = fakeSharetribe({ listings: [liveListing()] });
    await createPriceHistoryHandler({ client }).handle([priceEvent({ from: 4500, to: 5200 })]);
    expect(keptHistory(client)).toEqual([{ at: '2026-12-10T10:00:00.000Z', from: 4500, to: 5200 }]);
  });

  it('reads { uuid } IDs too', async () => {
    const client = fakeSharetribe({ listings: [liveListing()] });
    await createPriceHistoryHandler({ client }).handle([priceEvent({ id: { uuid: LISTING } })]);
    expect(historyWrites(client)).toHaveLength(1);
    expect(historyWrites(client)[0].id).toBe(LISTING);
  });

  it('is safe to run twice on the same event', async () => {
    const client = fakeSharetribe({ listings: [liveListing()] });
    const handler = createPriceHistoryHandler({ client });
    const event = priceEvent({ from: 5000, to: 4500 });
    await handler.handle([event]);
    expect(await handler.handle([event])).toEqual({});
    await handler.handle([event, event]);
    expect(historyWrites(client)).toHaveLength(1);
    expect(keptHistory(client)).toEqual([{ at: '2026-12-10T10:00:00.000Z', from: 5000, to: 4500 }]);
  });

  it('keeps two changes of the same listing that come together', async () => {
    const client = fakeSharetribe({ listings: [liveListing()] });
    const events = [
      priceEvent({ from: 5000, to: 6000, at: '2026-12-10T10:00:00.000Z' }),
      priceEvent({ from: 6000, to: 4500, at: '2026-12-10T10:05:00.000Z' }),
    ];
    await createPriceHistoryHandler({ client }).handle(events);
    expect(keptHistory(client)).toEqual([
      { at: '2026-12-10T10:00:00.000Z', from: 5000, to: 6000 },
      { at: '2026-12-10T10:05:00.000Z', from: 6000, to: 4500 },
    ]);
  });

  it('keeps only the newest changes', async () => {
    const max = settings.priceCheck.historyMax;
    const before = Array.from({ length: max }, (_, i) => ({
      at: new Date(Date.parse('2026-01-01T00:00:00.000Z') + i * DAY).toISOString(),
      from: 5000 + i,
      to: 5001 + i,
    }));
    const client = fakeSharetribe({ listings: [liveListing({ [HISTORY_KEY]: before })] });
    await createPriceHistoryHandler({ client }).handle([priceEvent({ from: 6000, to: 4500 })]);
    expect(keptHistory(client)).toHaveLength(max);
    expect(keptHistory(client)[0]).toEqual(before[1]);
    expect(keptHistory(client)[max - 1]).toEqual({
      at: '2026-12-10T10:00:00.000Z',
      from: 6000,
      to: 4500,
    });
  });

  it.each([
    ['a draft', { state: 'draft' }],
    ['a listing waiting for approval', { state: 'pendingApproval' }],
    ['a closed listing', { state: 'closed' }],
    [
      'a draft going live',
      { previous: { attributes: { state: 'draft', price: usd(5000) } }, state: 'published' },
    ],
    [
      'an approved listing going live',
      { previous: { attributes: { state: 'pendingApproval', price: usd(5000) } } },
    ],
    [
      'a collection item',
      { publicData: { ...COMIC, listingType: 'capeswap-collection' }, from: 5000, to: 4500 },
    ],
    ['an update of the title only', { previous: { attributes: { title: 'Old title' } } }],
    [
      'an update of the answers only',
      { previous: { attributes: { publicData: { ...COMIC, itemNumber: '301' } } } },
    ],
    ['an update of the stock only', { previous: { relationships: { currentStock: {} } } }],
    ['an update without earlier values', { previous: null }],
    ['the same price again', { from: 4500, to: 4500 }],
    ['a price in another currency', { price: { amount: 4500, currency: 'EUR' } }],
    [
      'a price that was in another currency',
      { previous: { attributes: { price: { amount: 5000, currency: 'EUR' } } } },
    ],
    ['a listing whose price was taken away', { price: null }],
  ])('ignores %s', async (_, options) => {
    const client = fakeSharetribe({ listings: [liveListing()] });
    const handler = createPriceHistoryHandler({ client });
    expect(await handler.handle([priceEvent(options)])).toEqual({});
    expect(client.post).not.toHaveBeenCalled();
    expect(keptHistory(client)).toBeUndefined();
  });

  it('ignores events it can not read, and carries on', async () => {
    const client = fakeSharetribe({ listings: [liveListing()] });
    const events = [null, {}, { attributes: {} }, priceEvent({ from: 5000, to: 4500 })];
    expect(await createPriceHistoryHandler({ client }).handle(events)).toEqual({});
    expect(historyWrites(client)).toHaveLength(1);
  });

  it('does not fail on a listing that is gone', async () => {
    const client = fakeSharetribe({ listings: [] });
    const handler = createPriceHistoryHandler({ client });
    expect(await handler.handle([priceEvent()])).toEqual({});
    expect(client.post).not.toHaveBeenCalled();
  });

  it('says a write failed, so the watcher tries the event again', async () => {
    const client = fakeSharetribe({ listings: [liveListing()] });
    const handler = createPriceHistoryHandler({ client });
    const event = priceEvent({ from: 5000, to: 4500 });
    client.failPosts = 1;
    expect(await handler.handle([event])).toEqual({ failed: 1 });
    expect(keptHistory(client)).toBeUndefined();
    expect(await handler.handle([event])).toEqual({});
    expect(keptHistory(client)).toHaveLength(1);
  });

  it('gives the listing page what it shows', async () => {
    const client = fakeSharetribe({ listings: [liveListing()] });
    const events = [
      priceEvent({ from: 5000, to: 6000, at: '2026-12-01T10:00:00.000Z' }),
      priceEvent({ from: 6000, to: 4500, at: '2026-12-03T10:00:00.000Z' }),
    ];
    await createPriceHistoryHandler({ client }).handle(events);
    const kept = core.priceHistoryIn(client.listings[0].attributes.metadata);
    // A raise and a drop within 7 days: one drop from the old price
    expect(core.shownPriceChangesOf(kept)).toEqual([{ on: '2026-12-03', from: 5000, to: 4500 }]);
  });
});

// ================ The timer ================ //

describe('Price Check: the timer', () => {
  it('does not start while PRICE_CHECK is off', () => {
    const client = fakeSharetribe();
    setIntegrationClientForTests(client);
    expect(startPriceCheck({})).toBeNull();
    expect(startPriceCheck({ PRICE_CHECK: 'false' })).toBeNull();
    expect(startPriceCheck({ PRICE_CHECK: 'yes' })).toBeNull();
    delete process.env.PRICE_CHECK;
    expect(startPriceCheck()).toBeNull();
    expect(client.get).not.toHaveBeenCalled();
  });

  it('does not start without the Integration API keys', () => {
    withoutKeys();
    expect(startPriceCheck({ PRICE_CHECK: 'true' })).toBeNull();
  });

  it('reads the orders soon after it starts, then every few hours, until stopped', async () => {
    jest.useFakeTimers();
    const client = fakeSharetribe({
      orders: [order('order-1', 'listing-1', 5000, 10)],
      included: withPhoto('listing-1', COMIC),
    });
    setIntegrationClientForTests(client);
    const job = startPriceCheck({ PRICE_CHECK: 'true' });
    expect(job).toEqual({ stop: expect.any(Function) });
    expect(reads(client)).toHaveLength(0);

    await jest.advanceTimersByTimeAsync(60 * 1000);
    expect(reads(client)).toHaveLength(1);
    // The first read wrote the record of the completed order (the backfill)
    expect(writes(client).map(body => body.id)).toEqual(['order-1']);

    await jest.advanceTimersByTimeAsync(settings.priceCheck.refreshHours * 60 * 60 * 1000);
    expect(reads(client)).toHaveLength(2);
    expect(writes(client)).toHaveLength(1);

    job.stop();
    await jest.advanceTimersByTimeAsync(3 * settings.priceCheck.refreshHours * 60 * 60 * 1000);
    expect(reads(client)).toHaveLength(2);
  });

  it('can be stopped before its first read', async () => {
    jest.useFakeTimers();
    const client = fakeSharetribe();
    setIntegrationClientForTests(client);
    const job = startPriceCheck({ PRICE_CHECK: ' TRUE ' });
    job.stop();
    await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(client.get).not.toHaveBeenCalled();
  });
});
