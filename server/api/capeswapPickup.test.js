/**
 * CapeSwap Local pickup with a handoff code (22 features, 9): the two server addresses, with a
 * fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

// The handed-over step runs with the seller's trusted session (sealed item protection)
jest.mock('../api-util/sdk', () => {
  const actual = jest.requireActual('../api-util/sdk');
  return { ...actual, getTrustedSdk: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { getTrustedSdk } = require('../api-util/sdk');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const pickup = require('../api-util/capeswapPickup/pickup');
const { status, confirm } = require('./capeswapPickup');

const TX = '00000000-0000-4000-8000-0000000000f1';
const LISTING = '00000000-0000-4000-8000-0000000000e1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const STRANGER = '00000000-0000-4000-8000-0000000000d1';
const CODE = pickup.codeFor(TX);
const WRONG = `${(Number(CODE) + 1) % 1000000}`.padStart(6, '0');

const PAID = ['transition/request-payment', 'transition/confirm-payment'];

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

let sellers = 0;
const nextSeller = () => {
  sellers += 1;
  return `00000000-0000-4000-8000-${`${sellers}`.padStart(12, '0')}`;
};

const order = ({ transitions = PAID, deliveryMethod = 'pickup', metadata = {}, seller } = {}) => ({
  id: { uuid: TX },
  type: 'transaction',
  attributes: {
    lastTransition: transitions[transitions.length - 1],
    transitions: transitions.map(transition => ({ transition })),
    protectedData: { deliveryMethod },
    metadata,
  },
  relationships: {
    customer: { data: { id: { uuid: BUYER }, type: 'user' } },
    provider: { data: { id: { uuid: seller }, type: 'user' } },
    listing: { data: { id: { uuid: LISTING }, type: 'listing' } },
  },
});

// One fake marketplace: the order as the user's own access and as the server's access see it
const world = (options = {}) => {
  const seller = nextSeller();
  const state = { tx: order({ ...options, seller }), transitions: [], posts: [] };
  const sdk = {
    transactions: {
      show: jest.fn(async () => {
        if (options.hidden) {
          const error = new Error('forbidden');
          error.status = 403;
          throw error;
        }
        return { data: { data: state.tx } };
      }),
      transition: jest.fn(async body => {
        state.transitions.push(body);
        return { data: {} };
      }),
    },
  };
  const client = {
    get: jest.fn(async path => {
      if (path === 'listings/show') {
        return {
          data: {
            attributes: {
              publicData: { pickupArea: 'Austin, TX' },
              privateData: options.noAddress ? {} : { pickupAddress: 'Cafe Uno, 1 Main St' },
            },
          },
        };
      }
      return { data: state.tx };
    }),
    post: jest.fn(async (path, body) => {
      state.posts.push({ path, body });
      // What was saved is what the next read sees
      state.tx.attributes.metadata = { ...state.tx.attributes.metadata, ...body.metadata };
      return { data: {} };
    }),
  };
  return { state, sdk, client, seller };
};

const SELLER = 'the-seller';
const call = async (handler, w, { userId, body, id = TX, withClient = true } = {}) => {
  setIntegrationClientForTests(withClient ? w.client : null);
  requireUser.mockResolvedValue({ userId: userId === SELLER ? w.seller : userId, sdk: w.sdk });
  getTrustedSdk.mockResolvedValue(w.sdk);
  const res = fakeRes();
  await handler({ params: { id }, body }, res);
  return res;
};

afterEach(() => {
  setIntegrationClientForTests(null);
  requireUser.mockReset();
  getTrustedSdk.mockReset();
});

describe('GET /api/capeswap/pickup/:id', () => {
  it('shows the buyer of a paid pickup order the address and their code', async () => {
    const res = await call(status, world(), { userId: BUYER });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      role: 'customer',
      state: 'waiting',
      locked: false,
      minutesLeft: 0,
      code: CODE,
      area: 'Austin, TX',
      address: 'Cafe Uno, 1 Main St',
    });
  });

  it('shows the seller the address and the tries left, never the code', async () => {
    const w = world({ metadata: { [pickup.PICKUP_KEY]: { tries: 2 } } });
    const res = await call(status, w, { userId: SELLER });
    expect(res.body.role).toBe('provider');
    expect(res.body.triesLeft).toBe(3);
    expect(res.body.address).toBe('Cafe Uno, 1 Main St');
    expect(res.body).not.toHaveProperty('code');
    expect(JSON.stringify(res.body)).not.toContain(CODE);
  });

  it('keeps the address and the code back until the order is paid', async () => {
    const w = world({ transitions: ['transition/request-payment'] });
    const res = await call(status, w, { userId: BUYER });
    expect(res.body).toEqual({
      ok: true,
      role: 'customer',
      state: 'unpaid',
      locked: false,
      minutesLeft: 0,
    });
    expect(w.client.get).not.toHaveBeenCalled();
  });

  it('shows no code once the item was handed over, or the order was cancelled', async () => {
    const done = await call(
      status,
      world({ transitions: [...PAID, 'transition/mark-delivered'] }),
      {
        userId: BUYER,
      }
    );
    expect(done.body.state).toBe('done');
    expect(done.body).not.toHaveProperty('code');
    expect(done.body.address).toBe('Cafe Uno, 1 Main St');
    const closed = await call(status, world({ transitions: [...PAID, 'transition/cancel'] }), {
      userId: BUYER,
    });
    expect(closed.body.state).toBe('closed');
    expect(closed.body).not.toHaveProperty('address');
    expect(closed.body).not.toHaveProperty('code');
  });

  it('answers "not found" to anyone else, for a shipped order, and for a bad ID', async () => {
    expect((await call(status, world(), { userId: STRANGER })).statusCode).toBe(404);
    expect((await call(status, world({ hidden: true }), { userId: STRANGER })).statusCode).toBe(
      404
    );
    expect(
      (await call(status, world({ deliveryMethod: 'shipping' }), { userId: BUYER })).statusCode
    ).toBe(404);
    expect((await call(status, world(), { userId: BUYER, id: 'nope' })).statusCode).toBe(400);
  });

  it('says so when the listing has no pickup address', async () => {
    const res = await call(status, world({ noAddress: true }), { userId: BUYER });
    expect(res.body.addressMissing).toBe(true);
    expect(res.body).not.toHaveProperty('address');
    expect(res.body.code).toBe(CODE);
  });
});

describe('POST /api/capeswap/pickup/:id/confirm', () => {
  it('finishes the handoff when the seller types the buyer’s code', async () => {
    const w = world();
    const res = await call(confirm, w, { userId: SELLER, body: { code: CODE } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(w.state.transitions).toHaveLength(1);
    expect(w.state.transitions[0].transition).toBe('transition/mark-delivered');
    expect(w.state.transitions[0].id.uuid).toBe(TX);
    expect(w.state.tx.attributes.metadata[pickup.PICKUP_KEY].tries).toBe(0);
  });

  it('counts a wrong code and says how many tries are left', async () => {
    const w = world();
    const res = await call(confirm, w, { userId: SELLER, body: { code: WRONG } });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ ok: false, error: 'bad-request', reason: 'wrong', triesLeft: 4 });
    expect(w.state.transitions).toEqual([]);
    expect(w.state.posts).toEqual([
      {
        path: 'transactions/update_metadata',
        body: { id: TX, metadata: { [pickup.PICKUP_KEY]: { tries: 1 } } },
      },
    ]);
  });

  it('locks the order for an hour at the 5th wrong try, even for the right code', async () => {
    const w = world({ metadata: { [pickup.PICKUP_KEY]: { tries: 4 } } });
    const fifth = await call(confirm, w, { userId: SELLER, body: { code: WRONG } });
    expect(fifth.statusCode).toBe(409);
    expect(fifth.body).toEqual({ ok: false, error: 'conflict', reason: 'locked', minutesLeft: 60 });

    const right = await call(confirm, w, { userId: SELLER, body: { code: CODE } });
    expect(right.statusCode).toBe(409);
    expect(right.body.reason).toBe('locked');
    expect(w.state.transitions).toEqual([]);
    // A locked order counts no more tries
    expect(w.state.posts).toHaveLength(1);

    const seen = await call(status, w, { userId: SELLER });
    expect(seen.body.locked).toBe(true);
    expect(seen.body.minutesLeft).toBe(60);
  });

  it('lets the seller try again once the hour is over', async () => {
    const w = world({
      metadata: { [pickup.PICKUP_KEY]: { tries: 0, lockedUntil: '2020-01-01T00:00:00.000Z' } },
    });
    const res = await call(confirm, w, { userId: SELLER, body: { code: CODE } });
    expect(res.statusCode).toBe(200);
    expect(w.state.transitions).toHaveLength(1);
  });

  it('is for the seller only', async () => {
    const w = world();
    const res = await call(confirm, w, { userId: BUYER, body: { code: CODE } });
    expect(res.statusCode).toBe(403);
    expect(w.state.transitions).toEqual([]);
    expect((await call(confirm, w, { userId: STRANGER, body: { code: CODE } })).statusCode).toBe(
      404
    );
  });

  it('does nothing twice, and nothing for an order that is not waiting', async () => {
    const done = world({ transitions: [...PAID, 'transition/mark-delivered'] });
    const again = await call(confirm, done, { userId: SELLER, body: { code: CODE } });
    expect(again.body).toEqual({ ok: true, already: true });
    expect(done.state.transitions).toEqual([]);

    const cancelled = world({ transitions: [...PAID, 'transition/cancel'] });
    const res = await call(confirm, cancelled, { userId: SELLER, body: { code: CODE } });
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('closed');
  });

  it('refuses a code that is not text, and says so when the server keys are missing', async () => {
    const w = world();
    expect((await call(confirm, w, { userId: SELLER, body: { code: 123456 } })).statusCode).toBe(
      400
    );
    expect((await call(confirm, w, { userId: SELLER, body: {} })).statusCode).toBe(400);
    const res = await call(confirm, w, { userId: SELLER, body: { code: CODE }, withClient: false });
    expect(res.statusCode).toBe(503);
    expect(w.state.transitions).toEqual([]);
  });
});
