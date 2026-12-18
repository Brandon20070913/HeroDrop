/**
 * CapeSwap: the one list of US states, for every address form on the site.
 *
 * Checkout (the shipping address and the billing address) and Account settings > Addresses
 * pick a state from this same list, with the same dropdown (components/FieldUsState). The
 * listing form's "Ships from" uses it too (util/capeswapShipsFrom.js gives it on as
 * US_REGIONS). Change the list here and every form changes with it.
 *
 * A state is kept as its two-letter USPS code ("CA"). Browser autofill and addresses saved
 * before the dropdown may hold the full name instead ("California", "california ", "ca"), so
 * usStateCodeOf turns either one into the code.
 *
 * A plain CommonJS file with no imports, like capeswapAddressBookCore.js, so the server reads
 * it without a build step.
 */

const US_COUNTRY = 'US';

// The 50 states, the District of Columbia and Puerto Rico (USPS codes)
const US_STATES = Object.freeze(
  [
    ['AL', 'Alabama'],
    ['AK', 'Alaska'],
    ['AZ', 'Arizona'],
    ['AR', 'Arkansas'],
    ['CA', 'California'],
    ['CO', 'Colorado'],
    ['CT', 'Connecticut'],
    ['DE', 'Delaware'],
    ['DC', 'District of Columbia'],
    ['FL', 'Florida'],
    ['GA', 'Georgia'],
    ['HI', 'Hawaii'],
    ['ID', 'Idaho'],
    ['IL', 'Illinois'],
    ['IN', 'Indiana'],
    ['IA', 'Iowa'],
    ['KS', 'Kansas'],
    ['KY', 'Kentucky'],
    ['LA', 'Louisiana'],
    ['ME', 'Maine'],
    ['MD', 'Maryland'],
    ['MA', 'Massachusetts'],
    ['MI', 'Michigan'],
    ['MN', 'Minnesota'],
    ['MS', 'Mississippi'],
    ['MO', 'Missouri'],
    ['MT', 'Montana'],
    ['NE', 'Nebraska'],
    ['NV', 'Nevada'],
    ['NH', 'New Hampshire'],
    ['NJ', 'New Jersey'],
    ['NM', 'New Mexico'],
    ['NY', 'New York'],
    ['NC', 'North Carolina'],
    ['ND', 'North Dakota'],
    ['OH', 'Ohio'],
    ['OK', 'Oklahoma'],
    ['OR', 'Oregon'],
    ['PA', 'Pennsylvania'],
    ['PR', 'Puerto Rico'],
    ['RI', 'Rhode Island'],
    ['SC', 'South Carolina'],
    ['SD', 'South Dakota'],
    ['TN', 'Tennessee'],
    ['TX', 'Texas'],
    ['UT', 'Utah'],
    ['VT', 'Vermont'],
    ['VA', 'Virginia'],
    ['WA', 'Washington'],
    ['WV', 'West Virginia'],
    ['WI', 'Wisconsin'],
    ['WY', 'Wyoming'],
  ].map(([code, name]) => Object.freeze({ code, name }))
);

// Capital letters, dots and extra spaces do not count: "  new   york ", "N.Y." and "NY" match
const plain = value =>
  typeof value === 'string'
    ? value
        .replace(/\./g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
    : '';

const BY_WORDS = US_STATES.reduce((found, state) => {
  found[plain(state.code)] = state.code;
  found[plain(state.name)] = state.code;
  return found;
}, {});

/**
 * The two-letter code of a US state, from its code or its full name.
 *
 * @param {string?} value e.g. "CA", "ca", "California", " california "
 * @returns {string|null} e.g. "CA"; null when it is not one of US_STATES
 */
const usStateCodeOf = value => {
  const words = plain(value);
  return words && Object.prototype.hasOwnProperty.call(BY_WORDS, words) ? BY_WORDS[words] : null;
};

/**
 * Does an address in this country pick its state from US_STATES (and must it have one)?
 * True for the United States, and while no country is picked yet (CapeSwap ships within the
 * United States). Another country (only offered on the billing address, or while "Ships to my
 * country" is off) keeps a free text box that may stay empty.
 *
 * @param {string?} country two-letter country code
 * @returns {boolean}
 */
const usesUsStates = country => !country || country === US_COUNTRY;

/**
 * Is the state of this address missing? Only a US address needs one.
 *
 * @param {Object?} address { state, country }
 * @returns {boolean}
 */
const usStateMissing = address =>
  !!address && usesUsStates(address.country) && !usStateCodeOf(address.state);

module.exports = {
  US_COUNTRY,
  US_STATES,
  usStateCodeOf,
  usesUsStates,
  usStateMissing,
};
