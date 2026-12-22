const settings = require('./settings');
const { ENV: STORAGE } = require('./testHelpers');

const KEYS = {
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
};

const NOTICES = {
  PROTECT_CHARGEBACKS: 'true',
  STRIPE_DISPUTE_WEBHOOK_SECRET: 'whsec_abcdef',
};

describe('CapeSwap protection suite: settings', () => {
  it('has every part off by default', () => {
    const status = settings.protectionStatus({ ...KEYS });
    // 12 parts, and the draft words on the policy pages
    expect(Object.keys(status).length).toBe(13);
    expect(Object.values(status).every(s => s.on === false && s.set === false)).toBe(true);
  });

  it('turns a part on with "true" only, and only when it has what it needs', () => {
    expect(settings.isProtectionOn('flatLay', { ...KEYS, PROTECT_FLAT_LAY: 'true' })).toBe(true);
    expect(settings.isProtectionOn('flatLay', { ...KEYS, PROTECT_FLAT_LAY: 'yes' })).toBe(false);
    expect(settings.isProtectionOn('flatLay', { PROTECT_FLAT_LAY: 'true' })).toBe(false);
    expect(settings.isProtectionOn('orderVault', { ...KEYS, PROTECT_ORDER_VAULT: 'true' })).toBe(
      false
    );
    expect(settings.isProtectionOn('chargebacks', { ...KEYS, PROTECT_CHARGEBACKS: 'true' })).toBe(
      false
    );
    // Without the private storage there is nowhere to keep what only admins may see
    expect(settings.isProtectionOn('chargebacks', { ...KEYS, ...NOTICES })).toBe(false);
    expect(settings.isProtectionOn('chargebacks', { ...STORAGE, ...NOTICES })).toBe(true);
  });

  it('reads the amounts from the server settings, in dollars', () => {
    expect(settings.numberOf('proofCodeMinCents', {})).toBe(15000);
    expect(settings.numberOf('proofCodeMinCents', { PROTECT_PROOF_CODE_MIN_USD: '200' })).toBe(
      20000
    );
    expect(settings.numberOf('capMaxCents', { PROTECT_CAP_MAX_USD: '$1,250.50' })).toBe(125050);
    expect(settings.numberOf('weightPercent', { PROTECT_WEIGHT_PERCENT: '7.5' })).toBe(7.5);
  });

  it('ignores a setting that makes no sense', () => {
    ['abc', '-5', '', '1.234'].forEach(value => {
      expect(settings.numberOf('proofCodeMinCents', { PROTECT_PROOF_CODE_MIN_USD: value })).toBe(
        15000
      );
    });
    expect(settings.numberOf('weightOz', { PROTECT_WEIGHT_OZ: '0' })).toBe(4);
    expect(() => settings.numberOf('nope', {})).toThrow();
  });

  it('gives the browser the switches and numbers, and no secret', () => {
    const browser = settings.browserProtectionSettings({
      ...STORAGE,
      ...NOTICES,
    });
    expect(browser.on.chargebacks).toBe(true);
    expect(JSON.stringify(browser)).not.toMatch(/whsec|secret|storage/i);
  });
});
