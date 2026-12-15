/**
 * CapeSwap seller reliability, Build 2: "Need one more day?", with a fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../api-util/capeswapEmail/sender', () => ({ createSender: jest.fn() }));

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { createSender } = require('../api-util/capeswapEmail/sender');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { save, refusalOf } = require('./capeswapOneMoreDay');

const TX = '00000000-0000-4000-8000-0000000000f1';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const ENV = { RELIABILITY_ONE_MORE_DAY_ENABLED: 'true' };

// Paid Thursday Dec 17: ship by Tue Dec 22, which ends Wed Dec 23 05:00 UTC
const PAID = '2026-12-17T15:00:00Z';
const BEFORE = Date.parse('2026-12-22T20:00:00Z');
const AFTER = Date.parse('2026-12-23T05:00:00Z');

const order = ({ steps = [], metadata = {}, deliveryMethod = 'shipping' } = {}) => ({
  id: { uuid: TX },
  type: 'transaction',
  attributes: {
    transitions: [{ transition: 'transition/confirm-payment', createdAt: PAID }, ...steps],
    protectedData: { deliveryMethod },
    metadata,
  },
  relationships: {
    provider: { data: { id: { uuid: SELLER } } },
    customer: { data: { id: { uuid: BUYER } } },
  },
});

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

const world = (tx, me = SELLER) => {
  const posts = [];
  const messages = [];
  const sent = [];
  setIntegrationClientForTests({
    get: jest.fn(async () => ({
      data: tx,
      included: [
        {
          type: 'user',
          id: { uuid: BUYER },
          attributes: { email: 'buyer@example.com', profile: { firstName: 'Bea' } },
        },
        { type: 'listing', id: { uuid: 'l1' }, attributes: { title: 'Lot of comics' } },
      ],
    })),
    post: jest.fn(async (path, body) => {
      posts.push([path, body]);
      return { data: {} };
    }),
  });
  createSender.mockReturnValue({
    send: jest.fn(async email => {
      sent.push(email);
      return { ok: true };
    }),
  });
  requireUser.mockResolvedValue({
    userId: me,
    sdk: {
      messages: {
        send: jest.fn(async body => {
          messages.push(body);
          return { data: {} };
        }),
      },
    },
  });
  return { posts, messages, sent };
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  setIntegrationClientForTests(null);
  jest.restoreAllMocks();
});

describe('POST /api/capeswap/one-more-day', () => {
  it('is not there while the build is off', async () => {
    const res = fakeRes();
    await save({ body: { transactionId: TX } }, res, { now: BEFORE, env: {} });
    expect(res.statusCode).toBe(404);
  });

  it('adds one business day, tells the buyer in the chat and by email', async () => {
    const { posts, messages, sent } = world(order());
    const res = fakeRes();
    await save({ body: { transactionId: TX } }, res, { now: BEFORE, env: ENV });
    expect(res.body).toEqual({ ok: true, shipBy: '2026-12-23', chatSent: true, emailSent: true });
    expect(posts).toEqual([
      [
        'transactions/update_metadata',
        {
          id: TX,
          metadata: {
            capeswapShipBy: {
              extraDays: 1,
              addedAt: new Date(BEFORE).toISOString(),
              shipBy: '2026-12-23',
            },
          },
        },
      ],
    ]);
    expect(messages[0].transactionId.uuid).toBe(TX);
    expect(messages[0].content).toBe(
      "I need one more business day to ship this order. It will ship by Wed, Dec 23. If it hasn't shipped by then, you can ask CapeSwap to cancel it for a full refund."
    );
    expect(sent[0].to).toBe('buyer@example.com');
    expect(sent[0].subject).toBe('Order 00000000: the seller needs one more day to ship');
    expect(sent[0].text).toContain('It now ships by Wed, Dec 23.');
    expect(sent[0].text).toContain("If it hasn't shipped by Wed, Dec 23, you can ask CapeSwap");
  });

  it('is only for the seller of the order', async () => {
    const { posts } = world(order(), BUYER);
    const res = fakeRes();
    await save({ body: { transactionId: TX } }, res, { now: BEFORE, env: ENV });
    expect(res.statusCode).toBe(403);
    expect(posts).toEqual([]);
  });

  it('works once per order, and only before the ship-by date has passed', async () => {
    const used = order({ metadata: { capeswapShipBy: { extraDays: 1 } } });
    const { posts } = world(used);
    const res = fakeRes();
    await save({ body: { transactionId: TX } }, res, { now: BEFORE, env: ENV });
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('used');
    expect(posts).toEqual([]);

    world(order());
    const late = fakeRes();
    await save({ body: { transactionId: TX } }, late, { now: AFTER, env: ENV });
    expect(late.body.reason).toBe('too-late');
  });
});

describe('refusalOf', () => {
  it('refuses shipped, cancelled and pickup orders', () => {
    const at = '2026-12-18T15:00:00Z';
    expect(refusalOf(order(), BEFORE)).toBeNull();
    expect(
      refusalOf(
        order({ steps: [{ transition: 'transition/mark-delivered', createdAt: at }] }),
        BEFORE
      )
    ).toBe('shipped');
    expect(
      refusalOf(order({ steps: [{ transition: 'transition/cancel', createdAt: at }] }), BEFORE)
    ).toBe('cancelled');
    expect(refusalOf(order({ deliveryMethod: 'pickup' }), BEFORE)).toBe('pickup');
  });
});
