import { createExpressButton } from './capeswapWalletsExpress';
import { walletTotalOf } from './capeswapWalletsCore';
import { fakeStripe } from './testStripe';
import { types as sdkTypes } from './sdkLoader';

const { Money } = sdkTypes;

// CapeSwap Apple Pay and Google Pay on Stripe's Express Checkout Element
// (CHECKOUT_WALLETS_EXPRESS): the button, with a stand-in for Stripe.

const SELLER = 'acct_1TestSellerAccount';
const totalOf = amount => walletTotalOf(new Money(amount, 'USD'), 'CapeSwap');

describe("Stripe's newer wallet button", () => {
  let stripe;
  let handlers;

  const make = more =>
    createExpressButton({
      stripe,
      total: totalOf(6500),
      account: SELLER,
      marketplaceName: 'CapeSwap',
      ...handlers,
      ...more,
    });
  const element = () => stripe.created.find(el => el.type === 'expressCheckout');

  beforeEach(() => {
    stripe = fakeStripe();
    handlers = {
      onWallets: jest.fn(),
      onPress: jest.fn(() => true),
      onConfirm: jest.fn(),
      onCancel: jest.fn(),
    };
  });

  it("asks Stripe for a button on Sharetribe's payment, and creates nothing else", () => {
    const button = make();
    expect(stripe.elements).toHaveBeenCalledTimes(1);
    expect(stripe.elements).toHaveBeenCalledWith({
      mode: 'payment',
      amount: 6500,
      currency: 'usd',
      captureMethod: 'manual',
      onBehalfOf: SELLER,
      paymentMethodTypes: ['card'],
      appearance: { variables: { borderRadius: '12px' } },
    });
    expect(element().options.paymentMethods).toEqual({
      applePay: 'auto',
      googlePay: 'auto',
      link: 'never',
      paypal: 'never',
      klarna: 'never',
      amazonPay: 'never',
    });
    expect(element().options.buttonHeight).toBe(48);
    expect(element().options.business).toEqual({ name: 'CapeSwap' });
    // What the payment is later confirmed with
    expect(button.elements).toBe(stripe.groups[0]);
    expect(button.amount()).toBe(6500);
    expect(button.currency()).toBe('usd');
  });

  it('is not made without Stripe, a total or a seller account', () => {
    expect(make({ stripe: null })).toBe(null);
    expect(make({ total: null })).toBe(null);
    expect(make({ account: null })).toBe(null);
    expect(stripe.elements).not.toHaveBeenCalled();
  });

  it('is not made when Stripe refuses the order (a currency without a wallet)', () => {
    stripe.elements.mockImplementation(() => {
      throw new Error('IntegrationError: unsupported currency');
    });
    expect(make()).toBe(null);
  });

  it('is drawn once in its place, and taken away again', () => {
    const button = make();
    const place = document.createElement('div');
    expect(button.mount(null)).toBe(false);
    expect(button.mount(place)).toBe(true);
    expect(button.mount(place)).toBe(true);
    expect(element().mount).toHaveBeenCalledTimes(1);
    expect(element().mount).toHaveBeenCalledWith(place);
    button.unmount();
    button.unmount();
    expect(element().unmount).toHaveBeenCalledTimes(1);
  });

  it('says so when Stripe could not draw it', () => {
    const button = make();
    element().mount.mockImplementation(() => {
      throw new Error('no such place');
    });
    expect(button.mount(document.createElement('div'))).toBe(false);
  });

  describe('which wallets the browser has', () => {
    it('is told when Stripe knows, and again when that changes', () => {
      make();
      element().report('availablepaymentmethodschange', {
        paymentMethods: { applePay: { available: false }, googlePay: { available: true } },
      });
      expect(handlers.onWallets).toHaveBeenLastCalledWith(['googlePay']);
      // "ready" says the same once more: the page is not told twice
      element().report('ready', { availablePaymentMethods: { googlePay: true } });
      expect(handlers.onWallets).toHaveBeenCalledTimes(1);
      element().report('availablepaymentmethodschange', {
        paymentMethods: { applePay: { available: false }, googlePay: { available: false } },
      });
      expect(handlers.onWallets).toHaveBeenLastCalledWith([]);
      expect(handlers.onWallets).toHaveBeenCalledTimes(2);
    });

    it('goes by "ready" where the other event does not come', () => {
      make();
      element().report('ready', { availablePaymentMethods: { applePay: true, googlePay: false } });
      expect(handlers.onWallets).toHaveBeenCalledWith(['applePay']);
    });

    it('is none when the button could not load', () => {
      make();
      element().report('loaderror', { error: { type: 'api_error' } });
      expect(handlers.onWallets).toHaveBeenCalledWith([]);
    });

    it('is none when the browser only has Link', () => {
      make();
      element().report('availablepaymentmethodschange', {
        paymentMethods: { link: { available: true } },
      });
      expect(handlers.onWallets).toHaveBeenCalledWith([]);
    });
  });

  describe('a press', () => {
    const pressOf = type => ({ expressPaymentType: type, resolve: jest.fn(), reject: jest.fn() });

    it("opens the wallet's sheet when the page says yes, before the handler returns", () => {
      make();
      const press = pressOf('google_pay');
      element().report('click', press);
      expect(handlers.onPress).toHaveBeenCalledWith('googlePay');
      expect(press.resolve).toHaveBeenCalledTimes(1);
      // Nothing is added to what the button was made with
      expect(press.resolve).toHaveBeenCalledWith();
      expect(press.reject).not.toHaveBeenCalled();
    });

    it.each([[false], [undefined], [null], ['yes']])(
      'keeps the sheet closed when the page answers %p',
      answer => {
        handlers.onPress = jest.fn(() => answer);
        make();
        const press = pressOf('apple_pay');
        element().report('click', press);
        expect(handlers.onPress).toHaveBeenCalledWith('applePay');
        expect(press.resolve).not.toHaveBeenCalled();
        expect(press.reject).toHaveBeenCalledTimes(1);
      }
    );

    it('keeps the sheet closed when the check itself breaks', () => {
      handlers.onPress = jest.fn(() => {
        throw new Error('broken');
      });
      make();
      const press = pressOf('google_pay');
      expect(() => element().report('click', press)).not.toThrow();
      expect(press.resolve).not.toHaveBeenCalled();
      expect(press.reject).toHaveBeenCalledTimes(1);
    });

    it('keeps the sheet closed on a Stripe that has no reject(): resolve() is just not called', () => {
      handlers.onPress = jest.fn(() => false);
      make();
      const press = { expressPaymentType: 'google_pay', resolve: jest.fn() };
      expect(() => element().report('click', press)).not.toThrow();
      expect(press.resolve).not.toHaveBeenCalled();
    });
  });

  it("hands on the buyer's approval and a closed sheet", () => {
    make();
    const approved = { expressPaymentType: 'google_pay', paymentFailed: jest.fn() };
    element().report('confirm', approved);
    expect(handlers.onConfirm).toHaveBeenCalledWith(approved);
    element().report('cancel');
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
  });

  describe('the total in the wallet', () => {
    it('follows the order total, and Stripe is not told the same total twice', () => {
      const button = make();
      expect(button.setTotal(totalOf(6500))).toBe(true);
      expect(stripe.groups[0].update).not.toHaveBeenCalled();

      expect(button.setTotal(totalOf(6800))).toBe(true);
      expect(stripe.groups[0].update).toHaveBeenCalledTimes(1);
      expect(stripe.groups[0].update).toHaveBeenCalledWith({ amount: 6800, currency: 'usd' });
      expect(button.amount()).toBe(6800);

      expect(button.setTotal(totalOf(6800))).toBe(true);
      expect(stripe.groups[0].update).toHaveBeenCalledTimes(1);
    });

    it('keeps the last total when there is none, or Stripe refuses the new one', () => {
      const button = make();
      expect(button.setTotal(null)).toBe(false);
      stripe.groups[0].update.mockImplementation(() => {
        throw new Error('refused');
      });
      expect(button.setTotal(totalOf(6800))).toBe(false);
      expect(button.amount()).toBe(6500);
    });
  });

  it('can be given the keyboard once it is drawn', () => {
    const button = make();
    button.focus();
    expect(element().focus).not.toHaveBeenCalled();
    button.mount(document.createElement('div'));
    button.focus();
    expect(element().focus).toHaveBeenCalledTimes(1);
  });

  it('is quiet after it was taken away for good', () => {
    const button = make();
    button.mount(document.createElement('div'));
    button.destroy();
    expect(element().unmount).toHaveBeenCalledTimes(1);

    element().report('availablepaymentmethodschange', {
      paymentMethods: { googlePay: { available: true } },
    });
    element().report('confirm', { expressPaymentType: 'google_pay' });
    element().report('cancel');
    const press = { expressPaymentType: 'google_pay', resolve: jest.fn(), reject: jest.fn() };
    element().report('click', press);
    expect(handlers.onWallets).not.toHaveBeenCalled();
    expect(handlers.onConfirm).not.toHaveBeenCalled();
    expect(handlers.onCancel).not.toHaveBeenCalled();
    expect(handlers.onPress).not.toHaveBeenCalled();
    expect(press.resolve).not.toHaveBeenCalled();
    expect(press.reject).toHaveBeenCalledTimes(1);
    expect(button.setTotal(totalOf(6800))).toBe(false);
    expect(button.mount(document.createElement('div'))).toBe(false);
  });

  it('still works on a Stripe that does not know one of the events', () => {
    const real = stripe.elements;
    stripe.elements = jest.fn(options => {
      const group = real(options);
      const create = group.create;
      group.create = jest.fn((type, elementOptions) => {
        const made = create(type, elementOptions);
        const on = made.on;
        made.on = jest.fn((name, fn) => {
          if (name === 'availablepaymentmethodschange') {
            throw new Error('IntegrationError: unknown event');
          }
          return on(name, fn);
        });
        return made;
      });
      return group;
    });
    expect(make()).not.toBe(null);
    element().report('ready', { availablePaymentMethods: { googlePay: true } });
    expect(handlers.onWallets).toHaveBeenCalledWith(['googlePay']);
  });
});
