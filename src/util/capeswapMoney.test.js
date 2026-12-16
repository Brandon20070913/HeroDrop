import { types as sdkTypes } from './sdkLoader';
import {
  getBuyerRewards,
  getGoldPriceInCents,
  getGoldSavingInCents,
  getGrandOpeningPriceInCents,
  getListPriceForTakeHome,
  getMoneyPercents,
  getRewardsInCents,
  getSellerBreakdown,
  sellerFeeInCents,
} from './capeswapMoney';
import { promoPriceInCents } from './heroDropPromo';

const { Money } = sdkTypes;

// The money rules of the brief, whatever the real file says
jest.mock('../config/configMoney', () => ({
  sellerFeePercent: 10,
  minimumSellerFeeInCents: 0,
  buyerFeePercent: 0,
  goldDiscountPercent: 3,
  goldYearlyPriceUsd: 300,
  premiumRewardsPercent: 2,
  freeAccountRewardsPercent: 0,
  grandOpeningPercentOff: 10,
  grandOpeningMaxDiscountInCents: 4000,
  grandOpeningEndDate: '2027-07-31',
}));

const money = {
  sellerFeePercent: 10,
  minimumSellerFeeInCents: 0,
  buyerFeePercent: 0,
  goldDiscountPercent: 3,
  premiumRewardsPercent: 2,
  freeAccountRewardsPercent: 0,
  grandOpeningPercentOff: 10,
  grandOpeningMaxDiscountInCents: 4000,
};
const premium = {
  premiumOn: true,
  rewardsOn: true,
  rewardsMonthlyCapUsd: 25,
  memberMetadataKey: 'premium',
};
const gold = { goldOn: true, goldDiscountPercent: 3, memberMetadataKey: 'gold' };
const settings = { money, premium, gold };

const user = metadata => ({ attributes: { profile: { metadata } } });
const premiumUser = user({ premium: true });
const premiumAndGold = user({ premium: true, gold: true });
const regularUser = user({});

const itemLine = cents => ({
  code: 'line-item/item',
  includeFor: ['customer', 'provider'],
  lineTotal: new Money(cents, 'USD'),
  reversal: false,
});
const shippingLine = cents => ({
  code: 'line-item/shipping-fee',
  includeFor: ['customer', 'provider'],
  lineTotal: new Money(cents, 'USD'),
  reversal: false,
});

describe('capeswapMoney (website)', () => {
  it('names the percents from configMoney.js', () => {
    expect(getMoneyPercents()).toEqual({
      sellerFee: 10,
      buyerFee: 0,
      gold: 3,
      premiumRewards: 2,
      grandOpening: 10,
    });
  });

  it('works out the sell form: $105.00 → fee $10.50, seller gets $94.50', () => {
    expect(sellerFeeInCents(10500)).toBe(1050);
    expect(getSellerBreakdown(10500)).toEqual({
      buyerPaysInCents: 10500,
      feeInCents: 1050,
      sellerGetsInCents: 9450,
    });
  });

  it('finds the price for a take-home amount: amount ÷ 0.90, rounded up to the cent', () => {
    expect(getListPriceForTakeHome(9450)).toBe(10500);
    // $100 ÷ 0.90 = $111.111…, rounded up to $111.12
    expect(getListPriceForTakeHome(10000)).toBe(11112);
    expect(getSellerBreakdown(11112).sellerGetsInCents).toBeGreaterThanOrEqual(10000);
  });

  it('gives the Gold price and the grand opening price of an item', () => {
    expect(getGoldPriceInCents(10500)).toBe(10185);
    expect(getGoldSavingInCents(10500)).toBe(315);
    expect(getGrandOpeningPriceInCents(10500)).toBe(9450);
    // $500: 10% is $50, the cap is $40
    expect(getGrandOpeningPriceInCents(50000)).toBe(46000);
    expect(getRewardsInCents(10500, true)).toBe(210);
    expect(getRewardsInCents(10500, false)).toBe(0);
  });

  it('never shows a grand opening price lower than the fee allows', () => {
    const on = { on: true, code: 'GRANDOPENING', percentOff: 10, maxDiscountInCents: 4000 };
    // A 4% fee: 10% off a $105 item is capped at the $4.20 fee
    expect(promoPriceInCents(10500, on, { ...money, sellerFeePercent: 4 })).toBe(10080);
    expect(promoPriceInCents(10500, on, money)).toBe(9450);
  });

  describe('"You\'ll earn $X back"', () => {
    const order = [itemLine(10500), shippingLine(800)];

    it('case h: a Premium member earns 2% of the $105 item, not of shipping: $2.10', () => {
      expect(getBuyerRewards(premiumUser, order, settings)).toEqual(new Money(210, 'USD'));
    });

    it('nothing for a Gold member, someone without Premium, or while Rewards is off', () => {
      expect(getBuyerRewards(premiumAndGold, order, settings)).toBe(null);
      expect(getBuyerRewards(regularUser, order, settings)).toBe(null);
      expect(
        getBuyerRewards(premiumUser, order, {
          ...settings,
          premium: { ...premium, rewardsOn: false },
        })
      ).toBe(null);
      // The real settings file has no Rewards switch of its own (it is the new 12 "rewards"
      // switch, added by usePremiumSettings), so on its own it counts as off
      expect(getBuyerRewards(premiumUser, order)).toBe(null);
    });

    it("counts the item price less a seller's own offer, and only US dollar orders", () => {
      const sale = {
        code: 'line-item/shop-sale',
        includeFor: ['customer', 'provider'],
        lineTotal: new Money(-500, 'USD'),
        reversal: false,
      };
      // 2% of ($105 - $5)
      expect(getBuyerRewards(premiumUser, [...order, sale], settings)).toEqual(
        new Money(200, 'USD')
      );
      const euros = [{ ...itemLine(10500), lineTotal: new Money(10500, 'EUR') }];
      expect(getBuyerRewards(premiumUser, euros, settings)).toBe(null);
    });

    it('never more than the monthly cap', () => {
      // 2% of $5,000 is $100; the cap is $25
      expect(getBuyerRewards(premiumUser, [itemLine(500000)], settings)).toEqual(
        new Money(2500, 'USD')
      );
    });
  });
});
