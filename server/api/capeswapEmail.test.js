/**
 * CapeSwap emails (the cart reminder, 22 features, 11): unsubscribing with the link from an
 * email, the member's own setting and the admin's preview, with a fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

jest.mock('../api-util/capeswapEmail/sender', () => {
  const actual = jest.requireActual('../api-util/capeswapEmail/sender');
  return { ...actual, createSender: jest.fn(() => null) };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { createSender } = require('../api-util/capeswapEmail/sender');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { OFF_KEY, tokenFor } = require('../api-util/capeswapEmail/unsubscribe');
const {
  unsubscribe,
  preferences,
  adminCartPreview,
  adminCartReminders,
  adminCartTest,
} = require('./capeswapEmail');

const BUYER = '00000000-0000-4000-8000-0000000000b1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const A = '00000000-0000-4000-8000-0000000000a1';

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

const fakeClient = (privateData = {}, metadata = {}) => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async (path, query) => {
      if (path === 'listings/query') {
        return {
          data: [
            {
              id: { uuid: A },
              attributes: {
                title: 'Ring',
                state: 'published',
                deleted: false,
                price: { amount: 2500, currency: 'USD' },
              },
              relationships: {
                currentStock: { data: { id: { uuid: 'stock-a' }, type: 'stock' } },
                author: { data: { id: { uuid: OTHER }, type: 'user' } },
              },
            },
          ],
          included: [{ id: { uuid: 'stock-a' }, type: 'stock', attributes: { quantity: 1 } }],
        };
      }
      return { data: { id: query.id, attributes: { profile: { metadata, privateData } } } };
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

// What is saved for these switches: in private data, and nothing in public any more
const saved = off => ({ privateData: { [OFF_KEY]: off }, metadata: { [OFF_KEY]: null } });

let ipCount = 0;
const linkCall = async (client, params, { inBody = false } = {}) => {
  setIntegrationClientForTests(client);
  const res = fakeRes();
  ipCount += 1;
  const req = { ip: `10.0.0.${ipCount}`, query: inBody ? {} : params, body: inBody ? params : {} };
  await unsubscribe(req, res);
  return res;
};

afterEach(() => {
  setIntegrationClientForTests(null);
  requireUser.mockReset();
  createSender.mockReset();
  createSender.mockImplementation(() => null);
});

describe('POST /api/capeswap/email/unsubscribe', () => {
  const link = { u: BUYER, l: 'cart', t: tokenFor(BUYER, 'cart') };

  it('switches cart emails off with the link from an email, without signing in', async () => {
    const client = fakeClient();
    const res = await linkCall(client, link);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, list: 'cart' });
    expect(client.posts).toEqual([
      {
        path: 'users/update_profile',
        body: { id: BUYER, ...saved({ cart: true }) },
      },
    ]);
    expect(requireUser).not.toHaveBeenCalled();
  });

  it('takes the link’s parts from the body too, and does nothing twice', async () => {
    const client = fakeClient({ [OFF_KEY]: { cart: true } });
    const res = await linkCall(client, link, { inBody: true });
    expect(res.statusCode).toBe(200);
    expect(client.posts).toEqual([]);
  });

  it('keeps what was switched off before the choices were private', async () => {
    const client = fakeClient({}, { [OFF_KEY]: { alerts: true } });
    await linkCall(client, link);
    expect(client.posts[0].body).toEqual({ id: BUYER, ...saved({ alerts: true, cart: true }) });
  });

  it('refuses a link that was changed, or made for another member', async () => {
    const client = fakeClient();
    expect((await linkCall(client, { ...link, u: OTHER })).statusCode).toBe(400);
    expect((await linkCall(client, { ...link, t: 'f'.repeat(32) })).statusCode).toBe(400);
    expect((await linkCall(client, { ...link, l: 'everything' })).statusCode).toBe(400);
    expect((await linkCall(client, {})).statusCode).toBe(400);
    expect(client.posts).toEqual([]);
  });

  it('says so when the server keys are missing', async () => {
    const res = await linkCall(null, link);
    expect(res.statusCode).toBe(503);
  });
});

describe('the link from an alert email (Build 7)', () => {
  it('switches alert emails off, and only those', async () => {
    const client = fakeClient();
    const res = await linkCall(client, { u: BUYER, l: 'alerts', t: tokenFor(BUYER, 'alerts') });
    expect(res.body).toEqual({ ok: true, list: 'alerts' });
    expect(client.posts[0].body).toEqual({ id: BUYER, ...saved({ alerts: true }) });
  });

  it('refuses a cart link’s check code for alerts', async () => {
    const client = fakeClient();
    const res = await linkCall(client, { u: BUYER, l: 'alerts', t: tokenFor(BUYER, 'cart') });
    expect(res.statusCode).toBe(400);
    expect(client.posts).toEqual([]);
  });
});

describe('POST /api/capeswap/email/preferences', () => {
  const call = async (client, body) => {
    setIntegrationClientForTests(client);
    requireUser.mockResolvedValue({ userId: BUYER });
    const res = fakeRes();
    await preferences({ body }, res);
    return res;
  };

  it('lets a signed-in member switch cart emails off and back on', async () => {
    const off = fakeClient();
    expect((await call(off, { cart: false })).body).toEqual({ ok: true, cart: false });
    expect(off.posts[0].body).toEqual({ id: BUYER, ...saved({ cart: true }) });

    const on = fakeClient({ [OFF_KEY]: { cart: true } });
    expect((await call(on, { cart: true })).body).toEqual({ ok: true, cart: true });
    expect(on.posts[0].body).toEqual({ id: BUYER, ...saved({ cart: false }) });
  });

  it('refuses anything but yes or no', async () => {
    const client = fakeClient();
    expect((await call(client, { cart: 'no' })).statusCode).toBe(400);
    expect((await call(client, {})).statusCode).toBe(400);
    expect(client.posts).toEqual([]);
  });

  it('switches alert emails (Build 7) off and back on, and leaves cart emails as they are', async () => {
    const off = fakeClient({ [OFF_KEY]: { cart: true } });
    expect((await call(off, { alerts: false })).body).toEqual({ ok: true, alerts: false });
    expect(off.posts[0].body).toEqual({
      id: BUYER,
      ...saved({ cart: true, alerts: true }),
    });

    const on = fakeClient({ [OFF_KEY]: { alerts: true } });
    expect((await call(on, { alerts: true })).body).toEqual({ ok: true, alerts: true });
    expect(on.posts[0].body).toEqual({ id: BUYER, ...saved({ alerts: false }) });
  });

  it('changes one kind of email in one call, and only kinds it knows', async () => {
    const client = fakeClient();
    expect((await call(client, { cart: false, alerts: false })).statusCode).toBe(400);
    expect((await call(client, { newsletter: false })).statusCode).toBe(400);
    expect(client.posts).toEqual([]);
  });
});

describe('POST /api/capeswap/admin/cart-reminders/preview', () => {
  const call = async (client, cart) => {
    setIntegrationClientForTests(client);
    requireUser.mockResolvedValue({
      userId: BUYER,
      user: { attributes: { profile: { firstName: 'Sam', privateData: { cart } } } },
    });
    const res = fakeRes();
    await adminCartPreview({ body: {} }, res);
    return res;
  };

  it('shows the email the admin’s own cart would get, and sends or saves nothing', async () => {
    const client = fakeClient();
    const res = await call(client, [A]);
    expect(res.statusCode).toBe(200);
    expect(res.body.subject).toBe('An item is still in your CapeSwap cart');
    expect(res.body.text).toContain('- Ring, $25.00');
    expect(res.body.items).toBe(1);
    expect(client.posts).toEqual([]);
    expect(requireUser.mock.calls[0][2]).toEqual({ admin: true });
  });

  it('says so when the cart is empty', async () => {
    expect((await call(fakeClient(), [])).body).toEqual({ ok: true, empty: true });
  });
});

describe('POST /api/capeswap/admin/cart-reminders/test', () => {
  let adminCount = 0;
  const call = async ({
    client = fakeClient(),
    cart = [A],
    sender,
    email = 'owner@example.test',
  }) => {
    setIntegrationClientForTests(client);
    createSender.mockImplementation(() => sender || null);
    adminCount += 1;
    requireUser.mockResolvedValue({
      // Its own admin each time, so the brake of one test never stops another
      userId: `00000000-0000-4000-8000-0000000001${`${adminCount}`.padStart(2, '0')}`,
      user: { attributes: { email, profile: { firstName: 'Sam', privateData: { cart } } } },
    });
    const res = fakeRes();
    await adminCartTest({ body: {} }, res);
    return { res, client };
  };
  const realSender = send => ({ name: 'resend', label: 'Resend', dryRun: false, send });

  it('sends the admin their own cart’s email, to their own address, and saves nothing', async () => {
    const send = jest.fn(async () => ({ ok: true }));
    const { res, client } = await call({ sender: realSender(send) });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, sent: true });
    expect(send).toHaveBeenCalledTimes(1);
    const message = send.mock.calls[0][0];
    expect(message.to).toBe('owner@example.test');
    expect(message.subject).toBe('An item is still in your CapeSwap cart');
    expect(message.text).toContain('- Ring, $25.00');
    expect(message.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(client.posts).toEqual([]);
    expect(requireUser.mock.calls[0][2]).toEqual({ admin: true });
  });

  it('passes on what the email service said when it refuses', async () => {
    const send = jest.fn(async () => ({
      ok: false,
      status: 403,
      error: 'validation_error',
      detail: 'The capeswap.test domain is not verified.',
    }));
    const { res } = await call({ sender: realSender(send) });
    expect(res.statusCode).toBe(502);
    expect(res.body).toEqual({
      ok: false,
      error: 'failed',
      reason: 'refused',
      service: 'Resend',
      detail: 'The capeswap.test domain is not verified.',
    });
  });

  it('sends nothing without a real email service, in a practice run, or for an empty cart', async () => {
    expect((await call({ sender: null })).res.statusCode).toBe(503);
    const practice = { name: 'log', label: 'log', dryRun: true, send: jest.fn() };
    expect((await call({ sender: practice })).res.statusCode).toBe(503);
    expect(practice.send).not.toHaveBeenCalled();
    const send = jest.fn();
    const empty = await call({ sender: realSender(send), cart: [] });
    expect(empty.res.body).toEqual({ ok: true, empty: true });
    expect(send).not.toHaveBeenCalled();
  });
});

describe('GET /api/capeswap/admin/cart-reminders', () => {
  const saved = {};
  const NAMES = [
    'CAPESWAP_EMAIL_PROVIDER',
    'RESEND_API_KEY',
    'CAPESWAP_EMAIL_FROM',
    'CAPESWAP_EMAIL_POSTAL_ADDRESS',
  ];
  beforeEach(() => {
    NAMES.forEach(name => {
      saved[name] = process.env[name];
      delete process.env[name];
    });
  });
  afterEach(() => {
    NAMES.forEach(name => {
      if (saved[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = saved[name];
      }
    });
  });
  const call = async () => {
    requireUser.mockResolvedValue({ userId: BUYER, user: { attributes: {} } });
    const res = fakeRes();
    await adminCartReminders({ query: {} }, res);
    return res.body;
  };

  it('says which service is chosen and what is still missing, and never the key', async () => {
    process.env.CAPESWAP_EMAIL_PROVIDER = 'resend';
    const missing = await call();
    expect(missing).toMatchObject({
      ok: true,
      service: null,
      chosen: 'Resend',
      keySet: false,
      fromSet: false,
      postalSet: false,
      practiceRun: false,
    });
    process.env.RESEND_API_KEY = 're_test_secret_key';
    process.env.CAPESWAP_EMAIL_FROM = 'CapeSwap <hello@send.capeswap.test>';
    process.env.CAPESWAP_EMAIL_POSTAL_ADDRESS = 'CapeSwap, 1 Main St';
    createSender.mockImplementation(() => ({ name: 'resend', label: 'Resend', dryRun: false }));
    const ready = await call();
    expect(ready).toMatchObject({
      service: 'Resend',
      chosen: 'Resend',
      keySet: true,
      fromSet: true,
    });
    expect(JSON.stringify(ready)).not.toContain('re_test_secret_key');
    expect(JSON.stringify(ready)).not.toContain('hello@send');
  });
});
