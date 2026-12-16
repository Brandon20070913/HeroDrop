/**
 * CapeSwap labels: the rules the server and the website share. Plain CommonJS, so the server
 * can read it too.
 *
 * Build 2, "Ship from": the seller's private return address for labels. It is kept in the
 * seller's account, privateData.capeswapShipFrom, which only the seller and this site's server
 * can read; buyers never see it. Inside the United States only:
 *   { name, street1, street2, city, state, zip, phone, checkedAt }
 */

// The seller's ship-from address, in their account's private data
var SHIP_FROM_KEY = 'capeswapShipFrom';

// The 50 states, the District of Columbia and Puerto Rico (USPS codes), the same places as
// "Ships from" (src/util/capeswapShipsFrom.js)
var US_STATE_CODES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN',
  'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH',
  'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'PR', 'RI', 'SC', 'SD', 'TN', 'TX',
  'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
]; // prettier-ignore

// The longest text each field takes
var LIMITS = { name: 50, street1: 100, street2: 100, city: 50 };

var ZIP_PATTERN = /^\d{5}(-\d{4})?$/;

/**
 * Text a person typed, with the spaces tidied, or '' when it isn't text.
 */
function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

/**
 * A US phone number as 10 digits, '' when none was typed, or null when it isn't one.
 */
function cleanPhone(value) {
  var text = cleanText(value);
  if (!text) {
    return '';
  }
  var digits = text.replace(/[^\d]/g, '');
  if (digits.length === 11 && digits.charAt(0) === '1') {
    digits = digits.slice(1);
  }
  return digits.length === 10 ? digits : null;
}

// Each field's own rule: value (already tidied) -> true when it is fine
var FIELD_RULES = {
  name: function(v) {
    return v.length >= 2 && v.length <= LIMITS.name;
  },
  street1: function(v) {
    return v.length >= 3 && v.length <= LIMITS.street1;
  },
  street2: function(v) {
    return v.length <= LIMITS.street2;
  },
  city: function(v) {
    return v.length >= 2 && v.length <= LIMITS.city;
  },
  state: function(v) {
    return US_STATE_CODES.indexOf(v.toUpperCase()) >= 0;
  },
  zip: function(v) {
    return ZIP_PATTERN.test(v);
  },
  phone: function(v) {
    return cleanPhone(v) !== null;
  },
};
var SHIP_FROM_FIELDS = ['name', 'street1', 'street2', 'city', 'state', 'zip', 'phone'];

/**
 * Is one field of the "Ship from" form fine? (The form shows a message under it if not.)
 *
 * @param {string} field e.g. 'zip'
 * @param {*} value as typed
 * @returns {boolean}
 */
function isShipFromFieldOk(field, value) {
  var rule = FIELD_RULES[field];
  return !!rule && rule(cleanText(value));
}

/**
 * Checks the "Ship from" form. Only the shape: whether the address is real is the label
 * company's check, on the server.
 *
 * @param {Object} values { name, street1, street2, city, state, zip, phone }
 * @returns {{ ok: true, address: Object }|{ ok: false, field: string }} field: the first field
 *   that is missing or wrong
 */
function checkShipFrom(values) {
  var v = values || {};
  for (var i = 0; i < SHIP_FROM_FIELDS.length; i += 1) {
    if (!isShipFromFieldOk(SHIP_FROM_FIELDS[i], v[SHIP_FROM_FIELDS[i]])) {
      return { ok: false, field: SHIP_FROM_FIELDS[i] };
    }
  }
  return {
    ok: true,
    address: {
      name: cleanText(v.name),
      street1: cleanText(v.street1),
      street2: cleanText(v.street2),
      city: cleanText(v.city),
      state: cleanText(v.state).toUpperCase(),
      zip: cleanText(v.zip),
      phone: cleanPhone(v.phone),
    },
  };
}

/**
 * The seller's saved ship-from address, or null when there is none (or it is unusable).
 *
 * @param {Object?} privateData the seller's account private data
 * @returns {Object|null}
 */
function shipFromOf(privateData) {
  var saved = privateData && privateData[SHIP_FROM_KEY];
  if (!saved || typeof saved !== 'object') {
    return null;
  }
  var checked = checkShipFrom(saved);
  return checked.ok
    ? Object.assign({}, checked.address, {
        checkedAt: typeof saved.checkedAt === 'string' ? saved.checkedAt : null,
      })
    : null;
}

module.exports = {
  SHIP_FROM_KEY: SHIP_FROM_KEY,
  US_STATE_CODES: US_STATE_CODES,
  LIMITS: LIMITS,
  SHIP_FROM_FIELDS: SHIP_FROM_FIELDS,
  checkShipFrom: checkShipFrom,
  isShipFromFieldOk: isShipFromFieldOk,
  cleanPhone: cleanPhone,
  shipFromOf: shipFromOf,
};
