/**
 * CapeSwap labels stay off on the live site (December 18, 2026): with the main address
 * capeswap.com / www.capeswap.com, or a live Stripe key, CapeSwap labels and the seller-pays
 * deduction are off even when their switches say "true". CAPESWAP_LABELS_ALLOW_LIVE=true lifts
 * the lock on purpose. Staging (onrender.com address, test Stripe key) is unchanged.
 */
const { isSwitchOn, isProductionLocked, offReason } = require('./settings');
const { isDeductionOn } = require('./owed');
const { checkLabelsSetup, isLabelsOn, labelsStatus, resetLabelsSetupForTests } = require('./setup');
const { isWanted, REQUEST_PAYMENT_TRANSITIONS } = require('./payoutLine');
const { labelsCancelWanted } = require('./cancelWatch');

const SWITCHES_ON = {
  CAPESWAP_LABELS_ENABLED: 'true',
  CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: 'true',
  SHIPPO_API_TOKEN: 'shippo_test_0123456789abcdef',
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
};
const STAGING = {
  ...SWITCHES_ON,
  REACT_APP_MARKETPLACE_ROOT_URL: 'https://herodrop-staging-55jfd.onrender.com',
  REACT_APP_STRIPE_PUBLISHABLE_KEY: 'pk_test_example',
};
const PRODUCTION = {
  ...SWITCHES_ON,
  REACT_APP_MARKETPLACE_ROOT_URL: 'https://www.capeswap.com',
  REACT_APP_STRIPE_PUBLISHABLE_KEY: 'pk_live_example',
};
const PAY = REQUEST_PAYMENT_TRANSITIONS[0];

describe('CapeSwap labels on the live site', () => {
  beforeEach(() => resetLabelsSetupForTests());

  it('work on staging exactly as before', () => {
    expect(isProductionLocked(STAGING)).toBe(false);
    expect(isSwitchOn(STAGING)).toBe(true);
    expect(isDeductionOn(STAGING)).toBe(true);
    expect(offReason(STAGING)).toBe(null);
    expect(isLabelsOn(STAGING)).toBe(true);
    expect(isWanted(PAY, STAGING)).toBe(true);
    expect(labelsCancelWanted(STAGING)).toBe(true);
  });

  it('stay off on the production address even with both switches on', () => {
    expect(isProductionLocked(PRODUCTION)).toBe(true);
    expect(isSwitchOn(PRODUCTION)).toBe(false);
    expect(isDeductionOn(PRODUCTION)).toBe(false);
    expect(offReason(PRODUCTION)).toBe('production-locked');
    expect(isLabelsOn(PRODUCTION)).toBe(false);
    expect(labelsStatus(PRODUCTION)).toMatchObject({ on: false, reason: 'production-locked' });
    expect(isWanted(PAY, PRODUCTION)).toBe(false);
    expect(labelsCancelWanted(PRODUCTION)).toBe(false);
  });

  it('stay off with a live Stripe key on any address, and on the apex', () => {
    const liveKeyElsewhere = {
      ...STAGING,
      REACT_APP_STRIPE_PUBLISHABLE_KEY: 'pk_live_example',
    };
    expect(isLabelsOn(liveKeyElsewhere)).toBe(false);
    expect(isDeductionOn(liveKeyElsewhere)).toBe(false);
    const apex = { ...STAGING, REACT_APP_MARKETPLACE_ROOT_URL: 'https://capeswap.com' };
    expect(isLabelsOn(apex)).toBe(false);
  });

  it('run on the live site only with CAPESWAP_LABELS_ALLOW_LIVE=true', () => {
    expect(isLabelsOn({ ...PRODUCTION, CAPESWAP_LABELS_ALLOW_LIVE: 'yes' })).toBe(false);
    const allowed = { ...PRODUCTION, CAPESWAP_LABELS_ALLOW_LIVE: 'true' };
    expect(isProductionLocked(allowed)).toBe(false);
    expect(isLabelsOn(allowed)).toBe(true);
    expect(isDeductionOn(allowed)).toBe(true);
  });

  it('say why in the start-up log, without asking the label company', async () => {
    const log = jest.fn();
    const transport = jest.fn();
    await expect(checkLabelsSetup({ env: PRODUCTION, transport, log })).resolves.toBe('off');
    expect(transport).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'off', reason: 'production-locked' })
    );
    expect(log.mock.calls[0][0].fix).toMatch(/CAPESWAP_LABELS_ALLOW_LIVE/);
  });

  it('stay quiet on the live site while the switches are off', async () => {
    const log = jest.fn();
    const off = {
      REACT_APP_MARKETPLACE_ROOT_URL: 'https://www.capeswap.com',
      REACT_APP_STRIPE_PUBLISHABLE_KEY: 'pk_live_example',
    };
    await expect(checkLabelsSetup({ env: off, log })).resolves.toBe('off');
    expect(log).not.toHaveBeenCalled();
    expect(offReason(off)).toBe('switch-off');
  });
});
