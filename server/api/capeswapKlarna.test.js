/**
 * Klarna at checkout (CHECKOUT_KLARNA): "Pay another way", with a fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const core = require('../../src/util/capeswapKlarnaCore');
const settings = require('../../src/config/configCapeSwapBuying');
const { payAnotherWay, resetKlarnaLimitForTests } = require('./capeswapKlarna');

const BUYER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const ORDER = '33333333-3333-4333-8333-333333333333';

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

/**
 * A fake Sharetribe (Integration API) with one order.
 * paid: Klarna's payment went through, so the operator's confirm step works.
 * onCancel: what happens to the order when the cancel step is tried.
 */
const fakeSharetribe = ({ last, paid = false, customer = BUYER, cancelRefused = null } = {}) => {
  const order = { last, paid };
  const steps = [];
  const client = {
    order,
    steps,
    get: jest.fn(async (path, query) => {
      if (path !== 'transactions/show' || query.id !== ORDER || !order.last) {
        throw Object.assign(new Error('not found'), { status: 404 });
      }
      return {
        data: {
          id: ORDER,
          attributes: { lastTransition: order.last },
          // Ids come as plain text from the Integration API
          relationships: { customer: { data: { id: customer, type: 'user' } } },
        },
      };
    }),
    post: jest.fn(async (path, body) => {
      steps.push(body.transition);
      const waits = order.last === core.REQUEST_KLARNA_PAYMENT;
      if (body.transition === core.OPERATOR_CONFIRM_KLARNA_PAYMENT) {
        if (waits && order.paid) {
          order.last = core.OPERATOR_CONFIRM_KLARNA_PAYMENT;
          return { data: {} };
        }
        throw Object.assign(new Error('refused'), { status: 402 });
      }
      if (body.transition === core.CANCEL_KLARNA_PAYMENT) {
        if (cancelRefused) {
          // The order moved on by itself just before
          order.last = cancelRefused.becomes || order.last;
          throw Object.assign(new Error('refused'), { status: 409 });
        }
        if (waits) {
          order.last = core.CANCEL_KLARNA_PAYMENT;
          return { data: {} };
        }
      }
      throw Object.assign(new Error('refused'), { status: 409 });
    }),
  };
  return client;
};

const ask = async (client, body = { id: ORDER }) => {
  const res = fakeRes();
  await payAnotherWay({ body }, res, { client });
  return res;
};

beforeEach(() => {
  resetKlarnaLimitForTests();
  requireUser.mockReset();
  requireUser.mockResolvedValue({ userId: BUYER });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('"Pay another way" for an order that waits for Klarna', () => {
  it('ends the wait of an unpaid order, so the item is free again', async () => {
    const client = fakeSharetribe({ last: core.REQUEST_KLARNA_PAYMENT });
    const res = await ask(client);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, state: 'ended' });
    expect(client.order.last).toBe(core.CANCEL_KLARNA_PAYMENT);
    // It first tried to finish the order, then ended it
    expect(client.steps).toEqual([
      core.OPERATOR_CONFIRM_KLARNA_PAYMENT,
      core.CANCEL_KLARNA_PAYMENT,
    ]);
  });

  it('finishes the order when the Klarna payment went through after all, and ends nothing', async () => {
    const client = fakeSharetribe({ last: core.REQUEST_KLARNA_PAYMENT, paid: true });
    const res = await ask(client);
    expect(res.body).toEqual({ ok: true, state: 'paid' });
    expect(client.order.last).toBe(core.OPERATOR_CONFIRM_KLARNA_PAYMENT);
    expect(client.steps).toEqual([core.OPERATOR_CONFIRM_KLARNA_PAYMENT]);
  });

  it('says so when the order was paid or over already, and changes nothing', async () => {
    const paid = fakeSharetribe({ last: core.CONFIRM_KLARNA_PAYMENT, paid: true });
    expect((await ask(paid)).body).toEqual({ ok: true, state: 'paid' });
    expect(paid.steps).toEqual([]);
    const over = fakeSharetribe({ last: core.EXPIRE_KLARNA_PAYMENT });
    expect((await ask(over)).body).toEqual({ ok: true, state: 'ended' });
    expect(over.steps).toEqual([]);
    const ended = fakeSharetribe({ last: core.CANCEL_KLARNA_PAYMENT });
    expect((await ask(ended)).body).toEqual({ ok: true, state: 'ended' });
  });

  it('reads the order again when it moved on while the wait was being ended', async () => {
    const paidMeanwhile = fakeSharetribe({
      last: core.REQUEST_KLARNA_PAYMENT,
      cancelRefused: { becomes: core.CONFIRM_KLARNA_PAYMENT },
    });
    expect((await ask(paidMeanwhile)).body).toEqual({ ok: true, state: 'paid' });
    const ranOut = fakeSharetribe({
      last: core.REQUEST_KLARNA_PAYMENT,
      cancelRefused: { becomes: core.EXPIRE_KLARNA_PAYMENT },
    });
    expect((await ask(ranOut)).body).toEqual({ ok: true, state: 'ended' });
  });

  it('says it failed when the wait could not be ended and the order still waits', async () => {
    const client = fakeSharetribe({ last: core.REQUEST_KLARNA_PAYMENT, cancelRefused: {} });
    const res = await ask(client);
    expect(res.body.ok).toBe(false);
    expect(res.body.error).toBe('failed');
    expect(client.order.last).toBe(core.REQUEST_KLARNA_PAYMENT);
  });
});

describe('who may use it, and on what', () => {
  it('needs a signed-in buyer', async () => {
    requireUser.mockImplementation(async (req, res) => {
      res.status(401).json({ ok: false, error: 'login' });
      return null;
    });
    const client = fakeSharetribe({ last: core.REQUEST_KLARNA_PAYMENT });
    const res = await ask(client);
    expect(res.statusCode).toBe(401);
    expect(client.get).not.toHaveBeenCalled();
    expect(client.steps).toEqual([]);
  });

  it('does nothing to somebody else’s order, and does not say it exists', async () => {
    const client = fakeSharetribe({ last: core.REQUEST_KLARNA_PAYMENT, customer: OTHER });
    const res = await ask(client);
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ ok: false, error: 'not-found' });
    expect(client.steps).toEqual([]);
    expect(client.order.last).toBe(core.REQUEST_KLARNA_PAYMENT);
  });

  it('does nothing to an order that is not a Klarna order', async () => {
    for (const last of [
      'transition/request-payment',
      'transition/confirm-payment',
      'transition/mark-delivered',
      'transition/request-payment-for-offer',
    ]) {
      const client = fakeSharetribe({ last });
      const res = await ask(client);
      expect(res.body).toEqual({ ok: false, error: 'not-found' });
      expect(client.steps).toEqual([]);
    }
  });

  it('answers "not found" for an order that does not exist', async () => {
    const client = fakeSharetribe({ last: null });
    expect((await ask(client)).body).toEqual({ ok: false, error: 'not-found' });
  });

  it('refuses anything that is not an order id, before asking who it is', async () => {
    const client = fakeSharetribe({ last: core.REQUEST_KLARNA_PAYMENT });
    for (const body of [{}, { id: 'abc' }, { id: 12 }, { id: { uuid: ORDER } }, null]) {
      const res = await ask(client, body);
      expect(res.statusCode).toBe(400);
    }
    expect(requireUser).not.toHaveBeenCalled();
    expect(client.get).not.toHaveBeenCalled();
  });

  it('says the server is not set up when it has no Sharetribe keys', async () => {
    const res = fakeRes();
    await payAnotherWay({ body: { id: ORDER } }, res, { client: null });
    expect(res.body.ok).toBe(false);
    expect(res.body.error).toBe('setup-needed');
  });

  it('slows down someone who presses it over and over', async () => {
    const client = fakeSharetribe({ last: core.CANCEL_KLARNA_PAYMENT });
    for (let i = 0; i < settings.klarna.perMinute; i += 1) {
      expect((await ask(client)).statusCode).toBe(200);
    }
    expect((await ask(client)).statusCode).toBe(429);
  });

  it('writes what happened to the log, never the order or the buyer', async () => {
    await ask(fakeSharetribe({ last: core.REQUEST_KLARNA_PAYMENT }));
    const written = console.log.mock.calls.map(call => call.join(' ')).join('\n'); // eslint-disable-line no-console
    expect(written).toContain('"result":"ended"');
    expect(written).not.toContain(ORDER);
    expect(written).not.toContain(BUYER);
  });
});
