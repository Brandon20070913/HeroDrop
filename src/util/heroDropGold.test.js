import {
  GOLD_ANCHOR,
  canEarnRewards,
  getGoldExample,
  getGoldJoinUrl,
  getGoldManageUrl,
  getGoldManageUrlFor,
  getGoldPercents,
  getGoldPrices,
  getGoldSavingInCents,
  hasGoldJoinLink,
  isGoldMember,
  isGoldOn,
  showsGoldItemNote,
} from './heroDropGold';

// The tests bring their own settings, so they never depend on the real switch.
jest.mock('../config/configHeroDropGold', () => ({
  goldOn: false,
  goldDiscountPercent: 3,
  joinUrl: '',
  manageUrl: '',
  yearlyPriceUsd: 300,
  itemNoteFromPriceUsd: 1000,
  examplePriceUsd: 5000,
  memberMetadataKey: 'gold',
  lockEmailAtStripe: true,
}));

// The money rules these tests use: a 10% seller fee, 3% off for Gold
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

const off = {
  goldOn: false,
  goldDiscountPercent: 3,
  joinUrl: '',
  manageUrl: '',
  yearlyPriceUsd: 300,
  itemNoteFromPriceUsd: 1000,
  examplePriceUsd: 5000,
  memberMetadataKey: 'gold',
  lockEmailAtStripe: true,
};
const on = { ...off, goldOn: true };
const withLinks = {
  ...on,
  joinUrl: 'https://buy.stripe.com/test_gold123',
  manageUrl: 'https://billing.stripe.com/p/login/test_portal',
};

const user = profile => ({
  id: { uuid: '6a0e1f2b-1111-4222-8333-444455556666' },
  type: 'currentUser',
  attributes: { email: 'fan@example.com', profile: { displayName: 'Fan', ...profile } },
});
const goldUser = user({ metadata: { gold: true } });
const regularUser = user({ metadata: {} });

describe('heroDropGold', () => {
  describe('the switch', () => {
    it('is off in the settings these tests use, and every function follows it', () => {
      expect(isGoldOn()).toBe(false);
      expect(isGoldMember(goldUser)).toBe(false);
      expect(getGoldSavingInCents(500000)).toBe(0);
      expect(showsGoldItemNote(500000)).toBe(false);
      expect(getGoldExample()).toBe(null);
      expect(hasGoldJoinLink()).toBe(false);
      expect(getGoldManageUrl()).toBe(null);
    });

    it('is on only with a true switch and a percent that can be read', () => {
      expect(isGoldOn(on)).toBe(true);
      expect(isGoldOn(off)).toBe(false);
      expect(isGoldOn({ ...on, goldOn: 'true' })).toBe(false);
      expect(isGoldOn({ ...on, goldDiscountPercent: '3' })).toBe(false);
      expect(isGoldOn({ ...on, goldDiscountPercent: undefined })).toBe(false);
      expect(isGoldOn({ ...on, goldDiscountPercent: -1 })).toBe(false);
      expect(isGoldOn({ ...on, goldDiscountPercent: 100 })).toBe(false);
      expect(isGoldOn(null)).toBe(false);
      expect(isGoldOn(undefined)).toBe(false);
    });
  });

  describe('who is a member', () => {
    it('reads only the metadata the owner sets', () => {
      expect(isGoldMember(goldUser, on)).toBe(true);
      expect(isGoldMember(user({ metadata: { gold: 'true' } }), on)).toBe(true);
      expect(isGoldMember(regularUser, on)).toBe(false);
      expect(isGoldMember(user({ metadata: { gold: 'no' } }), on)).toBe(false);
      expect(isGoldMember(user({ publicData: { gold: true } }), on)).toBe(false);
      expect(isGoldMember(user({ protectedData: { gold: true } }), on)).toBe(false);
      expect(isGoldMember(user({ privateData: { gold: true } }), on)).toBe(false);
      expect(isGoldMember(null, on)).toBe(false);
      expect(isGoldMember(goldUser, off)).toBe(false);
    });

    it('a Gold member earns no HeroDrop Rewards', () => {
      expect(canEarnRewards(goldUser, on)).toBe(false);
      expect(canEarnRewards(regularUser, on)).toBe(true);
      // While Gold is off nobody is a Gold member
      expect(canEarnRewards(goldUser, off)).toBe(true);
    });
  });

  describe('the numbers the site shows', () => {
    it('gives the Gold percent', () => {
      expect(getGoldPercents(on)).toEqual({ gold: 3 });
      expect(getGoldPercents({ ...on, goldDiscountPercent: 'three' })).toEqual({ gold: null });
    });

    it('shows $300 a year as $25 a month', () => {
      expect(getGoldPrices(on)).toEqual({ yearlyInCents: 30000, monthlyInCents: 2500 });
      // $270 a year is $22.50 a month
      expect(getGoldPrices({ ...on, yearlyPriceUsd: 270 })).toEqual({
        yearlyInCents: 27000,
        monthlyInCents: 2250,
      });
    });

    it('names no monthly price that would not be exact', () => {
      // $299 a year is $24.9166... a month
      expect(getGoldPrices({ ...on, yearlyPriceUsd: 299 })).toEqual({
        yearlyInCents: 29900,
        monthlyInCents: null,
      });
      expect(getGoldPrices({ ...on, yearlyPriceUsd: undefined })).toEqual({
        yearlyInCents: null,
        monthlyInCents: null,
      });
      expect(getGoldPrices({ ...on, yearlyPriceUsd: 0 })).toEqual({
        yearlyInCents: null,
        monthlyInCents: null,
      });
    });

    it('works out the saving on an item: 3% of the item price, to the nearest cent', () => {
      expect(getGoldSavingInCents(500000, on)).toBe(15000);
      expect(getGoldSavingInCents(100000, on)).toBe(3000);
      // $105.00: $3.15
      expect(getGoldSavingInCents(10500, on)).toBe(315);
      // $9.99: $0.2997, rounded to $0.30
      expect(getGoldSavingInCents(999, on)).toBe(30);
      expect(getGoldSavingInCents(500000, off)).toBe(0);
      expect(getGoldSavingInCents(undefined, on)).toBe(0);
    });

    it("never names a saving bigger than CapeSwap's fee on the item", () => {
      // With a 2% seller fee, 3% off is capped at the 2% fee
      const smallFee = { sellerFeePercent: 2, minimumSellerFeeInCents: 0, goldDiscountPercent: 3 };
      expect(getGoldSavingInCents(10000, on, smallFee)).toBe(200);
      // No fee at all: no saving
      expect(getGoldSavingInCents(10000, on, { ...smallFee, sellerFeePercent: 0 })).toBe(0);
    });

    it('shows the item page sentence from $1,000', () => {
      expect(showsGoldItemNote(100000, on)).toBe(true);
      expect(showsGoldItemNote(500000, on)).toBe(true);
      expect(showsGoldItemNote(99999, on)).toBe(false);
      expect(showsGoldItemNote(2000, on)).toBe(false);
      expect(showsGoldItemNote(undefined, on)).toBe(false);
      expect(showsGoldItemNote(500000, off)).toBe(false);
      expect(showsGoldItemNote(500000, { ...on, itemNoteFromPriceUsd: undefined })).toBe(false);
      // No saving to name: no sentence
      expect(showsGoldItemNote(500000, { ...on, goldDiscountPercent: 0 })).toBe(false);
    });

    it('builds the $5,000 example', () => {
      expect(getGoldExample(on)).toEqual({
        priceInCents: 500000,
        savingInCents: 15000,
        goldPriceInCents: 485000,
      });
      expect(getGoldExample(off)).toBe(null);
      expect(getGoldExample({ ...on, examplePriceUsd: 0 })).toBe(null);
      // An example without a saving is not shown
      expect(getGoldExample({ ...on, goldDiscountPercent: 0 })).toBe(null);
    });
  });

  describe('the Stripe links', () => {
    it('are hidden while they are empty', () => {
      expect(hasGoldJoinLink(on)).toBe(false);
      expect(getGoldJoinUrl(goldUser, on)).toBe(null);
      expect(getGoldManageUrl(on)).toBe(null);
      expect(getGoldManageUrlFor(goldUser, on)).toBe(null);
    });

    it('are hidden while Gold is off, even when pasted', () => {
      const pastedButOff = { ...withLinks, goldOn: false };
      expect(hasGoldJoinLink(pastedButOff)).toBe(false);
      expect(getGoldJoinUrl(regularUser, pastedButOff)).toBe(null);
      expect(getGoldManageUrl(pastedButOff)).toBe(null);
    });

    it('count only as full https addresses', () => {
      expect(hasGoldJoinLink({ ...on, joinUrl: 'buy.stripe.com/abc' })).toBe(false);
      expect(hasGoldJoinLink({ ...on, joinUrl: 'http://buy.stripe.com/abc' })).toBe(false);
      expect(hasGoldJoinLink({ ...on, joinUrl: 'javascript:alert(1)' })).toBe(false);
      expect(hasGoldJoinLink(withLinks)).toBe(true);
    });

    it('carry the signed-in user to Stripe on the join link', () => {
      const url = new URL(getGoldJoinUrl(regularUser, withLinks));
      expect(url.origin + url.pathname).toBe('https://buy.stripe.com/test_gold123');
      expect(url.searchParams.get('client_reference_id')).toBe(
        '6a0e1f2b-1111-4222-8333-444455556666'
      );
      expect(url.searchParams.get('locked_prefilled_email')).toBe('fan@example.com');
      expect(url.searchParams.get('prefilled_email')).toBe(null);

      const open = new URL(getGoldJoinUrl(regularUser, { ...withLinks, lockEmailAtStripe: false }));
      expect(open.searchParams.get('prefilled_email')).toBe('fan@example.com');
    });

    it('give no join link without a signed-in user', () => {
      expect(getGoldJoinUrl(null, withLinks)).toBe(null);
      expect(getGoldJoinUrl({}, withLinks)).toBe(null);
    });

    it('fill the email in on the manage link', () => {
      expect(getGoldManageUrl(withLinks)).toBe('https://billing.stripe.com/p/login/test_portal');
      const url = new URL(getGoldManageUrlFor(goldUser, withLinks));
      expect(url.searchParams.get('prefilled_email')).toBe('fan@example.com');
      expect(getGoldManageUrlFor(null, withLinks)).toBe(
        'https://billing.stripe.com/p/login/test_portal'
      );
    });
  });

  it('names the place of the Gold card', () => {
    expect(GOLD_ANCHOR).toBe('gold');
  });
});
