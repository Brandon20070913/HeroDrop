const { createShippo, LabelError } = require('./shippo');
const { keyStatus, offReason, isLabelsReady } = require('./settings');

const TEST_KEY = 'shippo_test_0123456789abcdef';
const LIVE_KEY = 'shippo_live_0123456789abcdef';
const INTEGRATION = {
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
};

const okAnswer = body => ({ ok: true, status: 200, json: () => Promise.resolve(body) });
const failAnswer = (status, body = {}) => ({
  ok: false,
  status,
  json: () => Promise.resolve(body),
});

describe('CapeSwap labels key and switch', () => {
  it('tells test, live, missing and odd keys apart without showing them', () => {
    expect(keyStatus({})).toBe('missing');
    expect(keyStatus({ SHIPPO_API_TOKEN: '  ' })).toBe('missing');
    expect(keyStatus({ SHIPPO_API_TOKEN: TEST_KEY })).toBe('ok');
    expect(keyStatus({ SHIPPO_API_TOKEN: ` ${TEST_KEY} ` })).toBe('ok');
    expect(keyStatus({ SHIPPO_API_TOKEN: LIVE_KEY })).toBe('live');
    expect(keyStatus({ SHIPPO_API_TOKEN: 'shippo_test_' })).toBe('not-test');
    expect(keyStatus({ SHIPPO_API_TOKEN: 'abc123' })).toBe('not-test');
  });

  it('starts off, and needs the switch, a test key and the Integration API keys', () => {
    expect(offReason({})).toBe('switch-off');
    expect(offReason({ SHIPPO_API_TOKEN: TEST_KEY, ...INTEGRATION })).toBe('switch-off');
    expect(offReason({ CAPESWAP_LABELS_ENABLED: 'yes', SHIPPO_API_TOKEN: TEST_KEY })).toBe(
      'switch-off'
    );
    expect(offReason({ CAPESWAP_LABELS_ENABLED: 'true' })).toBe('no-key');
    expect(offReason({ CAPESWAP_LABELS_ENABLED: 'true', SHIPPO_API_TOKEN: LIVE_KEY })).toBe(
      'live-key-refused'
    );
    expect(offReason({ CAPESWAP_LABELS_ENABLED: 'true', SHIPPO_API_TOKEN: 'abc' })).toBe(
      'not-a-test-key'
    );
    expect(offReason({ CAPESWAP_LABELS_ENABLED: 'true', SHIPPO_API_TOKEN: TEST_KEY })).toBe(
      'no-integration-keys'
    );
    expect(
      isLabelsReady({
        CAPESWAP_LABELS_ENABLED: ' TRUE ',
        SHIPPO_API_TOKEN: TEST_KEY,
        ...INTEGRATION,
      })
    ).toBe(true);
  });
});

describe('CapeSwap labels connection', () => {
  it('refuses a live key before any call', () => {
    const transport = jest.fn();
    let error = null;
    try {
      createShippo({ env: { SHIPPO_API_TOKEN: LIVE_KEY }, transport });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(LabelError);
    expect(error.code).toBe('live-key-refused');
    expect(error.message).not.toContain(LIVE_KEY);
    expect(transport).not.toHaveBeenCalled();
  });

  it('refuses a missing key and a key that is not a test key', () => {
    expect(() => createShippo({ env: {} })).toThrow(expect.objectContaining({ code: 'no-key' }));
    expect(() => createShippo({ env: { SHIPPO_API_TOKEN: 'abc' } })).toThrow(
      expect.objectContaining({ code: 'not-a-test-key' })
    );
  });

  it('sends the key only in the ShippoToken header, to the label company', async () => {
    const transport = jest.fn(() => Promise.resolve(okAnswer({ results: [] })));
    const shippo = createShippo({ env: { SHIPPO_API_TOKEN: TEST_KEY }, transport });
    await shippo.checkKey();
    const [url, options] = transport.mock.calls[0];
    expect(url).toBe('https://api.goshippo.com/carrier_accounts/?results=1');
    expect(url).not.toContain(TEST_KEY);
    expect(options.headers.Authorization).toBe(`ShippoToken ${TEST_KEY}`);
    expect(options.headers['SHIPPO-ACCOUNT-ID']).toBeUndefined();
  });

  it('acts for a seller account when given one', async () => {
    const transport = jest.fn(() => Promise.resolve(okAnswer({})));
    const shippo = createShippo({
      env: { SHIPPO_API_TOKEN: TEST_KEY },
      transport,
      accountId: 'acct_1',
    });
    await shippo.request('GET', '/shipments/');
    expect(transport.mock.calls[0][1].headers['SHIPPO-ACCOUNT-ID']).toBe('acct_1');
  });

  it('turns refusals into short codes that never carry the key', async () => {
    const onKeyRejected = jest.fn();
    const answers = [failAnswer(401), failAnswer(429), failAnswer(503), failAnswer(400)];
    const transport = jest.fn(() => Promise.resolve(answers.shift()));
    const shippo = createShippo({
      env: { SHIPPO_API_TOKEN: TEST_KEY },
      transport,
      onKeyRejected,
    });
    const codes = [];
    for (let i = 0; i < 4; i += 1) {
      try {
        await shippo.checkKey();
      } catch (e) {
        codes.push(e.code);
        expect(e.message).not.toContain(TEST_KEY);
        expect(JSON.stringify(e)).not.toContain(TEST_KEY);
      }
    }
    expect(codes).toEqual(['key-rejected', 'busy', 'no-answer', 'refused']);
    expect(onKeyRejected).toHaveBeenCalledTimes(1);
  });

  it('a 401/403 while making or setting up a seller account is refused, not a bad key', async () => {
    const onKeyRejected = jest.fn();
    const answers = [failAnswer(401), failAnswer(403), failAnswer(401)];
    const transport = jest.fn(() => Promise.resolve(answers.shift()));
    const shippo = createShippo({
      env: { SHIPPO_API_TOKEN: TEST_KEY },
      transport,
      onKeyRejected,
    });
    const tries = [
      () => shippo.createManagedAccount({ email: 'sam@example.com' }),
      () => shippo.registerCarrier('usps'),
      () => shippo.checkKey(),
    ];
    const codes = [];
    for (const attempt of tries) {
      try {
        await attempt();
      } catch (e) {
        codes.push([e.code, e.status]);
      }
    }
    expect(codes).toEqual([['refused', 401], ['refused', 403], ['key-rejected', 401]]);
    // Only the plain call says the key is bad
    expect(onKeyRejected).toHaveBeenCalledTimes(1);
  });

  it('answers no-answer when the label company is not reachable', async () => {
    const transport = jest.fn(() => Promise.reject(new Error('socket hang up')));
    const shippo = createShippo({ env: { SHIPPO_API_TOKEN: TEST_KEY }, transport });
    await expect(shippo.checkKey()).rejects.toMatchObject({ code: 'no-answer' });
  });
});
