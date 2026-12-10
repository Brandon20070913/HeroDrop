/**
 * CapeSwap Local pickup with a handoff code (22 features, 9): the server's rules.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const pickup = require('./pickup');

const TX = '00000000-0000-4000-8000-0000000000a1';
const OTHER_TX = '00000000-0000-4000-8000-0000000000a2';
const env = {
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret',
  FEATURE_LOCAL_PICKUP_ENABLED: 'true',
};
const now = new Date('2026-12-09T18:00:00.000Z');

const listing = publicData => ({ attributes: { publicData: { unitType: 'item', ...publicData } } });
const tx = (transitions, protectedData = { deliveryMethod: 'pickup' }) => ({
  attributes: {
    lastTransition: transitions[transitions.length - 1],
    transitions: transitions.map(transition => ({ transition })),
    protectedData,
  },
});

describe('Local pickup: the handoff code', () => {
  it('is 6 digits, the same every time for one order and different for another', () => {
    const code = pickup.codeFor(TX, env);
    expect(code).toMatch(/^\d{6}$/);
    expect(pickup.codeFor(TX, env)).toBe(code);
    expect(pickup.codeFor(TX.toUpperCase(), env)).toBe(code);
    expect(pickup.codeFor(OTHER_TX, env)).not.toBe(code);
    // Another server secret gives another code: it can't be worked out from the order
    expect(pickup.codeFor(TX, { SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'other' })).not.toBe(code);
  });

  it('accepts the right code, with spaces or a dash, and nothing else', () => {
    const code = pickup.codeFor(TX, env);
    expect(pickup.isRightCode(code, TX, env)).toBe(true);
    expect(pickup.isRightCode(`${code.slice(0, 3)} ${code.slice(3)}`, TX, env)).toBe(true);
    expect(pickup.isRightCode(`${code.slice(0, 3)}-${code.slice(3)}`, TX, env)).toBe(true);
    const wrong = `${(Number(code) + 1) % 1000000}`.padStart(6, '0');
    expect(pickup.isRightCode(wrong, TX, env)).toBe(false);
    expect(pickup.isRightCode(code, OTHER_TX, env)).toBe(false);
    expect(pickup.isRightCode(code.slice(0, 5), TX, env)).toBe(false);
    expect(pickup.isRightCode(`${code}1`, TX, env)).toBe(false);
    expect(pickup.isRightCode('', TX, env)).toBe(false);
    expect(pickup.isRightCode(null, TX, env)).toBe(false);
    expect(pickup.isRightCode(123456, TX, env)).toBe(false);
  });
});

describe('Local pickup: wrong tries', () => {
  it('counts tries and locks the order for an hour at the 5th', () => {
    expect(configFeatures22.pickupCodeTries).toBe(5);
    expect(configFeatures22.pickupLockMinutes).toBe(60);
    let metadata = {};
    for (let n = 1; n <= 4; n += 1) {
      const next = pickup.afterWrongTry(metadata, now);
      expect(next).toEqual({ value: { tries: n }, locked: false, triesLeft: 5 - n });
      metadata = { [pickup.PICKUP_KEY]: next.value };
    }
    const fifth = pickup.afterWrongTry(metadata, now);
    expect(fifth.locked).toBe(true);
    expect(fifth.value).toEqual({ tries: 0, lockedUntil: '2026-12-09T19:00:00.000Z' });

    const locked = { [pickup.PICKUP_KEY]: fifth.value };
    expect(pickup.triesOf(locked, now)).toEqual({
      tries: 0,
      locked: true,
      minutesLeft: 60,
      triesLeft: 0,
    });
    expect(pickup.triesOf(locked, new Date('2026-12-09T18:59:30.000Z')).minutesLeft).toBe(1);
    // An hour later the seller has 5 new tries
    expect(pickup.triesOf(locked, new Date('2026-12-09T19:00:01.000Z'))).toEqual({
      tries: 0,
      locked: false,
      minutesLeft: 0,
      triesLeft: 5,
    });
  });

  it('reads an order with nothing saved, or with nonsense saved, as no tries', () => {
    const none = { tries: 0, locked: false, minutesLeft: 0, triesLeft: 5 };
    expect(pickup.triesOf(undefined, now)).toEqual(none);
    expect(pickup.triesOf({ [pickup.PICKUP_KEY]: 'x' }, now)).toEqual(none);
    expect(
      pickup.triesOf({ [pickup.PICKUP_KEY]: { tries: -3, lockedUntil: 'soon' } }, now)
    ).toEqual(none);
  });
});

describe('Local pickup: where an order stands', () => {
  it('waits for the handoff only between the payment and the next step', () => {
    expect(pickup.handoffState(tx(['transition/request-payment']))).toBe('unpaid');
    expect(
      pickup.handoffState(tx(['transition/request-payment', 'transition/confirm-payment']))
    ).toBe('waiting');
    expect(
      pickup.handoffState(
        tx([
          'transition/request-payment',
          'transition/confirm-payment',
          'transition/mark-delivered',
        ])
      )
    ).toBe('done');
    expect(
      pickup.handoffState(
        tx([
          'transition/request-payment',
          'transition/confirm-payment',
          'transition/mark-received-from-purchased',
        ])
      )
    ).toBe('done');
    expect(
      pickup.handoffState(tx(['transition/request-payment', 'transition/expire-payment']))
    ).toBe('closed');
    expect(
      pickup.handoffState(
        tx(['transition/request-payment', 'transition/confirm-payment', 'transition/cancel'])
      )
    ).toBe('closed');
    expect(pickup.isPickupOrder(tx([], { deliveryMethod: 'pickup' }))).toBe(true);
    expect(pickup.isPickupOrder(tx([], { deliveryMethod: 'shipping' }))).toBe(false);
  });
});

describe('Local pickup: an order’s delivery method is checked against its listing', () => {
  const both = listing({ pickupEnabled: true, shippingEnabled: true });
  const shipOnly = listing({ pickupEnabled: false, shippingEnabled: true });
  const pickupOnly = listing({ pickupEnabled: true, shippingEnabled: false });
  const check = (l, priced, saved) => () =>
    pickup.assertDeliveryMethod(
      l,
      priced === undefined ? {} : { deliveryMethod: priced },
      saved === undefined ? {} : { deliveryMethod: saved },
      { env }
    );

  it('lets through what the listing offers', () => {
    expect(check(both, 'pickup', 'pickup')).not.toThrow();
    expect(check(both, 'shipping', 'shipping')).not.toThrow();
    expect(check(shipOnly, 'shipping', 'shipping')).not.toThrow();
    expect(check(pickupOnly, 'pickup', 'pickup')).not.toThrow();
    // The price check before the order's details are sent
    expect(check(shipOnly, 'shipping')).not.toThrow();
  });

  it('refuses a pickup the listing does not offer: no skipping the shipping fee', () => {
    expect(check(shipOnly, 'pickup', 'pickup')).toThrow(pickup.ERROR_TEXT);
    expect(check(shipOnly, 'shipping', 'pickup')).toThrow(pickup.ERROR_TEXT);
    expect(check(shipOnly, 'none', 'none')).toThrow(pickup.ERROR_TEXT);
    expect(check(shipOnly)).toThrow(pickup.ERROR_TEXT);
    // Priced as a pickup, saved as shipped (or the other way round)
    expect(check(both, 'pickup', 'shipping')).toThrow(pickup.ERROR_TEXT);
    try {
      check(shipOnly, 'pickup', 'pickup')();
    } catch (e) {
      expect(e.status).toBe(400);
      expect(e.data).toEqual({ capeswapDeliveryError: 'pickupNotOffered' });
    }
  });

  it('checks nothing while the feature is off, or for listings that are not items', () => {
    expect(() =>
      pickup.assertDeliveryMethod(shipOnly, { deliveryMethod: 'pickup' }, null, {
        env: { FEATURE_LOCAL_PICKUP_ENABLED: 'false' },
      })
    ).not.toThrow();
    const booking = { attributes: { publicData: { unitType: 'day', shippingEnabled: true } } };
    expect(() =>
      pickup.assertDeliveryMethod(booking, { deliveryMethod: 'pickup' }, null, { env })
    ).not.toThrow();
  });
});

describe('Local pickup: a listing’s place', () => {
  it('reads the public area and the private address, tidied and cut to length', () => {
    const l = {
      attributes: {
        publicData: { pickupArea: '  Austin,   TX ' },
        privateData: { pickupAddress: `Cafe, 1 Main St ${'x'.repeat(300)}` },
      },
    };
    expect(pickup.areaOf(l)).toBe('Austin, TX');
    expect(pickup.addressOf(l)).toHaveLength(configFeatures22.pickupAddressMax);
    expect(pickup.areaOf({ attributes: { publicData: { pickupArea: 12 } } })).toBe('');
    expect(pickup.addressOf({ attributes: {} })).toBe('');
  });
});
