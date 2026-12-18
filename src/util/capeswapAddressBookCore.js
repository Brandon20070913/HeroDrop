/**
 * CapeSwap faster checkout (Build 1): the buyer's address book.
 *
 * Up to 5 shipping addresses, one of them the default. The book is a list in the buyer's own
 * account, in the private part (profile.privateData.capeswapAddressBook). It is never put in the
 * public part and never sent anywhere but to Sharetribe, with the buyer's own session.
 *
 * One address: { id, name, phone, line1, line2, postal, city, state, country, isDefault }
 *
 * Nothing here talks to a server. Every function takes a book and gives back a new one, so the
 * rules can be tested by themselves (capeswapAddressBookCore.test.js).
 *
 * A plain CommonJS file, like capeswapOffersCore.js, so the server reads it without a build
 * step (Build 6B reads a buyer's saved address when it pays an accepted offer for them).
 */
const configBuying = require('../config/configCapeSwapBuying');
const { usStateCodeOf, usesUsStates } = require('./capeswapUsStates');

const ADDRESS_BOOK_KEY = configBuying.addressBook.key;
const MAX_ADDRESSES = configBuying.addressBook.max;

// The checkout form's names for the shipping address fields
const ADDRESS_FORM_FIELDS = [
  'recipientName',
  'recipientPhoneNumber',
  'recipientAddressLine1',
  'recipientAddressLine2',
  'recipientPostal',
  'recipientCity',
  'recipientState',
  'recipientCountry',
];

const ID_PATTERN = /^[a-z0-9]{4,24}$/i;

const text = (value, max = 120) =>
  typeof value === 'string'
    ? value
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/**
 * An address in the book's own shape, or null when a part the carrier needs is missing
 * (the name, the street address, the postal code, the city or the country).
 * (A US address saved before the state was asked for may have no state, or a ZIP code that is
 * not 5 digits: it is still kept, and checkout asks for a fix before the order is placed. See
 * usAddressNeedsFix.)
 *
 * @param {Object?} raw { name, phone, line1, line2, postal, city, state, country }
 * @returns {Object|null}
 */
const cleanAddress = raw => {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const address = {
    name: text(raw.name),
    phone: text(raw.phone, 40),
    line1: text(raw.line1),
    line2: text(raw.line2),
    postal: text(raw.postal, 20),
    city: text(raw.city, 80),
    state: text(raw.state, 60),
    // A 2-letter country code. A longer word is refused, not cut short.
    country: text(raw.country, 10).toUpperCase(),
  };
  // A US state is kept as its code: "California" (saved before the dropdown) becomes "CA"
  if (address.country === 'US') {
    address.state = usStateCodeOf(address.state) || address.state;
  }
  const complete =
    address.name &&
    address.line1 &&
    address.postal &&
    address.city &&
    /^[A-Z]{2}$/.test(address.country);
  return complete ? address : null;
};

// Exactly one default in a book that has addresses: the first one marked, else the first one
const withOneDefault = book => {
  const marked = book.findIndex(a => a.isDefault === true);
  const defaultAt = marked >= 0 ? marked : 0;
  return book.map((a, i) => ({ ...a, isDefault: i === defaultAt }));
};

/**
 * The address book saved in an account, cleaned: at most 5 usable addresses, each with its own
 * id, exactly one of them the default. Anything else that was saved under the name is left out.
 *
 * @param {Object?} privateData the account's private data
 * @returns {Array<Object>}
 */
const addressBookOf = privateData => {
  const saved = privateData?.[ADDRESS_BOOK_KEY];
  if (!Array.isArray(saved)) {
    return [];
  }
  const seen = new Set();
  const book = saved
    .map(raw => {
      const address = cleanAddress(raw);
      const id = typeof raw?.id === 'string' && ID_PATTERN.test(raw.id) ? raw.id : null;
      if (!address || !id || seen.has(id)) {
        return null;
      }
      seen.add(id);
      return { id, ...address, isDefault: raw.isDefault === true };
    })
    .filter(Boolean)
    .slice(0, MAX_ADDRESSES);
  return withOneDefault(book);
};

/**
 * @param {Array<Object>} book
 * @returns {Object|null} the default address, or null for an empty book
 */
const defaultAddressOf = book => (book || []).find(a => a.isDefault) || book?.[0] || null;

const lower = value => text(value).toLowerCase();

/**
 * Do two addresses send a parcel to the same person at the same place? Capital letters and
 * extra spaces do not count, and neither does the phone number.
 */
const sameAddress = (a, b) =>
  !!a &&
  !!b &&
  ['name', 'line1', 'line2', 'postal', 'city', 'state', 'country'].every(
    field => lower(a[field]) === lower(b[field])
  );

/**
 * A new id for an address. It only tells the addresses of one book apart.
 */
const newAddressId = () =>
  `${Math.random()
    .toString(36)
    .slice(2, 8)}${Date.now()
    .toString(36)
    .slice(-4)}`;

/**
 * Add an address to a book.
 *
 * @param {Array<Object>} book
 * @param {Object} raw the address (see cleanAddress)
 * @param {Object?} options { id: the new address's id, makeDefault: also make it the default }
 * @returns {{ ok: true, book: Array<Object>, id: string, added: boolean }|{ ok: false, reason: string }}
 *   reason: 'invalid' (a needed part is missing) or 'limit' (the book already holds 5).
 *   An address that is in the book already is not added twice (added: false).
 */
const addAddress = (book, raw, { id = newAddressId(), makeDefault = false } = {}) => {
  const address = cleanAddress(raw);
  if (!address) {
    return { ok: false, reason: 'invalid' };
  }
  const existing = book.find(a => sameAddress(a, address));
  if (existing) {
    return {
      ok: true,
      book: makeDefault ? setDefaultAddress(book, existing.id) : book,
      id: existing.id,
      added: false,
    };
  }
  if (book.length >= MAX_ADDRESSES) {
    return { ok: false, reason: 'limit' };
  }
  const next = [...book, { id, ...address, isDefault: false }];
  return {
    ok: true,
    book: makeDefault ? setDefaultAddress(next, id) : withOneDefault(next),
    id,
    added: true,
  };
};

/**
 * Take an address out of a book. If it was the default, the first one left becomes the default.
 */
const removeAddress = (book, id) => withOneDefault(book.filter(a => a.id !== id));

/**
 * Make one address the default. A book without that address stays as it is.
 */
function setDefaultAddress(book, id) {
  return book.some(a => a.id === id) ? book.map(a => ({ ...a, isDefault: a.id === id })) : book;
}

/**
 * An address as the checkout form's values. Parts that are empty are left out (undefined), the
 * way an empty form field is.
 *
 * @param {Object?} address
 * @returns {Object} { recipientName, recipientPhoneNumber, ... }; every field undefined for null
 */
const addressToFormValues = address => ({
  recipientName: address?.name || undefined,
  recipientPhoneNumber: address?.phone || undefined,
  recipientAddressLine1: address?.line1 || undefined,
  recipientAddressLine2: address?.line2 || undefined,
  recipientPostal: address?.postal || undefined,
  recipientCity: address?.city || undefined,
  // The state dropdown holds codes: "California" goes in as "CA"
  recipientState:
    (usesUsStates(address?.country) ? usStateCodeOf(address?.state) : null) ||
    address?.state ||
    undefined,
  recipientCountry: address?.country || undefined,
});

/**
 * The address typed into the checkout form, or null while a needed part is missing.
 *
 * @param {Object?} values the form's values
 * @returns {Object|null}
 */
const addressFromFormValues = values =>
  cleanAddress({
    name: values?.recipientName,
    phone: values?.recipientPhoneNumber,
    line1: values?.recipientAddressLine1,
    line2: values?.recipientAddressLine2,
    postal: values?.recipientPostal,
    city: values?.recipientCity,
    state: values?.recipientState,
    country: values?.recipientCountry,
  });

/**
 * The address an order was started with (the order's protectedData.shippingDetails), or null.
 */
const addressFromShippingDetails = details =>
  cleanAddress({
    name: details?.name,
    phone: details?.phoneNumber,
    line1: details?.address?.line1,
    line2: details?.address?.line2,
    postal: details?.address?.postalCode,
    city: details?.address?.city,
    state: details?.address?.state,
    country: details?.address?.country,
  });

/**
 * An address as short lines for the page: the street, then the city, state and postal code.
 * The country is added only when it is not the United States.
 *
 * @param {Object} address
 * @returns {Array<string>}
 */
const addressLines = address => {
  if (!address) {
    return [];
  }
  const street = [address.line1, address.line2].filter(Boolean).join(', ');
  const cityAndState = [address.city, address.state].filter(Boolean).join(', ');
  const place = [cityAndState, address.postal].filter(Boolean).join(' ');
  return [street, address.country === 'US' ? place : `${place}, ${address.country}`];
};

/**
 * Does a listing ship to this address? countries is the listing's list of countries, or null
 * when it ships everywhere (or the "Ships to" feature is off).
 */
const shipsToAddress = (address, countries) =>
  !!address && (!Array.isArray(countries) || countries.includes(address.country));

/**
 * An address as an order keeps it (the order's protectedData.shippingDetails), the same shape
 * the checkout form saves.
 *
 * @param {Object?} address from the book
 * @returns {Object|null}
 */
const shippingDetailsOf = address =>
  address
    ? {
        name: address.name,
        phoneNumber: address.phone || undefined,
        address: {
          city: address.city,
          country: address.country,
          line1: address.line1,
          line2: address.line2 || undefined,
          postalCode: address.postal,
          state: address.state || undefined,
        },
      }
    : null;

module.exports = {
  ADDRESS_BOOK_KEY,
  MAX_ADDRESSES,
  ADDRESS_FORM_FIELDS,
  cleanAddress,
  addressBookOf,
  defaultAddressOf,
  sameAddress,
  newAddressId,
  addAddress,
  removeAddress,
  setDefaultAddress,
  addressToFormValues,
  addressFromFormValues,
  addressFromShippingDetails,
  addressLines,
  shipsToAddress,
  shippingDetailsOf,
};
