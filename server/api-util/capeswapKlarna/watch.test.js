/**
 * Klarna at checkout (CHECKOUT_KLARNA): the job that finishes a paid order when the buyer never
 * comes back from Klarna's page. With a fake Sharetribe.
 */
const core = require('../../../src/util/capeswapKlarnaCore');
const settings = require('../../../src/config/configCapeSwapBuying');
const {
  createKlarnaHandler,
  finishOrder,
  klarnaWatchWanted,
  startKlarnaSweep,
} = require('./watch');

const MINUTE = 60 * 1000;
const START = Date.parse('2026-12-17T12:00:00.000Z');

/**
 * A fake Sharetribe (Integration API). orders: { id: { last, paid, since } }.
 * "paid" says whether Klarna's payment went through: only then does the operator's confirm
 * step work, as on Sharetribe, where the step asks Stripe.
 */
const fakeSharetribe = (orders = {}) => {
  const calls = [];
  const client = {
    orders,
    calls,
    down: false,
    post: jest.fn(async (path, body) => {
      calls.push({ method: 'post', path, body });
      if (client.down) {
        throw Object.assign(new Error('down'), { status: 503 });
      }
      const order = orders[body.id];
      if (path !== 'transactions/transition' || !order) {
        throw Object.assign(new Error('not found'), { status: 404 });
      }
      const waits = order.last === core.REQUEST_KLARNA_PAYMENT;
      if (body.transition === core.OPERATOR_CONFIRM_KLARNA_PAYMENT && waits && order.paid) {
        order.last = core.OPERATOR_CONFIRM_KLARNA_PAYMENT;
        return { data: { id: body.id } };
      }
      throw Object.assign(new Error('refused'), { status: order.paid || !waits ? 409 : 402 });
    }),
    get: jest.fn(async (path, query) => {
      calls.push({ method: 'get', path, query });
      if (client.down) {
        throw Object.assign(new Error('down'), { status: 503 });
      }
      if (path === 'transactions/show') {
        const order = orders[query.id];
        if (!order) {
          throw Object.assign(new Error('not found'), { status: 404 });
        }
        return { data: { id: query.id, attributes: { lastTransition: order.last } } };
      }
      if (path === 'transactions/query') {
        return {
          data: Object.entries(orders)
            .filter(([, order]) => order.last === query.lastTransitions)
            .map(([id, order]) => ({
              id,
              attributes: {
                lastTransition: order.last,
                lastTransitionedAt: new Date(order.since || START).toISOString(),
              },
            })),
        };
      }
      throw new Error(`unexpected ${path}`);
    }),
  };
  return client;
};

const eventOf = (txId, last, at = START) => ({
  attributes: {
    eventType: 'transaction/transitioned',
    createdAt: new Date(at).toISOString(),
    resourceId: txId,
    resource: { id: txId, attributes: { lastTransition: last } },
  },
});

const transitionsTried = client =>
  client.calls.filter(c => c.method === 'post').map(c => `${c.body.id}:${c.body.transition}`);

let clock;
const now = () => clock;

beforeEach(() => {
  clock = START;
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('finishing one order', () => {
  it('finishes an order whose Klarna payment went through', async () => {
    const client = fakeSharetribe({ a: { last: core.REQUEST_KLARNA_PAYMENT, paid: true } });
    await expect(finishOrder({ client, txId: 'a' })).resolves.toBe('finished');
    expect(client.orders.a.last).toBe(core.OPERATOR_CONFIRM_KLARNA_PAYMENT);
    expect(client.post).toHaveBeenCalledWith('transactions/transition', {
      id: 'a',
      transition: core.OPERATOR_CONFIRM_KLARNA_PAYMENT,
      params: {},
    });
  });

  it('leaves an unpaid order waiting, unchanged', async () => {
    const client = fakeSharetribe({ a: { last: core.REQUEST_KLARNA_PAYMENT, paid: false } });
    await expect(finishOrder({ client, txId: 'a' })).resolves.toBe('waiting');
    expect(client.orders.a.last).toBe(core.REQUEST_KLARNA_PAYMENT);
  });

  it('sees that the buyer finished it themself, or that it ran out', async () => {
    const client = fakeSharetribe({
      mine: { last: core.CONFIRM_KLARNA_PAYMENT, paid: true },
      late: { last: core.EXPIRE_KLARNA_PAYMENT, paid: false },
    });
    await expect(finishOrder({ client, txId: 'mine' })).resolves.toBe('over');
    await expect(finishOrder({ client, txId: 'late' })).resolves.toBe('over');
  });

  it('throws when Sharetribe cannot be asked at all', async () => {
    const client = fakeSharetribe({ a: { last: core.REQUEST_KLARNA_PAYMENT, paid: true } });
    client.down = true;
    await expect(finishOrder({ client, txId: 'a' })).rejects.toThrow('down');
  });

  it('only ever runs the one step, and never touches a payment itself', async () => {
    const client = fakeSharetribe({ a: { last: core.REQUEST_KLARNA_PAYMENT, paid: false } });
    await finishOrder({ client, txId: 'a' });
    expect(transitionsTried(client)).toEqual([`a:${core.OPERATOR_CONFIRM_KLARNA_PAYMENT}`]);
    expect(client.calls.every(c => c.path.startsWith('transactions/'))).toBe(true);
  });
});

describe('the handler for the event watcher', () => {
  it('listens to order steps only', () => {
    const handler = createKlarnaHandler({ client: fakeSharetribe(), now });
    expect(handler.name).toBe('klarna');
    expect(handler.eventTypes).toEqual(['transaction/transitioned']);
  });

  it('notes an order that starts waiting, and forgets it when it is paid or over', async () => {
    const handler = createKlarnaHandler({ client: fakeSharetribe(), now });
    await handler.handle([
      eventOf('a', core.REQUEST_KLARNA_PAYMENT),
      eventOf('b', core.REQUEST_KLARNA_PAYMENT),
      eventOf('c', core.REQUEST_KLARNA_PAYMENT),
      eventOf('card', 'transition/request-payment'),
    ]);
    expect(handler.waitingCount()).toBe(3);
    await handler.handle([
      eventOf('a', core.CONFIRM_KLARNA_PAYMENT),
      eventOf('b', core.EXPIRE_KLARNA_PAYMENT),
      eventOf('a', core.REQUEST_KLARNA_PAYMENT),
    ]);
    // "a" came twice: an old event for an order that is noted again is harmless, the sweep
    // sees it is over
    expect(handler.waitingCount()).toBe(2);
    await handler.handle([eventOf('c', core.CANCEL_KLARNA_PAYMENT)]);
    expect(handler.waitingCount()).toBe(1);
  });

  it('ignores events it cannot read', async () => {
    const handler = createKlarnaHandler({ client: fakeSharetribe(), now });
    await expect(
      handler.handle([{}, { attributes: {} }, { attributes: { resource: { id: 'x' } } }, null])
    ).resolves.toEqual({});
    expect(handler.waitingCount()).toBe(0);
  });
});

describe('the sweep', () => {
  it('gives the buyer time to come back before it looks at an order', async () => {
    const client = fakeSharetribe({ a: { last: core.REQUEST_KLARNA_PAYMENT, paid: true } });
    const handler = createKlarnaHandler({ client, now });
    await handler.handle([eventOf('a', core.REQUEST_KLARNA_PAYMENT)]);
    clock = START + (settings.klarna.firstLookSeconds - 1) * 1000;
    expect(await handler.sweep()).toMatchObject({ looked: 0, finished: 0 });
    expect(client.orders.a.last).toBe(core.REQUEST_KLARNA_PAYMENT);
    clock = START + settings.klarna.firstLookSeconds * 1000;
    expect(await handler.sweep()).toMatchObject({ looked: 1, finished: 1 });
    expect(client.orders.a.last).toBe(core.OPERATOR_CONFIRM_KLARNA_PAYMENT);
    expect(handler.waitingCount()).toBe(0);
  });

  it('keeps looking at an unpaid order, and finishes it once the payment is through', async () => {
    const client = fakeSharetribe({ a: { last: core.REQUEST_KLARNA_PAYMENT, paid: false } });
    const handler = createKlarnaHandler({ client, now });
    await handler.handle([eventOf('a', core.REQUEST_KLARNA_PAYMENT)]);
    clock = START + 2 * MINUTE;
    expect(await handler.sweep()).toMatchObject({ looked: 1, waiting: 1, finished: 0 });
    expect(handler.waitingCount()).toBe(1);
    client.orders.a.paid = true;
    clock = START + 3 * MINUTE;
    expect(await handler.sweep()).toMatchObject({ looked: 1, finished: 1 });
    expect(handler.waitingCount()).toBe(0);
    // Nothing more is asked about it
    client.calls.length = 0;
    clock = START + 4 * MINUTE;
    expect(await handler.sweep()).toMatchObject({ looked: 0 });
    expect(transitionsTried(client)).toEqual([]);
  });

  it('drops an order the buyer finished or that ran out, without changing it', async () => {
    const client = fakeSharetribe({
      a: { last: core.REQUEST_KLARNA_PAYMENT, paid: false },
      b: { last: core.REQUEST_KLARNA_PAYMENT, paid: true },
    });
    const handler = createKlarnaHandler({ client, now });
    await handler.handle([
      eventOf('a', core.REQUEST_KLARNA_PAYMENT),
      eventOf('b', core.REQUEST_KLARNA_PAYMENT),
    ]);
    // Both moved on by themselves before the sweep
    client.orders.a.last = core.EXPIRE_KLARNA_PAYMENT;
    client.orders.b.last = core.CONFIRM_KLARNA_PAYMENT;
    clock = START + 2 * MINUTE;
    expect(await handler.sweep()).toMatchObject({ looked: 2, over: 2, finished: 0 });
    expect(client.orders.a.last).toBe(core.EXPIRE_KLARNA_PAYMENT);
    expect(client.orders.b.last).toBe(core.CONFIRM_KLARNA_PAYMENT);
    expect(handler.waitingCount()).toBe(0);
  });

  it('finds the orders that wait after a restart, with no event', async () => {
    const client = fakeSharetribe({
      a: { last: core.REQUEST_KLARNA_PAYMENT, paid: true, since: START - 5 * MINUTE },
      shipped: { last: 'transition/mark-delivered', paid: true },
    });
    const handler = createKlarnaHandler({ client, now });
    expect(handler.waitingCount()).toBe(0);
    expect(await handler.sweep()).toMatchObject({ looked: 1, finished: 1 });
    expect(client.get).toHaveBeenCalledWith('transactions/query', {
      lastTransitions: core.REQUEST_KLARNA_PAYMENT,
      perPage: 100,
    });
    // Not asked again a minute later, but again after ten
    client.get.mockClear();
    clock = START + MINUTE;
    await handler.sweep();
    expect(client.get).not.toHaveBeenCalledWith('transactions/query', expect.anything());
    clock = START + 11 * MINUTE;
    await handler.sweep();
    expect(client.get).toHaveBeenCalledWith('transactions/query', expect.anything());
  });

  it('keeps an order on its list while Sharetribe cannot be reached, and never throws', async () => {
    const client = fakeSharetribe({ a: { last: core.REQUEST_KLARNA_PAYMENT, paid: true } });
    const handler = createKlarnaHandler({ client, now });
    await handler.handle([eventOf('a', core.REQUEST_KLARNA_PAYMENT)]);
    client.down = true;
    clock = START + 2 * MINUTE;
    expect(await handler.sweep()).toMatchObject({ looked: 1, failed: 1, finished: 0 });
    expect(handler.waitingCount()).toBe(1);
    client.down = false;
    clock = START + 3 * MINUTE;
    expect(await handler.sweep()).toMatchObject({ finished: 1 });
  });

  it('looks at no more than its limit in one go', async () => {
    const orders = {};
    const events = [];
    for (let i = 0; i < settings.klarna.sweepMax + 5; i += 1) {
      orders[`o${i}`] = { last: core.REQUEST_KLARNA_PAYMENT, paid: false };
      events.push(eventOf(`o${i}`, core.REQUEST_KLARNA_PAYMENT));
    }
    const client = fakeSharetribe(orders);
    const handler = createKlarnaHandler({ client, now });
    await handler.handle(events);
    clock = START + 2 * MINUTE;
    expect((await handler.sweep()).looked).toBe(settings.klarna.sweepMax);
  });

  it('writes counts to the log, never an order', async () => {
    const client = fakeSharetribe({
      'order-secret-id': { last: core.REQUEST_KLARNA_PAYMENT, paid: true },
    });
    const handler = createKlarnaHandler({ client, now });
    await handler.handle([eventOf('order-secret-id', core.REQUEST_KLARNA_PAYMENT)]);
    clock = START + 2 * MINUTE;
    await handler.sweep();
    const written = console.log.mock.calls.map(call => call.join(' ')).join('\n'); // eslint-disable-line no-console
    expect(written).toContain('[capeswap-klarna]');
    expect(written).toContain('"finished":1');
    expect(written).not.toContain('order-secret-id');
  });
});

describe('when the job runs', () => {
  it('runs only while the switch is on', () => {
    expect(klarnaWatchWanted({})).toBe(false);
    expect(klarnaWatchWanted({ CHECKOUT_KLARNA: 'false' })).toBe(false);
    expect(klarnaWatchWanted({ CHECKOUT_KLARNA: 'true' })).toBe(true);
  });

  it('sweeps on a timer that can be stopped', () => {
    jest.useFakeTimers();
    try {
      const handler = { sweep: jest.fn() };
      const sweeper = startKlarnaSweep(handler);
      jest.advanceTimersByTime(settings.klarna.sweepSeconds * 1000 * 3);
      expect(handler.sweep.mock.calls.length).toBeGreaterThanOrEqual(3);
      const before = handler.sweep.mock.calls.length;
      sweeper.stop();
      jest.advanceTimersByTime(settings.klarna.sweepSeconds * 1000 * 3);
      expect(handler.sweep.mock.calls.length).toBe(before);
    } finally {
      jest.useRealTimers();
    }
  });
});
