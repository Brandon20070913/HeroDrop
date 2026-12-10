const configFeatures22 = require('../../../src/config/configFeatures22');
const { envNameOf, feature22Switches, isFeature22On, requireFeature22 } = require('./switches');

describe('CapeSwap 22 features: switches', () => {
  it('names the environment setting of each feature', () => {
    expect(envNameOf('dealBlocker')).toBe('FEATURE_DEAL_BLOCKER_ENABLED');
    expect(envNameOf('verifiedLinks')).toBe('FEATURE_VERIFIED_LINKS_ENABLED');
    expect(envNameOf('reviewGate')).toBe('FEATURE_REVIEW_GATE_ENABLED');
  });

  it('follows the config file until the environment says otherwise', () => {
    expect(isFeature22On('dealBlocker', {})).toBe(true);
    expect(isFeature22On('dealBlocker', { FEATURE_DEAL_BLOCKER_ENABLED: 'false' })).toBe(false);
    expect(isFeature22On('dealBlocker', { FEATURE_DEAL_BLOCKER_ENABLED: ' FALSE ' })).toBe(false);
    expect(isFeature22On('dealBlocker', { FEATURE_DEAL_BLOCKER_ENABLED: 'yes' })).toBe(true);
    expect(isFeature22On('no-such-feature', { FEATURE_NO_SUCH_FEATURE_ENABLED: 'true' })).toBe(
      false
    );
  });

  it('has the review gate on, and off again with its own setting', () => {
    expect(isFeature22On('reviewGate', {})).toBe(true);
    expect(isFeature22On('reviewGate', { FEATURE_REVIEW_GATE_ENABLED: 'false' })).toBe(false);
  });

  // The owner switched the money features on on Dec 9, 2026. Each one must still go off with
  // its own setting, without a code change.
  it('has every money feature on, and each goes off with its own setting', () => {
    const money = configFeatures22.features.filter(f => f.money);
    expect(money.map(f => f.id)).toEqual(['bundles', 'shopSales', 'creatorCodes', 'sellerInvites']);
    money.forEach(f => {
      expect(isFeature22On(f.id, {})).toBe(true);
      expect(isFeature22On(f.id, { [envNameOf(f.id)]: 'false' })).toBe(false);
    });
  });

  it('has no feature switched off in the file', () => {
    expect(configFeatures22.features.filter(f => f.enabled !== true)).toEqual([]);
  });

  it('answers every feature', () => {
    const all = feature22Switches({});
    expect(Object.keys(all)).toEqual(configFeatures22.features.map(f => f.id));
    expect(all.blockReport).toBe(true);
  });

  it('hides the addresses of a feature that is off', () => {
    const before = process.env.FEATURE_BLOCK_REPORT_ENABLED;
    process.env.FEATURE_BLOCK_REPORT_ENABLED = 'false';
    const res = {
      status: jest.fn(() => res),
      set: jest.fn(() => res),
      json: jest.fn(() => res),
      end: jest.fn(),
    };
    const next = jest.fn();
    requireFeature22('blockReport')({}, res, next);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
    process.env.FEATURE_BLOCK_REPORT_ENABLED = 'true';
    requireFeature22('blockReport')({}, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    if (before === undefined) {
      delete process.env.FEATURE_BLOCK_REPORT_ENABLED;
    } else {
      process.env.FEATURE_BLOCK_REPORT_ENABLED = before;
    }
  });
});
