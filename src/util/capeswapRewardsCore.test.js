const core = require('./capeswapRewardsCore');

// The rewards numbers as the settings files have them today
const money = {
  sellerFeePercent: 10,
  buyerFeePercent: 0,
  premiumRewardsPercent: 2,
  freeAccountRewardsPercent: 0,
};
const premium = { premiumOn: true, rewardsMonthlyCapUsd: 25, memberMetadataKey: 'premium' };
const gold = { goldOn: true, goldDiscountPercent: 3, memberMetadataKey: 'gold' };
const settings = { money, premium, gold };

const usd = amount => ({ amount, currency: 'USD' });
const line = (code, cents, extra = {}) => ({
  code,
  includeFor: ['customer', 'provider'],
  lineTotal: usd(cents),
  reversal: false,
  ...extra,
});
const item = cents => line('line-item/item', cents);
const shipping = cents => line('line-item/shipping-fee', cents);
const rewardsLine = cents => line(core.LINE_ITEM_REWARDS, -cents, { includeFor: ['customer'] });

const order = ({
  id = 'tx',
  last = 'transition/auto-complete',
  steps,
  lineItems = [],
  metadata,
}) => ({
  id,
  attributes: {
    lastTransition: last,
    transitions: (steps || [last]).map((transition, i) => ({
      transition,
      createdAt: `2027-01-${String(10 + i).padStart(2, '0')}T12:00:00.000Z`,
    })),
    lineItems,
    metadata: metadata || {},
  },
});
const earned = (cents, month = '2027-01') => ({
  [core.METADATA_KEY]: { premium: true, gold: false, earnedCents: cents, month },
});

describe('capeswapRewardsCore', () => {
  describe('earning', () => {
    const member = { premium: true, gold: false };

    it('earns the Premium rate on the item price, not on shipping', () => {
      expect(
        core.earningFor({
          lineItems: [item(10500), shipping(800)],
          status: member,
          earnedThisMonthInCents: 0,
          settings,
        })
      ).toEqual({ earnedCents: 210, reason: null });
    });

    it("counts a bundle's items, and the item price less a seller's own offer", () => {
      const lines = [
        item(5000),
        line('line-item/bundle-item-abc', 5000),
        line('line-item/bundle-discount', -1000),
        // CapeSwap's own discount (paid from its fee) does not lower the item price
        line('line-item/grand-opening-discount', -900, { includeFor: ['customer'] }),
      ];
      expect(core.itemPriceInCents(lines)).toBe(9000);
    });

    it('a free account earns the free rate, which is 0', () => {
      expect(
        core.earningFor({
          lineItems: [item(10500)],
          status: { premium: false, gold: false },
          earnedThisMonthInCents: 0,
          settings,
        })
      ).toEqual({ earnedCents: 0, reason: 'notPremium' });
    });

    it('a Gold member earns nothing, even with Premium too', () => {
      expect(
        core.earningFor({
          lineItems: [item(10500)],
          status: { premium: true, gold: true },
          earnedThisMonthInCents: 0,
          settings,
        })
      ).toEqual({ earnedCents: 0, reason: 'gold' });
    });

    it('never more than the monthly cap', () => {
      // 2% of $5,000 is $100; the cap is $25
      expect(
        core.earningFor({
          lineItems: [item(500000)],
          status: member,
          earnedThisMonthInCents: 0,
          settings,
        })
      ).toEqual({ earnedCents: 2500, reason: 'cap' });
      // $24 earned already this month: only $1 left
      expect(
        core.earningFor({
          lineItems: [item(10500)],
          status: member,
          earnedThisMonthInCents: 2400,
          settings,
        })
      ).toEqual({ earnedCents: 100, reason: 'cap' });
      // The cap reached
      expect(
        core.earningFor({
          lineItems: [item(10500)],
          status: member,
          earnedThisMonthInCents: 2500,
          settings,
        })
      ).toEqual({ earnedCents: 0, reason: 'cap' });
    });

    it('earns nothing when the cap can not be read', () => {
      expect(core.monthlyCapInCents({})).toBe(0);
      expect(
        core.earningFor({
          lineItems: [item(10500)],
          status: member,
          earnedThisMonthInCents: 0,
          settings: { money, premium: { ...premium, rewardsMonthlyCapUsd: 'lots' } },
        }).earnedCents
      ).toBe(0);
    });

    it('only a completed order that was never cancelled or refunded earns', () => {
      expect(core.isCompletedSale(order({}))).toBe(true);
      expect(core.isCompletedSale(order({ last: 'transition/mark-received' }))).toBe(false);
      expect(core.isCompletedSale(order({ last: 'transition/cancel' }))).toBe(false);
      expect(
        core.isCompletedSale(
          order({ last: 'transition/auto-complete', steps: ['transition/cancel'] })
        )
      ).toBe(false);
    });

    it('counts the month on the US Pacific clock', () => {
      // 1 February at 05:00 in London is still 31 January in California
      expect(core.monthOf('2027-02-01T05:00:00.000Z', 'America/Los_Angeles')).toBe('2027-01');
      expect(core.monthOf('2027-02-01T09:00:00.000Z', 'America/Los_Angeles')).toBe('2027-02');
      expect(core.monthOf('not a date', 'America/Los_Angeles')).toBe(null);
    });

    it('reads when the order completed', () => {
      const tx = order({
        steps: [
          'transition/request-payment',
          'transition/mark-received',
          'transition/auto-complete',
        ],
      });
      expect(core.completedAtOf(tx)).toBe('2027-01-12T12:00:00.000Z');
    });

    it('reads Premium and Gold as the settings say', () => {
      const user = metadata => ({ attributes: { profile: { metadata } } });
      expect(core.memberStatusOf(user({ premium: true }), settings)).toEqual({
        premium: true,
        gold: false,
      });
      expect(core.memberStatusOf(user({ premium: 'true', gold: true }), settings)).toEqual({
        premium: true,
        gold: true,
      });
      expect(
        core.memberStatusOf(user({ premium: true }), {
          ...settings,
          premium: { ...premium, premiumOn: false },
        }).premium
      ).toBe(false);
    });

    it('reads the payment note and the earning written on an order', () => {
      expect(core.paymentNoteOf({ capeswapRewards: { premium: true, gold: false } })).toEqual({
        premium: true,
        gold: false,
      });
      expect(core.paymentNoteOf({ capeswapRewards: { premium: 'yes' } })).toBe(null);
      expect(core.earningOf({ capeswapRewards: { premium: true, gold: false } })).toBe(null);
      expect(core.earningOf(earned(210))).toEqual({ earnedCents: 210, month: '2027-01' });
      expect(core.earningOf({ capeswapRewards: { earnedCents: -5 } })).toBe(null);
    });
  });

  describe('the balance', () => {
    it('is what was earned minus what was used, counting orders still on their way', () => {
      const txs = [
        order({ id: 'a', lineItems: [item(10500)], metadata: earned(210) }),
        order({ id: 'b', lineItems: [item(20000)], metadata: earned(400, '2026-12') }),
        // Used $1.50 on an order that is still on its way
        order({ id: 'c', last: 'transition/confirm-payment', lineItems: [rewardsLine(150)] }),
      ];
      expect(core.balanceOf(txs, { month: '2027-01' })).toEqual({
        earnedCents: 610,
        usedCents: 150,
        earnedThisMonthCents: 210,
        balanceCents: 460,
      });
    });

    it('gives back the rewards used on a cancelled, refunded or run-out order', () => {
      const txs = [
        order({ id: 'a', metadata: earned(500) }),
        order({ id: 'b', last: 'transition/cancel', lineItems: [rewardsLine(300)] }),
        order({ id: 'c', last: 'transition/expire-payment', lineItems: [rewardsLine(100)] }),
      ];
      expect(core.balanceOf(txs).balanceCents).toBe(500);
    });

    it('never goes below 0', () => {
      expect(core.balanceOf([order({ lineItems: [rewardsLine(300)] })]).balanceCents).toBe(0);
      expect(core.balanceOf(null).balanceCents).toBe(0);
    });

    it("counts a month's earnings without the order being recorded", () => {
      const txs = [
        order({ id: 'a', metadata: earned(2000) }),
        order({ id: 'b', metadata: earned(300) }),
        order({ id: 'c', metadata: earned(900, '2026-12') }),
      ];
      expect(core.earnedInMonth(txs, '2027-01')).toBe(2300);
      expect(core.earnedInMonth(txs, '2027-01', 'b')).toBe(2000);
    });
  });

  describe('using rewards at checkout', () => {
    const use = (payinInCents, payoutInCents, availableInCents) =>
      core.rewardsToUseInCents({
        payinInCents,
        payoutInCents,
        availableInCents,
        stripeMinimumInCents: 50,
      });

    it('never more than the balance', () => {
      // $105 item, $10.50 fee, $3 balance
      expect(use(10500, 9450, 300)).toBe(300);
    });

    it("never more than CapeSwap's fee, after any other discount", () => {
      // $105 item: the fee is $10.50
      expect(use(10500, 9450, 5000)).toBe(1050);
      // With 10% off already ($10.50 from the fee), nothing is left of the fee
      expect(use(9450, 9450, 5000)).toBe(0);
      // A buyer paying less than the seller gets is never made worse
      expect(use(9000, 9450, 5000)).toBe(0);
    });

    it("never brings the total under Stripe's smallest charge", () => {
      // A $0.80 order with a $0.20 payout (made up, to reach the minimum): at most $0.30 off
      expect(use(80, 20, 5000)).toBe(30);
      expect(use(50, 0, 5000)).toBe(0);
    });

    it('uses nothing when an amount is missing', () => {
      expect(use(10500, 9450, null)).toBe(0);
      expect(use(undefined, 9450, 300)).toBe(0);
      expect(
        core.rewardsToUseInCents({
          payinInCents: 10500,
          payoutInCents: 9450,
          availableInCents: 300,
        })
      ).toBe(0);
    });

    it('reads the rewards an order used from its line', () => {
      expect(core.rewardsUsedInCents([item(10500), rewardsLine(310)])).toBe(310);
      expect(core.hasRewardsLine([item(10500)])).toBe(false);
      // The seller's side never carries it
      expect(core.rewardsUsedInCents([{ ...rewardsLine(310), includeFor: ['provider'] }])).toBe(0);
    });
  });
});
