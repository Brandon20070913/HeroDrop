/**
 * CapeSwap 20 Firsts: the review routes answer 404 for queues whose feature is off.
 */
jest.mock('../../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn(async () => null) };
});

const { requireUser } = require('../../api-util/capeswapFirsts/routeHelpers');
const review = require('./review');

const OFF = [
  'FIRSTS_FAMILY_MODE_ENABLED',
  'FIRSTS_EDITION_GUARD_ENABLED',
  'FIRSTS_RECEIPT_ON_FILE_ENABLED',
  'FIRSTS_RETURN_FINGERPRINT_ENABLED',
  // CapeSwap History (17) also uses the Edition duplicates queue
  'FIRSTS_CAPESWAP_HISTORY_ENABLED',
];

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

describe('CapeSwap Firsts review routes and the switches', () => {
  const saved = {};
  beforeEach(() => {
    OFF.forEach(key => {
      saved[key] = process.env[key];
    });
    requireUser.mockClear();
  });
  afterEach(() => {
    OFF.forEach(key => {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    });
  });

  it('answers 404 to the list while all the queue features are off', async () => {
    OFF.forEach(key => {
      process.env[key] = 'false';
    });
    const res = fakeRes();
    await review.list({ query: {} }, res);
    expect(res.statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
  });

  it('checks who is asking while one queue feature is on', async () => {
    process.env.FIRSTS_FAMILY_MODE_ENABLED = 'true';
    process.env.FIRSTS_EDITION_GUARD_ENABLED = 'false';
    const res = fakeRes();
    await review.list({ query: {} }, res);
    expect(requireUser).toHaveBeenCalled();
    expect(res.statusCode).toBe(null);
  });

  it('answers 404 to a decision on the Mature flags queue while Family Mode is off', async () => {
    process.env.FIRSTS_FAMILY_MODE_ENABLED = 'false';
    const res = fakeRes();
    await review.decide(
      { body: { queue: 'mature', id: '00000000-0000-4000-8000-00000000000a', action: 'reject' } },
      res
    );
    expect(res.statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
  });

  it('checks who is asking for a decision while Family Mode is on', async () => {
    process.env.FIRSTS_FAMILY_MODE_ENABLED = 'true';
    const res = fakeRes();
    await review.decide(
      { body: { queue: 'mature', id: '00000000-0000-4000-8000-00000000000a', action: 'reject' } },
      res
    );
    expect(requireUser).toHaveBeenCalled();
  });
});
