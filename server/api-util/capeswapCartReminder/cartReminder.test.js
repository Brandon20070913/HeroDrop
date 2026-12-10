/**
 * CapeSwap Cart reminder email (22 features, 11): the rules, the email and one look at the
 * carts, with a fake Sharetribe and a fake email service.
 */
const { CART_KEY, planFor, notesAfter } = require('./plan');
const { buildCartEmail } = require('./email');
const { runOnce, notReadyReason } = require('./job');
const { createSender, emailSettings } = require('../capeswapEmail/sender');
const {
  OFF_KEY,
  isOff,
  isValidToken,
  offUpdate,
  settingsUrl,
  tokenFor,
  unsubscribeHeaders,
} = require('../capeswapEmail/unsubscribe');

const env = { SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret' };
const ROOT = 'https://capeswap.test';
const NOW = new Date('2026-12-09T18:00:00.000Z');
const hoursAgo = n => new Date(NOW.getTime() - n * 3600 * 1000).toISOString();

const BUYER = '00000000-0000-4000-8000-0000000000b1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const SELLER = '00000000-0000-4000-8000-0000000000c1';
const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000a2';
const C = '00000000-0000-4000-8000-0000000000a3';

const member = (id, { cart = [], notes, off, ...attributes } = {}) => ({
  id: { uuid: id },
  type: 'user',
  attributes: {
    email: `${id.slice(-2)}@example.test`,
    emailVerified: true,
    banned: false,
    deleted: false,
    ...attributes,
    profile: {
      firstName: 'Sam',
      privateData: { cart },
      metadata: {
        ...(notes ? { [CART_KEY]: notes } : {}),
        ...(off ? { [OFF_KEY]: { cart: true } } : {}),
      },
    },
  },
});

const listing = (id, { title = 'Item', stock = 1, state = 'published', author = SELLER } = {}) => ({
  listing: {
    id: { uuid: id },
    type: 'listing',
    attributes: { title, state, deleted: false, price: { amount: 2500, currency: 'USD' } },
    relationships: {
      currentStock: { data: { id: { uuid: `stock-${id}` }, type: 'stock' } },
      author: { data: { id: { uuid: author }, type: 'user' } },
    },
  },
  stock: { id: { uuid: `stock-${id}` }, type: 'stock', attributes: { quantity: stock } },
});

describe('Cart reminder: the rules for one buyer', () => {
  it('notes a new item, and waits 24 hours before it is due', () => {
    const first = planFor(member(BUYER, { cart: [A] }), NOW);
    expect(first).toMatchObject({ stamp: true, due: [], waiting: false });
    expect(first.seen).toEqual({ [A]: NOW.toISOString() });

    const young = planFor(
      member(BUYER, { cart: [A], notes: { seen: { [A]: hoursAgo(23) } } }),
      NOW
    );
    expect(young).toMatchObject({ stamp: false, due: [] });
    const ripe = planFor(member(BUYER, { cart: [A], notes: { seen: { [A]: hoursAgo(24) } } }), NOW);
    expect(ripe.due).toEqual([A]);
  });

  it('never makes an item due twice', () => {
    const notes = { seen: {}, sent: { [A]: hoursAgo(72) } };
    const plan = planFor(member(BUYER, { cart: [A], notes }), NOW);
    expect(plan).toMatchObject({ stamp: false, due: [] });
    expect(plan.seen).toEqual({});
  });

  it('gives a buyer one cart email in 24 hours at most', () => {
    const notes = { seen: { [B]: hoursAgo(30) }, sent: { [A]: hoursAgo(5) }, lastAt: hoursAgo(5) };
    expect(planFor(member(BUYER, { cart: [A, B], notes }), NOW)).toMatchObject({
      due: [],
      waiting: true,
    });
    const later = { ...notes, lastAt: hoursAgo(25) };
    expect(planFor(member(BUYER, { cart: [A, B], notes: later }), NOW).due).toEqual([B]);
  });

  it('starts an item’s 24 hours again when it left the cart and came back', () => {
    // A was seen long ago but is not in the cart now: its note is dropped
    const gone = planFor(member(BUYER, { cart: [B], notes: { seen: { [A]: hoursAgo(50) } } }), NOW);
    expect(gone.seen).toEqual({ [B]: NOW.toISOString() });
  });

  it('skips members who can’t or don’t want to get the email', () => {
    expect(planFor(member(BUYER, { cart: [] }), NOW)).toEqual({ skip: 'empty' });
    expect(planFor(member(BUYER, { cart: [A], off: true }), NOW)).toEqual({ skip: 'unsubscribed' });
    expect(planFor(member(BUYER, { cart: [A], emailVerified: false }), NOW)).toEqual({
      skip: 'account',
    });
    expect(planFor(member(BUYER, { cart: [A], banned: true }), NOW)).toEqual({ skip: 'account' });
    expect(planFor(member(BUYER, { cart: [A], deleted: true }), NOW)).toEqual({ skip: 'account' });
  });

  it('writes down every handled item, and the email’s time only when one went out', () => {
    const plan = planFor(
      member(BUYER, { cart: [A, B], notes: { seen: { [A]: hoursAgo(30), [B]: hoursAgo(2) } } }),
      NOW
    );
    expect(notesAfter(plan, [A], true, NOW)).toEqual({
      seen: { [B]: hoursAgo(2) },
      sent: { [A]: NOW.toISOString() },
      lastAt: NOW.toISOString(),
    });
    expect(notesAfter(plan, [A], false, NOW)).toEqual({
      seen: { [B]: hoursAgo(2) },
      sent: { [A]: NOW.toISOString() },
    });
  });
});

describe('Cart reminder: the unsubscribe link', () => {
  it('holds a check code only this server can make', () => {
    const token = tokenFor(BUYER, 'cart', env);
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect(isValidToken(BUYER, 'cart', token, env)).toBe(true);
    expect(isValidToken(BUYER.toUpperCase(), 'cart', token, env)).toBe(true);
    expect(isValidToken(OTHER, 'cart', token, env)).toBe(false);
    expect(isValidToken(BUYER, 'news', token, env)).toBe(false);
    expect(isValidToken(BUYER, 'cart', `${token.slice(0, 31)}0`, env)).toBe(token.endsWith('0'));
    expect(isValidToken(BUYER, 'cart', '', env)).toBe(false);
    expect(isValidToken(BUYER, 'cart', token, { SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'x' })).toBe(
      false
    );
    expect(isValidToken('not-an-id', 'cart', token, env)).toBe(false);
  });

  it('goes in the email as a link and as the email program’s own button', () => {
    const url = settingsUrl(ROOT, BUYER, 'cart', env);
    expect(url).toBe(`${ROOT}/email-settings?u=${BUYER}&l=cart&t=${tokenFor(BUYER, 'cart', env)}`);
    // No email address is ever in a link
    expect(url).not.toContain('@');
    expect(unsubscribeHeaders(ROOT, BUYER, 'cart', env)).toEqual({
      'List-Unsubscribe': `<${ROOT}/api/capeswap/email/unsubscribe?u=${BUYER}&l=cart&t=${tokenFor(
        BUYER,
        'cart',
        env
      )}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  });

  it('is saved per kind of email, keeping the other kinds as they are', () => {
    expect(isOff({}, 'cart')).toBe(false);
    expect(isOff({ [OFF_KEY]: { cart: true } }, 'cart')).toBe(true);
    expect(offUpdate({ [OFF_KEY]: { news: true } }, 'cart', true)).toEqual({
      [OFF_KEY]: { news: true, cart: true },
    });
    expect(offUpdate({ [OFF_KEY]: { cart: true } }, 'cart', false)).toEqual({
      [OFF_KEY]: { cart: false },
    });
  });
});

describe('Cart reminder: the email', () => {
  const email = (listings, extra = {}) =>
    buildCartEmail({
      rootUrl: ROOT,
      userId: BUYER,
      firstName: 'Sam',
      listings,
      postalAddress: 'CapeSwap, 1 Main St, Austin, TX',
      env,
      ...extra,
    });

  it('lists the items with their prices, a link to the cart and how to stop', () => {
    const one = email([listing(A, { title: 'LEGO <Tower> & co' }).listing]);
    expect(one.subject).toBe('An item is still in your CapeSwap cart');
    expect(one.text).toContain('Hi Sam,');
    expect(one.text).toContain('- LEGO <Tower> & co, $25.00');
    expect(one.text).toContain(`${ROOT}/l/lego-tower-co/${A}`);
    expect(one.text).toContain(`Open your cart: ${ROOT}/cart`);
    expect(one.text).toContain('We send one reminder per item, and no more.');
    expect(one.text).toContain(
      `Stop cart reminder emails: ${settingsUrl(ROOT, BUYER, 'cart', env)}`
    );
    expect(one.text).toContain('CapeSwap, 1 Main St, Austin, TX');
    // A title can't break the page
    expect(one.html).toContain('LEGO &lt;Tower&gt; &amp; co');
    expect(one.html).not.toContain('<Tower>');
    expect(one.html).not.toContain('<img');
    expect(one.headers['List-Unsubscribe']).toContain('/api/capeswap/email/unsubscribe?');
  });

  it('shows the sale price while the seller runs a sale, and only with Shop sales on', () => {
    const onSale = listing(A, { title: 'Ring' }).listing;
    onSale.attributes.publicData = {
      capeswapSale: { percent: 20, startsAt: '2026-12-08', endsAt: '2026-12-11' },
    };
    const salesOn = { ...env, FEATURE_SHOP_SALES_ENABLED: 'true' };
    expect(email([onSale], { env: salesOn, now: NOW }).text).toContain('- Ring, $20.00');
    // The sale is over: the listing's own price
    const later = new Date('2026-12-20T18:00:00.000Z');
    expect(email([onSale], { env: salesOn, now: later }).text).toContain('- Ring, $25.00');
    // Shop sales is switched off: the listing's own price
    expect(email([onSale], { now: NOW }).text).toContain('- Ring, $25.00');
  });

  it('lists 6 items at most and says how many more there are', () => {
    const many = Array.from(
      { length: 8 },
      (_, i) =>
        listing(`00000000-0000-4000-8000-0000000001a${i}`, { title: `Item ${i + 1}` }).listing
    );
    const mail = email(many);
    expect(mail.subject).toBe('8 items are still in your CapeSwap cart');
    expect(mail.itemCount).toBe(6);
    expect(mail.text).toContain('- Item 6, $25.00');
    expect(mail.text).not.toContain('Item 7');
    expect(mail.text).toContain('And 2 more items in your cart.');
    expect(email(many.slice(0, 1), { firstName: '' }).text.startsWith('Hi,')).toBe(true);
  });
});

describe('Cart reminder: the email service', () => {
  it('is not set until the owner picks one, and "log" is a practice run', async () => {
    expect(createSender({})).toBe(null);
    expect(createSender({ CAPESWAP_EMAIL_PROVIDER: 'something-else' })).toBe(null);
    expect(emailSettings({ CAPESWAP_EMAIL_PROVIDER: 'something-else' }).unknownProvider).toBe(true);
    const practice = createSender({ CAPESWAP_EMAIL_PROVIDER: 'log' });
    expect(practice.dryRun).toBe(true);
    expect(await practice.send({ to: 'x', subject: 'y' })).toEqual({ ok: true, dryRun: true });
    expect(notReadyReason({ FEATURE_CART_REMINDER_ENABLED: 'false' })).toBe('off');
  });
});

describe('Cart reminder: one look at the carts', () => {
  // A fake marketplace: members, listings and orders
  const world = ({ members, listings = [], orders = {} }) => {
    const posts = [];
    const client = {
      get: jest.fn(async (path, query) => {
        if (path === 'users/query') {
          return { data: members, meta: { totalPages: 1 } };
        }
        if (path === 'listings/query') {
          const ids = query.ids.split(',');
          const found = listings.filter(l => ids.includes(l.listing.id.uuid));
          return { data: found.map(l => l.listing), included: found.map(l => l.stock) };
        }
        if (path === 'transactions/query') {
          return {
            data: (orders[query.customerId] || []).map(o => ({
              attributes: { transitions: o.transitions.map(transition => ({ transition })) },
              relationships: { listing: { data: { id: { uuid: o.listing }, type: 'listing' } } },
            })),
          };
        }
        return { data: null };
      }),
      post: jest.fn(async (path, body) => {
        posts.push({ path, body });
        return { data: {} };
      }),
    };
    const sent = [];
    const sender = {
      name: 'fake',
      dryRun: false,
      send: jest.fn(async message => {
        // The note must be saved before the email goes out
        sent.push({ ...message, notesSavedFirst: posts.length });
        return { ok: true };
      }),
    };
    return { client, sender, posts, sent };
  };
  const look = (w, extra = {}) =>
    runOnce({
      client: w.client,
      sender: w.sender,
      now: NOW,
      rootUrl: ROOT,
      postalAddress: 'CapeSwap, 1 Main St',
      env,
      ...extra,
    });

  it('sends one email for items that sat in a cart for 24 hours, and writes it down first', async () => {
    const w = world({
      members: [
        member(BUYER, { cart: [A, B], notes: { seen: { [A]: hoursAgo(25), [B]: hoursAgo(3) } } }),
      ],
      listings: [listing(A, { title: 'Ring' }), listing(B)],
    });
    const counts = await look(w);
    expect(counts).toMatchObject({ members: 1, carts: 1, emailed: 1, skipped: 0, failed: 0 });
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0].to).toBe('b1@example.test');
    expect(w.sent[0].subject).toBe('An item is still in your CapeSwap cart');
    expect(w.sent[0].text).toContain('- Ring, $25.00');
    expect(w.sent[0].headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(w.sent[0].notesSavedFirst).toBe(1);
    expect(w.posts).toEqual([
      {
        path: 'users/update_profile',
        body: {
          id: BUYER,
          metadata: {
            [CART_KEY]: {
              seen: { [B]: hoursAgo(3) },
              sent: { [A]: NOW.toISOString() },
              lastAt: NOW.toISOString(),
            },
          },
        },
      },
    ]);
  });

  it('only notes the time for an item it sees for the first time', async () => {
    const w = world({ members: [member(BUYER, { cart: [A] })], listings: [listing(A)] });
    const counts = await look(w);
    expect(counts).toMatchObject({ carts: 1, seen: 1, emailed: 0 });
    expect(w.sent).toEqual([]);
    expect(w.posts[0].body.metadata[CART_KEY]).toEqual({
      seen: { [A]: NOW.toISOString() },
      sent: {},
    });
    // Nothing new an hour later: nothing is written
    const again = world({
      members: [member(BUYER, { cart: [A], notes: { seen: { [A]: hoursAgo(1) } } })],
    });
    expect(await look(again)).toMatchObject({ seen: 0, emailed: 0 });
    expect(again.posts).toEqual([]);
  });

  it('sends nothing for an item that sold, was closed, or is the buyer’s own', async () => {
    const w = world({
      members: [
        member(BUYER, {
          cart: [A, B, C],
          notes: { seen: { [A]: hoursAgo(30), [B]: hoursAgo(30), [C]: hoursAgo(30) } },
        }),
      ],
      listings: [
        listing(A, { stock: 0 }),
        listing(B, { state: 'closed' }),
        listing(C, { author: BUYER }),
      ],
    });
    const counts = await look(w);
    expect(counts).toMatchObject({ emailed: 0, skipped: 1 });
    expect(w.sent).toEqual([]);
    // They are written down all the same, so they are not looked up again every hour
    expect(Object.keys(w.posts[0].body.metadata[CART_KEY].sent).sort()).toEqual([A, B, C]);
    expect(w.posts[0].body.metadata[CART_KEY]).not.toHaveProperty('lastAt');
  });

  it('sends nothing for an item the buyer already bought', async () => {
    const w = world({
      members: [
        member(BUYER, { cart: [A, B], notes: { seen: { [A]: hoursAgo(30), [B]: hoursAgo(30) } } }),
      ],
      listings: [listing(A, { title: 'Bought one', stock: 3 }), listing(B, { title: 'Open one' })],
      orders: {
        [BUYER]: [
          { listing: A, transitions: ['transition/request-payment', 'transition/confirm-payment'] },
          // A payment that was never finished is not a purchase
          { listing: B, transitions: ['transition/request-payment', 'transition/expire-payment'] },
        ],
      },
    });
    await look(w);
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0].text).toContain('Open one');
    expect(w.sent[0].text).not.toContain('Bought one');
  });

  it('leaves alone buyers who unsubscribed, and buyers reminded less than a day ago', async () => {
    const w = world({
      members: [
        member(BUYER, { cart: [A], off: true, notes: { seen: { [A]: hoursAgo(40) } } }),
        member(OTHER, {
          cart: [B],
          notes: { seen: { [B]: hoursAgo(40) }, sent: {}, lastAt: hoursAgo(2) },
        }),
      ],
      listings: [listing(A), listing(B)],
    });
    const counts = await look(w);
    expect(counts).toMatchObject({ members: 2, carts: 1, waiting: 1, emailed: 0 });
    expect(w.sent).toEqual([]);
    expect(w.posts).toEqual([]);
  });

  it('never sends a second email for the same item', async () => {
    const w = world({
      members: [member(BUYER, { cart: [A], notes: { seen: { [A]: hoursAgo(25) } } })],
      listings: [listing(A)],
    });
    await look(w);
    expect(w.sent).toHaveLength(1);
    // The next looks read what the first one wrote
    const saved = w.posts[0].body.metadata[CART_KEY];
    for (const hours of [1, 30, 300]) {
      const next = world({
        members: [member(BUYER, { cart: [A], notes: saved })],
        listings: [listing(A)],
      });
      await look(next, { now: new Date(NOW.getTime() + hours * 3600 * 1000) });
      expect(next.sent).toEqual([]);
    }
  });

  it('sends and marks nothing in a practice run', async () => {
    const w = world({
      members: [member(BUYER, { cart: [A], notes: { seen: { [A]: hoursAgo(25) } } })],
      listings: [listing(A)],
    });
    const practice = createSender({ CAPESWAP_EMAIL_PROVIDER: 'log' });
    const counts = await look(w, { sender: practice });
    expect(counts).toMatchObject({ emailed: 0, wouldEmail: 1 });
    expect(w.posts).toEqual([]);
  });

  it('stops at the most emails for one look, and keeps the rest for the next', async () => {
    const buyers = [BUYER, OTHER].map(id =>
      member(id, { cart: [A], notes: { seen: { [A]: hoursAgo(25) } } })
    );
    const w = world({ members: buyers, listings: [listing(A)] });
    const settings = {
      ...require('../../../src/config/configFeatures22'),
      cartReminderMaxPerRun: 1,
    };
    const counts = await look(w, { settings });
    expect(counts).toMatchObject({ emailed: 1, heldForNextLook: 1 });
    expect(w.sent).toHaveLength(1);
    expect(w.posts).toHaveLength(1);
  });

  it('counts a failed send and carries on with the next buyer', async () => {
    const buyers = [BUYER, OTHER].map(id =>
      member(id, { cart: [A], notes: { seen: { [A]: hoursAgo(25) } } })
    );
    const w = world({ members: buyers, listings: [listing(A)] });
    w.sender.send = jest
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ ok: true });
    const counts = await look(w);
    expect(counts).toMatchObject({ emailed: 1, failed: 1 });
  });
});
