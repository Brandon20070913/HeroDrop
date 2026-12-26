/**
 * CapeSwap Cart reminder email (22 features, 11): the rules, the email and one look at the
 * carts, with a fake Sharetribe and a fake email service.
 */
const { CART_KEY, planFor, notesAfter } = require('./plan');
const { buildCartEmail } = require('./email');
const { runOnce, notReadyReason } = require('./job');
const {
  createSender,
  emailSettings,
  resendRefusal,
  RESEND_URL,
} = require('../capeswapEmail/sender');
const {
  OFF_KEY,
  isOff,
  isValidToken,
  offUpdate,
  settingsUrl,
  tokenFor,
  unsubscribeHeaders,
} = require('../capeswapEmail/unsubscribe');
const { noteChanges, readNote } = require('../capeswapPrivate/memberNotes');
const { expectMemberNotesPrivate } = require('../capeswapPrivate/publicTestHelpers');

const env = { SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret' };
const ROOT = 'https://capeswap.test';
const NOW = new Date('2026-12-09T18:00:00.000Z');

// The server's own secret, for the check codes (capeswapPrivate/memberNotes.js)
const secretBefore = process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET;
beforeAll(() => {
  process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET = 'test-secret';
});
afterAll(() => {
  if (secretBefore === undefined) {
    delete process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET;
  } else {
    process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET = secretBefore;
  }
});
const hoursAgo = n => new Date(NOW.getTime() - n * 3600 * 1000).toISOString();

const BUYER = '00000000-0000-4000-8000-0000000000b1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const SELLER = '00000000-0000-4000-8000-0000000000c1';
const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000a2';
const C = '00000000-0000-4000-8000-0000000000a3';

// The account of a member with what was saved in this post
const withSaved = (user, body) => {
  const { profile } = user.attributes;
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: {
        ...profile,
        privateData: { ...profile.privateData, ...body.privateData },
        metadata: { ...profile.metadata, ...body.metadata },
      },
    },
  };
};

// The cart notes a post saved. Fails when they are where everyone can read them.
const savedIn = body => {
  expectMemberNotesPrivate(body, [A, B, C, 'seen', 'sent', 'lastAt']);
  return body.privateData[CART_KEY];
};

const memberWith = (id, { cart = [], notes, off, ...attributes } = {}) => ({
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
      privateData: { cart, ...(off ? { [OFF_KEY]: { cart: true } } : {}) },
      metadata: {},
    },
  },
});
const member = (id, { notes, ...rest } = {}) => {
  const user = memberWith(id, rest);
  return notes ? withSaved(user, noteChanges(user, { [CART_KEY]: notes }, env)) : user;
};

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

  it('reads notes from before they were kept private, and an email that was off stays off', () => {
    const user = member(BUYER, { cart: [A, B] });
    user.attributes.profile.metadata = { [CART_KEY]: { seen: { [A]: hoursAgo(24) } } };
    expect(planFor(user, NOW, undefined, env).due).toEqual([A]);
    user.attributes.profile.metadata[OFF_KEY] = { cart: true };
    expect(planFor(user, NOW, undefined, env)).toEqual({ skip: 'unsubscribed' });
    // Also when only one of the two places says off
    user.attributes.profile.privateData[OFF_KEY] = { cart: false };
    expect(planFor(user, NOW, undefined, env)).toEqual({ skip: 'unsubscribed' });
  });

  it('starts the 24 hours again when a member changed their notes', () => {
    const user = member(BUYER, { cart: [A], notes: { seen: {}, sent: { [A]: hoursAgo(72) } } });
    user.attributes.profile.privateData[CART_KEY] = { seen: { [A]: hoursAgo(72) }, sent: {} };
    expect(planFor(user, NOW)).toMatchObject({ stamp: true, due: [], sent: {} });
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
    const user = profile => ({ id: BUYER, attributes: { profile } });
    const saved = off => user({ privateData: { [OFF_KEY]: off } });
    expect(isOff(user({}), 'cart')).toBe(false);
    expect(isOff(saved({ cart: true }), 'cart')).toBe(true);
    expect(isOff(user({ metadata: { [OFF_KEY]: { cart: true } } }), 'cart')).toBe(true);
    expect(offUpdate(saved({ news: true }), 'cart', true)).toEqual({
      privateData: { [OFF_KEY]: { news: true, cart: true } },
      metadata: { [OFF_KEY]: null },
    });
    expect(offUpdate(saved({ cart: true }), 'cart', false)).toEqual({
      privateData: { [OFF_KEY]: { cart: false } },
      metadata: { [OFF_KEY]: null },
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
    // Shop sales is on unless its own setting says false
    expect(email([onSale], { now: NOW }).text).toContain('- Ring, $20.00');
    const salesOn = { ...env, FEATURE_SHOP_SALES_ENABLED: 'true' };
    expect(email([onSale], { env: salesOn, now: NOW }).text).toContain('- Ring, $20.00');
    // The sale is over: the listing's own price
    const later = new Date('2026-12-20T18:00:00.000Z');
    expect(email([onSale], { env: salesOn, now: later }).text).toContain('- Ring, $25.00');
    // Shop sales is switched off: the listing's own price
    const salesOff = { ...env, FEATURE_SHOP_SALES_ENABLED: 'false' };
    expect(email([onSale], { env: salesOff, now: NOW }).text).toContain('- Ring, $25.00');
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
    return { client, sender, posts, sent, members };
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
    expect(w.posts).toHaveLength(1);
    expect(w.posts[0]).toMatchObject({ path: 'users/update_profile', body: { id: BUYER } });
    expect(savedIn(w.posts[0].body)).toEqual({
      seen: { [B]: hoursAgo(3) },
      sent: { [A]: NOW.toISOString() },
      lastAt: NOW.toISOString(),
    });
    // The next look can read them
    const next = withSaved(w.members[0], w.posts[0].body);
    expect(readNote(next, CART_KEY, env).value).toEqual(savedIn(w.posts[0].body));
  });

  it('only notes the time for an item it sees for the first time', async () => {
    const w = world({ members: [member(BUYER, { cart: [A] })], listings: [listing(A)] });
    const counts = await look(w);
    expect(counts).toMatchObject({ carts: 1, seen: 1, emailed: 0 });
    expect(w.sent).toEqual([]);
    expect(savedIn(w.posts[0].body)).toEqual({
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
    expect(Object.keys(savedIn(w.posts[0].body).sent).sort()).toEqual([A, B, C]);
    expect(savedIn(w.posts[0].body)).not.toHaveProperty('lastAt');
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
    const saved = savedIn(w.posts[0].body);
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

  it('stops when the email service reaches its limit, and keeps those buyers for later', async () => {
    const THIRD = '00000000-0000-4000-8000-0000000000b3';
    const buyers = [BUYER, OTHER, THIRD].map(id =>
      member(id, { cart: [A], notes: { seen: { [A]: hoursAgo(25) } } })
    );
    const w = world({ members: buyers, listings: [listing(A)] });
    w.sender.send = jest
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, status: 429, notSent: true, stop: 'quota' });
    const counts = await look(w);
    expect(counts).toMatchObject({ emailed: 1, failed: 0, heldForNextLook: 2, halted: 'quota' });
    // The third buyer was not tried at all
    expect(w.sender.send).toHaveBeenCalledTimes(2);
    // The second buyer's note was taken back: the item is still waiting, not "sent"
    const notesOfSecond = w.posts.filter(post => post.body.id === OTHER);
    expect(notesOfSecond).toHaveLength(2);
    const last = savedIn(notesOfSecond[1].body);
    expect(last.sent[A]).toBeUndefined();
    expect(last.seen[A]).toBe(hoursAgo(25));
    expect(last.lastAt).toBeUndefined();
    // The first buyer's note stays
    const first = savedIn(w.posts.find(post => post.body.id === BUYER).body);
    expect(first.sent[A]).toBe(NOW.toISOString());
  });

  it('keeps the note when one email is refused for good, so there is never a second one', async () => {
    const buyers = [BUYER, OTHER].map(id =>
      member(id, { cart: [A], notes: { seen: { [A]: hoursAgo(25) } } })
    );
    const w = world({ members: buyers, listings: [listing(A)] });
    w.sender.send = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 422, notSent: true, stop: null })
      .mockResolvedValueOnce({ ok: true });
    const counts = await look(w);
    expect(counts).toMatchObject({ emailed: 1, failed: 1, halted: null });
    expect(w.posts.filter(post => post.body.id === BUYER)).toHaveLength(1);
  });

  it('gives every email a key, so asking the service twice never sends it twice', async () => {
    const w = world({
      members: [member(BUYER, { cart: [A], notes: { seen: { [A]: hoursAgo(25) } } })],
      listings: [listing(A)],
    });
    await look(w);
    expect(w.sent[0].idempotencyKey).toBe(`capeswap-cart-${BUYER}-${NOW.getTime()}`);
  });
});

describe('Cart reminder: sending through Resend', () => {
  const resendEnv = {
    ...env,
    CAPESWAP_EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 're_test_secret_key',
    CAPESWAP_EMAIL_FROM: 'CapeSwap <hello@send.capeswap.test>',
    CAPESWAP_EMAIL_POSTAL_ADDRESS: 'CapeSwap, 1 Main St, Austin, TX',
  };
  const answer = (status, body = {}, headers = {}) => ({
    status,
    json: async () => body,
    headers: { get: name => headers[name.toLowerCase()] || null },
  });
  const message = {
    to: 'sam@example.test',
    subject: 'An item is still in your CapeSwap cart',
    text: 'Hi Sam,',
    html: '<p>Hi Sam,</p>',
    headers: unsubscribeHeaders(ROOT, BUYER, 'cart', env),
    idempotencyKey: 'capeswap-cart-b1-1',
  };
  let logged;
  beforeEach(() => {
    logged = jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    logged.mockRestore();
  });
  const senderWith = (transport, pause = jest.fn(async () => {})) => ({
    sender: createSender(resendEnv, { transport, pause }),
    pause,
  });

  it('needs the key, the sender and the postal address, and never shows the key', () => {
    const transport = jest.fn();
    expect(createSender(resendEnv, { transport }).name).toBe('resend');
    ['RESEND_API_KEY', 'CAPESWAP_EMAIL_FROM', 'CAPESWAP_EMAIL_POSTAL_ADDRESS'].forEach(name => {
      expect(createSender({ ...resendEnv, [name]: '' }, { transport })).toBe(null);
    });
    const settings = emailSettings(resendEnv);
    expect(settings).toMatchObject({ provider: 'resend', providerLabel: 'Resend', keySet: true });
    expect(JSON.stringify(settings)).not.toContain('re_test_secret_key');
    expect(emailSettings({ ...resendEnv, RESEND_API_KEY: ' ' }).keySet).toBe(false);
    // A name that is not a service is never taken for one
    expect(createSender({ ...resendEnv, CAPESWAP_EMAIL_PROVIDER: 'constructor' })).toBe(null);
    expect(emailSettings({ CAPESWAP_EMAIL_PROVIDER: 'constructor' }).unknownProvider).toBe(true);
  });

  it('posts one email the way Resend asks, with the unsubscribe headers', async () => {
    const transport = jest.fn(async () => answer(200, { id: 'abc' }));
    const { sender } = senderWith(transport);
    expect(await sender.send(message)).toEqual({ ok: true });
    const [url, options] = transport.mock.calls[0];
    expect(url).toBe(RESEND_URL);
    expect(url).toBe('https://api.resend.com/emails');
    expect(options.method).toBe('POST');
    expect(options.headers).toMatchObject({
      Authorization: 'Bearer re_test_secret_key',
      'Content-Type': 'application/json',
      'User-Agent': 'capeswap-web/1.0',
      'Idempotency-Key': 'capeswap-cart-b1-1',
    });
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({
      from: 'CapeSwap <hello@send.capeswap.test>',
      to: ['sam@example.test'],
      subject: 'An item is still in your CapeSwap cart',
      text: 'Hi Sam,',
      html: '<p>Hi Sam,</p>',
    });
    expect(body.headers['List-Unsubscribe']).toMatch(/^<https:\/\/capeswap\.test\/api\//);
    expect(body.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('says to stop at the daily or monthly limit, without asking twice', async () => {
    const transport = jest.fn(async () =>
      answer(429, { name: 'daily_quota_exceeded', message: 'You have exceeded your daily quota.' })
    );
    const { sender, pause } = senderWith(transport);
    expect(await sender.send(message)).toMatchObject({
      ok: false,
      status: 429,
      error: 'daily_quota_exceeded',
      notSent: true,
      stop: 'quota',
    });
    expect(transport).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
    expect(resendRefusal(429, 'monthly_quota_exceeded').stop).toBe('quota');
  });

  it('waits and asks once more when Resend says "too fast"', async () => {
    const transport = jest
      .fn()
      .mockResolvedValueOnce(answer(429, { name: 'rate_limit_exceeded' }, { 'retry-after': '2' }))
      .mockResolvedValueOnce(answer(200, { id: 'abc' }));
    const { sender, pause } = senderWith(transport);
    expect(await sender.send(message)).toEqual({ ok: true });
    expect(pause).toHaveBeenCalledWith(2000);
    // Still too fast the second time: stop this look
    const busy = jest.fn(async () => answer(429, { name: 'rate_limit_exceeded' }));
    const second = senderWith(busy);
    expect(await second.sender.send(message)).toMatchObject({ notSent: true, stop: 'rate' });
    expect(busy).toHaveBeenCalledTimes(2);
  });

  it('says the set-up is wrong for a bad key or a sender Resend has not verified', async () => {
    const transport = jest.fn(async () =>
      answer(403, {
        name: 'validation_error',
        message: 'The capeswap.test domain is not verified.',
      })
    );
    const { sender } = senderWith(transport);
    expect(await sender.send(message)).toMatchObject({
      ok: false,
      notSent: true,
      stop: 'setup',
      detail: 'The capeswap.test domain is not verified.',
    });
    expect(resendRefusal(401, 'missing_api_key')).toEqual({ notSent: true, stop: 'setup' });
    // One email refused for itself: carry on with the others
    expect(resendRefusal(422, 'missing_required_field')).toEqual({ notSent: true, stop: null });
  });

  it('asks again with the same key when nobody knows whether the email went out', async () => {
    const transport = jest
      .fn()
      .mockResolvedValueOnce(answer(500, { name: 'application_error' }))
      .mockResolvedValueOnce(answer(200, { id: 'abc' }));
    const { sender } = senderWith(transport);
    expect(await sender.send(message)).toEqual({ ok: true });
    expect(transport.mock.calls[1][1].headers['Idempotency-Key']).toBe('capeswap-cart-b1-1');

    // Without a key a second try could send a second email: it is not made
    const down = jest.fn(async () => {
      throw new Error('network');
    });
    const noKey = senderWith(down);
    const { idempotencyKey, ...withoutKey } = message;
    expect(await noKey.sender.send(withoutKey)).toMatchObject({
      ok: false,
      error: 'no-answer',
      notSent: false,
      stop: null,
    });
    expect(down).toHaveBeenCalledTimes(1);
  });

  it('writes no address, name or key to the server log', async () => {
    const transport = jest.fn(async () => answer(403, { name: 'validation_error', message: 'no' }));
    const { sender } = senderWith(transport);
    await sender.send(message);
    const lines = logged.mock.calls.map(call => call.join(' ')).join('\n');
    expect(lines).toContain('send-failed');
    expect(lines).not.toContain('re_test_secret_key');
    expect(lines).not.toContain('sam@example.test');
    expect(lines).not.toContain('Hi Sam');
  });
});

describe('Cart reminder while buying is closed (CapeSwap launch switch, LAUNCH_MODE)', () => {
  const { startCartReminder } = require('./job');
  const { setIntegrationClientForTests } = require('../capeswapIntegration');
  const ready = { FEATURE_CART_REMINDER_ENABLED: 'true', CAPESWAP_EMAIL_PROVIDER: 'log' };
  let client;
  let handle;

  beforeEach(() => {
    client = { get: jest.fn(async () => ({ data: [], meta: { totalPages: 1 } })), post: jest.fn() };
    setIntegrationClientForTests(client);
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    if (handle) {
      handle.stop();
      handle = null;
    }
    setIntegrationClientForTests(null);
    console.log.mockRestore();
  });

  it('looks at no cart and sends nothing while buying is closed (also with no setting)', async () => {
    handle = startCartReminder({ ...ready, LAUNCH_MODE: 'sellers_only' });
    expect(await handle.runNow()).toBe(null);
    handle.stop();
    handle = startCartReminder({ ...ready });
    expect(await handle.runNow()).toBe(null);
    expect(client.get).not.toHaveBeenCalled();
    const lines = console.log.mock.calls.map(([line]) => `${line}`);
    expect(lines.some(line => line.includes('"reason":"buying-closed"'))).toBe(true);
  });

  it('looks at the carts as before once buying is open', async () => {
    handle = startCartReminder({ ...ready, LAUNCH_MODE: 'open' });
    await handle.runNow();
    expect(client.get).toHaveBeenCalled();
  });
});
