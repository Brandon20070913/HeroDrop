import { maxShipDays, perksToShow } from './capeswapPerks';
import { OLD_TRUST_LOOK, withTrustSwitches } from './testHelpers';

const premium = (overrides = {}) => ({
  premiumOn: true,
  rewardsOn: true,
  rewardsRatePercent: { premium: 5, free: 0 },
  rewardsMonthlyCapUsd: 25,
  ...overrides,
});

describe('perksToShow()', () => {
  it('rewards on: the four perks with the percent read from the Premium settings', () => {
    const perks = perksToShow(premium({ rewardsRatePercent: { premium: 7, free: 0 } }));
    expect(perks.map(p => p.id)).toEqual(['guarantee', 'rewards', 'trusted', 'shipping']);
    expect(perks[1].values).toEqual({ percent: 7 });
  });

  it('rewards off, or Premium off, or no percent: "Free to list" in its place', () => {
    [
      premium({ rewardsOn: false }),
      premium({ premiumOn: false }),
      premium({ rewardsRatePercent: { premium: 0 } }),
    ].forEach(settings => {
      expect(perksToShow(settings).map(p => p.id)).toEqual([
        'guarantee',
        'freeToList',
        'trusted',
        'shipping',
      ]);
    });
  });

  it('trust rebuild 3-1: the third perk tells about the seller badges', () => {
    const perks = perksToShow(premium());
    expect(perks[2]).toEqual({ id: 'trusted', textKey: 'sellerBadges', values: {} });
    expect(perks[3].values).toEqual({ days: 3 });
    expect(maxShipDays()).toBe(3);
  });

  describe('before Stage 3 (switches off)', () => {
    withTrustSwitches(OLD_TRUST_LOOK);

    it('the Trusted Seller sales and the ship days come from the site rules', () => {
      const perks = perksToShow(premium());
      expect(perks[2].values).toEqual({ sales: 10 });
      expect(perks[3].values).toEqual({ days: 3 });
      expect(maxShipDays()).toBe(3);
    });
  });
});
