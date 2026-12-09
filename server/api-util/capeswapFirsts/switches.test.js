const { envNameOf, firstsSwitches, isFirstOn, hasPrivateStorage } = require('./switches');

const STORAGE = {
  PRIVATE_STORAGE_ENDPOINT: 'https://example.r2.cloudflarestorage.com',
  PRIVATE_STORAGE_BUCKET: 'capeswap-private',
  PRIVATE_STORAGE_KEY_ID: 'id',
  PRIVATE_STORAGE_SECRET: 'secret',
};

describe('CapeSwap Firsts switches', () => {
  it('names the environment setting of each feature', () => {
    expect(envNameOf('retailCheck')).toBe('FIRSTS_RETAIL_CHECK_ENABLED');
    expect(envNameOf('boxMap')).toBe('FIRSTS_BOX_MAP_ENABLED');
    expect(envNameOf('inHand')).toBe('FIRSTS_IN_HAND_ENABLED');
  });

  it('is on by default and off with FIRSTS_<ID>_ENABLED=false', () => {
    expect(isFirstOn('retailCheck', {})).toBe(true);
    expect(isFirstOn('retailCheck', { FIRSTS_RETAIL_CHECK_ENABLED: 'false' })).toBe(false);
    expect(isFirstOn('retailCheck', { FIRSTS_RETAIL_CHECK_ENABLED: 'FALSE ' })).toBe(false);
    expect(isFirstOn('retailCheck', { FIRSTS_RETAIL_CHECK_ENABLED: 'true' })).toBe(true);
    expect(isFirstOn('no-such-feature', {})).toBe(false);
  });

  it('keeps the private photo features off until the storage is set up', () => {
    expect(hasPrivateStorage({})).toBe(false);
    expect(isFirstOn('receiptOnFile', {})).toBe(false);
    expect(isFirstOn('returnFingerprint', {})).toBe(false);
    expect(hasPrivateStorage(STORAGE)).toBe(true);
    expect(isFirstOn('receiptOnFile', STORAGE)).toBe(true);
    expect(isFirstOn('receiptOnFile', { ...STORAGE, PRIVATE_STORAGE_SECRET: ' ' })).toBe(false);
  });

  it('answers every feature', () => {
    const all = firstsSwitches({});
    expect(Object.keys(all)).toHaveLength(20);
    expect(all.familyMode).toBe(true);
  });
});
