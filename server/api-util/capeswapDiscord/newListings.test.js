const {
  DISCORD_KEY,
  createDiscordHandler,
  discordFeedWanted,
  formatPrice,
  listingsIn,
  postFor,
  postable,
  webhookOf,
} = require('./newListings');

const WEBHOOK = 'https://discord.com/api/webhooks/123456789012345678/abc-DEF_123';
const ENV = { DISCORD_NEW_LISTINGS_WEBHOOK: WEBHOOK };
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

const event = (id, { type = 'listing/updated', state = 'published', before, metadata } = {}) => ({
  attributes: {
    eventType: type,
    resourceId: { uuid: id },
    resource: { attributes: { state, metadata: metadata || {} } },
    previousValues: before ? { attributes: { state: before } } : {},
  },
});

const listing = ({ state = 'published', publicData = {}, metadata = {}, stock = 1 } = {}) => ({
  data: {
    attributes: {
      title: 'Amazing Spider-Man 300',
      price: { amount: 12000, currency: 'USD' },
      state,
      publicData,
      metadata,
    },
    relationships: {
      images: { data: [{ id: { uuid: 'img-1' }, type: 'image' }] },
      currentStock: { data: { id: { uuid: 'stock-1' }, type: 'stock' } },
    },
  },
  included: [
    {
      id: { uuid: 'img-1' },
      type: 'image',
      attributes: { variants: { 'scaled-medium': { url: 'https://sharetribe.imgix.net/a.jpg' } } },
    },
    { id: { uuid: 'stock-1' }, type: 'stock', attributes: { quantity: stock } },
  ],
});

// A fake Sharetribe that remembers what was written on each listing
const fakeClient = listings => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async (path, query) => {
      const found = listings[query.id];
      return typeof found === 'function' ? found() : found;
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      const found = listings[body.id];
      if (found?.data) {
        found.data.attributes.metadata = { ...found.data.attributes.metadata, ...body.metadata };
      }
      return { data: {} };
    }),
  };
};

const fakeDiscord = (statuses = [204]) => {
  const calls = [];
  const transport = jest.fn(async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    const status = statuses[Math.min(calls.length - 1, statuses.length - 1)];
    return { status, headers: { get: () => '0' } };
  });
  return { calls, transport };
};

const handlerFor = (client, discord, options = {}) =>
  createDiscordHandler({
    client,
    env: ENV,
    transport: discord.transport,
    pause: () => Promise.resolve(),
    now: () => Date.UTC(2026, 11, 9, 12),
    ...options,
  });

const stateOf = (listings, id) => listings[id].data.attributes.metadata[DISCORD_KEY]?.state;

describe('Discord new-listing feed (22 features, 30)', () => {
  it('runs only with the switch on and a real Discord webhook address', () => {
    expect(discordFeedWanted(ENV)).toBe(true);
    expect(discordFeedWanted({ ...ENV, FEATURE_DISCORD_FEED_ENABLED: 'false' })).toBe(false);
    expect(discordFeedWanted({})).toBe(false);
    expect(webhookOf({ DISCORD_NEW_LISTINGS_WEBHOOK: 'http://discord.com/api/webhooks/1/a' })).toBe(
      null
    );
    expect(
      webhookOf({ DISCORD_NEW_LISTINGS_WEBHOOK: 'https://example.com/api/webhooks/1/a' })
    ).toBe(null);
    expect(webhookOf({ DISCORD_NEW_LISTINGS_WEBHOOK: 'not an address' })).toBe(null);
    expect(webhookOf({ DISCORD_NEW_LISTINGS_WEBHOOK: `  ${WEBHOOK}  ` })).toBe(WEBHOOK);
  });

  it('knows which listings went live and which are waiting', () => {
    expect(
      listingsIn([
        event(A, { before: 'draft' }),
        event(A, {}),
        event(B, { type: 'listing/created', state: 'draft' }),
        event('c', { type: 'listing/created', state: 'published' }),
        event('d', { before: 'pendingApproval' }),
        event('e', { before: 'closed' }),
        event('f', { state: 'closed', metadata: { [DISCORD_KEY]: { state: 'waiting' } } }),
        event('g', { metadata: { [DISCORD_KEY]: { state: 'posted' } } }),
      ])
    ).toEqual({ wentLive: [A, 'c', 'd'], waitingIds: ['f'] });
  });

  it('posts a listing that went live: photo, title, price and link', async () => {
    const listings = { [A]: listing() };
    const client = fakeClient(listings);
    const discord = fakeDiscord();
    const result = await handlerFor(client, discord).handle([event(A, { before: 'draft' })]);

    expect(result).toEqual({ posted: 1, waiting: 0, failed: 0 });
    expect(discord.calls).toHaveLength(1);
    expect(discord.calls[0].url).toBe(WEBHOOK);
    expect(discord.calls[0].body).toEqual({
      username: 'CapeSwap',
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: 'Amazing Spider-Man 300',
          url: expect.stringMatching(new RegExp(`/l/${A}$`)),
          description: '$120.00',
          image: { url: 'https://sharetribe.imgix.net/a.jpg' },
          footer: { text: 'New on CapeSwap' },
        },
      ],
    });
    expect(stateOf(listings, A)).toBe('posted');
  });

  it('writes "posted" on the listing before it sends the post', async () => {
    const listings = { [A]: listing() };
    const client = fakeClient(listings);
    const order = [];
    client.post.mockImplementation(async (path, body) => {
      order.push(`note:${body.metadata[DISCORD_KEY].state}`);
      return { data: {} };
    });
    const transport = jest.fn(async () => {
      order.push('post');
      return { status: 204 };
    });
    await handlerFor(client, { transport }).handle([event(A, { before: 'draft' })]);
    expect(order).toEqual(['note:posted', 'post']);
  });

  it('never posts the same listing twice', async () => {
    const listings = { [A]: listing() };
    const client = fakeClient(listings);
    const discord = fakeDiscord();
    const handler = handlerFor(client, discord);
    await handler.handle([event(A, { before: 'draft' })]);
    // The same events again (the watcher retries a batch), and a later edit
    await handler.handle([event(A, { before: 'draft' })]);
    await handler.handle([event(A, { metadata: { [DISCORD_KEY]: { state: 'posted' } } })]);
    expect(discord.calls).toHaveLength(1);
  });

  it('posts nothing for an edit to a listing that was live before the feed', async () => {
    const listings = { [A]: listing() };
    const client = fakeClient(listings);
    const discord = fakeDiscord();
    const result = await handlerFor(client, discord).handle([
      event(A, {}),
      event(A, { before: 'closed' }),
    ]);
    expect(result).toEqual({ posted: 0, waiting: 0, failed: 0 });
    expect(client.get).not.toHaveBeenCalled();
    expect(discord.calls).toHaveLength(0);
  });

  it('skips mature listings', async () => {
    const listings = {
      [A]: listing({ publicData: { mature: true } }),
      [B]: listing({ metadata: { matureFlag: 'pending' } }),
    };
    const discord = fakeDiscord();
    const result = await handlerFor(fakeClient(listings), discord).handle([
      event(A, { before: 'draft' }),
      event(B, { before: 'draft' }),
    ]);
    expect(result).toEqual({ posted: 0, waiting: 2, failed: 0 });
    expect(discord.calls).toHaveLength(0);
    expect(stateOf(listings, A)).toBe('waiting');
  });

  it('holds a listing that is in review, and posts it once the review is over', async () => {
    const inReview = { capeswapReview: { state: 'open', flags: [], closedByReview: true } };
    const listings = { [A]: listing({ state: 'closed', metadata: inReview }) };
    const client = fakeClient(listings);
    const discord = fakeDiscord();
    const handler = handlerFor(client, discord);

    expect(await handler.handle([event(A, { before: 'draft' })])).toEqual({
      posted: 0,
      waiting: 1,
      failed: 0,
    });
    expect(stateOf(listings, A)).toBe('waiting');
    expect(discord.calls).toHaveLength(0);

    // The team approves it: it opens again
    listings[A].data.attributes.state = 'published';
    listings[A].data.attributes.metadata.capeswapReview = { state: 'approved', flags: [] };
    const approved = event(A, { before: 'closed', metadata: listings[A].data.attributes.metadata });
    expect(await handler.handle([approved])).toEqual({ posted: 1, waiting: 0, failed: 0 });
    expect(discord.calls).toHaveLength(1);
    expect(stateOf(listings, A)).toBe('posted');
  });

  it('holds what the other checks hold back, sold out items and collection items', () => {
    const base = { title: 'A', price: { amount: 1, currency: 'USD' }, state: 'published' };
    const of = (extra, stock = 1) => postable({ attributes: { ...base, ...extra }, stock });
    expect(of({})).toEqual({ ok: true, why: null });
    expect(of({ metadata: { capeswapSellerLimit: { reason: 'price' } } }).why).toBe('in-review');
    expect(of({ metadata: { inHandBlock: { at: 'x' } } }).why).toBe('in-review');
    expect(of({ metadata: { editionReview: { status: 'pending' } } }).why).toBe('in-review');
    expect(of({ metadata: { matureFlag: 'confirmed' } }).why).toBe('mature');
    expect(of({ metadata: { matureFlag: 'cleared' } }).ok).toBe(true);
    expect(of({ state: 'pendingApproval' }).why).toBe('not-live');
    expect(of({ publicData: { listingType: 'capeswap-collection' } }).why).toBe('not-for-sale');
    expect(of({}, 0).why).toBe('sold-out');
    expect(of({ price: null }).why).toBe('no-price');
  });

  it('takes the "posted" note back when Discord refuses, so the watcher tries again', async () => {
    const listings = { [A]: listing() };
    const client = fakeClient(listings);
    const discord = fakeDiscord([500, 204]);
    const handler = handlerFor(client, discord);

    expect(await handler.handle([event(A, { before: 'draft' })])).toEqual({
      posted: 0,
      waiting: 0,
      failed: 1,
    });
    expect(stateOf(listings, A)).toBe('waiting');

    expect(await handler.handle([event(A, { before: 'draft' })])).toEqual({
      posted: 1,
      waiting: 0,
      failed: 0,
    });
    expect(discord.calls).toHaveLength(2);
  });

  it('waits once when Discord says "slow down"', async () => {
    const listings = { [A]: listing() };
    const discord = fakeDiscord([429, 204]);
    const pause = jest.fn(() => Promise.resolve());
    const result = await handlerFor(fakeClient(listings), discord, { pause }).handle([
      event(A, { before: 'draft' }),
    ]);
    expect(result.posted).toBe(1);
    expect(discord.calls).toHaveLength(2);
  });

  it('does not post a listing whose checks could not run', async () => {
    const listings = { [A]: listing() };
    const client = fakeClient(listings);
    const discord = fakeDiscord();
    const result = await handlerFor(client, discord, { uncheckedIds: () => [A] }).handle([
      event(A, { before: 'draft' }),
    ]);
    expect(result).toEqual({ posted: 0, waiting: 0, failed: 1 });
    expect(discord.calls).toHaveLength(0);
    expect(client.post).not.toHaveBeenCalled();
  });

  it('does nothing while it is switched off', async () => {
    const client = fakeClient({ [A]: listing() });
    const discord = fakeDiscord();
    const handler = createDiscordHandler({
      client,
      env: { ...ENV, FEATURE_DISCORD_FEED_ENABLED: 'false' },
      transport: discord.transport,
    });
    expect(await handler.handle([event(A, { before: 'draft' })])).toEqual({ posted: 0, failed: 0 });
    expect(client.get).not.toHaveBeenCalled();
  });

  it('keeps a title from pinging anyone and from running long', () => {
    const body = postFor(
      {
        id: A,
        attributes: {
          title: `@everyone  ${'x'.repeat(300)}`,
          price: { amount: 5, currency: 'USD' },
        },
        photoUrl: null,
      },
      { rootUrl: 'https://capeswap.com' }
    );
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.embeds[0].title).toHaveLength(256);
    expect(body.embeds[0].image).toBeUndefined();
    expect(body.embeds[0].url).toBe(`https://capeswap.com/l/${A}`);
  });

  it('writes prices the way the site does', () => {
    expect(formatPrice({ amount: 12000, currency: 'USD' })).toBe('$120.00');
    expect(formatPrice({ amount: 500000, currency: 'USD' })).toBe('$5,000.00');
    expect(formatPrice({ amount: 1200, currency: 'JPY' })).toBe('¥1,200');
    expect(formatPrice(null)).toBe('');
  });
});
