const { checkLabelsSetup, isLabelsOn, labelsStatus, resetLabelsSetupForTests } = require('./setup');

const TEST_KEY = 'shippo_test_0123456789abcdef';
const LIVE_KEY = 'shippo_live_0123456789abcdef';
const ON = {
  CAPESWAP_LABELS_ENABLED: 'true',
  SHIPPO_API_TOKEN: TEST_KEY,
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
};

const answer = (ok, status) => ({ ok, status, json: () => Promise.resolve({ results: [] }) });

describe('CapeSwap labels setup check', () => {
  beforeEach(() => resetLabelsSetupForTests());

  it('stays quiet while the switch is off', async () => {
    const log = jest.fn();
    const transport = jest.fn();
    await expect(checkLabelsSetup({ env: {}, transport, log })).resolves.toBe('off');
    expect(log).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
    expect(isLabelsOn({})).toBe(false);
  });

  it('warns about a live key even while the switch is off, without printing it', async () => {
    const log = jest.fn();
    await checkLabelsSetup({ env: { SHIPPO_API_TOKEN: LIVE_KEY }, log });
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'warning', reason: 'live-key-refused' })
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain(LIVE_KEY);
  });

  it('says clearly when the key is missing or live', async () => {
    const log = jest.fn();
    await checkLabelsSetup({ env: { ...ON, SHIPPO_API_TOKEN: '' }, log });
    await checkLabelsSetup({ env: { ...ON, SHIPPO_API_TOKEN: LIVE_KEY }, log });
    expect(log.mock.calls[0][0]).toMatchObject({ event: 'off', reason: 'no-key' });
    expect(log.mock.calls[0][0].fix).toMatch(/SHIPPO_API_TOKEN/);
    expect(log.mock.calls[1][0]).toMatchObject({ event: 'off', reason: 'live-key-refused' });
    expect(JSON.stringify(log.mock.calls)).not.toContain(LIVE_KEY);
    expect(isLabelsOn({ ...ON, SHIPPO_API_TOKEN: LIVE_KEY })).toBe(false);
  });

  it('turns on with a working test key', async () => {
    const log = jest.fn();
    const transport = jest.fn(() => Promise.resolve(answer(true, 200)));
    await expect(checkLabelsSetup({ env: ON, transport, log })).resolves.toBe('on');
    expect(log).toHaveBeenCalledWith({ event: 'on', mode: 'test' });
    expect(isLabelsOn(ON)).toBe(true);
    expect(labelsStatus(ON)).toMatchObject({ on: true, reason: null, key: 'test key' });
    expect(JSON.stringify(labelsStatus(ON))).not.toContain(TEST_KEY);
  });

  it('turns itself off when the label company refuses the key (a wrong key)', async () => {
    const log = jest.fn();
    const transport = jest.fn(() => Promise.resolve(answer(false, 401)));
    await expect(checkLabelsSetup({ env: ON, transport, log })).resolves.toBe('off');
    expect(log.mock.calls[0][0]).toMatchObject({ event: 'off', reason: 'key-rejected' });
    expect(isLabelsOn(ON)).toBe(false);
    expect(labelsStatus(ON)).toMatchObject({ on: false, reason: 'key-rejected' });
  });

  it('stays on when the label company does not answer at start-up', async () => {
    const log = jest.fn();
    const transport = jest.fn(() => Promise.reject(new Error('offline')));
    await expect(checkLabelsSetup({ env: ON, transport, log })).resolves.toBe('check-failed');
    expect(isLabelsOn(ON)).toBe(true);
  });
});
