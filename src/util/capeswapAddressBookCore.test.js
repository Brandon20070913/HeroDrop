import {
  ADDRESS_BOOK_KEY,
  MAX_ADDRESSES,
  addAddress,
  addressBookOf,
  addressFromFormValues,
  addressFromShippingDetails,
  addressLines,
  addressToFormValues,
  cleanAddress,
  defaultAddressOf,
  removeAddress,
  sameAddress,
  setDefaultAddress,
  shipsToAddress,
} from './capeswapAddressBookCore';

const HOME = {
  name: 'Bea Buyer',
  phone: '415 555 0100',
  line1: '215 Clayton St',
  line2: '',
  postal: '94117',
  city: 'San Francisco',
  state: 'CA',
  country: 'US',
};
const WORK = { ...HOME, line1: '1 Market St', line2: 'Floor 3', postal: '94105' };

const numbered = n => ({ ...HOME, line1: `${n} Main St` });

describe('faster checkout: the address book', () => {
  it('keeps up to 5 addresses under one private name', () => {
    expect(ADDRESS_BOOK_KEY).toBe('capeswapAddressBook');
    expect(MAX_ADDRESSES).toBe(5);
  });

  it('refuses an address with a needed part missing', () => {
    expect(cleanAddress(null)).toBe(null);
    expect(cleanAddress({ ...HOME, name: ' ' })).toBe(null);
    expect(cleanAddress({ ...HOME, line1: '' })).toBe(null);
    expect(cleanAddress({ ...HOME, postal: undefined })).toBe(null);
    expect(cleanAddress({ ...HOME, city: '' })).toBe(null);
    expect(cleanAddress({ ...HOME, country: 'USA!' })).toBe(null);
    expect(cleanAddress({ ...HOME, state: '', phone: '' })).toMatchObject({ state: '', phone: '' });
  });

  it('tidies spaces and the country code', () => {
    expect(cleanAddress({ ...HOME, name: '  Bea   Buyer ', country: 'us' })).toMatchObject({
      name: 'Bea Buyer',
      country: 'US',
    });
  });

  // The state dropdown keeps codes. Addresses saved before it may hold the full name.
  it('keeps a US state as its code, however it was saved', () => {
    ['CA', 'ca', 'California', ' california '].forEach(state => {
      expect(cleanAddress({ ...HOME, state }).state).toBe('CA');
    });
    // A word that is not a state is kept as it was: checkout asks for the state again
    expect(cleanAddress({ ...HOME, state: 'Calif' }).state).toBe('Calif');
    // Another country's region is not touched
    expect(cleanAddress({ ...HOME, state: 'Washington', country: 'GB' }).state).toBe('Washington');
  });

  it('fills the state dropdown from an older saved address with the full name', () => {
    const book = addressBookOf({
      [ADDRESS_BOOK_KEY]: [{ ...HOME, id: 'old001', state: 'New York', isDefault: true }],
    });
    expect(book[0].state).toBe('NY');
    expect(addressToFormValues({ ...HOME, state: 'new york' }).recipientState).toBe('NY');
    expect(addressToFormValues({ ...HOME, state: '' }).recipientState).toBe(undefined);
    // "California" and "CA" are the same address
    expect(sameAddress(cleanAddress({ ...HOME, state: 'California' }), cleanAddress(HOME))).toBe(
      true
    );
  });

  it('reads an empty book from an account that has none', () => {
    expect(addressBookOf(undefined)).toEqual([]);
    expect(addressBookOf({})).toEqual([]);
    expect(addressBookOf({ [ADDRESS_BOOK_KEY]: 'not a list' })).toEqual([]);
  });

  it('reads a saved book: no broken entries, no repeated ids, 5 at most, one default', () => {
    const saved = [
      { id: 'aaaa1', ...HOME },
      { id: 'aaaa1', ...WORK },
      { id: 'no id!', ...WORK },
      { id: 'bbbb2', ...WORK, isDefault: true },
      { id: 'cccc3', ...HOME, line1: '' },
      ...[1, 2, 3, 4, 5].map(n => ({ id: `dddd${n}`, ...numbered(n), isDefault: true })),
    ];
    const book = addressBookOf({ [ADDRESS_BOOK_KEY]: saved });
    expect(book.map(a => a.id)).toEqual(['aaaa1', 'bbbb2', 'dddd1', 'dddd2', 'dddd3']);
    expect(book.filter(a => a.isDefault).map(a => a.id)).toEqual(['bbbb2']);
  });

  it('makes the first address the default when none is marked', () => {
    const book = addressBookOf({
      [ADDRESS_BOOK_KEY]: [{ id: 'aaaa1', ...HOME }, { id: 'bbbb2', ...WORK }],
    });
    expect(defaultAddressOf(book).id).toBe('aaaa1');
    expect(defaultAddressOf([])).toBe(null);
  });

  it('adds a first address as the default', () => {
    const result = addAddress([], HOME, { id: 'aaaa1' });
    expect(result).toMatchObject({ ok: true, id: 'aaaa1', added: true });
    expect(result.book).toEqual([{ id: 'aaaa1', ...HOME, isDefault: true }]);
  });

  it('adds a second address without moving the default, unless asked', () => {
    const one = addAddress([], HOME, { id: 'aaaa1' }).book;
    const two = addAddress(one, WORK, { id: 'bbbb2' }).book;
    expect(two.map(a => a.isDefault)).toEqual([true, false]);
    const asked = addAddress(one, WORK, { id: 'bbbb2', makeDefault: true }).book;
    expect(asked.map(a => a.isDefault)).toEqual([false, true]);
  });

  it('does not add the same address twice', () => {
    const one = addAddress([], HOME, { id: 'aaaa1' }).book;
    const again = addAddress(one, { ...HOME, name: 'bea  buyer', phone: '' }, { id: 'bbbb2' });
    expect(again).toMatchObject({ ok: true, id: 'aaaa1', added: false });
    expect(again.book).toHaveLength(1);
  });

  it('stops at 5 addresses', () => {
    let book = [];
    [1, 2, 3, 4, 5].forEach(n => {
      book = addAddress(book, numbered(n), { id: `dddd${n}` }).book;
    });
    expect(book).toHaveLength(5);
    expect(addAddress(book, numbered(6))).toEqual({ ok: false, reason: 'limit' });
    // One that is in the book already is still found
    expect(addAddress(book, numbered(3))).toMatchObject({ ok: true, id: 'dddd3', added: false });
  });

  it('refuses to add a broken address', () => {
    expect(addAddress([], { ...HOME, city: '' })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('gives a new address its own id', () => {
    const one = addAddress([], HOME);
    const two = addAddress(one.book, WORK);
    expect(one.id).toMatch(/^[a-z0-9]{4,24}$/);
    expect(two.id).not.toBe(one.id);
    // The ids it makes are ones the book reads back
    expect(addressBookOf({ [ADDRESS_BOOK_KEY]: two.book })).toHaveLength(2);
  });

  it('changes the default', () => {
    const one = addAddress([], HOME, { id: 'aaaa1' }).book;
    const two = addAddress(one, WORK, { id: 'bbbb2' }).book;
    expect(setDefaultAddress(two, 'bbbb2').map(a => a.isDefault)).toEqual([false, true]);
    expect(setDefaultAddress(two, 'nothere')).toBe(two);
  });

  it('removes an address, and names a new default when the default goes', () => {
    const one = addAddress([], HOME, { id: 'aaaa1' }).book;
    const two = addAddress(one, WORK, { id: 'bbbb2' }).book;
    expect(removeAddress(two, 'aaaa1')).toEqual([{ id: 'bbbb2', ...WORK, isDefault: true }]);
    expect(removeAddress(two, 'bbbb2')).toEqual([{ id: 'aaaa1', ...HOME, isDefault: true }]);
    expect(removeAddress(one, 'aaaa1')).toEqual([]);
  });

  it('compares addresses without capitals, extra spaces or the phone', () => {
    expect(sameAddress(HOME, { ...HOME, line1: '215  CLAYTON st', phone: '1' })).toBe(true);
    expect(sameAddress(HOME, WORK)).toBe(false);
    expect(sameAddress(HOME, { ...HOME, name: 'Someone Else' })).toBe(false);
    expect(sameAddress(HOME, null)).toBe(false);
  });

  it('turns an address into the checkout form values and back', () => {
    const values = addressToFormValues(WORK);
    expect(values).toEqual({
      recipientName: 'Bea Buyer',
      recipientPhoneNumber: '415 555 0100',
      recipientAddressLine1: '1 Market St',
      recipientAddressLine2: 'Floor 3',
      recipientPostal: '94105',
      recipientCity: 'San Francisco',
      recipientState: 'CA',
      recipientCountry: 'US',
    });
    expect(addressFromFormValues(values)).toEqual(WORK);
    expect(addressToFormValues(HOME).recipientAddressLine2).toBe(undefined);
    expect(addressFromFormValues({ recipientName: 'Bea' })).toBe(null);
    expect(Object.values(addressToFormValues(null)).every(v => v === undefined)).toBe(true);
  });

  it('reads the address an order was started with', () => {
    expect(
      addressFromShippingDetails({
        name: 'Bea Buyer',
        phoneNumber: '415 555 0100',
        address: {
          line1: '1 Market St',
          line2: 'Floor 3',
          postalCode: '94105',
          city: 'San Francisco',
          state: 'CA',
          country: 'US',
        },
      })
    ).toEqual(WORK);
    expect(addressFromShippingDetails(undefined)).toBe(null);
  });

  it('writes an address as short lines', () => {
    expect(addressLines(WORK)).toEqual(['1 Market St, Floor 3', 'San Francisco, CA 94105']);
    expect(
      addressLines({ ...HOME, state: '', country: 'CA', city: 'Toronto', postal: 'M5V 2T6' })
    ).toEqual(['215 Clayton St', 'Toronto M5V 2T6, CA']);
    expect(addressLines(null)).toEqual([]);
  });

  it('knows whether a listing ships to an address', () => {
    expect(shipsToAddress(HOME, null)).toBe(true);
    expect(shipsToAddress(HOME, ['US', 'CA'])).toBe(true);
    expect(shipsToAddress(HOME, ['CA'])).toBe(false);
    expect(shipsToAddress(null, null)).toBe(false);
  });
});
