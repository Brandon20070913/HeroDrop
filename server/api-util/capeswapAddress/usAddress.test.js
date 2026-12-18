/**
 * CapeSwap US address on the server: a US shipping address needs a state from the list and a
 * 5-digit ZIP code (or ZIP+4). The same rules as the checkout page (capeswapUsStates.js).
 */
const {
  ERROR_TEXT,
  usAddressProblems,
  assertUsShippingAddress,
  isUsAddressError,
} = require('./usAddress');

const HOME = {
  line1: '215 Clayton St',
  city: 'San Francisco',
  state: 'CA',
  postalCode: '94117',
  country: 'US',
};
const order = (address, more = {}) => ({
  deliveryMethod: 'shipping',
  shippingDetails: { name: 'Bea Buyer', address },
  ...more,
});

describe('what is wrong with a US shipping address', () => {
  it('is nothing for a full US address, with the state as a code or a full name', () => {
    expect(usAddressProblems(order(HOME))).toEqual([]);
    expect(usAddressProblems(order({ ...HOME, state: 'California' }))).toEqual([]);
    expect(usAddressProblems(order({ ...HOME, postalCode: '94117-1234' }))).toEqual([]);
    expect(usAddressProblems(order({ ...HOME, postalCode: ' 94117 ' }))).toEqual([]);
    expect(usAddressProblems(order({ ...HOME, country: 'us' }))).toEqual([]);
  });

  it('names a missing state and a ZIP code that is not 5 digits', () => {
    expect(usAddressProblems(order({ ...HOME, state: '' }))).toEqual(['state']);
    expect(usAddressProblems(order({ ...HOME, state: 'Calif' }))).toEqual(['state']);
    expect(usAddressProblems(order({ ...HOME, postalCode: '9411' }))).toEqual(['zip']);
    expect(usAddressProblems(order({ ...HOME, postalCode: undefined }))).toEqual(['zip']);
    expect(usAddressProblems(order({ ...HOME, state: undefined, postalCode: 'ABCDE' }))).toEqual([
      'state',
      'zip',
    ]);
  });

  it('reads an address with no country as a US address', () => {
    expect(usAddressProblems(order({ ...HOME, country: undefined, state: '' }))).toEqual(['state']);
  });

  it('leaves an address in another country alone', () => {
    const toronto = { line1: '1 King St W', city: 'Toronto', postalCode: 'M5H 1A1', country: 'CA' };
    expect(usAddressProblems(order(toronto))).toEqual([]);
  });

  it('checks nothing for an order that is picked up, or with no address', () => {
    expect(usAddressProblems(order({ ...HOME, state: '' }, { deliveryMethod: 'pickup' }))).toEqual(
      []
    );
    expect(usAddressProblems({ deliveryMethod: 'shipping' })).toEqual([]);
    expect(usAddressProblems({ deliveryMethod: 'shipping', shippingDetails: {} })).toEqual([]);
    expect(usAddressProblems(null)).toEqual([]);
    expect(usAddressProblems('nonsense')).toEqual([]);
  });
});

describe('the refusal', () => {
  it('is a 400 that names what is wrong', () => {
    let error = null;
    try {
      assertUsShippingAddress(order({ ...HOME, postalCode: '941' }));
    } catch (e) {
      error = e;
    }
    expect(error.status).toBe(400);
    expect(error.statusText).toBe(ERROR_TEXT);
    expect(error.data).toEqual({ capeswapAddressError: ['zip'] });
    expect(isUsAddressError(error)).toBe(true);
    expect(isUsAddressError(new Error('other'))).toBe(false);
  });

  it('never refuses a price preview', () => {
    expect(() =>
      assertUsShippingAddress(order({ ...HOME, state: '', postalCode: '' }), {
        isSpeculative: true,
      })
    ).not.toThrow();
  });

  it('lets a full address through', () => {
    expect(() => assertUsShippingAddress(order(HOME))).not.toThrow();
  });
});
