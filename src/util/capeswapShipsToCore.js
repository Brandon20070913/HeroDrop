/**
 * CapeSwap Ships to my country (22 features, 12): where a listing ships, read the same way by
 * the website and the server.
 *
 * A listing says where it ships in its public data:
 *   publicData.shipsTo = 'us-only' | 'us-canada' | 'worldwide'
 * A listing that says nothing ships within the United States only. Older listings answered a
 * yes or no question instead (the Console field "Ships internationally"); a "yes" there counts
 * as worldwide until the seller picks one of the three.
 *
 * It is a plain "module.exports" file with no imports and simple syntax, so the server can
 * read it too.
 */

var SHIPS_TO_US_ONLY = 'us-only';
var SHIPS_TO_US_CANADA = 'us-canada';
var SHIPS_TO_WORLDWIDE = 'worldwide';
var SHIPS_TO_OPTIONS = [SHIPS_TO_US_ONLY, SHIPS_TO_US_CANADA, SHIPS_TO_WORLDWIDE];
var HOME_COUNTRY = 'US';

// Launch rule (Dec 18, 2026): CapeSwap ships within the United States only. Sellers are not
// offered "United States and Canada" or "Worldwide", and a listing that picked one of them
// earlier ships within the United States only (the listing page, checkout and the server all
// read it this way). To offer them again, add them back here AND to shipsToOptions in
// src/config/configFeatures22.js (a test checks the two lists match).
var SHIPS_TO_OFFERED = [SHIPS_TO_US_ONLY];

/**
 * Does CapeSwap ship within the United States only (the launch rule above)?
 *
 * @returns {boolean}
 */
function isUsOnly() {
  return SHIPS_TO_OFFERED.length === 1 && SHIPS_TO_OFFERED[0] === SHIPS_TO_US_ONLY;
}

/**
 * Where a listing ships, as it is stored (the seller's own choice, even one that is no longer
 * offered). Only the one-time "US only" listing update reads this; everything else uses
 * shipsToOf.
 *
 * @param {Object?} publicData the listing's public data
 * @returns {'us-only'|'us-canada'|'worldwide'}
 */
function storedShipsToOf(publicData) {
  var data = publicData || {};
  if (SHIPS_TO_OPTIONS.indexOf(data.shipsTo) !== -1) {
    return data.shipsTo;
  }
  var older = data.shipsInternationally;
  if (older === true || older === 'yes' || older === 'true') {
    return SHIPS_TO_WORLDWIDE;
  }
  return SHIPS_TO_US_ONLY;
}

/**
 * Where a listing ships: the seller's choice when it is still offered (SHIPS_TO_OFFERED),
 * otherwise the United States only.
 *
 * @param {Object?} publicData the listing's public data
 * @returns {'us-only'|'us-canada'|'worldwide'}
 */
function shipsToOf(publicData) {
  var stored = storedShipsToOf(publicData);
  return SHIPS_TO_OFFERED.indexOf(stored) !== -1 ? stored : SHIPS_TO_US_ONLY;
}

/**
 * The countries a choice covers, as two-letter codes. null means every country.
 *
 * @param {string} shipsTo one of SHIPS_TO_OPTIONS
 * @returns {Array<string>|null}
 */
function countriesOf(shipsTo) {
  if (shipsTo === SHIPS_TO_WORLDWIDE) {
    return null;
  }
  return shipsTo === SHIPS_TO_US_CANADA ? [HOME_COUNTRY, 'CA'] : [HOME_COUNTRY];
}

function isCountryCode(code) {
  return typeof code === 'string' && /^[A-Z]{2}$/.test(code);
}

/**
 * Does a listing with this choice ship to that country?
 *
 * @param {string} shipsTo one of SHIPS_TO_OPTIONS
 * @param {string?} country a two-letter code; without one the answer is yes (nobody is
 *   turned away on a guess)
 * @returns {boolean}
 */
function shipsToCountry(shipsTo, country) {
  if (!isCountryCode(country)) {
    return true;
  }
  var countries = countriesOf(shipsTo);
  return countries === null || countries.indexOf(country) !== -1;
}

/**
 * Is this an order that crosses a border?
 */
function isInternational(country) {
  return isCountryCode(country) && country !== HOME_COUNTRY;
}

/**
 * The "Ships to" choices a search may return for a buyer in that country. null for a buyer in
 * the United States, or when the country isn't known: every listing ships there.
 *
 * @param {string?} country
 * @returns {Array<string>|null}
 */
function searchChoicesFor(country) {
  if (!isInternational(country)) {
    return null;
  }
  return SHIPS_TO_OPTIONS.filter(function(option) {
    return shipsToCountry(option, country);
  });
}

// Time zones a browser reports in Canada and in the United States. A time zone says where
// someone is far better than the language of their browser does.
var CANADA_ZONES = [
  'America/Atikokan',
  'America/Blanc-Sablon',
  'America/Cambridge_Bay',
  'America/Creston',
  'America/Dawson',
  'America/Dawson_Creek',
  'America/Edmonton',
  'America/Fort_Nelson',
  'America/Glace_Bay',
  'America/Goose_Bay',
  'America/Halifax',
  'America/Inuvik',
  'America/Iqaluit',
  'America/Moncton',
  'America/Montreal',
  'America/Nipigon',
  'America/Pangnirtung',
  'America/Rainy_River',
  'America/Rankin_Inlet',
  'America/Regina',
  'America/Resolute',
  'America/St_Johns',
  'America/Swift_Current',
  'America/Thunder_Bay',
  'America/Toronto',
  'America/Vancouver',
  'America/Whitehorse',
  'America/Winnipeg',
  'America/Yellowknife',
];
var US_ZONES = [
  'America/Adak',
  'America/Anchorage',
  'America/Boise',
  'America/Chicago',
  'America/Denver',
  'America/Detroit',
  'America/Juneau',
  'America/Los_Angeles',
  'America/Menominee',
  'America/Metlakatla',
  'America/New_York',
  'America/Nome',
  'America/Phoenix',
  'America/Sitka',
  'America/Yakutat',
  'Pacific/Honolulu',
];
var US_ZONE_GROUPS = ['America/Indiana/', 'America/Kentucky/', 'America/North_Dakota/', 'US/'];

/**
 * A guess at the visitor's country from what their browser says: its time zone first (Canada
 * and the United States), then the country in its language setting ("en-GB" is GB).
 *
 * @param {Object} params
 * @param {string?} params.timeZone "America/Toronto"
 * @param {Array<string>?} params.languages ["en-CA", "en"]
 * @returns {string|null} a two-letter code, or null when the browser doesn't say
 */
function guessCountry(params) {
  var p = params || {};
  var zone = typeof p.timeZone === 'string' ? p.timeZone : '';
  if (CANADA_ZONES.indexOf(zone) !== -1 || zone.indexOf('Canada/') === 0) {
    return 'CA';
  }
  var inUsGroup = US_ZONE_GROUPS.some(function(prefix) {
    return zone.indexOf(prefix) === 0;
  });
  if (US_ZONES.indexOf(zone) !== -1 || inUsGroup) {
    return HOME_COUNTRY;
  }
  var languages = Array.isArray(p.languages) ? p.languages : [];
  for (var i = 0; i < languages.length; i += 1) {
    var match = /^[a-zA-Z]{2,3}(?:-[a-zA-Z]{4})?-([a-zA-Z]{2})\b/.exec(String(languages[i] || ''));
    if (match) {
      return match[1].toUpperCase();
    }
  }
  return null;
}

module.exports = {
  isCountryCode: isCountryCode,
  shipsToCountry: shipsToCountry,
  isInternational: isInternational,
  searchChoicesFor: searchChoicesFor,
  guessCountry: guessCountry,
  SHIPS_TO_US_ONLY: SHIPS_TO_US_ONLY,
  SHIPS_TO_US_CANADA: SHIPS_TO_US_CANADA,
  SHIPS_TO_WORLDWIDE: SHIPS_TO_WORLDWIDE,
  SHIPS_TO_OPTIONS: SHIPS_TO_OPTIONS,
  SHIPS_TO_OFFERED: SHIPS_TO_OFFERED,
  isUsOnly: isUsOnly,
  HOME_COUNTRY: HOME_COUNTRY,
  shipsToOf: shipsToOf,
  storedShipsToOf: storedShipsToOf,
  countriesOf: countriesOf,
};
