/**
 * CapeSwap labels: the server addresses, with a fake Sharetribe and a fake label company.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { resetLabelsSetupForTests } = require('../api-util/capeswapLabels/setup');
const labels = require('./capeswapLabels');

const TEST_KEY = 'shippo_test_0123456789abcdef';
const ENV = {
  CAPESWAP_LABELS_ENABLED: 'true',
  SHIPPO_API_TOKEN: TEST_KEY,
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret',
};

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

beforeEach(() => {
  resetLabelsSetupForTests();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('Build 1: the status address', () => {
  it('does not exist while the switch is off', async () => {
    const res = fakeRes();
    await labels.status({}, res, { env: { ...ENV, CAPESWAP_LABELS_ENABLED: 'false' } });
    expect(res.statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
  });

  it('tells an admin what is wrong, never the key', async () => {
    requireUser.mockResolvedValue({ userId: 'admin', isAdmin: true });
    const res = fakeRes();
    await labels.status({}, res, { env: { ...ENV, SHIPPO_API_TOKEN: 'shippo_live_abc123' } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, on: false, reason: 'live-key-refused' });
    expect(JSON.stringify(res.body)).not.toContain('shippo_live_abc123');
    expect(requireUser.mock.calls[0][2]).toEqual({ admin: true });
  });
});
