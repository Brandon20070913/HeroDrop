/**
 * CapeSwap alerts (Build 7, switch ALERTS): finding listings for the members who wait for
 * them, and the emails, with a fake Sharetribe and a fake email service.
 */
const core = require('../../../src/util/capeswapAlertsCore');
const { OFF_KEY } = require('../capeswapEmail/unsubscribe');
const { createAlerts, readEvents, buyableNow } = require('./index');
const { buildAlertsEmail } = require('./email');

const SELLER = '00000000-0000-4000-8000-0000000000c1';
const ANN = '00000000-0000-4000-8000-0000000000b1';
const BEN = '00000000-0000-4000-8000-0000000000b2';
const L1 = '00000000-0000-4000-8000-0000000000a1';
const L2 = '00000000-0000-4000-8000-0000000000a2';
const L3 = '00000000-0000-4000-8000-0000000000a3';
// More listings, by number
const listingId = i => `00000000-0000-4000-8000-0000000001${`${i}`.padStart(2, '0')}`;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const T0 = Date.parse('2026-12-17T10:00:00.000Z');
const ROOT = 'https://capeswap.test';
const ADDRESS = '1 Sample Street, Sample City, CA 90000';

const at = ms => new Date(ms).toISOString();

const member = (
  id,
  privateData = {},
  { email = `${id.slice(-2)}@example.test`, more = {}, metadata } = {}
) => ({
  id,
  attributes: {
    email,
    emailVerified: true,
    banned: false,
    deleted: false,
    ...more,
    profile: { firstName: 'Sam', privateData, ...(metadata ? { metadata } : {}) },
  },
});

const searchAlert = (id, keywords, more = {}) => ({
  id,
  kind: 'search',
  label: keywords,
  query: { keywords },
  at: at(T0 - DAY),
  paused: false,
  ...more,
});

const saved = (...alerts) => ({ [core.ALERTS_KEY]: { saved: alerts } });

const item = (title, more = {}) => ({
  authorId: SELLER,
  stock: 1,
  attributes: {
    title,
    description: '',
    state: 'published',
    deleted: false,
    price: { amount: 6000, currency: 'USD' },
    publicData: {},
    metadata: {},
    ...more,
  },
});

/**
 * A small Sharetribe: members and listings in memory, with the plain text IDs the real
 * Integration API answers with.
 */
const world = ({ users = [], listings = {} } = {}) => {
  const people = users.reduce((all, u) => ({ ...all, [u.id]: u }), {});
  const posts = [];
  const notFound = () => Object.assign(new Error('not found'), { status: 404 });
  const client = {
    get: jest.fn(async (path, query) => {
      if (path === 'users/query') {
        return { data: Object.values(people), meta: { totalPages: 1 } };
      }
      if (path === 'users/show') {
        if (!people[query.id]) {
          throw notFound();
        }
        return { data: people[query.id] };
      }
      if (path === 'listings/show') {
        const listing = listings[query.id];
        if (!listing) {
          throw notFound();
        }
        return {
          data: {
            id: query.id,
            attributes: listing.attributes,
            relationships: {
              currentStock: { data: { id: `stock-${query.id}`, type: 'stock' } },
              author: { data: { id: listing.authorId, type: 'user' } },
            },
          },
          included: [
            { id: `stock-${query.id}`, type: 'stock', attributes: { quantity: listing.stock } },
          ],
        };
      }
      throw new Error(`unexpected read: ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      if (path === 'users/update_profile') {
        const user = people[body.id];
        user.attributes.profile.privateData = {
          ...user.attributes.profile.privateData,
          ...body.privateData,
        };
      }
      return { data: {} };
    }),
  };
  return {
    client,
    posts,
    people,
    listings,
    alertsOf: id => core.alertsOf(people[id].attributes.profile.privateData),
  };
};

const fakeSender = (answer = { ok: true }, { dryRun = false } = {}) => ({
  dryRun,
  send: jest.fn(async () => answer),
});

const setup = ({ users, listings, sender = fakeSender(), start = T0 } = {}) => {
  const w = world({ users, listings });
  const clock = { now: start };
  const logs = [];
  const alerts = createAlerts({
    client: w.client,
    sender,
    env: {},
    now: () => clock.now,
    rootUrl: ROOT,
    postalAddress: ADDRESS,
    log: entry => logs.push(entry),
  });
  return { ...w, alerts, sender, clock, logs, handler: alerts.createHandler() };
};

const created = (id, when = T0) => ({
  attributes: {
    eventType: 'listing/created',
    resourceId: id,
    createdAt: at(when),
    resource: { id, attributes: { state: 'published' } },
  },
});

const updated = (id, now, before, when = T0) => ({
  attributes: {
    eventType: 'listing/updated',
    resourceId: id,
    createdAt: at(when),
    resource: { id, attributes: { state: 'published', ...now } },
    previousValues: { attributes: before },
  },
});

describe('what the events say', () => {
  it('counts a new, an approved and a reopened listing as listed', () => {
    const events = [
      created(L1),
      updated(L2, {}, { state: 'pendingApproval' }),
      updated('l3', {}, { state: 'draft' }),
      updated('l4', {}, { state: 'closed' }),
      {
        attributes: {
          eventType: 'listing/created',
          resourceId: 'l5',
          resource: { attributes: { state: 'draft' } },
        },
      },
    ];
    expect(readEvents(events)).toEqual({ live: [L1, L2, 'l3', 'l4'], changes: [] });
  });

  it('sees a price drop of 5 percent or more on a live listing', () => {
    const price = amount => ({ amount, currency: 'USD' });
    const { live, changes } = readEvents([
      updated(L1, { price: price(9000) }, { price: price(10000) }),
      updated(L2, { price: price(9800) }, { price: price(10000) }),
      updated('l3', { price: price(12000) }, { price: price(10000) }),
    ]);
    expect(live).toEqual([]);
    expect(changes).toEqual([{ id: L1, reason: 'drop', at: at(T0), before: 10000 }]);
  });

  it('sees a private price for the hearts, once, when it is sent', () => {
    const mark = sentAt => ({ capeswapHeartsOffer: { sentAt, until: at(T0 + 2 * DAY) } });
    expect(
      readEvents([
        updated(L1, { metadata: mark(at(T0)) }, { metadata: { capeswapHeartsOffer: null } }),
      ]).changes
    ).toEqual([{ id: L1, reason: 'offer', at: at(T0) }]);
    // Another change of the listing's notes says nothing new
    expect(
      readEvents([updated(L1, { metadata: mark(at(T0)) }, { metadata: { capeswapStats: null } })])
        .changes
    ).toEqual([]);
    // The private price ended
    expect(readEvents([updated(L1, { metadata: {} }, { metadata: mark(at(T0)) })]).changes).toEqual(
      []
    );
  });

  it('sees a hold that ended, not one that started or moved', () => {
    const hold = until => ({ capeswapOfferHold: { until } });
    expect(
      readEvents([updated(L1, { metadata: {} }, { metadata: hold(at(T0 + DAY)) })]).changes
    ).toEqual([{ id: L1, reason: 'back', at: at(T0) }]);
    expect(
      readEvents([
        updated(L1, { metadata: hold(at(T0 + DAY)) }, { metadata: { capeswapOfferHold: null } }),
      ]).changes
    ).toEqual([]);
    expect(
      readEvents([
        updated(L1, { metadata: hold(at(T0 + 2 * DAY)) }, { metadata: hold(at(T0 + DAY)) }),
      ]).changes
    ).toEqual([]);
  });
});

describe('can it be bought right now', () => {
  it('says no to a sold, closed, held or reviewed listing', () => {
    expect(buyableNow({ ...item('Ring'), id: L1 }, T0)).toEqual({ ok: true, mature: false });
    expect(buyableNow({ ...item('Ring'), id: L1, stock: 0 }, T0).ok).toBe(false);
    expect(buyableNow({ ...item('Ring', { state: 'closed' }), id: L1 }, T0).ok).toBe(false);
    expect(
      buyableNow(
        { ...item('Ring', { metadata: { capeswapOfferHold: { until: at(T0 + HOUR) } } }), id: L1 },
        T0
      ).ok
    ).toBe(false);
    expect(
      buyableNow({ ...item('Ring', { metadata: { inHandBlock: true } }), id: L1 }, T0).ok
    ).toBe(false);
    expect(buyableNow(null, T0).ok).toBe(false);
  });

  it('marks a mature listing, so Family Mode members are not told', () => {
    expect(buyableNow({ ...item('Ring', { publicData: { mature: true } }), id: L1 }, T0)).toEqual({
      ok: true,
      mature: true,
    });
    expect(
      buyableNow({ ...item('Ring', { publicData: { mature: true } }), id: L1, stock: 0 }, T0).ok
    ).toBe(false);
  });
});

describe('a new listing', () => {
  it('is written down for the member whose alert it fits, and emailed right away', async () => {
    const t = setup({
      users: [
        member(ANN, saved(searchAlert('aaaaaaaa01', 'lego toothless'))),
        member(BEN, saved(searchAlert('bbbbbbbb01', 'batman'))),
      ],
      listings: { [L1]: item('LEGO Icons Toothless 10375') },
    });
    expect(await t.handler.handle([created(L1)])).toEqual({});

    expect(t.alertsOf(ANN).matches).toEqual([
      { k: 'a:aaaaaaaa01', l: L1, r: 'new', t: at(T0), m: 1 },
    ]);
    expect(t.alertsOf(BEN).matches).toEqual([]);
    expect(t.sender.send).toHaveBeenCalledTimes(1);
    const email = t.sender.send.mock.calls[0][0];
    expect(email.to).toBe('b1@example.test');
    expect(email.subject).toBe('A new find from your CapeSwap alerts');
    expect(email.text).toContain('For your alert: lego toothless');
    expect(email.text).toContain('LEGO Icons Toothless 10375, $60.00');
    expect(email.text).toContain(`${ROOT}/l/lego-icons-toothless-10375/${L1}`);
    expect(email.idempotencyKey).toBe(`capeswap-alerts-${ANN}-${T0}`);
  });

  it('is never written or emailed twice when the same event is read again', async () => {
    const t = setup({
      users: [member(ANN, saved(searchAlert('aaaaaaaa01', 'lego')))],
      listings: { [L1]: item('LEGO Toothless') },
    });
    await t.handler.handle([created(L1)]);
    const writes = t.posts.length;
    t.clock.now = T0 + 2 * DAY;
    await t.handler.handle([created(L1)]);
    await t.handler.handle([updated(L1, {}, { state: 'closed' })]);
    expect(t.posts).toHaveLength(writes);
    expect(t.sender.send).toHaveBeenCalledTimes(1);
    expect(t.alertsOf(ANN).matches).toHaveLength(1);
  });

  it('is not told to its own seller, for a paused alert, or about itself', async () => {
    const t = setup({
      users: [
        member(SELLER, saved(searchAlert('aaaaaaaa01', 'lego'))),
        member(ANN, saved(searchAlert('bbbbbbbb01', 'lego', { paused: true }))),
        member(
          BEN,
          saved({
            id: 'cccccccc01',
            kind: 'item',
            label: 'LEGO Toothless',
            number: '10375',
            category: null,
            key: null,
            words: 'lego toothless',
            from: L1,
            at: at(T0),
            paused: false,
          })
        ),
      ],
      listings: { [L1]: item('LEGO Toothless', { publicData: { itemNumber: '10375' } }) },
    });
    await t.handler.handle([created(L1)]);
    expect(t.posts).toEqual([]);
    expect(t.sender.send).not.toHaveBeenCalled();
  });

  it('fits "another one" of a sold item and a wish', async () => {
    const t = setup({
      users: [
        member(
          ANN,
          saved({
            id: 'cccccccc01',
            kind: 'item',
            label: 'LEGO Toothless',
            number: '10375',
            category: null,
            key: null,
            words: 'lego toothless',
            from: L2,
            at: at(T0),
            paused: false,
          })
        ),
        member(BEN, {
          wishlist: [
            {
              id: 'wish-1',
              title: 'Toothless',
              category: null,
              maxPrice: { amount: 7000, currency: 'USD' },
            },
          ],
        }),
      ],
      listings: { [L1]: item('LEGO Toothless', { publicData: { itemNumber: '10375' } }) },
    });
    await t.handler.handle([created(L1)]);
    expect(t.alertsOf(ANN).matches.map(m => m.k)).toEqual(['a:cccccccc01']);
    expect(t.alertsOf(BEN).matches.map(m => m.k)).toEqual(['w:wish-1']);
    expect(t.sender.send.mock.calls[1][0].text).toContain('For your wish: Toothless');
  });

  it('is told to nobody while it cannot be bought, or while its checks have not run', async () => {
    const users = [member(ANN, saved(searchAlert('aaaaaaaa01', 'lego')))];
    const soldOut = setup({ users, listings: { [L1]: { ...item('LEGO Toothless'), stock: 0 } } });
    await soldOut.handler.handle([created(L1)]);
    expect(soldOut.posts).toEqual([]);

    const unchecked = setup({
      users: [member(ANN, saved(searchAlert('aaaaaaaa01', 'lego')))],
      listings: { [L1]: item('LEGO Toothless') },
    });
    await unchecked.alerts
      .createHandler({ uncheckedIds: () => [L1.toUpperCase()] })
      .handle([created(L1)]);
    expect(unchecked.posts).toEqual([]);
  });

  it('keeps a mature listing from a member who uses Family Mode', async () => {
    const t = setup({
      users: [
        member(ANN, { ...saved(searchAlert('aaaaaaaa01', 'horror')), familyMode: true }),
        member(BEN, saved(searchAlert('bbbbbbbb01', 'horror'))),
      ],
      listings: { [L1]: item('Horror comic', { publicData: { mature: true } }) },
    });
    await t.handler.handle([created(L1)]);
    expect(t.alertsOf(ANN).matches).toEqual([]);
    expect(t.alertsOf(BEN).matches).toHaveLength(1);
  });

  it('asks the watcher to come back when Sharetribe fails', async () => {
    const t = setup({
      users: [member(ANN, saved(searchAlert('aaaaaaaa01', 'lego')))],
      listings: { [L1]: item('LEGO Toothless') },
    });
    t.client.post.mockRejectedValueOnce(Object.assign(new Error('slow'), { status: 503 }));
    expect(await t.handler.handle([created(L1)])).toEqual({ failed: 1 });
    // The next look does the work
    expect(await t.handler.handle([created(L1)])).toEqual({});
    expect(t.sender.send).toHaveBeenCalledTimes(1);
  });
});

describe('a hearted listing', () => {
  const hearts = { favorites: [L1.toUpperCase()] };
  const price = amount => ({ amount, currency: 'USD' });

  it('tells its hearts about a price drop, with the new price', async () => {
    const t = setup({
      users: [member(ANN, hearts), member(BEN, {}), member(SELLER, hearts)],
      listings: { [L1]: item('LEGO Toothless', { price: price(5400) }) },
    });
    await t.handler.handle([updated(L1, { price: price(5400) }, { price: price(6000) })]);
    expect(t.alertsOf(ANN).matches).toEqual([
      { k: `h:${L1}`, l: L1, r: 'drop', t: at(T0), p: 5400, m: 1 },
    ]);
    expect(t.sender.send).toHaveBeenCalledTimes(1);
    const email = t.sender.send.mock.calls[0][0];
    expect(email.text).toContain('From your hearts');
    expect(email.text).toContain('Price drop: LEGO Toothless, now $54.00');
  });

  it('says nothing when the price went back up before the look', async () => {
    const t = setup({
      users: [member(ANN, hearts)],
      listings: { [L1]: item('LEGO Toothless', { price: price(6000) }) },
    });
    await t.handler.handle([updated(L1, { price: price(5400) }, { price: price(6000) })]);
    expect(t.posts).toEqual([]);
  });

  it('tells its hearts about the seller’s private price, without the price', async () => {
    const mark = { capeswapHeartsOffer: { sentAt: at(T0), until: at(T0 + 2 * DAY) } };
    const t = setup({
      users: [member(ANN, hearts)],
      listings: { [L1]: item('LEGO Toothless', { metadata: mark }) },
    });
    await t.handler.handle([
      updated(L1, { metadata: mark }, { metadata: { capeswapHeartsOffer: null } }),
    ]);
    expect(t.alertsOf(ANN).matches[0].r).toBe('offer');
    const email = t.sender.send.mock.calls[0][0];
    expect(email.text).toContain(
      'Private price from the seller: LEGO Toothless. Open the listing to see it.'
    );
  });

  it('tells its hearts when a hold ended and it can be bought again', async () => {
    const before = { metadata: { capeswapOfferHold: { until: at(T0 + HOUR) } } };
    const back = setup({
      users: [member(ANN, hearts)],
      listings: { [L1]: item('LEGO Toothless') },
    });
    await back.handler.handle([updated(L1, { metadata: {} }, before)]);
    expect(back.alertsOf(ANN).matches[0].r).toBe('back');
    expect(back.sender.send.mock.calls[0][0].text).toContain(
      'For sale again: LEGO Toothless, $60.00'
    );

    // The hold ended because the buyer paid: it is sold
    const sold = setup({
      users: [member(ANN, hearts)],
      listings: { [L1]: { ...item('LEGO Toothless'), stock: 0 } },
    });
    await sold.handler.handle([updated(L1, { metadata: {} }, before)]);
    expect(sold.posts).toEqual([]);
  });
});

describe('how often emails go out', () => {
  const two = () =>
    setup({
      users: [
        member(ANN, saved(searchAlert('aaaaaaaa01', 'lego'), searchAlert('bbbbbbbb01', 'batman'))),
      ],
      listings: {
        [L1]: item('LEGO Toothless'),
        [L2]: item('LEGO Castle'),
        [L3]: item('Batman figure'),
      },
    });

  it('sends the first find right away, then one email a day for each alert', async () => {
    const t = two();
    await t.handler.handle([created(L1)]);
    expect(t.sender.send).toHaveBeenCalledTimes(1);

    // An hour later: another find for the same alert waits
    t.clock.now = T0 + HOUR;
    await t.handler.handle([created(L2)]);
    expect(t.sender.send).toHaveBeenCalledTimes(1);
    expect(t.alertsOf(ANN).matches).toHaveLength(2);
    expect(await t.alerts.sweep()).toEqual({ waiting: 1 });

    // A first find for the other alert goes out at once, without the waiting one
    await t.handler.handle([created(L3)]);
    expect(t.sender.send).toHaveBeenCalledTimes(2);
    expect(t.sender.send.mock.calls[1][0].text).toContain('Batman figure');
    expect(t.sender.send.mock.calls[1][0].text).not.toContain('LEGO Castle');

    // A day after the first email, the waiting find goes out
    t.clock.now = T0 + DAY;
    expect(await t.alerts.sweep()).toEqual({ emailed: 1 });
    expect(t.sender.send).toHaveBeenCalledTimes(3);
    expect(t.sender.send.mock.calls[2][0].text).toContain('LEGO Castle');
    expect(await t.alerts.sweep()).toEqual({});
  });

  it('sends one member at most 3 alert emails a day, and groups the rest', async () => {
    const words = ['lego', 'batman', 'storm', 'beast', 'jean'];
    const t = setup({
      users: [member(ANN, saved(...words.map((w, i) => searchAlert(`aaaaaaaa0${i}`, w))))],
      listings: words.reduce((all, w, i) => ({ ...all, [listingId(i)]: item(`${w} figure`) }), {}),
    });
    for (let i = 0; i < words.length; i += 1) {
      t.clock.now = T0 + i * HOUR;
      await t.handler.handle([created(listingId(i))]);
    }
    expect(t.sender.send).toHaveBeenCalledTimes(3);
    expect(t.alertsOf(ANN).matches.filter(m => m.m !== 1)).toHaveLength(2);

    // A day after the first email there is room for one more: both waiting finds go into it
    t.clock.now = T0 + DAY;
    expect(await t.alerts.sweep()).toEqual({ emailed: 1 });
    const email = t.sender.send.mock.calls[3][0];
    expect(email.subject).toBe('2 new finds from your CapeSwap alerts');
    expect(email.text).toContain('beast figure');
    expect(email.text).toContain('jean figure');
  });

  it('leaves out what was sold while it waited', async () => {
    const t = two();
    await t.handler.handle([created(L1)]);
    t.clock.now = T0 + HOUR;
    await t.handler.handle([created(L2)]);
    t.listings[L2].stock = 0;
    t.clock.now = T0 + DAY;
    expect(await t.alerts.sweep()).toEqual({ stale: 1 });
    expect(t.sender.send).toHaveBeenCalledTimes(1);
    expect(t.alertsOf(ANN).sent).toHaveLength(1);
  });
});

describe('who gets no email', () => {
  const listings = () => ({ [L1]: item('LEGO Toothless') });
  const alertsData = saved(searchAlert('aaaaaaaa01', 'lego'));

  it('shows the find on the Alerts page when there is no email service', async () => {
    const t = setup({ users: [member(ANN, alertsData)], listings: listings(), sender: null });
    await t.handler.handle([created(L1)]);
    expect(t.alertsOf(ANN).matches).toEqual([
      { k: 'a:aaaaaaaa01', l: L1, r: 'new', t: at(T0), m: 1 },
    ]);
    expect(t.alertsOf(ANN).sent).toEqual([]);
    expect(await t.alerts.sweep()).toEqual({});
  });

  it('sends nothing to a member who turned alert emails off, or whose email is not confirmed', async () => {
    const off = setup({
      users: [member(ANN, alertsData, { metadata: { [OFF_KEY]: { alerts: true } } })],
      listings: listings(),
    });
    await off.handler.handle([created(L1)]);
    expect(off.sender.send).not.toHaveBeenCalled();
    expect(off.alertsOf(ANN).matches).toHaveLength(1);

    const unconfirmed = setup({
      users: [member(ANN, alertsData, { more: { emailVerified: false } })],
      listings: listings(),
    });
    await unconfirmed.handler.handle([created(L1)]);
    expect(unconfirmed.sender.send).not.toHaveBeenCalled();
  });

  it('keeps cart reminders and alert emails apart', async () => {
    const t = setup({
      users: [member(ANN, alertsData, { metadata: { [OFF_KEY]: { cart: true } } })],
      listings: listings(),
    });
    await t.handler.handle([created(L1)]);
    expect(t.sender.send).toHaveBeenCalledTimes(1);
  });

  it('sends nothing to a banned member', async () => {
    const t = setup({
      users: [member(ANN, alertsData, { more: { banned: true } })],
      listings: listings(),
    });
    await t.handler.handle([created(L1)]);
    expect(t.posts).toEqual([]);
    expect(t.sender.send).not.toHaveBeenCalled();
  });
});

describe('the email service', () => {
  const start = sender =>
    setup({
      users: [member(ANN, saved(searchAlert('aaaaaaaa01', 'lego')))],
      listings: { [L1]: item('LEGO Toothless') },
      sender,
    });

  it('writes the note before it sends, so a lost answer never sends twice', async () => {
    const sender = fakeSender();
    const t = start(sender);
    sender.send.mockImplementationOnce(async () => {
      expect(t.alertsOf(ANN).sent).toHaveLength(1);
      throw new Error('no answer');
    });
    await t.handler.handle([created(L1)]);
    t.clock.now = T0 + 2 * DAY;
    expect(await t.alerts.sweep()).toEqual({});
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it('takes the note back when the service takes no emails for now, and sends later', async () => {
    const sender = fakeSender();
    sender.send.mockResolvedValueOnce({ ok: false, notSent: true, stop: 'quota' });
    const t = start(sender);
    await t.handler.handle([created(L1)]);
    expect(t.alertsOf(ANN).sent).toEqual([]);
    expect(t.alertsOf(ANN).matches[0].m).toBeUndefined();

    // Nothing is tried while the service is resting
    t.clock.now = T0 + 10 * 60 * 1000;
    expect(await t.alerts.sweep()).toEqual({});
    expect(sender.send).toHaveBeenCalledTimes(1);

    t.clock.now = T0 + HOUR;
    expect(await t.alerts.sweep()).toEqual({ emailed: 1 });
    expect(sender.send).toHaveBeenCalledTimes(2);
  });

  it('counts a practice run like the real thing, and sends no address', async () => {
    const sender = fakeSender({ ok: true, dryRun: true }, { dryRun: true });
    const t = start(sender);
    await t.handler.handle([created(L1)]);
    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(sender.send.mock.calls[0][0].to).toBeUndefined();
    expect(t.alertsOf(ANN).sent).toHaveLength(1);
  });
});

describe('what a member does', () => {
  it('saves a search, tells apart a repeat, and stops at 25', async () => {
    const t = setup({ users: [member(ANN, {})] });
    const first = await t.alerts.add(ANN, {
      kind: 'search',
      query: { keywords: 'lego', sort: 'x' },
      label: 'lego',
    });
    expect(first).toMatchObject({ ok: true, existed: false, count: 1 });
    expect(
      await t.alerts.add(ANN, { kind: 'search', query: { keywords: 'LEGO' }, label: 'again' })
    ).toMatchObject({
      ok: true,
      existed: true,
      id: first.id,
      count: 1,
    });
    expect(t.alertsOf(ANN).saved[0].query).toEqual({ keywords: 'lego' });
    for (let i = 0; i < 24; i += 1) {
      await t.alerts.add(ANN, { kind: 'search', query: { keywords: `word${i}` }, label: '' });
    }
    expect(await t.alerts.add(ANN, { kind: 'search', query: { keywords: 'one more' } })).toEqual({
      problem: 'limit',
    });
    expect(await t.alerts.add(ANN, { kind: 'search', query: { page: 2 } })).toEqual({
      problem: 'nothing',
    });
  });

  it('saves "another one" from the listing itself, and counts it at once', async () => {
    const t = setup({
      users: [member(ANN, {})],
      listings: {
        [L1]: {
          ...item('LEGO Icons Toothless 10375', {
            state: 'closed',
            publicData: { itemNumber: '10375' },
          }),
          stock: 0,
        },
        [L2]: item('Toothless set', { publicData: { itemNumber: '10375' } }),
      },
    });
    // The watcher has looked once, so its memory is filled
    await t.handler.handle([created('l-other')]);
    const made = await t.alerts.add(ANN, { kind: 'item', listingId: L1 });
    expect(made.ok).toBe(true);
    expect(t.alertsOf(ANN).saved[0]).toMatchObject({
      kind: 'item',
      number: '10375',
      from: L1,
      label: 'LEGO Icons Toothless 10375',
    });
    expect(await t.alerts.add(ANN, { kind: 'item', listingId: 'missing' })).toEqual({
      problem: 'nothing',
    });

    const reads = t.client.get.mock.calls.filter(c => c[0] === 'users/query').length;
    await t.handler.handle([created(L2)]);
    expect(t.alertsOf(ANN).matches).toHaveLength(1);
    // No second read of all the members was needed
    expect(t.client.get.mock.calls.filter(c => c[0] === 'users/query')).toHaveLength(reads);
  });

  it('pauses, turns back on and deletes', async () => {
    const t = setup({
      users: [member(ANN, saved(searchAlert('aaaaaaaa01', 'lego')))],
      listings: { [L1]: item('LEGO Toothless') },
    });
    await t.alerts.pause(ANN, 'aaaaaaaa01', true);
    expect(t.alertsOf(ANN).saved[0].paused).toBe(true);
    await t.handler.handle([created(L1)]);
    expect(t.alertsOf(ANN).matches).toEqual([]);
    await t.alerts.pause(ANN, 'aaaaaaaa01', false);
    expect(t.alertsOf(ANN).saved[0].paused).toBe(false);
    expect(await t.alerts.remove(ANN, 'aaaaaaaa01')).toEqual({ ok: true, count: 0 });
    expect(await t.alerts.remove('00000000-0000-4000-8000-00000000dead', 'aaaaaaaa01')).toEqual({
      problem: 'gone',
    });
  });

  it('keeps one member’s changes in order when they come at the same time', async () => {
    const t = setup({ users: [member(ANN, {})] });
    await Promise.all(
      ['lego', 'batman', 'storm'].map(w =>
        t.alerts.add(ANN, { kind: 'search', query: { keywords: w } })
      )
    );
    expect(t.alertsOf(ANN).saved.map(a => a.query.keywords)).toEqual(['lego', 'batman', 'storm']);
  });
});

describe('the email', () => {
  const find = (title, r = 'new') => ({
    match: { k: 'a:aaaaaaaa01', l: L1, r, t: at(T0) },
    listing: { id: L1, ...item(title) },
  });
  const build = (groups, more = {}) =>
    buildAlertsEmail({
      rootUrl: ROOT,
      userId: ANN,
      firstName: 'Ann',
      groups,
      postalAddress: ADDRESS,
      env: {},
      ...more,
    });

  it('has the unsubscribe link, the one-click headers and the mailing address', () => {
    const email = build([{ kind: 'alert', label: 'lego', finds: [find('LEGO Toothless')] }]);
    expect(email.text).toContain('Hi Ann,');
    expect(email.text).toMatch(
      new RegExp(`Stop alert emails: ${ROOT}/email-settings\\?u=${ANN}&l=alerts&t=[0-9a-f]{32}`)
    );
    expect(email.text).toContain(ADDRESS);
    expect(email.html).toContain(ADDRESS);
    expect(email.text).toContain(`See your alerts: ${ROOT}/account/alerts`);
    expect(email.headers['List-Unsubscribe']).toMatch(
      /^<https:\/\/capeswap\.test\/api\/capeswap\/email\/unsubscribe\?u=.*&l=alerts&t=[0-9a-f]{32}>$/
    );
    expect(email.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('never prints a title that carries contact details', () => {
    const email = build([
      {
        kind: 'alert',
        label: 'lego',
        finds: [
          find('LEGO Toothless call 310-555-0142'),
          find('LEGO set, email me at seller@example.com'),
        ],
      },
    ]);
    expect(email.text).not.toContain('310');
    expect(email.text).not.toContain('seller@example.com');
    expect(email.html).not.toContain('310-555');
    expect(email.text).toContain('A listing on CapeSwap, $60.00');
    expect(email.text).toContain(`${ROOT}/l/item/${L1}`);
  });

  it('names no seller', () => {
    const email = build([{ kind: 'hearts', label: '', finds: [find('LEGO Toothless', 'back')] }]);
    expect(email.text).not.toContain(SELLER);
    expect(email.html).not.toContain(SELLER);
  });

  it('keeps what a member typed from becoming part of the page', () => {
    const email = build([
      { kind: 'alert', label: '<b>"lego"</b>', finds: [find('LEGO <script>')] },
    ]);
    expect(email.html).toContain('&lt;b&gt;&quot;lego&quot;&lt;/b&gt;');
    expect(email.html).not.toContain('<script>');
  });

  it('names 8 listings at most and says how many more there are', () => {
    const finds = Array.from({ length: 11 }, (_, i) => find(`LEGO set ${i}`));
    const email = build([{ kind: 'alert', label: 'lego', finds }]);
    expect(email.itemCount).toBe(8);
    expect(email.subject).toBe('11 new finds from your CapeSwap alerts');
    expect(email.text).toContain('And 3 more on your Alerts page.');
    expect(email.text).not.toContain('LEGO set 8');
  });
});
