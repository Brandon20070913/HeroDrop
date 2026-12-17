import { completeOnce, shippingAddressReady, walletOf, walletTotalOf } from './capeswapWalletsCore';

// CapeSwap Apple Pay and Google Pay (Build 2): the wallet button's rules.

const HOME = {
  recipientName: 'Bea Buyer',
  recipientAddressLine1: '215 Clayton St',
  recipientPostal: '94117',
  recipientCity: 'San Francisco',
  recipientState: 'CA',
  recipientCountry: 'US',
};

describe('the shipping address the wallet button waits for', () => {
  it('is complete with a name, a street, a city, a ZIP code and a country, and no message', () => {
    expect(shippingAddressReady(HOME, {})).toBe(true);
    expect(shippingAddressReady(HOME, undefined)).toBe(true);
  });

  it.each([
    'recipientName',
    'recipientAddressLine1',
    'recipientPostal',
    'recipientCity',
    'recipientCountry',
  ])('is not complete without %s', field => {
    expect(shippingAddressReady({ ...HOME, [field]: undefined }, {})).toBe(false);
    expect(shippingAddressReady({ ...HOME, [field]: '   ' }, {})).toBe(false);
  });

  it('is not complete while a field of the address has a message under it', () => {
    expect(shippingAddressReady(HOME, { recipientState: 'Pick a state' })).toBe(false);
    expect(shippingAddressReady(HOME, { recipientPhoneNumber: 'Not a phone number' })).toBe(false);
  });

  it('does not wait for fields that are not part of the shipping address', () => {
    expect(shippingAddressReady(HOME, { name: 'Needed', postal: 'Needed' })).toBe(true);
  });

  it('is not complete with nothing at all', () => {
    expect(shippingAddressReady(undefined, undefined)).toBe(false);
    expect(shippingAddressReady({}, {})).toBe(false);
  });
});

describe('which wallet a browser has', () => {
  it('knows Apple Pay and Google Pay', () => {
    expect(walletOf({ applePay: true, googlePay: false, link: false })).toBe('applePay');
    expect(walletOf({ applePay: false, googlePay: true, link: false })).toBe('googlePay');
  });

  it('never counts Link or anything else', () => {
    expect(walletOf({ applePay: false, googlePay: false, link: true })).toBe(null);
    expect(walletOf({ link: true })).toBe(null);
    expect(walletOf({})).toBe(null);
    expect(walletOf(null)).toBe(null);
    expect(walletOf(undefined)).toBe(null);
  });
});

describe('the total the wallet shows', () => {
  it('is the order total, in cents, with the currency in small letters', () => {
    expect(walletTotalOf({ amount: 6500, currency: 'USD' }, 'CapeSwap')).toEqual({
      currency: 'usd',
      total: { label: 'CapeSwap', amount: 6500 },
    });
  });

  it('is nothing without a real total', () => {
    expect(walletTotalOf(null, 'CapeSwap')).toBe(null);
    expect(walletTotalOf({ amount: 0, currency: 'USD' }, 'CapeSwap')).toBe(null);
    expect(walletTotalOf({ amount: 65.5, currency: 'USD' }, 'CapeSwap')).toBe(null);
    expect(walletTotalOf({ amount: 6500 }, 'CapeSwap')).toBe(null);
  });
});

describe("telling the wallet's sheet how it went", () => {
  it('happens once, whatever is said afterwards', () => {
    const ev = { paymentMethod: { id: 'pm_wallet' }, complete: jest.fn() };
    const after = jest.fn();
    const event = completeOnce(ev, after);
    expect(event.paymentMethod).toEqual({ id: 'pm_wallet' });
    expect(event.isCompleted()).toBe(false);
    event.complete('success');
    event.complete('fail');
    event.complete('fail');
    expect(ev.complete).toHaveBeenCalledTimes(1);
    expect(ev.complete).toHaveBeenCalledWith('success');
    expect(after).toHaveBeenCalledTimes(1);
    expect(event.isCompleted()).toBe(true);
  });
});
