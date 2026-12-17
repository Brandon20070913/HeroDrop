const configBuying = require('../../../src/config/configCapeSwapBuying');
const { isBuyingOn, buyingSwitches } = require('./switches');

describe('best checkout, price check, offers, alerts: switches', () => {
  it('names the faster checkout switch CHECKOUT_FAST', () => {
    expect(configBuying.flags.find(f => f.id === 'checkoutFast').setting).toBe('CHECKOUT_FAST');
  });

  it('starts every build off', () => {
    expect(isBuyingOn('checkoutFast', {})).toBe(false);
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

  it('answers off for a name it does not know', () => {
    expect(isBuyingOn('somethingElse', { SOMETHING_ELSE: 'true' })).toBe(false);
  });

  it('gives the browser one answer per build', () => {
    expect(buyingSwitches({ CHECKOUT_FAST: 'true' })).toEqual({ checkoutFast: true });
  });
});
