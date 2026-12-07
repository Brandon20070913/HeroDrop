/**
 * CapeSwap AI features: the server addresses. Sharetribe and Claude are both faked.
 */
jest.mock('../api-util/sdk', () => ({ getSdk: jest.fn() }));

const { getSdk } = require('../api-util/sdk');
const claudeClient = require('../api-util/capeswapAi/claudeClient');
const marketplaceSetup = require('../api-util/capeswapAi/marketplaceSetup');
const { fakeClaude, SETUP } = require('../api-util/capeswapAi/testHelpers');
const capeswapAi = require('./capeswap-ai');

const KEY = 'fake-key-for-tests';
const photo = { mediaType: 'image/jpeg', data: Buffer.from('jpeg').toString('base64') };

const snapAnswer = {
  showsCollectible: true,
  franchise: 'star-wars',
  isLego: true,
  categoryId: { value: 'lego-sets', confidence: 'high' },
  title: { value: 'LEGO Star Wars Millennium Falcon', confidence: 'high' },
  description: { value: 'A LEGO Star Wars set in its box.', confidence: 'medium' },
  identified: {
    brand: { value: 'LEGO', confidence: 'high' },
    line: null,
    character: null,
    itemNumber: null,
    edition: null,
    scale: null,
    included: null,
    itemCondition: null,
    boxCondition: null,
  },
  fields: [{ key: 'universe', value: 'star-wars', confidence: 'high', reason: 'Box logo' }],
  flaws: [],
  missing: [],
  knockoffSigns: ['Box art printed off-center'],
};

// A small stand-in for Express's response
const mockRes = () => {
  const res = { statusCode: 200, body: null, headers: {} };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = (name, value) => {
    res.headers[name] = value;
    return res;
  };
  res.json = body => {
    res.body = body;
    return res;
  };
  res.end = () => res;
  return res;
};

const fakeSdk = userId => ({
  currentUser: {
    show: () =>
      userId
        ? Promise.resolve({ data: { data: { id: { uuid: userId } } } })
        : Promise.reject({ status: 401 }),
  },
  assetsByAlias: () => Promise.reject(new Error('not used: the setup is stubbed')),
});

describe('CapeSwap AI addresses', () => {
  const env = process.env;
  let logSpy;

  beforeEach(() => {
    process.env = { ...env, ANTHROPIC_API_KEY: KEY, AI_SNAP_ENABLED: 'true' };
    claudeClient.resetSiteCounterForTests();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(marketplaceSetup, 'loadSetup').mockResolvedValue(SETUP);
  });

  afterEach(() => {
    process.env = env;
    claudeClient.setTransportForTests(null);
    jest.restoreAllMocks();
  });

  it('say which features are on', () => {
    const res = mockRes();
    capeswapAi.features({}, res);
    expect(res.body).toEqual({ snap: true, import: false, ask: false });
    expect(res.headers['Cache-Control']).toBe('no-store');
  });

  it('do nothing when Snap and list is off', async () => {
    process.env.AI_SNAP_ENABLED = 'false';
    const res = mockRes();
    await capeswapAi.snap({ body: { photos: [photo] } }, res);
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ ok: false, error: 'off' });
  });

  it('ask a visitor to log in', async () => {
    getSdk.mockReturnValue(fakeSdk(null));
    const res = mockRes();
    await capeswapAi.snap({ body: { photos: [photo] } }, res);
    expect(res.statusCode).toBe(401);
  });

  it('refuse photos that are not usable', async () => {
    getSdk.mockReturnValue(fakeSdk('seller-1'));
    const res = mockRes();
    await capeswapAi.snap({ body: { photos: [] } }, res);
    expect(res.statusCode).toBe(400);
  });

  it('return the suggestion and log knockoff signs for review', async () => {
    getSdk.mockReturnValue(fakeSdk('seller-2'));
    claudeClient.setTransportForTests(fakeClaude(snapAnswer).transport);
    const res = mockRes();
    await capeswapAi.snap({ body: { photos: [photo] } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.suggestion.fields.universe.value).toBe('star-wars');
    expect(res.body.left).toBe(29);
    const logged = logSpy.mock.calls.map(args => args.join(' ')).join('\n');
    expect(logged).toContain('[capeswap-ai-review]');
    expect(logged).toContain('seller-2');
  });

  it('stop a seller after 30 checks a day, without counting failed ones', async () => {
    getSdk.mockReturnValue(fakeSdk('seller-3'));

    // A failure from Anthropic does not use up a check
    claudeClient.setTransportForTests(fakeClaude('x', { status: 500 }).transport);
    const failed = mockRes();
    await capeswapAi.snap({ body: { photos: [photo] } }, failed);
    expect(failed.body).toEqual({ ok: false, error: 'failed' });

    claudeClient.setTransportForTests(fakeClaude(snapAnswer).transport);
    for (let i = 0; i < 30; i += 1) {
      const res = mockRes();
      await capeswapAi.snap({ body: { photos: [photo] } }, res);
      expect(res.statusCode).toBe(200);
    }
    const res = mockRes();
    await capeswapAi.snap({ body: { photos: [photo] } }, res);
    expect(res.statusCode).toBe(429);
    expect(res.body.error).toBe('limit-day');
  });

  it('turn a slow answer into a friendly timeout', () => {
    expect(capeswapAi.errorFor(new claudeClient.AiError('timeout'))).toBe('timeout');
    expect(capeswapAi.errorFor(new claudeClient.AiError('site-limit'))).toBe('busy');
    expect(capeswapAi.errorFor(new Error('anything'))).toBe('failed');
  });
});
