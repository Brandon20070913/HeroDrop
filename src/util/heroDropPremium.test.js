import realSettings from '../config/configHeroDropPremium';
import { createCurrentUser, createUser } from './testData';
import {
  canShowPremiumJoinButtons,
  formatPremiumUsd,
  getPremiumJoinUrl,
  getPremiumManageUrl,
  getPremiumManageUrlFor,
  getPremiumMonthsFree,
  getPremiumPagePath,
  getPremiumPerks,
  isPremiumFirstLookOn,
  getPremiumPrices,
  getPremiumRewards,
  getPremiumWelcomePath,
  hasPremiumJoinLink,
  isPremiumMember,
  isPremiumOn,
  isPremiumRewardsOn,
} from './heroDropPremium';

// Settings for these tests: Premium on, Rewards off, like the day Premium opens.
// The tests never depend on how the switches stand in the real settings file.
const settings = overrides => ({
  premiumOn: true,
  monthlyJoinUrl: '',
  yearlyJoinUrl: '',
  manageUrl: '',
  monthlyPriceUsd: 10,
  yearlyPriceUsd: 100,
  showJoinButtons: true,
  rewardsOn: false,
  rewardsRatePercent: { premium: 5, free: 0 },
  rewardsMonthlyCapUsd: 25,
  pagePath: '/premium',
  memberMetadataKey: 'premium',
  ...overrides,
});

const userWithProfile = profile => createCurrentUser('some-user', { profile });

describe('the Premium switches', () => {
  it('Premium is on only when the main switch is exactly true', () => {
    expect(isPremiumOn(settings())).toBe(true);
    expect(isPremiumOn(settings({ premiumOn: false }))).toBe(false);
    expect(isPremiumOn(settings({ premiumOn: 'true' }))).toBe(false);
    expect(isPremiumOn(settings({ premiumOn: undefined }))).toBe(false);
    expect(isPremiumOn({})).toBe(false);
    expect(isPremiumOn(null)).toBe(false);
  });

  it('the site may talk about rewards only when Premium and Rewards are both on', () => {
    expect(isPremiumRewardsOn(settings())).toBe(false);
    expect(isPremiumRewardsOn(settings({ rewardsOn: true }))).toBe(true);
    expect(isPremiumRewardsOn(settings({ rewardsOn: true, premiumOn: false }))).toBe(false);
    expect(isPremiumRewardsOn(settings({ rewardsOn: 'yes' }))).toBe(false);
  });

  it('one switch hides every join button, and they are hidden while Premium is off', () => {
    expect(canShowPremiumJoinButtons(settings())).toBe(true);
    expect(canShowPremiumJoinButtons(settings({ showJoinButtons: false }))).toBe(false);
    expect(canShowPremiumJoinButtons(settings({ premiumOn: false }))).toBe(false);
    // A settings file from before the switch existed still shows the buttons
    expect(canShowPremiumJoinButtons(settings({ showJoinButtons: undefined }))).toBe(true);
  });
});

describe('isPremiumMember(): who the site treats as a member', () => {
  it('a user the owner marked in Console is a member', () => {
    expect(isPremiumMember(userWithProfile({ metadata: { premium: true } }), settings())).toBe(
      true
    );
  });

  it('counts the word "true" as well, in case Console saves what the owner typed as text', () => {
    const marked = value => userWithProfile({ metadata: { premium: value } });
    expect(isPremiumMember(marked('true'), settings())).toBe(true);
    expect(isPremiumMember(marked(' True '), settings())).toBe(true);
  });

  it('nothing else counts', () => {
    const marked = value => userWithProfile({ metadata: { premium: value } });
    [false, 'false', 'yes', '', 1, 0, null, undefined, {}, []].forEach(value => {
      expect(isPremiumMember(marked(value), settings())).toBe(false);
    });
  });

  it('a user who is not marked is not a member', () => {
    expect(isPremiumMember(createCurrentUser('free-user'), settings())).toBe(false);
    expect(isPremiumMember(userWithProfile({ metadata: {} }), settings())).toBe(false);
    expect(isPremiumMember(userWithProfile({ metadata: { other: true } }), settings())).toBe(false);
  });

  it('ignores everything a user can write themselves: only the owner can make a member', () => {
    const selfMade = userWithProfile({
      publicData: { premium: true },
      protectedData: { premium: true },
      privateData: { premium: true },
      displayName: 'premium',
      bio: 'premium: true',
    });
    expect(isPremiumMember(selfMade, settings())).toBe(false);

    // Not on the user itself either, only in the profile's metadata
    const wrongPlace = { ...createCurrentUser('free-user'), metadata: { premium: true } };
    expect(isPremiumMember(wrongPlace, settings())).toBe(false);
  });

  it('works the same for another user (a seller on a card) as for the signed-in user', () => {
    const seller = createUser('seller', { profile: { metadata: { premium: true } } });
    expect(isPremiumMember(seller, settings())).toBe(true);
    expect(isPremiumMember(createUser('other-seller'), settings())).toBe(false);
  });

  it('nobody is a member while Premium is switched off', () => {
    const member = userWithProfile({ metadata: { premium: true } });
    expect(isPremiumMember(member, settings({ premiumOn: false }))).toBe(false);
  });

  it('reads the name of the value from the settings', () => {
    const member = userWithProfile({ metadata: { heroDropPremium: true } });
    expect(isPremiumMember(member, settings())).toBe(false);
    expect(isPremiumMember(member, settings({ memberMetadataKey: 'heroDropPremium' }))).toBe(true);
    expect(isPremiumMember(member, settings({ memberMetadataKey: '' }))).toBe(false);
  });

  it('copes with no user, or a user that has not loaded', () => {
    [undefined, null, {}, { attributes: {} }, { attributes: { profile: null } }].forEach(user => {
      expect(isPremiumMember(user, settings())).toBe(false);
    });
  });
});

describe('getPremiumPerks(): the perks the site may name today', () => {
  // User friction Q8: the members' email isn't sent yet, so it isn't named
  it("names two perks while Rewards and the members' email are off", () => {
    expect(getPremiumPerks(settings())).toEqual(['badge', 'featured']);
    expect(isPremiumFirstLookOn(settings())).toBe(false);
  });

  it("names the first look once the members' email is switched on, never with Premium off", () => {
    expect(getPremiumPerks(settings({ firstLookEmailOn: true }))).toEqual([
      'firstLook',
      'badge',
      'featured',
    ]);
    expect(isPremiumFirstLookOn(settings({ firstLookEmailOn: true }))).toBe(true);
    expect(isPremiumFirstLookOn(settings({ firstLookEmailOn: true, premiumOn: false }))).toBe(
      false
    );
  });

  it('puts the rewards perk first once Rewards is on', () => {
    expect(getPremiumPerks(settings({ rewardsOn: true, firstLookEmailOn: true }))).toEqual([
      'rewards',
      'firstLook',
      'badge',
      'featured',
    ]);
  });
});

describe('prices and rewards numbers', () => {
  it('writes US dollars the short way, with cents only when there are some', () => {
    expect(formatPremiumUsd(10)).toBe('$10');
    expect(formatPremiumUsd(100)).toBe('$100');
    expect(formatPremiumUsd(9.5)).toBe('$9.50');
    expect(formatPremiumUsd(9.99)).toBe('$9.99');
    expect(formatPremiumUsd(0)).toBe('$0');
  });

  it('writes nothing for an amount that is not a number', () => {
    ['10', '', null, undefined, NaN, -5].forEach(amount => {
      expect(formatPremiumUsd(amount)).toBe('');
    });
  });

  it('reads the two prices from the settings', () => {
    expect(getPremiumPrices(settings())).toEqual({ monthly: '$10', yearly: '$100' });
    expect(getPremiumPrices(settings({ monthlyPriceUsd: 12, yearlyPriceUsd: 120 }))).toEqual({
      monthly: '$12',
      yearly: '$120',
    });
  });

  it('reads the rewards rates and the monthly cap from the settings', () => {
    expect(getPremiumRewards(settings())).toEqual({
      premiumPercent: 5,
      freePercent: 0,
      monthlyCap: '$25',
    });
    expect(
      getPremiumRewards(
        settings({ rewardsRatePercent: { premium: 8, free: 1 }, rewardsMonthlyCapUsd: 40 })
      )
    ).toEqual({ premiumPercent: 8, freePercent: 1, monthlyCap: '$40' });
  });

  it('a missing rate counts as 0, never as a made-up number', () => {
    expect(getPremiumRewards(settings({ rewardsRatePercent: undefined }))).toEqual({
      premiumPercent: 0,
      freePercent: 0,
      monthlyCap: '$25',
    });
    expect(getPremiumRewards(settings({ rewardsRatePercent: { premium: '5' } }))).toMatchObject({
      premiumPercent: 0,
      freePercent: 0,
    });
  });
});

describe('addresses', () => {
  it('the Premium page is at the address in the settings', () => {
    expect(getPremiumPagePath(settings())).toBe('/premium');
    expect(getPremiumPagePath(settings({ pagePath: ' /membership ' }))).toBe('/membership');
  });

  it('falls back to /premium when that address could lead off the site or is not an address', () => {
    ['', 'premium', '//evil.example', 'https://evil.example', '/two words', null, 7].forEach(
      pagePath => {
        expect(getPremiumPagePath(settings({ pagePath }))).toBe('/premium');
      }
    );
  });

  it('gives the manage link when it is a full https address', () => {
    const manageUrl = 'https://billing.stripe.com/p/login/test_example';
    expect(getPremiumManageUrl(settings({ manageUrl }))).toBe(manageUrl);
    expect(getPremiumManageUrl(settings({ manageUrl: `  ${manageUrl}  ` }))).toBe(manageUrl);
  });

  it('treats an empty or unsafe manage link as not set, so no link is shown', () => {
    [
      '',
      '   ',
      'billing.stripe.com/p/login/test_example',
      'http://billing.stripe.com/p/login/test_example',
      'javascript:alert(1)',
      'https://billing.stripe.com/p/login/a b',
      null,
      undefined,
      42,
    ].forEach(manageUrl => {
      expect(getPremiumManageUrl(settings({ manageUrl }))).toBe(null);
    });
  });

  it('gives no manage link while Premium is switched off', () => {
    const manageUrl = 'https://billing.stripe.com/p/login/test_example';
    expect(getPremiumManageUrl(settings({ manageUrl, premiumOn: false }))).toBe(null);
  });
});

describe('the welcome page address', () => {
  it('is the address in the settings, or /premium/welcome when that is not an address', () => {
    expect(getPremiumWelcomePath(settings({ welcomePath: '/premium/welcome' }))).toBe(
      '/premium/welcome'
    );
    expect(getPremiumWelcomePath(settings({ welcomePath: '/thanks' }))).toBe('/thanks');
    ['', 'welcome', '//evil.example', 'https://evil.example', undefined, null].forEach(
      welcomePath => {
        expect(getPremiumWelcomePath(settings({ welcomePath }))).toBe('/premium/welcome');
      }
    );
  });
});

describe('getPremiumJoinUrl(): the Stripe payment link for one signed-in user', () => {
  const MONTHLY = 'https://buy.stripe.com/test_monthly';
  const YEARLY = 'https://buy.stripe.com/test_yearly';
  const USER_ID = '5a1c7f2e-0000-4000-8000-00000000abcd';
  const withLinks = overrides =>
    settings({ monthlyJoinUrl: MONTHLY, yearlyJoinUrl: YEARLY, ...overrides });
  const fan = (attributes = {}) =>
    createCurrentUser(USER_ID, { email: 'fan@example.com', ...attributes });
  const paramsOf = link => Object.fromEntries(new URL(link).searchParams.entries());

  it('adds the HeroDrop user ID and the locked email to the right link', () => {
    const monthly = getPremiumJoinUrl('monthly', fan(), withLinks());
    expect(monthly.startsWith(`${MONTHLY}?`)).toBe(true);
    expect(paramsOf(monthly)).toEqual({
      client_reference_id: USER_ID,
      locked_prefilled_email: 'fan@example.com',
    });

    const yearly = getPremiumJoinUrl('yearly', fan(), withLinks());
    expect(yearly.startsWith(`${YEARLY}?`)).toBe(true);
    expect(paramsOf(yearly).client_reference_id).toBe(USER_ID);
  });

  it('sends the email as changeable when the lock is switched off', () => {
    const link = getPremiumJoinUrl('monthly', fan(), withLinks({ lockEmailAtStripe: false }));
    expect(paramsOf(link)).toEqual({
      client_reference_id: USER_ID,
      prefilled_email: 'fan@example.com',
    });
  });

  it('writes an email with a plus sign so that it arrives whole', () => {
    const link = getPremiumJoinUrl('monthly', fan({ email: 'fan+drops@example.com' }), withLinks());
    expect(link).toContain('locked_prefilled_email=fan%2Bdrops%40example.com');
    expect(paramsOf(link).locked_prefilled_email).toBe('fan+drops@example.com');
  });

  it('keeps what the owner already had on the link, such as a promo code', () => {
    const link = getPremiumJoinUrl(
      'monthly',
      fan(),
      withLinks({ monthlyJoinUrl: `${MONTHLY}?prefilled_promo_code=HERO` })
    );
    expect(paramsOf(link)).toEqual({
      prefilled_promo_code: 'HERO',
      client_reference_id: USER_ID,
      locked_prefilled_email: 'fan@example.com',
    });
  });

  it('still gives the link, with the user ID, when the account has no usable email', () => {
    [undefined, '', 'not an email', 'two words@example.com'].forEach(email => {
      const link = getPremiumJoinUrl('monthly', fan({ email }), withLinks());
      expect(paramsOf(link)).toEqual({ client_reference_id: USER_ID });
    });
  });

  it('gives no link when nobody is signed in: the payment could not be matched', () => {
    expect(getPremiumJoinUrl('monthly', null, withLinks())).toBe(null);
    expect(getPremiumJoinUrl('monthly', undefined, withLinks())).toBe(null);
    expect(getPremiumJoinUrl('monthly', {}, withLinks())).toBe(null);
  });

  it('gives no link when the user ID is not something Stripe would keep', () => {
    const odd = createCurrentUser('an id with spaces', { email: 'fan@example.com' });
    expect(getPremiumJoinUrl('monthly', odd, withLinks())).toBe(null);
  });

  it('gives no link for an empty or unsafe link, an unknown kind, or with a switch off', () => {
    expect(getPremiumJoinUrl('monthly', fan(), withLinks({ monthlyJoinUrl: '' }))).toBe(null);
    expect(
      getPremiumJoinUrl('yearly', fan(), withLinks({ yearlyJoinUrl: 'javascript:alert(1)' }))
    ).toBe(null);
    expect(
      getPremiumJoinUrl('yearly', fan(), withLinks({ yearlyJoinUrl: 'http://buy.stripe.com/x' }))
    ).toBe(null);
    expect(getPremiumJoinUrl('weekly', fan(), withLinks())).toBe(null);
    expect(getPremiumJoinUrl('monthly', fan(), withLinks({ showJoinButtons: false }))).toBe(null);
    expect(getPremiumJoinUrl('monthly', fan(), withLinks({ premiumOn: false }))).toBe(null);
  });

  it('hasPremiumJoinLink() says whether a kind can be joined, whoever is looking', () => {
    expect(hasPremiumJoinLink('monthly', withLinks())).toBe(true);
    expect(hasPremiumJoinLink('yearly', withLinks())).toBe(true);
    expect(hasPremiumJoinLink('yearly', withLinks({ yearlyJoinUrl: '' }))).toBe(false);
    expect(hasPremiumJoinLink('monthly', withLinks({ showJoinButtons: false }))).toBe(false);
    expect(hasPremiumJoinLink('monthly', withLinks({ premiumOn: false }))).toBe(false);
  });
});

describe('getPremiumManageUrlFor(): the manage link for one user', () => {
  const MANAGE = 'https://billing.stripe.com/p/login/test_example';

  it("fills in the signed-in user's email", () => {
    const user = createCurrentUser('some-user', { email: 'fan@example.com' });
    const link = getPremiumManageUrlFor(user, settings({ manageUrl: MANAGE }));
    expect(link).toBe(`${MANAGE}?prefilled_email=fan%40example.com`);
  });

  it('is the plain link when nobody is signed in', () => {
    expect(getPremiumManageUrlFor(null, settings({ manageUrl: MANAGE }))).toBe(MANAGE);
  });

  it('is null when the link is not set or Premium is off', () => {
    const user = createCurrentUser('some-user', { email: 'fan@example.com' });
    expect(getPremiumManageUrlFor(user, settings({ manageUrl: '' }))).toBe(null);
    expect(getPremiumManageUrlFor(user, settings({ manageUrl: MANAGE, premiumOn: false }))).toBe(
      null
    );
  });
});

describe('getPremiumMonthsFree(): what "2 months free" is worked out from', () => {
  it('is 2 for $10 a month and $100 a year', () => {
    expect(getPremiumMonthsFree(settings())).toBe(2);
  });

  it('follows the prices', () => {
    expect(getPremiumMonthsFree(settings({ monthlyPriceUsd: 10, yearlyPriceUsd: 90 }))).toBe(3);
    expect(getPremiumMonthsFree(settings({ monthlyPriceUsd: 8, yearlyPriceUsd: 88 }))).toBe(1);
  });

  it('is 0 when there is no saving, no whole number, or a price is missing', () => {
    expect(getPremiumMonthsFree(settings({ yearlyPriceUsd: 120 }))).toBe(0);
    expect(getPremiumMonthsFree(settings({ yearlyPriceUsd: 130 }))).toBe(0);
    expect(getPremiumMonthsFree(settings({ yearlyPriceUsd: 95 }))).toBe(0);
    expect(getPremiumMonthsFree(settings({ monthlyPriceUsd: 0 }))).toBe(0);
    expect(getPremiumMonthsFree(settings({ yearlyPriceUsd: undefined }))).toBe(0);
  });
});

// These hold whichever way the owner has the switches, and whatever links he has pasted
describe('the real settings file (config/configHeroDropPremium.js)', () => {
  it('has every setting the site reads', () => {
    expect(typeof realSettings.premiumOn).toBe('boolean');
    // Rewards has one switch, in config/configNew12.js ("rewards"), not in this file
    expect(realSettings.rewardsOn).toBeUndefined();
    expect(typeof realSettings.showJoinButtons).toBe('boolean');
    ['monthlyJoinUrl', 'yearlyJoinUrl', 'manageUrl'].forEach(name => {
      expect(typeof realSettings[name]).toBe('string');
    });
    expect(getPremiumPrices(realSettings).monthly).not.toBe('');
    expect(getPremiumPrices(realSettings).yearly).not.toBe('');
    expect(getPremiumRewards(realSettings).monthlyCap).not.toBe('');
    expect(realSettings.memberMetadataKey).toBeTruthy();
  });

  it('holds links only: each one is empty or a full https address', () => {
    ['monthlyJoinUrl', 'yearlyJoinUrl', 'manageUrl'].forEach(name => {
      expect(realSettings[name]).toMatch(/^$|^https:\/\/\S+$/);
    });
  });

  it('holds no Stripe key', () => {
    // A secret key, a restricted key or a webhook secret must never be in browser code
    expect(JSON.stringify(realSettings)).not.toMatch(/\b(sk|rk)_(live|test)_|\bwhsec_/);
  });
});
