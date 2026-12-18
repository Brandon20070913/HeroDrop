const configBuying = require('../../../src/config/configCapeSwapBuying');
const { isBuyingOn, buyingSwitches } = require('./switches');

describe('best checkout, price check, offers, alerts: switches', () => {
  it('names the faster checkout switch CHECKOUT_FAST', () => {
    expect(configBuying.flags.find(f => f.id === 'checkoutFast').setting).toBe('CHECKOUT_FAST');
  });

  it('names the wallet button switch CHECKOUT_WALLETS', () => {
    expect(configBuying.flags.find(f => f.id === 'checkoutWallets').setting).toBe(
      'CHECKOUT_WALLETS'
    );
  });

  it('starts every build off', () => {
    expect(isBuyingOn('checkoutFast', {})).toBe(false);
    expect(isBuyingOn('checkoutWallets', {})).toBe(false);
    expect(Object.values(buyingSwitches({})).every(v => v === false)).toBe(true);
  });

  it('turns a build on only with the word "true"', () => {
    expect(isBuyingOn('checkoutFast', { CHECKOUT_FAST: 'true' })).toBe(true);
    expect(isBuyingOn('checkoutFast', { CHECKOUT_FAST: ' TRUE ' })).toBe(true);
    expect(isBuyingOn('checkoutFast', { CHECKOUT_FAST: 'false' })).toBe(false);
    expect(isBuyingOn('checkoutFast', { CHECKOUT_FAST: 'yes' })).toBe(false);
    expect(isBuyingOn('checkoutFast', { CHECKOUT_FAST: '1' })).toBe(false);
    expect(isBuyingOn('checkoutFast', { CHECKOUT_FAST: '' })).toBe(false);
  });

  it("Stripe's newer wallet button is off unless CHECKOUT_WALLETS_EXPRESS is the word true", () => {
    expect(configBuying.flags.find(f => f.id === 'checkoutWalletsExpress').setting).toBe(
      'CHECKOUT_WALLETS_EXPRESS'
    );
    expect(isBuyingOn('checkoutWalletsExpress', {})).toBe(false);
    expect(isBuyingOn('checkoutWalletsExpress', { CHECKOUT_WALLETS_EXPRESS: '1' })).toBe(false);
    expect(isBuyingOn('checkoutWalletsExpress', { CHECKOUT_WALLETS_EXPRESS: 'on' })).toBe(false);
    expect(isBuyingOn('checkoutWalletsExpress', { CHECKOUT_WALLETS_EXPRESS: ' TRUE ' })).toBe(true);
    // The wallet button's own switch does not turn it on, and it does not turn that one on
    expect(isBuyingOn('checkoutWalletsExpress', { CHECKOUT_WALLETS: 'true' })).toBe(false);
    expect(buyingSwitches({ CHECKOUT_WALLETS_EXPRESS: 'true' })).toEqual({
      checkoutFast: false,
      checkoutWallets: false,
      checkoutWalletsExpress: true,
      buyerPriceCheck: false,
      offers: false,
      offersAutopay: false,
      alerts: false,
      checkoutKlarna: false,
      followSellers: false,
    });
  });

  it('Price Check (Build 5) is off unless PRICE_CHECK is the word true', () => {
    expect(configBuying.flags.find(f => f.id === 'buyerPriceCheck').setting).toBe('PRICE_CHECK');
    expect(isBuyingOn('buyerPriceCheck', {})).toBe(false);
    expect(isBuyingOn('buyerPriceCheck', { PRICE_CHECK: '1' })).toBe(false);
    expect(isBuyingOn('buyerPriceCheck', { PRICE_CHECK: 'yes' })).toBe(false);
    expect(isBuyingOn('buyerPriceCheck', { PRICE_CHECK: ' TRUE ' })).toBe(true);
    // The older, unrelated "too good to be true" check has its own setting
    expect(isBuyingOn('buyerPriceCheck', { FEATURE_PRICE_CHECK_ENABLED: 'true' })).toBe(false);
  });

  it('Offers (Build 6) is off unless OFFERS is the word true', () => {
    expect(configBuying.flags.find(f => f.id === 'offers').setting).toBe('OFFERS');
    expect(isBuyingOn('offers', {})).toBe(false);
    expect(isBuyingOn('offers', { OFFERS: '1' })).toBe(false);
    expect(isBuyingOn('offers', { OFFERS: 'true' })).toBe(true);
    expect(buyingSwitches({ OFFERS: 'true' })).toEqual({
      checkoutFast: false,
      checkoutWallets: false,
      checkoutWalletsExpress: false,
      buyerPriceCheck: false,
      offers: true,
      offersAutopay: false,
      alerts: false,
      checkoutKlarna: false,
      followSellers: false,
    });
    // The setting for the lowest offer is a number, never a switch
    expect(buyingSwitches({ OFFERS_MIN_PERCENT: 'true' }).offers).toBe(false);
  });

  it('Pay automatically (Build 6B) has its own switch, OFFERS_AUTOPAY', () => {
    expect(configBuying.flags.find(f => f.id === 'offersAutopay').setting).toBe('OFFERS_AUTOPAY');
    expect(isBuyingOn('offersAutopay', {})).toBe(false);
    expect(isBuyingOn('offersAutopay', { OFFERS: 'true' })).toBe(false);
    expect(isBuyingOn('offersAutopay', { OFFERS_AUTOPAY: 'yes' })).toBe(false);
    expect(isBuyingOn('offersAutopay', { OFFERS_AUTOPAY: 'true' })).toBe(true);
    // It never turns offers on by itself
    expect(buyingSwitches({ OFFERS_AUTOPAY: 'true' })).toEqual({
      checkoutFast: false,
      checkoutWallets: false,
      checkoutWalletsExpress: false,
      buyerPriceCheck: false,
      offers: false,
      offersAutopay: true,
      alerts: false,
      checkoutKlarna: false,
      followSellers: false,
    });
  });

  it('Alerts (Build 7) is off unless ALERTS is the word true', () => {
    expect(configBuying.flags.find(f => f.id === 'alerts').setting).toBe('ALERTS');
    expect(isBuyingOn('alerts', {})).toBe(false);
    expect(isBuyingOn('alerts', { ALERTS: 'on' })).toBe(false);
    expect(isBuyingOn('alerts', { ALERTS: ' TRUE ' })).toBe(true);
    // It never turns another build on
    expect(buyingSwitches({ ALERTS: 'true' })).toEqual({
      checkoutFast: false,
      checkoutWallets: false,
      checkoutWalletsExpress: false,
      buyerPriceCheck: false,
      offers: false,
      offersAutopay: false,
      alerts: true,
      checkoutKlarna: false,
      followSellers: false,
    });
  });

  it('Klarna at checkout is off unless CHECKOUT_KLARNA is the word true', () => {
    expect(configBuying.flags.find(f => f.id === 'checkoutKlarna').setting).toBe('CHECKOUT_KLARNA');
    expect(isBuyingOn('checkoutKlarna', {})).toBe(false);
    expect(isBuyingOn('checkoutKlarna', { CHECKOUT_KLARNA: '1' })).toBe(false);
    expect(isBuyingOn('checkoutKlarna', { CHECKOUT_KLARNA: 'on' })).toBe(false);
    expect(isBuyingOn('checkoutKlarna', { CHECKOUT_KLARNA: 'true' })).toBe(true);
    // No other checkout switch turns it on, and it turns no other build on
    expect(isBuyingOn('checkoutKlarna', { CHECKOUT_FAST: 'true', CHECKOUT_WALLETS: 'true' })).toBe(
      false
    );
    expect(buyingSwitches({ CHECKOUT_KLARNA: 'true' })).toEqual({
      checkoutFast: false,
      checkoutWallets: false,
      checkoutWalletsExpress: false,
      buyerPriceCheck: false,
      offers: false,
      offersAutopay: false,
      alerts: false,
      checkoutKlarna: true,
      followSellers: false,
    });
  });

  it('answers off for a name it does not know', () => {
    expect(isBuyingOn('somethingElse', { SOMETHING_ELSE: 'true' })).toBe(false);
  });

  it('gives the browser one answer per build', () => {
    expect(buyingSwitches({ CHECKOUT_FAST: 'true' })).toEqual({
      checkoutFast: true,
      checkoutWallets: false,
      checkoutWalletsExpress: false,
      buyerPriceCheck: false,
      offers: false,
      offersAutopay: false,
      alerts: false,
      checkoutKlarna: false,
      followSellers: false,
    });
  });

  it('Follow a seller is off unless FOLLOW_SELLERS is the word true', () => {
    expect(configBuying.flags.find(f => f.id === 'followSellers').setting).toBe('FOLLOW_SELLERS');
    expect(isBuyingOn('followSellers', {})).toBe(false);
    expect(isBuyingOn('followSellers', { FOLLOW_SELLERS: '1' })).toBe(false);
    expect(isBuyingOn('followSellers', { FOLLOW_SELLERS: 'on' })).toBe(false);
    expect(isBuyingOn('followSellers', { FOLLOW_SELLERS: ' True ' })).toBe(true);
    // Alerts does not turn it on, and it does not turn Alerts on
    expect(isBuyingOn('followSellers', { ALERTS: 'true' })).toBe(false);
    expect(buyingSwitches({ FOLLOW_SELLERS: 'true' }).alerts).toBe(false);
  });

  it('keeps the builds apart: one switch never turns on another build', () => {
    expect(buyingSwitches({ CHECKOUT_WALLETS: 'true' })).toEqual({
      checkoutFast: false,
      checkoutWallets: true,
      checkoutWalletsExpress: false,
      buyerPriceCheck: false,
      offers: false,
      offersAutopay: false,
      alerts: false,
      checkoutKlarna: false,
      followSellers: false,
    });
    expect(buyingSwitches({ PRICE_CHECK: 'true' })).toEqual({
      checkoutFast: false,
      checkoutWallets: false,
      checkoutWalletsExpress: false,
      buyerPriceCheck: true,
      offers: false,
      offersAutopay: false,
      alerts: false,
      checkoutKlarna: false,
      followSellers: false,
    });
  });
});
