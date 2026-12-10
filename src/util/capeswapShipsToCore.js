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

/**
 * Where a listing ships.
 *
 * @param {Object?} publicData the listing's public data
 * @returns {'us-only'|'us-canada'|'worldwide'}
 */
function shipsToOf(publicData) {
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

module.exports = {
  SHIPS_TO_US_ONLY: SHIPS_TO_US_ONLY,
  SHIPS_TO_US_CANADA: SHIPS_TO_US_CANADA,
  SHIPS_TO_WORLDWIDE: SHIPS_TO_WORLDWIDE,
  SHIPS_TO_OPTIONS: SHIPS_TO_OPTIONS,
  HOME_COUNTRY: HOME_COUNTRY,
  shipsToOf: shipsToOf,
  countriesOf: countriesOf,
};
