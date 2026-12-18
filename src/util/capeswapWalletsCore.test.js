import {
  NEEDED_ADDRESS_FIELDS,
  completeOnce,
  missingAddressFields,
  shippingAddressReady,
  walletBlockOf,
  walletOf,
  walletTotalOf,
} from './capeswapWalletsCore';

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

  // A missing state is a missing address (CapeSwap ships within the United States)
  it.each([undefined, '', '   ', 'Calif', 'XX'])('is not complete with the state %p', state => {
    expect(shippingAddressReady({ ...HOME, recipientState: state }, {})).toBe(false);
    expect(missingAddressFields({ ...HOME, recipientState: state }, {})).toEqual([
      'recipientState',
    ]);
  });

  it('takes the state as a code or a full name, as autofill or an older saved address has it', () => {
    expect(shippingAddressReady({ ...HOME, recipientState: 'California' }, {})).toBe(true);
    expect(shippingAddressReady({ ...HOME, recipientState: ' california ' }, {})).toBe(true);
    expect(shippingAddressReady({ ...HOME, recipientState: 'ca' }, {})).toBe(true);
  });

  it('needs no state for an address in another country', () => {
    const toronto = { ...HOME, recipientState: undefined, recipientCountry: 'CA' };
    expect(shippingAddressReady(toronto, {})).toBe(true);
    // ... but a US address with no country picked yet does
    expect(missingAddressFields({ ...HOME, recipientState: '', recipientCountry: '' }, {})).toEqual(
      ['recipientState', 'recipientCountry']
    );
  });

  it('needs a 5-digit ZIP code (or ZIP+4) for a US address', () => {
    expect(shippingAddressReady({ ...HOME, recipientPostal: '94117-1234' }, {})).toBe(true);
    expect(shippingAddressReady({ ...HOME, recipientPostal: ' 94117 ' }, {})).toBe(true);
    expect(missingAddressFields({ ...HOME, recipientPostal: '9411' }, {})).toEqual([
      'recipientPostal',
    ]);
    expect(shippingAddressReady({ ...HOME, recipientPostal: '941170' }, {})).toBe(false);
    // ... an address in another country keeps its own postal code
    const toronto = { ...HOME, recipientPostal: 'M5H 1A1', recipientCountry: 'CA' };
    expect(shippingAddressReady(toronto, {})).toBe(true);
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

describe('the address fields a tap on the wallet button still waits for', () => {
  it('is none for a complete address', () => {
    expect(missingAddressFields(HOME, {})).toEqual([]);
  });

  it('is every needed field of an empty address', () => {
    expect(missingAddressFields({}, {})).toEqual(NEEDED_ADDRESS_FIELDS);
    expect(missingAddressFields(undefined, undefined)).toEqual(NEEDED_ADDRESS_FIELDS);
  });

  it("goes by the form's own messages, and names each field once", () => {
    const values = { ...HOME, recipientPostal: undefined, recipientCity: ' ' };
    const errors = { recipientPostal: 'Needed', recipientState: 'Pick a state', postal: 'Needed' };
    expect(missingAddressFields(values, errors)).toEqual([
      'recipientPostal',
      'recipientState',
      'recipientCity',
    ]);
  });
});

describe('what stands between a tap on the wallet button and the wallet', () => {
  const shipped = { askShippingDetails: true };

  it('is the address while the state is missing', () => {
    expect(
      walletBlockOf({ ...shipped, values: { ...HOME, recipientState: undefined }, errors: {} })
    ).toEqual({ reason: 'address', fields: ['recipientState'] });
    expect(
      walletBlockOf({
        ...shipped,
        values: { ...HOME, recipientState: undefined },
        errors: { recipientState: 'Choose a state.' },
      })
    ).toEqual({ reason: 'address', fields: ['recipientState'] });
  });

  it('is the address while the ZIP code is not 5 digits', () => {
    expect(
      walletBlockOf({ ...shipped, values: { ...HOME, recipientPostal: '941' }, errors: {} })
    ).toEqual({ reason: 'address', fields: ['recipientPostal'] });
  });

  it('is nothing for an order that is ready', () => {
    expect(walletBlockOf({ values: HOME, errors: {}, ...shipped })).toBe(null);
  });

  it('is the shipping address first', () => {
    expect(
      walletBlockOf({
        values: { ...HOME, recipientCity: undefined },
        errors: { recipientCity: 'Needed', prot_giftNote: 'Needed' },
        ...shipped,
      })
    ).toEqual({ reason: 'address', fields: ['recipientCity'] });
  });

  it("never the card's own fields: the wallet brings the card and its billing address", () => {
    const errors = {
      name: 'Needed',
      addressLine1: 'Needed',
      addressLine2: 'Too long',
      postal: 'Needed',
      city: 'Needed',
      state: 'Needed',
      country: 'Needed',
    };
    expect(walletBlockOf({ values: HOME, errors, ...shipped })).toBe(null);
  });

  it('is any other field a press on Pay would wait for', () => {
    expect(
      walletBlockOf({
        values: HOME,
        errors: { prot_giftNote: 'Needed', name: 'Needed' },
        ...shipped,
      })
    ).toEqual({ reason: 'fields', fields: ['prot_giftNote'] });
  });

  it('asks for no address when the order is not shipped, or has its address already', () => {
    expect(walletBlockOf({ values: {}, errors: {}, askShippingDetails: false })).toBe(null);
    expect(
      walletBlockOf({ values: {}, errors: { prot_giftNote: 'Needed' }, askShippingDetails: false })
    ).toEqual({ reason: 'fields', fields: ['prot_giftNote'] });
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
