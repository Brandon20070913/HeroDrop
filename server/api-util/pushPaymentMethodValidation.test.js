const { sanitizePushPaymentBodyParams } = require('./pushPaymentMethodValidation');

describe('sanitizePushPaymentBodyParams', () => {
  it('passes through when paymentMethodTypes is not set', () => {
    const bodyParams = {
      transition: 'transition/request-payment',
      params: {},
    };
    expect(sanitizePushPaymentBodyParams(bodyParams)).toEqual(bodyParams);
  });

  it('passes through push transition when paymentMethodTypes is not set', () => {
    const bodyParams = {
      transition: 'transition/request-payment-push',
      params: {},
    };
    expect(sanitizePushPaymentBodyParams(bodyParams)).toEqual(bodyParams);
  });

  it('throws a LocalAPI-shaped error if paymentMethodTypes is an empty array', () => {
    const bodyParams = {
      transition: 'transition/request-payment-push',
      params: { paymentMethodTypes: [] },
    };
    try {
      sanitizePushPaymentBodyParams(bodyParams);
    } catch (e) {
      expect(e.message).toBe('paymentMethodTypes must be a non-empty array.');
      expect(e.status).toBe(400);
      expect(e.statusText).toBe('paymentMethodTypes must be a non-empty array.');
      expect(e.data).toEqual({});
      return;
    }
    throw new Error('Expected sanitizePushPaymentBodyParams to throw');
  });

  it('throws if paymentMethodTypes is not an array', () => {
    const bodyParams = {
      transition: 'transition/request-payment-push',
      params: { paymentMethodTypes: 'ideal' },
    };
    expect(() => sanitizePushPaymentBodyParams(bodyParams)).toThrow(
      'paymentMethodTypes must be a non-empty array'
    );
  });

  it('throws if only invalid paymentMethodTypes are provided', () => {
    const bodyParams = {
      transition: 'transition/request-payment-push',
      params: { paymentMethodTypes: ['invalid', 'also-invalid'] },
    };
    expect(() => sanitizePushPaymentBodyParams(bodyParams)).toThrow('Invalid paymentMethodTypes');
  });

  it('rejects paymentMethodTypes when the allowlist is empty (default)', () => {
    const bodyParams = {
      transition: 'transition/request-payment-after-inquiry-push',
      params: {
        paymentMethodTypes: ['ideal', 'bancontact', 'mobilepay'],
      },
    };
    expect(() => sanitizePushPaymentBodyParams(bodyParams)).toThrow('Invalid paymentMethodTypes');
  });

  it('includes customization guidance in development errors', () => {
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      const bodyParams = {
        transition: 'transition/request-payment-push',
        params: { paymentMethodTypes: ['ideal'] },
      };
      expect(() => sanitizePushPaymentBodyParams(bodyParams)).toThrow(
        /pushPaymentMethodValidation\.js[\s\S]*CheckoutPageRedirectReturn\/README\.md/
      );
    } finally {
      process.env.NODE_ENV = previousEnv;
    }
  });
});

describe('Klarna at checkout (CHECKOUT_KLARNA)', () => {
  const ON = { CHECKOUT_KLARNA: 'true' };
  const klarnaOrder = (types = ['klarna']) => ({
    transition: 'transition/request-klarna-payment',
    params: { paymentMethodTypes: types, listingId: 'listing-1' },
  });

  it('refuses the type klarna while the switch is off', () => {
    expect(() => sanitizePushPaymentBodyParams(klarnaOrder(), {})).toThrow(
      'Invalid paymentMethodTypes'
    );
    expect(() =>
      sanitizePushPaymentBodyParams(klarnaOrder(), { CHECKOUT_KLARNA: 'false' })
    ).toThrow('Invalid paymentMethodTypes');
    // With no settings passed it reads the server's own, where the switch is not set in tests
    expect(() => sanitizePushPaymentBodyParams(klarnaOrder())).toThrow(
      'Invalid paymentMethodTypes'
    );
  });

  it('lets klarna through on the step that starts a Klarna order while the switch is on', () => {
    const out = sanitizePushPaymentBodyParams(klarnaOrder(), ON);
    expect(out.params.paymentMethodTypes).toEqual(['klarna']);
    expect(out.params.listingId).toBe('listing-1');
  });

  it('drops any other type sent along with it', () => {
    const out = sanitizePushPaymentBodyParams(klarnaOrder(['klarna', 'ideal', 'klarna']), ON);
    expect(out.params.paymentMethodTypes).toEqual(['klarna']);
  });

  it('refuses klarna on every other step, switch on or off', () => {
    [
      'transition/request-payment',
      'transition/request-payment-push',
      'transition/request-payment-for-offer',
      'transition/confirm-klarna-payment',
    ].forEach(transition => {
      const bodyParams = { transition, params: { paymentMethodTypes: ['klarna'] } };
      expect(() => sanitizePushPaymentBodyParams(bodyParams, ON)).toThrow(
        'Invalid paymentMethodTypes'
      );
      expect(() => sanitizePushPaymentBodyParams(bodyParams, {})).toThrow(
        'Invalid paymentMethodTypes'
      );
    });
  });

  it('opens no other type', () => {
    expect(() => sanitizePushPaymentBodyParams(klarnaOrder(['ideal']), ON)).toThrow(
      'Invalid paymentMethodTypes'
    );
    expect(() => sanitizePushPaymentBodyParams(klarnaOrder(['affirm', 'card']), ON)).toThrow(
      'Invalid paymentMethodTypes'
    );
  });
});
