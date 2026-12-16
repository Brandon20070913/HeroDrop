/**
 * CapeSwap labels, seller pays (December 16, 2026): what a seller owes, with a fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { fetchSellerSales } = require('../api-util/capeswapLabels/owed');
const { LABELS_LINE_CODE } = require('../../src/util/capeswapLabelsOwedCore');
const labels = require('./capeswapLabels');

const ENV = {
  CAPESWAP_LABELS_ENABLED: 'true',
  CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: 'true',
  SHIPPO_API_TOKEN: 'shippo_test_0123456789abcdef',
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret',
};

const TX = '00000000-0000-4000-8000-0000000000f1';
const LATER = '00000000-0000-4000-8000-0000000000f2';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000a9';

const fakeRes = () => {
  const res = { statusCode: null, body: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = () => res;
  res.json = body => {
    res.body = body;
    return res;
  };
  res.end = () => res;
  return res;
};

const withLabel = costCents => ({
  capeswapLabel: {
    labelId: 'lbl_1',
    carrier: 'usps',
    service: 'Ground Advantage',
    trackingNumber: '9400100000000000000000',
    costCents,
    boughtAt: '2026-12-16T08:00:00.000Z',
  },
});

const order = (id, { seller = SELLER, metadata = {}, lineItems = [] } = {}) => ({
  id,
  type: 'transaction',
  attributes: { metadata, lineItems },
  relationships: { provider: { data: { id: seller, type: 'user' } } },
});

const sharetribe = ({ shown, sales, totalPages = 1 }) => {
  const client = {
    get: jest.fn(async (path, query) => {
      if (path === 'transactions/show') {
        return { data: shown };
      }
      if (path === 'transactions/query') {
        return { data: sales, meta: { totalPages, page: query.page } };
      }
      throw new Error(`unexpected ${path}`);
    }),
    post: jest.fn(),
  };
  setIntegrationClientForTests(client);
  return client;
};

const ask = async (env = ENV, transactionId = TX) => {
  const res = fakeRes();
  await labels.owed({ query: { transactionId } }, res, { env });
  return res;
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  requireUser.mockResolvedValue({ userId: SELLER, isAdmin: false });
});
afterEach(() => {
  setIntegrationClientForTests(null);
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('seller pays: what a seller owes', () => {
  it('does not exist while the payout deduction is off', async () => {
    const client = sharetribe({ shown: order(TX), sales: [] });
    const res = await ask({ ...ENV, CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: 'false' });
    expect(res.statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
    expect(client.get).not.toHaveBeenCalled();
  });

  it("answers the seller with all they owe and what is left on this order's label", async () => {
    const mine = order(TX, { metadata: withLabel(969) });
    const client = sharetribe({
      shown: mine,
      sales: [
        mine,
        order(LATER, {
          lineItems: [{ code: LABELS_LINE_CODE, lineTotal: { amount: -500, currency: 'USD' } }],
        }),
      ],
    });
    const res = await ask();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      owedCents: 469,
      creditCents: 0,
      thisLabel: { chargeCents: 969, remainingCents: 469 },
      thisRefund: null,
    });
    expect(client.get).toHaveBeenCalledWith(
      'transactions/query',
      expect.objectContaining({ providerId: SELLER, page: 1 })
    );
    // Counts only in the log: no person, no amount
    const logged = console.log.mock.calls.map(c => c.join(' ')).join('\n'); // eslint-disable-line no-console
    expect(logged).not.toContain(SELLER);
    expect(logged).not.toContain('469');
  });

  it("answers not found for someone else's order", async () => {
    sharetribe({ shown: order(TX, { seller: OTHER }), sales: [] });
    const res = await ask();
    expect(res.statusCode).toBe(404);
  });

  it('says so when the seller has too many sales to read', async () => {
    sharetribe({ shown: order(TX), sales: [order(LATER)], totalPages: 50 });
    const res = await ask();
    expect(res.statusCode).toBe(502);
    expect(res.body).toMatchObject({ ok: false, reason: 'owed-unknown' });
  });

  it('refuses an order id that is not an id', async () => {
    sharetribe({ shown: order(TX), sales: [] });
    const res = await ask(ENV, 'not-an-id');
    expect(res.statusCode).toBe(400);
  });
});

describe('reading every sale', () => {
  it('reads page after page until the last', async () => {
    const client = {
      get: jest.fn(async (path, query) => ({
        data: [order(`tx-${query.page}`)],
        meta: { totalPages: 3 },
      })),
    };
    const txs = await fetchSellerSales(client, SELLER);
    expect(txs.map(tx => tx.id)).toEqual(['tx-1', 'tx-2', 'tx-3']);
  });

  it('stops when Sharetribe stops paging before the last sale', async () => {
    const client = {
      get: jest.fn(async () => ({
        data: [order('tx')],
        meta: { totalPages: 12, paginationLimit: 10 },
      })),
    };
    await expect(fetchSellerSales(client, SELLER, { maxPages: 20 })).rejects.toMatchObject({
      code: 'owed-unknown',
    });
  });
});

// ---------------------------------------------------------------------------------------
// Build 2: cancelling a label that wasn't used

const { resetLabelsSetupForTests } = require('../api-util/capeswapLabels/setup');
const { createLabelsCancelHandler } = require('../api-util/capeswapLabels/cancelWatch');

// A fake label company: answers by "METHOD path"
const fakeShippo = routes => {
  const calls = [];
  const transport = jest.fn(async (url, options = {}) => {
    const { pathname } = new URL(url);
    const key = `${options.method || 'GET'} ${pathname}`;
    calls.push({ key, body: options.body ? JSON.parse(options.body) : null });
    const route = routes[key];
    const answer = typeof route === 'function' ? route() : route;
    if (!answer) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    const status = answer.status || 200;
    return { ok: status < 400, status, json: async () => answer.body };
  });
  return { transport, calls };
};

const NOW = new Date('2026-12-17T10:00:00.000Z');

const openOrder = (extra = {}) => ({
  ...order(TX, { metadata: withLabel(969), ...extra }),
  attributes: {
    lastTransition: 'transition/confirm-payment',
    metadata: withLabel(969),
    lineItems: [],
    ...(extra.attributes || {}),
  },
});

const sharetribeWithPosts = ({ shown, sales = [] }) => {
  const posts = [];
  const client = {
    get: jest.fn(async path => {
      if (path === 'transactions/show') {
        return { data: shown };
      }
      return { data: sales, meta: { totalPages: 1 } };
    }),
    post: jest.fn(async (path, body) => {
      posts.push([path, body]);
      return { data: {} };
    }),
  };
  setIntegrationClientForTests(client);
  return { client, posts };
};

const cancel = async ({ env = ENV, transport }) => {
  const res = fakeRes();
  await labels.cancelLabel({ body: { transactionId: TX } }, res, { env, transport, now: NOW });
  return res;
};

describe('seller pays, Build 2: "Cancel label"', () => {
  beforeEach(() => resetLabelsSetupForTests());

  it('cancels the label and saves it on the order', async () => {
    const { posts } = sharetribeWithPosts({ shown: openOrder() });
    const { transport, calls } = fakeShippo({
      'POST /refunds/': { body: { object_id: 'refund_12345678', status: 'QUEUED', test: true } },
    });
    const res = await cancel({ transport });
    expect(res.statusCode).toBe(200);
    expect(calls[0]).toEqual({
      key: 'POST /refunds/',
      body: { transaction: 'lbl_1', async: false },
    });
    const refund = {
      refundId: 'refund_12345678',
      status: 'QUEUED',
      askedAt: NOW.toISOString(),
      checkedAt: NOW.toISOString(),
      by: 'seller',
    };
    expect(posts).toEqual([
      ['transactions/update_metadata', { id: TX, metadata: { capeswapLabelRefund: refund } }],
    ]);
    expect(res.body).toEqual({ ok: true, refund });
  });

  it('does not exist while the payout deduction is off', async () => {
    sharetribeWithPosts({ shown: openOrder() });
    const { transport, calls } = fakeShippo({});
    const res = await cancel({
      env: { ...ENV, CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: '' },
      transport,
    });
    expect(res.statusCode).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('only before the order is marked shipped, and only once', async () => {
    const { transport, calls } = fakeShippo({});
    sharetribeWithPosts({
      shown: openOrder({ attributes: { lastTransition: 'transition/mark-delivered' } }),
    });
    expect((await cancel({ transport })).body).toMatchObject({ reason: 'not-open' });
    sharetribeWithPosts({
      shown: openOrder({
        attributes: {
          metadata: {
            ...withLabel(969),
            capeswapLabelRefund: { refundId: 'refund_12345678', status: 'PENDING' },
          },
        },
      }),
    });
    expect((await cancel({ transport })).body).toMatchObject({ reason: 'already-cancelled' });
    expect(calls).toHaveLength(0);
  });

  it("answers not found for someone else's label", async () => {
    sharetribeWithPosts({ shown: { ...openOrder(), ...order(TX, { seller: OTHER }) } });
    const { transport } = fakeShippo({});
    expect((await cancel({ transport })).statusCode).toBe(404);
  });

  it('says so when the label company will not take the label back, and saves nothing', async () => {
    const { posts } = sharetribeWithPosts({ shown: openOrder() });
    const { transport } = fakeShippo({ 'POST /refunds/': { status: 400, body: {} } });
    const res = await cancel({ transport });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ reason: 'cancel-refused' });
    expect(posts).toHaveLength(0);
  });
});

describe('seller pays, Build 2: a cancelled label in what is owed', () => {
  beforeEach(() => resetLabelsSetupForTests());

  const cancelled = (status, checkedAt) =>
    order(TX, {
      metadata: {
        ...withLabel(969),
        capeswapLabelRefund: {
          refundId: 'refund_12345678',
          status,
          askedAt: '2026-12-16T09:00:00.000Z',
          checkedAt,
          by: 'seller',
        },
      },
    });

  it('asks again about a refund not decided for 6 hours, and counts the answer', async () => {
    const sale = cancelled('QUEUED', '2026-12-16T09:00:00.000Z');
    const { posts } = sharetribeWithPosts({ shown: sale, sales: [sale] });
    const { transport, calls } = fakeShippo({
      'GET /refunds/refund_12345678': { body: { status: 'ERROR', test: true } },
    });
    const res = fakeRes();
    await labels.owed({ query: { transactionId: TX } }, res, { env: ENV, transport });
    expect(calls.map(c => c.key)).toEqual(['GET /refunds/refund_12345678']);
    // Turned down: the label was used, so it is owed
    expect(res.body).toMatchObject({
      owedCents: 969,
      thisLabel: { chargeCents: 969, remainingCents: 969 },
      thisRefund: { status: 'ERROR' },
    });
    expect(posts[0][1].metadata.capeswapLabelRefund).toMatchObject({ status: 'ERROR' });
  });

  it('does not ask again within 6 hours, and owes nothing while it is decided', async () => {
    const sale = cancelled('PENDING', new Date().toISOString());
    sharetribeWithPosts({ shown: sale, sales: [sale] });
    const { transport, calls } = fakeShippo({});
    const res = fakeRes();
    await labels.owed({ query: { transactionId: TX } }, res, { env: ENV, transport });
    expect(calls).toHaveLength(0);
    expect(res.body).toMatchObject({ owedCents: 0, thisLabel: null });
  });

  it('counts what a sale took for a label refunded later toward later labels', async () => {
    const sale = cancelled('SUCCESS', new Date().toISOString());
    const later = order(LATER, {
      lineItems: [{ code: LABELS_LINE_CODE, lineTotal: { amount: -969, currency: 'USD' } }],
    });
    sharetribeWithPosts({ shown: sale, sales: [sale, later] });
    const { transport } = fakeShippo({});
    const res = fakeRes();
    await labels.owed({ query: { transactionId: TX } }, res, { env: ENV, transport });
    expect(res.body).toMatchObject({ owedCents: 0, creditCents: 969 });
  });
});

describe('seller pays, Build 2: a cancelled order cancels its label', () => {
  beforeEach(() => resetLabelsSetupForTests());

  const event = last => ({
    attributes: {
      eventType: 'transaction/transitioned',
      resource: { id: TX, attributes: { lastTransition: last } },
    },
  });

  const handlerWith = (shown, routes) => {
    const { client, posts } = sharetribeWithPosts({ shown });
    const { transport, calls } = fakeShippo(routes);
    const log = jest.fn();
    const handler = createLabelsCancelHandler({ client, env: ENV, transport, now: () => NOW, log });
    return { handler, posts, calls, log };
  };

  it('cancels the label of an order that cancelled itself before shipping', async () => {
    const { handler, posts, calls } = handlerWith(openOrder(), {
      'POST /refunds/': { body: { object_id: 'refund_12345678', status: 'QUEUED', test: true } },
    });
    expect(await handler.handle([event('transition/auto-cancel')])).toEqual({ cancelled: 1 });
    expect(calls.map(c => c.key)).toEqual(['POST /refunds/']);
    expect(posts[0][1].metadata.capeswapLabelRefund).toMatchObject({ by: 'auto' });
  });

  it('leaves orders cancelled after a dispute, other steps, and labels already cancelled', async () => {
    const { handler, calls } = handlerWith(openOrder(), {});
    await handler.handle([
      event('transition/cancel-from-disputed'),
      event('transition/mark-received'),
    ]);
    expect(calls).toHaveLength(0);

    const done = handlerWith(
      openOrder({
        attributes: {
          metadata: { ...withLabel(969), capeswapLabelRefund: { status: 'SUCCESS' } },
        },
      }),
      {}
    );
    await done.handler.handle([event('transition/cancel')]);
    expect(done.calls).toHaveLength(0);
  });

  it('does not try again when the label company will not take the label back', async () => {
    const { handler, posts } = handlerWith(openOrder(), {
      'POST /refunds/': { status: 400, body: {} },
    });
    expect(await handler.handle([event('transition/cancel')])).toEqual({});
    expect(posts).toHaveLength(0);
  });

  it('tries again later when the label company does not answer', async () => {
    const { handler } = handlerWith(openOrder(), { 'POST /refunds/': { status: 503, body: {} } });
    expect(await handler.handle([event('transition/cancel')])).toEqual({ failed: 1 });
  });
});

// ---------------------------------------------------------------------------------------
// Build 4: "Buy a label" pauses while the seller owes $25 or more

describe('seller pays, Build 4: the owed limit', () => {
  beforeEach(() => resetLabelsSetupForTests());

  const openForLabel = () => ({
    ...order(TX),
    attributes: {
      lastTransition: 'transition/confirm-payment',
      protectedData: {
        deliveryMethod: 'shipping',
        shippingDetails: { address: { country: 'US' } },
      },
      metadata: {},
      lineItems: [],
    },
  });
  const salesOwing = cents => [order(LATER, { metadata: withLabel(cents) })];
  const buyWith = async ({ env = ENV, sales, failRead = false }) => {
    const client = sharetribe({ shown: openForLabel(), sales });
    if (failRead) {
      client.get.mockImplementation(async path => {
        if (path === 'transactions/show') {
          return { data: openForLabel() };
        }
        throw Object.assign(new Error('down'), { status: 503 });
      });
    }
    const { transport, calls } = fakeShippo({});
    const res = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_12345678' } }, res, {
      env,
      transport,
      now: NOW,
    });
    return { res, calls };
  };

  it('pauses buying while the seller owes $25 or more', async () => {
    const { res, calls } = await buyWith({ sales: salesOwing(2500) });
    expect(res.statusCode).toBe(409);
    expect(res.body).toMatchObject({ reason: 'owed-limit' });
    expect(calls).toHaveLength(0);
  });

  it('lets a seller who owes less buy (the label company is asked)', async () => {
    const { res, calls } = await buyWith({ sales: salesOwing(2499) });
    expect(res.body?.reason).not.toBe('owed-limit');
    expect(calls.length).toBeGreaterThan(0);
  });

  it('pauses buying when what is owed cannot be read', async () => {
    const { res, calls } = await buyWith({ sales: [], failRead: true });
    expect(res.statusCode).toBe(409);
    expect(res.body).toMatchObject({ reason: 'owed-unknown' });
    expect(calls).toHaveLength(0);
  });

  it('never pauses while the payout deduction is off', async () => {
    const { res, calls } = await buyWith({
      env: { ...ENV, CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: '' },
      sales: salesOwing(9000),
    });
    expect(res.body?.reason).not.toBe('owed-limit');
    expect(calls.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------------------
// Build 5: the carrier's extra charges, typed in by an admin

describe('seller pays, Build 5: extra carrier charges', () => {
  const ADMIN = '00000000-0000-4000-8000-0000000000ad';
  const withExtras = extras => ({
    ...order(TX, { metadata: { ...withLabel(969), capeswapLabelExtraCharges: extras } }),
  });
  const send = async (body, { env = ENV, shown = withExtras([]) } = {}) => {
    const { posts } = sharetribeWithPosts({ shown });
    const res = fakeRes();
    await labels.extraCharge({ body: { transactionId: TX, ...body } }, res, {
      env,
      now: NOW,
      makeId: () => 'abc123def456',
    });
    return { res, posts };
  };

  beforeEach(() => requireUser.mockResolvedValue({ userId: ADMIN, isAdmin: true }));

  it('adds a charge for admins only, and saves it on the order', async () => {
    const { res, posts } = await send({ action: 'add', cents: 410, note: '  Box   was 3 lb ' });
    expect(requireUser).toHaveBeenCalledWith(expect.anything(), res, { admin: true });
    const charge = { id: 'abc123def456', cents: 410, note: 'Box was 3 lb', at: NOW.toISOString() };
    expect(res.body).toEqual({ ok: true, extras: [charge], labelCents: 969 });
    expect(posts).toEqual([
      [
        'transactions/update_metadata',
        { id: TX, metadata: { capeswapLabelExtraCharges: [charge] } },
      ],
    ]);
  });

  it('shows and removes charges', async () => {
    const charge = { id: 'abc123def456', cents: 410, note: '', at: NOW.toISOString() };
    const shown = await send({ action: 'show' }, { shown: withExtras([charge]) });
    expect(shown.res.body.extras).toEqual([charge]);
    expect(shown.posts).toHaveLength(0);
    const removed = await send(
      { action: 'remove', id: 'abc123def456' },
      { shown: withExtras([charge]) }
    );
    expect(removed.res.body.extras).toEqual([]);
    expect(removed.posts[0][1].metadata.capeswapLabelExtraCharges).toEqual([]);
    const gone = await send({ action: 'remove', id: 'abc123def456' });
    expect(gone.res.body).toMatchObject({ reason: 'gone' });
  });

  it('refuses amounts it cannot use, and does not exist while the deduction is off', async () => {
    expect((await send({ action: 'add', cents: 0 })).res.body).toMatchObject({ reason: 'amount' });
    expect((await send({ action: 'add', cents: 100001 })).res.body).toMatchObject({
      reason: 'amount',
    });
    expect((await send({ action: 'add', cents: 4.1 })).res.statusCode).toBe(400);
    const off = await send(
      { action: 'add', cents: 410 },
      { env: { ...ENV, CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: '' } }
    );
    expect(off.res.statusCode).toBe(404);
    expect(off.posts).toHaveLength(0);
  });
});
