import {
  isWaitingForKlarna,
  klarnaBillingDetailsOf,
  klarnaPageOf,
  klarnaPaymentStanding,
  klarnaShipsTo,
  payAnotherWay,
  paymentSecretOf,
} from './capeswapKlarna';

// Klarna at checkout (CHECKOUT_KLARNA): the small things the checkout and the "back from
// Klarna" page share.

const userOf = (profile, email) => ({ attributes: { email, profile } });

describe('what Klarna is told about the buyer', () => {
  it('is the account email, the name and the country, and nothing else', () => {
    expect(
      klarnaBillingDetailsOf(userOf({ firstName: 'Bea', lastName: 'Buyer' }, 'bea@example.com'))
    ).toEqual({ email: 'bea@example.com', name: 'Bea Buyer', address: { country: 'US' } });
  });

  it('leaves out what it does not have', () => {
    expect(klarnaBillingDetailsOf(userOf({ firstName: ' Bea ' }))).toEqual({
      name: 'Bea',
      address: { country: 'US' },
    });
    expect(klarnaBillingDetailsOf(null)).toEqual({ address: { country: 'US' } });
  });
});

describe('the shipping country', () => {
  it('is fine for the US, and while none is picked yet', () => {
    expect(klarnaShipsTo('US')).toBe(true);
    expect(klarnaShipsTo(' us ')).toBe(true);
    expect(klarnaShipsTo(undefined)).toBe(true);
    expect(klarnaShipsTo('')).toBe(true);
  });

  it('is not fine for any other country', () => {
    expect(klarnaShipsTo('CA')).toBe(false);
    expect(klarnaShipsTo('GB')).toBe(false);
  });
});

describe('how a Klarna payment stands, from Stripe’s word for it', () => {
  it('paid: the order can be finished', () => {
    expect(klarnaPaymentStanding('succeeded')).toBe('paid');
    expect(klarnaPaymentStanding('processing')).toBe('paid');
    expect(klarnaPaymentStanding('requires_capture')).toBe('paid');
  });

  it('open: the buyer has not finished on Klarna’s page', () => {
    expect(klarnaPaymentStanding('requires_action')).toBe('open');
  });

  it('failed: Klarna said no, the buyer stopped, or anything it does not know', () => {
    expect(klarnaPaymentStanding('requires_payment_method')).toBe('failed');
    expect(klarnaPaymentStanding('canceled')).toBe('failed');
    expect(klarnaPaymentStanding('requires_confirmation')).toBe('failed');
    expect(klarnaPaymentStanding(undefined)).toBe('failed');
  });
});

describe('the page to go on with an unfinished payment', () => {
  const payment = url => ({ next_action: { redirect_to_url: { url } } });

  it('takes an https address at Stripe or Klarna', () => {
    expect(klarnaPageOf(payment('https://pm-redirects.stripe.com/authorize/acct_1/pa_nonce'))).toBe(
      'https://pm-redirects.stripe.com/authorize/acct_1/pa_nonce'
    );
    expect(klarnaPageOf(payment('https://pay.klarna.com/na/hpp/payments/abc'))).toBe(
      'https://pay.klarna.com/na/hpp/payments/abc'
    );
    expect(klarnaPageOf(payment('https://stripe.com/x'))).toBe('https://stripe.com/x');
  });

  it('takes nothing else', () => {
    expect(klarnaPageOf(payment('http://pay.klarna.com/x'))).toBe(null);
    expect(klarnaPageOf(payment('https://klarna.com.example.org/x'))).toBe(null);
    expect(klarnaPageOf(payment('https://notstripe.com/x'))).toBe(null);
    expect(klarnaPageOf(payment('https://example.org/?to=stripe.com'))).toBe(null);
    expect(klarnaPageOf(payment('javascript:alert(1)'))).toBe(null);
    expect(klarnaPageOf(payment('not an address'))).toBe(null);
    expect(klarnaPageOf(payment(undefined))).toBe(null);
    expect(klarnaPageOf({})).toBe(null);
    expect(klarnaPageOf(null)).toBe(null);
  });
});

describe('an order', () => {
  it('waits for Klarna only right after its Klarna payment was started', () => {
    const tx = lastTransition => ({ attributes: { lastTransition } });
    expect(isWaitingForKlarna(tx('transition/request-klarna-payment'))).toBe(true);
    expect(isWaitingForKlarna(tx('transition/confirm-klarna-payment'))).toBe(false);
    expect(isWaitingForKlarna(tx('transition/request-payment'))).toBe(false);
    expect(isWaitingForKlarna(null)).toBe(false);
  });

  it('carries the secret Stripe needs to read its payment', () => {
    expect(
      paymentSecretOf({
        attributes: {
          protectedData: {
            stripePaymentIntents: { default: { stripePaymentIntentClientSecret: 'pi_x_secret_y' } },
          },
        },
      })
    ).toBe('pi_x_secret_y');
    expect(paymentSecretOf({ attributes: { protectedData: {} } })).toBe(null);
    expect(paymentSecretOf(null)).toBe(null);
  });
});

describe('"Pay with a card instead"', () => {
  const ORDER = '33333333-3333-4333-8333-333333333333';
  const answerWith = (body, ok = true) => {
    window.fetch = jest.fn(() =>
      Promise.resolve({ ok, status: ok ? 200 : 500, json: async () => body })
    );
  };

  afterEach(() => {
    delete window.fetch;
  });

  it('asks the server to end the wait for that order, and nothing more', async () => {
    answerWith({ ok: true, state: 'ended' });
    await expect(payAnotherWay(ORDER)).resolves.toBe('ended');
    expect(window.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = window.fetch.mock.calls[0];
    expect(`${url}`).toContain('/api/capeswap/klarna/pay-another-way');
    expect(JSON.parse(options.body)).toEqual({ id: ORDER });
  });

  it('says so when the payment went through after all', async () => {
    answerWith({ ok: true, state: 'paid' });
    await expect(payAnotherWay(ORDER)).resolves.toBe('paid');
  });

  it('answers nothing when the server could not do it', async () => {
    answerWith({ ok: false, error: 'failed' }, false);
    await expect(payAnotherWay(ORDER)).resolves.toBe(null);
    answerWith({ ok: true, state: 'something-else' });
    await expect(payAnotherWay(ORDER)).resolves.toBe(null);
    window.fetch = jest.fn(() => Promise.reject(new Error('offline')));
    await expect(payAnotherWay(ORDER)).resolves.toBe(null);
  });
});
