import configBuying from '../config/configCapeSwapBuying';
import {
  EXPRESS_PROBLEM_CARD_ONLY,
  EXPRESS_PROBLEM_NOT_STARTED,
  expressButtonOptionsOf,
  expressElementsOptionsOf,
  expressEventOf,
  expressProblemError,
  keepsCardForLater,
  walletOfExpressType,
  walletsOfExpress,
} from './capeswapWalletsExpressCore';
import { walletTotalOf } from './capeswapWalletsCore';
import { types as sdkTypes } from './sdkLoader';

const { Money } = sdkTypes;

// CapeSwap Apple Pay and Google Pay on Stripe's Express Checkout Element
// (CHECKOUT_WALLETS_EXPRESS): the button's rules.

const SETTINGS = configBuying.wallets.express;
const SELLER = 'acct_1TestSellerAccount';
const TOTAL = walletTotalOf(new Money(6500, 'USD'), 'CapeSwap');

describe('what Stripe is told about the payment the button will confirm', () => {
  it("is Sharetribe's payment: the order total, held first, a card, on behalf of the seller", () => {
    expect(expressElementsOptionsOf(TOTAL, SELLER, SETTINGS)).toEqual({
      mode: 'payment',
      amount: 6500,
      currency: 'usd',
      captureMethod: 'manual',
      onBehalfOf: SELLER,
      paymentMethodTypes: ['card'],
      appearance: { variables: { borderRadius: '12px' } },
    });
  });

  it('never says the card is kept for later: a wallet card is not saved', () => {
    const options = expressElementsOptionsOf(TOTAL, SELLER, SETTINGS);
    expect(options).not.toHaveProperty('setupFutureUsage');
    expect(options).not.toHaveProperty('setup_future_usage');
  });

  it('waits for the total and for the seller account', () => {
    expect(expressElementsOptionsOf(null, SELLER, SETTINGS)).toBe(null);
    expect(expressElementsOptionsOf(TOTAL, undefined, SETTINGS)).toBe(null);
    expect(expressElementsOptionsOf(TOTAL, null, SETTINGS)).toBe(null);
    expect(expressElementsOptionsOf(TOTAL, '', SETTINGS)).toBe(null);
  });
});

describe('how the button is drawn', () => {
  const options = expressButtonOptionsOf('CapeSwap', SETTINGS, 48);

  it('is Apple Pay and Google Pay only: everything else is switched off by name', () => {
    expect(options.paymentMethods).toEqual({
      applePay: 'auto',
      googlePay: 'auto',
      link: 'never',
      paypal: 'never',
      klarna: 'never',
      amazonPay: 'never',
    });
  });

  it('stays off for a name on the "never" list, whatever else the settings say', () => {
    const changed = expressButtonOptionsOf(
      'CapeSwap',
      {
        ...SETTINGS,
        show: { applePay: 'always', googlePay: 'auto' },
        never: ['link', 'googlePay'],
      },
      48
    );
    expect(changed.paymentMethods).toEqual({
      applePay: 'always',
      googlePay: 'never',
      link: 'never',
    });
  });

  it("has the height its place is kept free with, one button under the other, and no 'more' menu", () => {
    expect(options.buttonHeight).toBe(48);
    expect(options.layout).toEqual({ maxColumns: 1, overflow: 'never' });
  });

  it("labels the wallet's sheet with the marketplace name", () => {
    expect(options.business).toEqual({ name: 'CapeSwap' });
    expect(expressButtonOptionsOf('  CapeSwap ', SETTINGS, 48).business).toEqual({
      name: 'CapeSwap',
    });
    expect(expressButtonOptionsOf('', SETTINGS, 48)).not.toHaveProperty('business');
    expect(expressButtonOptionsOf(undefined, SETTINGS, 48)).not.toHaveProperty('business');
  });

  it('takes the shipping address from the page: the wallet is never asked for one', () => {
    expect(options.shippingAddressRequired).toBe(false);
    expect(options.phoneNumberRequired).toBe(false);
    expect(options).not.toHaveProperty('shippingRates');
    expect(options).not.toHaveProperty('lineItems');
  });

  it("asks the wallet for the card's own billing address and the buyer's email", () => {
    expect(options.billingAddressRequired).toBe(true);
    expect(options.emailRequired).toBe(true);
  });
});

describe('which wallets Stripe drew', () => {
  it('reads the event that lists each one with "available"', () => {
    expect(
      walletsOfExpress({
        paymentMethods: {
          applePay: { available: false },
          googlePay: { available: true },
          link: { available: true },
        },
      })
    ).toEqual(['googlePay']);
  });

  it('reads the "ready" event, which says true or false', () => {
    expect(
      walletsOfExpress({
        availablePaymentMethods: { applePay: true, googlePay: false, link: true },
      })
    ).toEqual(['applePay']);
    expect(
      walletsOfExpress({ availablePaymentMethods: { applePay: true, googlePay: true } })
    ).toEqual(['applePay', 'googlePay']);
  });

  it('is none when the browser only has Link, has nothing, or Stripe says nothing', () => {
    expect(walletsOfExpress({ paymentMethods: { link: { available: true } } })).toEqual([]);
    expect(walletsOfExpress({ availablePaymentMethods: undefined })).toEqual([]);
    expect(walletsOfExpress({})).toEqual([]);
    expect(walletsOfExpress(undefined)).toEqual([]);
  });
});

describe("Stripe's name for a wallet", () => {
  it('becomes the name used on the page', () => {
    expect(walletOfExpressType('apple_pay')).toBe('applePay');
    expect(walletOfExpressType('google_pay')).toBe('googlePay');
  });

  it('is nothing for anything that is not Apple Pay or Google Pay', () => {
    expect(walletOfExpressType('link')).toBe(null);
    expect(walletOfExpressType('paypal')).toBe(null);
    expect(walletOfExpressType(undefined)).toBe(null);
  });
});

describe('a payment the buyer approved in the wallet', () => {
  it("tells the wallet's sheet once when nothing was paid", () => {
    const ev = { expressPaymentType: 'google_pay', paymentFailed: jest.fn() };
    const after = jest.fn();
    const event = expressEventOf(ev, after);
    expect(event.wallet).toBe('googlePay');
    expect(event.isCompleted()).toBe(false);

    event.complete('fail');
    event.complete('fail');
    event.complete('success');
    expect(ev.paymentFailed).toHaveBeenCalledTimes(1);
    expect(ev.paymentFailed).toHaveBeenCalledWith({ reason: 'fail' });
    expect(after).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledWith('fail');
    expect(event.isCompleted()).toBe(true);
  });

  it('tells the sheet nothing after a payment that went through: Stripe closes it', () => {
    const ev = { expressPaymentType: 'apple_pay', paymentFailed: jest.fn() };
    const after = jest.fn();
    const event = expressEventOf(ev, after);
    event.complete('success');
    event.complete('fail');
    expect(ev.paymentFailed).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledWith('success');
  });

  it('tells the sheet nothing more when Stripe itself refused and has said so', () => {
    const ev = { expressPaymentType: 'apple_pay', paymentFailed: jest.fn() };
    const after = jest.fn();
    const event = expressEventOf(ev, after);
    event.complete('closed');
    event.complete('fail');
    expect(ev.paymentFailed).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledWith('closed');
  });

  it('goes on when the sheet is already gone, or the event is not what was expected', () => {
    const gone = {
      paymentFailed: () => {
        throw new Error('The sheet is closed');
      },
    };
    const after = jest.fn();
    expect(() => expressEventOf(gone, after).complete('fail')).not.toThrow();
    expect(after).toHaveBeenCalledWith('fail');
    expect(() => expressEventOf(undefined).complete('fail')).not.toThrow();
    expect(expressEventOf({}).wallet).toBe(null);
  });
});

describe('a wallet payment that stops before Stripe is asked', () => {
  it('carries what the buyer is told next to the button', () => {
    const error = expressProblemError(EXPRESS_PROBLEM_NOT_STARTED, 'Could not be checked.');
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Could not be checked.');
    expect(error.capeswapWalletProblem).toBe('notStarted');
    expect(expressProblemError(EXPRESS_PROBLEM_CARD_ONLY, 'x').capeswapWalletProblem).toBe(
      'cardOnly'
    );
  });
});

describe('an order that keeps its card for later', () => {
  it('is one whose payment was set up to save the card', () => {
    expect(keepsCardForLater({ setup_future_usage: 'off_session' })).toBe(true);
    expect(keepsCardForLater({ setup_future_usage: 'on_session' })).toBe(true);
  });

  it('is not a plain payment, or no payment at all', () => {
    expect(keepsCardForLater({ setup_future_usage: null })).toBe(false);
    expect(keepsCardForLater({})).toBe(false);
    expect(keepsCardForLater(null)).toBe(false);
    expect(keepsCardForLater(undefined)).toBe(false);
  });
});
