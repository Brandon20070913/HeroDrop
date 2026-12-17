/**
 * CapeSwap alerts (Build 7, switch ALERTS): the server addresses, with a stand-in for the
 * signed-in member and for the alerts service.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { setAlertsForTests } = require('../api-util/capeswapAlerts');
const { save, remove, pause, resetForTests } = require('./capeswapAlerts');

const MEMBER = '00000000-0000-4000-8000-0000000000b1';
const LISTING = '00000000-0000-4000-8000-0000000000A1';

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

const service = (answers = {}) => ({
  add: jest.fn(async () => answers.add || { ok: true, id: 'aaaaaaaa01', existed: false, count: 1 }),
  remove: jest.fn(async () => answers.remove || { ok: true, count: 0 }),
  pause: jest.fn(async () => answers.pause || { ok: true }),
});

const call = async (fn, body) => {
  const res = fakeRes();
  await fn({ body }, res);
  return res;
};

const before = process.env.ALERTS;

beforeEach(() => {
  process.env.ALERTS = 'true';
  resetForTests();
  requireUser.mockReset();
  requireUser.mockImplementation(async () => ({ userId: MEMBER }));
});

afterEach(() => {
  setAlertsForTests(null);
  if (before === undefined) {
    delete process.env.ALERTS;
  } else {
    process.env.ALERTS = before;
  }
});

describe('while ALERTS is off', () => {
  it('answers "not found" and touches nothing', async () => {
    delete process.env.ALERTS;
    const fake = service();
    setAlertsForTests(fake);
    for (const fn of [save, remove, pause]) {
      const res = await call(fn, {
        kind: 'search',
        query: { keywords: 'lego' },
        id: 'aaaaaaaa01',
        paused: true,
      });
      expect(res.statusCode).toBe(404);
    }
    expect(requireUser).not.toHaveBeenCalled();
    expect(fake.add).not.toHaveBeenCalled();
  });
});

describe('saving an alert', () => {
  it('saves a search for the signed-in member', async () => {
    const fake = service();
    setAlertsForTests(fake);
    const res = await call(save, { kind: 'search', query: { keywords: 'lego' }, label: 'lego' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, id: 'aaaaaaaa01', existed: false, count: 1, max: 25 });
    expect(fake.add).toHaveBeenCalledWith(MEMBER, {
      kind: 'search',
      query: { keywords: 'lego' },
      label: 'lego',
    });
  });

  it('saves "another one" by the listing’s ID only', async () => {
    const fake = service();
    setAlertsForTests(fake);
    const res = await call(save, {
      kind: 'item',
      listingId: LISTING,
      label: 'ignored',
      query: { keywords: 'x' },
    });
    expect(res.statusCode).toBe(200);
    expect(fake.add).toHaveBeenCalledWith(MEMBER, {
      kind: 'item',
      listingId: LISTING.toLowerCase(),
    });
  });

  it('refuses what is not an alert before asking who it is', async () => {
    setAlertsForTests(service());
    for (const body of [
      {},
      { kind: 'search', query: { sort: 'price' } },
      { kind: 'item', listingId: 'not-an-id' },
      { kind: 'other', query: { keywords: 'lego' } },
    ]) {
      expect((await call(save, body)).statusCode).toBe(400);
    }
    expect(requireUser).not.toHaveBeenCalled();
  });

  it('says so at 25 alerts, and when there is nothing to look for', async () => {
    setAlertsForTests(service({ add: { problem: 'limit' } }));
    const full = await call(save, { kind: 'search', query: { keywords: 'lego' } });
    expect(full.statusCode).toBe(409);
    expect(full.body).toEqual({ ok: false, error: 'limit', max: 25 });

    setAlertsForTests(service({ add: { problem: 'nothing' } }));
    expect((await call(save, { kind: 'item', listingId: LISTING })).body.error).toBe('nothing');
  });

  it('needs a signed-in member', async () => {
    const fake = service();
    setAlertsForTests(fake);
    requireUser.mockImplementation(async (req, res) => {
      res.status(401).json({ ok: false, error: 'login' });
      return null;
    });
    const res = await call(save, { kind: 'search', query: { keywords: 'lego' } });
    expect(res.statusCode).toBe(401);
    expect(fake.add).not.toHaveBeenCalled();
  });

  it('answers plainly when Sharetribe fails', async () => {
    const fake = service();
    fake.add.mockRejectedValueOnce(Object.assign(new Error('slow'), { status: 503 }));
    setAlertsForTests(fake);
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const res = await call(save, { kind: 'search', query: { keywords: 'lego' } });
    expect(res.statusCode).toBe(502);
    expect(res.body).toEqual({ ok: false, error: 'failed' });
    expect(log.mock.calls.join(' ')).not.toContain('lego');
    log.mockRestore();
  });
});

describe('pausing and deleting', () => {
  it('pauses and deletes the member’s own alert', async () => {
    const fake = service();
    setAlertsForTests(fake);
    expect((await call(pause, { id: 'aaaaaaaa01', paused: true })).body).toEqual({
      ok: true,
      paused: true,
    });
    expect(fake.pause).toHaveBeenCalledWith(MEMBER, 'aaaaaaaa01', true);
    expect((await call(remove, { id: 'aaaaaaaa01' })).body).toEqual({ ok: true, count: 0 });
    expect(fake.remove).toHaveBeenCalledWith(MEMBER, 'aaaaaaaa01');
  });

  it('refuses an ID that is not an alert’s', async () => {
    setAlertsForTests(service());
    expect((await call(remove, { id: '../../x' })).statusCode).toBe(400);
    expect((await call(pause, { id: 'aaaaaaaa01', paused: 'yes' })).statusCode).toBe(400);
  });
});

describe('the brake', () => {
  it('slows one member down after 30 asks in a minute', async () => {
    setAlertsForTests(service());
    let last = null;
    for (let i = 0; i < 31; i += 1) {
      last = await call(pause, { id: 'aaaaaaaa01', paused: true });
    }
    expect(last.statusCode).toBe(429);
  });
});
