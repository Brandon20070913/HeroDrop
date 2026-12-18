/**
 * CapeSwap Premium and Gold: the Join and Manage links come from settings, and a test link
 * never reaches the live site.
 */
const { pickPaymentLink, isStripeLink } = require('./capeswapPaymentLinks');

const TEST_KEY = 'pk_test_example';
const LIVE_KEY = 'pk_live_example';
const TEST_LINK = 'https://buy.stripe.com/test_abc123';
const LIVE_LINK = 'https://buy.stripe.com/live123abc';
const PORTAL = 'https://billing.stripe.com/p/login/abc123';

describe('pickPaymentLink()', () => {
  it('uses the test link only while the Stripe key is a test key (staging, no setting)', () => {
    expect(pickPaymentLink({ testFallback: TEST_LINK, publishableKey: TEST_KEY })).toBe(TEST_LINK);
    expect(
      pickPaymentLink({ setting: '', testFallback: TEST_LINK, publishableKey: TEST_KEY })
    ).toBe(TEST_LINK);
  });

  it('hides the button with a live key and no setting: never a test link', () => {
    expect(pickPaymentLink({ testFallback: TEST_LINK, publishableKey: LIVE_KEY })).toBe('');
    expect(pickPaymentLink({ testFallback: TEST_LINK, publishableKey: '' })).toBe('');
    expect(pickPaymentLink({ testFallback: TEST_LINK })).toBe('');
  });

  it('uses the setting when it is a Stripe payment or portal link', () => {
    expect(
      pickPaymentLink({ setting: LIVE_LINK, testFallback: TEST_LINK, publishableKey: LIVE_KEY })
    ).toBe(LIVE_LINK);
    expect(pickPaymentLink({ setting: ` ${PORTAL} `, publishableKey: LIVE_KEY })).toBe(PORTAL);
    // On staging a setting wins over the written test link
    expect(
      pickPaymentLink({
        setting: 'https://buy.stripe.com/test_other',
        testFallback: TEST_LINK,
        publishableKey: TEST_KEY,
      })
    ).toBe('https://buy.stripe.com/test_other');
  });

  it('refuses a setting that is not a Stripe link, and then shows no button at all', () => {
    [
      'http://buy.stripe.com/abc',
      'buy.stripe.com/abc',
      'https://buy.stripe.com.evil.example/abc',
      'https://evil.example/buy.stripe.com/abc',
      'https://checkout.stripe.com/abc',
      'https://user:pw@buy.stripe.com/abc',
      'https://buy.stripe.com:8443/abc',
      'https://buy.stripe.com/',
      'javascript:alert(1)',
      'https://buy.stripe.com/abc def',
    ].forEach(setting => {
      expect(pickPaymentLink({ setting, testFallback: TEST_LINK, publishableKey: TEST_KEY })).toBe(
        ''
      );
      expect(pickPaymentLink({ setting, publishableKey: LIVE_KEY })).toBe('');
    });
  });

  it('refuses a test link in a setting while the key is live', () => {
    expect(pickPaymentLink({ setting: TEST_LINK, publishableKey: LIVE_KEY })).toBe('');
    expect(
      pickPaymentLink({
        setting: 'https://billing.stripe.com/p/login/test_portal',
        publishableKey: LIVE_KEY,
      })
    ).toBe('');
  });

  it('knows a Stripe link', () => {
    expect(isStripeLink(LIVE_LINK)).toBe(true);
    expect(isStripeLink(PORTAL)).toBe(true);
    expect(isStripeLink('https://stripe.com/x')).toBe(false);
    expect(isStripeLink(null)).toBe(false);
  });
});

// The membership config files read the settings when they are loaded
describe('the Premium and Gold settings files', () => {
  const NAMES = [
    'REACT_APP_STRIPE_PUBLISHABLE_KEY',
    'REACT_APP_PREMIUM_MONTHLY_URL',
    'REACT_APP_PREMIUM_YEARLY_URL',
    'REACT_APP_GOLD_JOIN_URL',
    'REACT_APP_MEMBERSHIP_MANAGE_URL',
  ];
  const saved = {};
  beforeEach(() => {
    NAMES.forEach(name => {
      saved[name] = process.env[name];
      delete process.env[name];
    });
  });
  afterEach(() => {
    NAMES.forEach(name => {
      if (saved[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = saved[name];
      }
    });
  });

  const load = env => {
    Object.assign(process.env, env);
    let loaded;
    jest.isolateModules(() => {
      loaded = {
        premium: require('./configHeroDropPremium'),
        gold: require('./configHeroDropGold'),
        premiumUtil: require('../util/heroDropPremium'),
        goldUtil: require('../util/heroDropGold'),
      };
    });
    return loaded;
  };

  it('staging (test key, no settings): the test links, as today', () => {
    const { premium, gold, premiumUtil, goldUtil } = load({
      REACT_APP_STRIPE_PUBLISHABLE_KEY: TEST_KEY,
    });
    expect(premium.monthlyJoinUrl).toMatch(/^https:\/\/buy\.stripe\.com\/test_/);
    expect(premium.yearlyJoinUrl).toMatch(/^https:\/\/buy\.stripe\.com\/test_/);
    expect(gold.joinUrl).toMatch(/^https:\/\/buy\.stripe\.com\/test_/);
    expect(premium.manageUrl).toBe('');
    expect(gold.manageUrl).toBe('');
    expect(premiumUtil.hasPremiumJoinLink('monthly', premium)).toBe(true);
    expect(goldUtil.hasGoldJoinLink(gold)).toBe(true);
  });

  it('live key without settings: no Join button, no test link anywhere', () => {
    const { premium, gold, premiumUtil, goldUtil } = load({
      REACT_APP_STRIPE_PUBLISHABLE_KEY: LIVE_KEY,
    });
    expect(premium.monthlyJoinUrl).toBe('');
    expect(premium.yearlyJoinUrl).toBe('');
    expect(gold.joinUrl).toBe('');
    expect(premiumUtil.hasPremiumJoinLink('monthly', premium)).toBe(false);
    expect(premiumUtil.hasPremiumJoinLink('yearly', premium)).toBe(false);
    expect(goldUtil.hasGoldJoinLink(gold)).toBe(false);
    expect(JSON.stringify({ premium, gold })).not.toMatch(/test_/);
  });

  it('live key with settings: the live links and the portal link', () => {
    const { premium, gold, premiumUtil } = load({
      REACT_APP_STRIPE_PUBLISHABLE_KEY: LIVE_KEY,
      REACT_APP_PREMIUM_MONTHLY_URL: 'https://buy.stripe.com/monthly1',
      REACT_APP_PREMIUM_YEARLY_URL: 'https://buy.stripe.com/yearly1',
      REACT_APP_GOLD_JOIN_URL: 'https://buy.stripe.com/gold1',
      REACT_APP_MEMBERSHIP_MANAGE_URL: PORTAL,
    });
    expect(premium.monthlyJoinUrl).toBe('https://buy.stripe.com/monthly1');
    expect(premium.yearlyJoinUrl).toBe('https://buy.stripe.com/yearly1');
    expect(gold.joinUrl).toBe('https://buy.stripe.com/gold1');
    expect(premium.manageUrl).toBe(PORTAL);
    expect(gold.manageUrl).toBe(PORTAL);
    expect(premiumUtil.getPremiumManageUrl(premium)).toBe(PORTAL);
  });

  it('a bad link in a setting is refused: that button is hidden', () => {
    const { premium, gold } = load({
      REACT_APP_STRIPE_PUBLISHABLE_KEY: LIVE_KEY,
      REACT_APP_PREMIUM_MONTHLY_URL: 'https://evil.example/pay',
      REACT_APP_GOLD_JOIN_URL: 'https://buy.stripe.com/test_gold',
    });
    expect(premium.monthlyJoinUrl).toBe('');
    expect(gold.joinUrl).toBe('');
  });

  it('prices and membership terms are unchanged', () => {
    const { premium, gold } = load({ REACT_APP_STRIPE_PUBLISHABLE_KEY: LIVE_KEY });
    expect(premium.monthlyPriceUsd).toBe(10);
    expect(premium.yearlyPriceUsd).toBe(100);
    expect(premium.premiumOn).toBe(true);
    expect(gold.goldOn).toBe(true);
  });
});
