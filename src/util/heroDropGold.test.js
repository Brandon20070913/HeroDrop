import Decimal from 'decimal.js';

import {
  GOLD_ANCHOR,
  canEarnRewards,
  getGoldExample,
  getGoldJoinUrl,
  getGoldManageUrl,
  getGoldManageUrlFor,
  getGoldMinimumFeeInCents,
  getGoldPercents,
  getGoldPrices,
  getGoldSavingInCents,
  hasGoldJoinLink,
  isGoldFeeLine,
  isGoldMember,
  isGoldOn,
  showsGoldItemNote,
} from './heroDropGold';

// The tests bring their own settings, so they never depend on the real switch.
jest.mock('../config/configHeroDropGold', () => ({
  goldOn: false,
  goldBuyerFeePercent: 2,
  joinUrl: '',
  manageUrl: '',
  yearlyPriceUsd: 300,
  regularBuyerFeePercent: 5,
  minimumBuyerFeeInCents: 200,
  itemNoteFromPriceUsd: 1000,
  examplePriceUsd: 5000,
  memberMetadataKey: 'gold',
  lockEmailAtStripe: true,
}));

const off = {
  goldOn: false,
  goldBuyerFeePercent: 2,
  joinUrl: '',
  manageUrl: '',
  yearlyPriceUsd: 300,
  regularBuyerFeePercent: 5,
  minimumBuyerFeeInCents: 200,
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
      expect(isGoldFeeLine({ percentage: 2 })).toBe(false);
    });

    it('is on only with a true switch and a fee that can be read', () => {
      expect(isGoldOn(on)).toBe(true);
      expect(isGoldOn(off)).toBe(false);
      expect(isGoldOn({ ...on, goldOn: 'true' })).toBe(false);
      expect(isGoldOn({ ...on, goldBuyerFeePercent: '2' })).toBe(false);
      expect(isGoldOn({ ...on, goldBuyerFeePercent: undefined })).toBe(false);
      expect(isGoldOn({ ...on, goldBuyerFeePercent: -1 })).toBe(false);
      expect(isGoldOn({ ...on, goldBuyerFeePercent: 100 })).toBe(false);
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
    it('gives the two percents', () => {
      expect(getGoldPercents(on)).toEqual({ gold: 2, regular: 5 });
      expect(getGoldPercents({ ...on, regularBuyerFeePercent: 'five' })).toEqual({
        gold: 2,
        regular: null,
      });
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

    it('gives the smallest fee', () => {
      expect(getGoldMinimumFeeInCents(on)).toBe(200);
      expect(getGoldMinimumFeeInCents({ ...on, minimumBuyerFeeInCents: 0 })).toBe(null);
      expect(getGoldMinimumFeeInCents({ ...on, minimumBuyerFeeInCents: undefined })).toBe(null);
    });

    it('works out the saving on an item', () => {
      // $5,000: $250 against $100
      expect(getGoldSavingInCents(500000, on)).toBe(15000);
      // $1,000: $50 against $20
      expect(getGoldSavingInCents(100000, on)).toBe(3000);
      // $60: $3 against the $2 minimum
      expect(getGoldSavingInCents(6000, on)).toBe(100);
      // $20: the $2 minimum both ways
      expect(getGoldSavingInCents(2000, on)).toBe(0);
      expect(getGoldSavingInCents(500000, off)).toBe(0);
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
      expect(showsGoldItemNote(500000, { ...on, regularBuyerFeePercent: 2 })).toBe(false);
    });

    it('builds the $5,000 example', () => {
      expect(getGoldExample(on)).toEqual({
        priceInCents: 500000,
        regularFeeInCents: 25000,
        goldFeeInCents: 10000,
        savingInCents: 15000,
      });
      expect(getGoldExample(off)).toBe(null);
      expect(getGoldExample({ ...on, examplePriceUsd: 0 })).toBe(null);
      // An example without a saving is not shown
      expect(getGoldExample({ ...on, examplePriceUsd: 20 })).toBe(null);
    });
  });

  describe('the fee line of an order', () => {
    it('is the Gold line when the order was worked out at the Gold percent', () => {
      expect(isGoldFeeLine({ percentage: 2 }, on)).toBe(true);
      // Sharetribe sends the percent as its decimal type
      expect(isGoldFeeLine({ percentage: new Decimal(2) }, on)).toBe(true);
      expect(isGoldFeeLine({ percentage: new Decimal('2.0') }, on)).toBe(true);
    });

    it('is the normal line otherwise', () => {
      expect(isGoldFeeLine({ percentage: 5 }, on)).toBe(false);
      expect(isGoldFeeLine({ percentage: new Decimal(5) }, on)).toBe(false);
      // The $2 minimum carries no percent
      expect(isGoldFeeLine({ percentage: null, quantity: new Decimal(1) }, on)).toBe(false);
      expect(isGoldFeeLine({}, on)).toBe(false);
      expect(isGoldFeeLine(null, on)).toBe(false);
      expect(isGoldFeeLine({ percentage: 2 }, off)).toBe(false);
      // When the normal fee is not higher than Gold's, no line is "Gold"
      expect(isGoldFeeLine({ percentage: 2 }, { ...on, regularBuyerFeePercent: 2 })).toBe(false);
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
