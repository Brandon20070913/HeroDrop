/**
 * Klarna at checkout (CHECKOUT_KLARNA): what the server lets through when an order is started
 * with Klarna, and what it refuses.
 */
const { types } = require('sharetribe-flex-sdk');

const core = require('../../../src/util/capeswapKlarnaCore');
const settings = require('../../../src/config/configCapeSwapBuying');
const {
  assertKlarnaFits,
  assertNoKlarnaStep,
  createKlarnaError,
  isKlarnaError,
  isKlarnaRequest,
  withKlarnaOrder,
} = require('./checkout');
const { sanitizePushPaymentBodyParams } = require('../pushPaymentMethodValidation');

const { Money } = types;

const KEYS = {
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id-for-tests',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret-for-tests',
};
const ON = { CHECKOUT_KLARNA: 'true', ...KEYS };

const klarnaBody = (params = {}, extra = {}) => ({
  processAlias: 'default-purchase/release-1',
  transition: core.REQUEST_KLARNA_PAYMENT,
  params: { listingId: 'listing-1', ...params },
  ...extra,
});
const cardBody = () => ({
  processAlias: 'default-purchase/release-1',
  transition: 'transition/request-payment',
  params: { listingId: 'listing-1' },
});

// Price lines as the server makes them: the item and the shipping, for the buyer
const linesOf = (itemCents, shippingCents = 0, currency = 'USD') => [
  {
    code: 'line-item/item',
    unitPrice: new Money(itemCents, currency),
    quantity: 1,
    includeFor: ['customer', 'provider'],
  },
  ...(shippingCents
    ? [
        {
          code: 'line-item/shipping-fee',
          unitPrice: new Money(shippingCents, currency),
          quantity: 1,
          includeFor: ['customer', 'provider'],
        },
      ]
    : []),
  {
    code: 'line-item/provider-commission',
    unitPrice: new Money(itemCents, currency),
    percentage: -10,
    includeFor: ['provider'],
  },
];
const shippedTo = country => ({
  protectedData: { shippingDetails: { address: { country } }, deliveryMethod: 'shipping' },
});

const reasonOf = fn => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return null;
};

describe('the keys this test uses', () => {
  it('are the names the server reads', () => {
    const { hasIntegrationKeys } = require('../capeswapIntegration');
    expect(hasIntegrationKeys(KEYS)).toBe(true);
    expect(hasIntegrationKeys({})).toBe(false);
  });
});

describe('starting an order with Klarna', () => {
  it('leaves every other order exactly as it was, switch on or off', () => {
    const card = cardBody();
    expect(withKlarnaOrder(card, { env: {} })).toBe(card);
    expect(withKlarnaOrder(card, { env: ON })).toBe(card);
    expect(withKlarnaOrder(undefined, { env: ON })).toBeUndefined();
    expect(isKlarnaRequest(card)).toBe(false);
    expect(() => assertKlarnaFits({ bodyParams: card, lineItems: [], env: {} })).not.toThrow();
  });

  it('is refused while the switch is off', () => {
    const error = reasonOf(() => withKlarnaOrder(klarnaBody(), { env: KEYS }));
    expect(error.status).toBe(400);
    expect(error.statusText).toBe('capeswapKlarna/off');
    expect(error.data).toEqual({ capeswapKlarnaError: 'off' });
    expect(isKlarnaError(error)).toBe(true);
    // Only the word true turns it on
    expect(
      reasonOf(() => withKlarnaOrder(klarnaBody(), { env: { ...KEYS, CHECKOUT_KLARNA: 'yes' } }))
        .data.capeswapKlarnaError
    ).toBe('off');
  });

  it('is refused on a server that could not finish a paid order by itself', () => {
    const error = reasonOf(() =>
      withKlarnaOrder(klarnaBody(), { env: { CHECKOUT_KLARNA: 'true' } })
    );
    expect(error.data.capeswapKlarnaError).toBe('setup');
  });

  it('always starts on the Klarna process version, with Klarna as the only payment type', () => {
    const sent = klarnaBody({ paymentMethodTypes: ['ideal', 'klarna'], quantity: 1 });
    const out = withKlarnaOrder(sent, { env: ON });
    expect(out.processAlias).toBe(settings.klarna.processAlias);
    expect(out.processAlias).toBe('default-purchase/klarna-1');
    expect(out.params.paymentMethodTypes).toEqual(['klarna']);
    expect(out.params.quantity).toBe(1);
    expect(out.transition).toBe(core.REQUEST_KLARNA_PAYMENT);
    // What the browser sent is not changed in place
    expect(sent.processAlias).toBe('default-purchase/release-1');
  });

  it('never prices an order with the Klarna step, and never continues an order', () => {
    expect(
      reasonOf(() => withKlarnaOrder(klarnaBody(), { env: ON, isSpeculative: true })).data
        .capeswapKlarnaError
    ).toBe('not-allowed');
    expect(
      reasonOf(() => withKlarnaOrder(klarnaBody({}, { id: 'an-order' }), { env: ON })).data
        .capeswapKlarnaError
    ).toBe('not-allowed');
  });

  it('gets past the payment type check only as a Klarna order with the switch on', () => {
    const out = withKlarnaOrder(klarnaBody(), { env: ON });
    expect(sanitizePushPaymentBodyParams(out, ON).params.paymentMethodTypes).toEqual(['klarna']);
    expect(() => sanitizePushPaymentBodyParams(out, {})).toThrow();
    // The card step never takes the Klarna type
    expect(() =>
      sanitizePushPaymentBodyParams(
        { ...cardBody(), params: { paymentMethodTypes: ['klarna'] } },
        ON
      )
    ).toThrow();
  });
});

describe('does the order fit Klarna (the server’s own check)', () => {
  const fits = (lineItems, params, extra = {}) =>
    reasonOf(() =>
      assertKlarnaFits({
        bodyParams: klarnaBody(params),
        lineItems,
        orderData: { deliveryMethod: 'shipping' },
        env: ON,
        ...extra,
      })
    );

  it('passes an order in US dollars, shipped to the US, with a total in range', () => {
    expect(fits(linesOf(6500, 800), shippedTo('US'))).toBeNull();
    // The lowest and the highest total both pass
    expect(fits(linesOf(settings.klarna.minTotalInCents), shippedTo('US'))).toBeNull();
    expect(fits(linesOf(settings.klarna.maxTotalInCents), shippedTo('us'))).toBeNull();
  });

  it('counts what the buyer pays: the item and the shipping, never the seller fee', () => {
    // $45 + $5 shipping is $50: in range
    expect(fits(linesOf(4500, 500), shippedTo('US'))).toBeNull();
    // $45 + $4.99 is one cent short
    expect(fits(linesOf(4500, 499), shippedTo('US')).data.capeswapKlarnaError).toBe('low');
  });

  it('refuses a total below the lowest or above the highest amount', () => {
    expect(fits(linesOf(4999), shippedTo('US')).data.capeswapKlarnaError).toBe('low');
    expect(
      fits(linesOf(settings.klarna.maxTotalInCents + 1), shippedTo('US')).data.capeswapKlarnaError
    ).toBe('high');
  });

  it('refuses another currency', () => {
    expect(fits(linesOf(6500, 0, 'EUR'), shippedTo('US')).data.capeswapKlarnaError).toBe(
      'currency'
    );
  });

  it('refuses an address outside the US, and an order with no address', () => {
    expect(fits(linesOf(6500), shippedTo('CA')).data.capeswapKlarnaError).toBe('country');
    expect(fits(linesOf(6500), { protectedData: {} }).data.capeswapKlarnaError).toBe('country');
    expect(fits(linesOf(6500), {}).data.capeswapKlarnaError).toBe('country');
  });

  it('refuses local pickup, and an order that names no delivery at all', () => {
    expect(
      fits(linesOf(6500), shippedTo('US'), { orderData: { deliveryMethod: 'pickup' } }).data
        .capeswapKlarnaError
    ).toBe('pickup');
    expect(
      fits(
        linesOf(6500),
        { protectedData: { shippingDetails: { address: { country: 'US' } } } },
        {
          orderData: {},
        }
      ).data.capeswapKlarnaError
    ).toBe('pickup');
  });

  it('refuses everything while the switch is off', () => {
    expect(fits(linesOf(6500), shippedTo('US'), { env: KEYS }).data.capeswapKlarnaError).toBe(
      'off'
    );
  });
});

describe('the later steps of an order', () => {
  it('never take a Klarna step through the server’s price route', () => {
    core.STEP_NAMES.forEach(name => {
      expect(reasonOf(() => assertNoKlarnaStep(name)).data.capeswapKlarnaError).toBe('not-allowed');
    });
    expect(() => assertNoKlarnaStep('transition/request-payment')).not.toThrow();
    expect(() => assertNoKlarnaStep(undefined)).not.toThrow();
  });
});

describe('a Klarna refusal', () => {
  it('is told apart from any other error', () => {
    expect(isKlarnaError(createKlarnaError('low'))).toBe(true);
    expect(isKlarnaError(new Error('something else'))).toBe(false);
    expect(isKlarnaError(null)).toBe(false);
  });
});
