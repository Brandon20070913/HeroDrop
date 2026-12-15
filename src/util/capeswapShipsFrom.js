/**
 * CapeSwap new 12 (4): "Ships from" (user friction 24). Switch: NEW12_SHIPS_FROM_ENABLED.
 *
 * In the listing form's delivery step the seller says where the item ships from: a US state, or
 * another country. Buyers see it on listing cards ("from TX") and in the item page's "Good to
 * know" box ("Ships from Texas, United States."). Only the state or country is ever shown,
 * never an address. It is kept on the listing (publicData.shipsFrom) and, as the seller's
 * starting value for their next listing, in their account (privateData.capeswapShipsFrom).
 */
import getCountryCodes from '../translations/countryCodes';
import { setCurrentUser } from '../ducks/user.duck';

export const SHIPS_FROM_KEY = 'shipsFrom';
export const ACCOUNT_SHIPS_FROM_KEY = 'capeswapShipsFrom';
export const COUNTRY_FIELD = 'capeswapShipsFromCountry';
export const REGION_FIELD = 'capeswapShipsFromRegion';
export const US = 'US';

// The 50 states, the District of Columbia and Puerto Rico (USPS codes)
export const US_REGIONS = [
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
].map(([code, name]) => ({ code, name }));

const regionOf = code => US_REGIONS.find(r => r.code === code) || null;
const countryOf = (code, locale) => getCountryCodes(locale).find(c => c.code === code) || null;

/**
 * A usable "ships from", or null: { country: 'US', region: 'TX' } or { country: 'CA' }.
 *
 * @param {Object?} value as saved
 * @returns {Object|null}
 */
export const cleanShipsFrom = value => {
  const country = typeof value?.country === 'string' ? value.country : null;
  if (!country || !countryOf(country)) {
    return null;
  }
  if (country === US) {
    return regionOf(value?.region) ? { country, region: value.region } : null;
  }
  return { country };
};

/**
 * Where the listing ships from, or null.
 *
 * @param {Object?} publicData the listing's
 * @returns {Object|null}
 */
export const shipsFromOf = publicData =>
  publicData?.shippingEnabled ? cleanShipsFrom(publicData?.[SHIPS_FROM_KEY]) : null;

/**
 * The words for it: long "Texas, United States" or "Canada", short "TX" or "Canada".
 *
 * @param {Object?} shipsFrom from shipsFromOf
 * @param {string?} locale
 * @returns {{ long: string, short: string }|null}
 */
export const shipsFromNames = (shipsFrom, locale) => {
  const clean = cleanShipsFrom(shipsFrom);
  if (!clean) {
    return null;
  }
  const country = countryOf(clean.country, locale);
  if (clean.country === US) {
    const region = regionOf(clean.region);
    return { long: `${region.name}, ${country.name}`, short: region.code };
  }
  return { long: country.name, short: country.name };
};

/**
 * The delivery step's starting values: the listing's, else the seller's last one, else the
 * United States with no state picked.
 *
 * @param {Object?} publicData the listing's
 * @param {Object?} currentUser the seller
 * @returns {Object} form values
 */
export const shipsFromInitialValues = (publicData, currentUser) => {
  const saved =
    cleanShipsFrom(publicData?.[SHIPS_FROM_KEY]) ||
    cleanShipsFrom(currentUser?.attributes?.profile?.privateData?.[ACCOUNT_SHIPS_FROM_KEY]);
  return {
    [COUNTRY_FIELD]: saved?.country || US,
    [REGION_FIELD]: saved?.region || '',
  };
};

/**
 * The form values only (to keep them when the form starts again).
 */
export const pickShipsFromValues = values => ({
  [COUNTRY_FIELD]: values?.[COUNTRY_FIELD] || US,
  [REGION_FIELD]: values?.[REGION_FIELD] || '',
});

/**
 * What the delivery step saves: the place, or null to clear it (a US listing with no state).
 * Nothing while the feature is off or shipping isn't offered (what was saved stays).
 *
 * @param {Object} values the form values
 * @param {boolean} isOn
 * @param {boolean} shippingEnabled
 * @returns {Object} public data keys
 */
export const shipsFromUpdate = (values, isOn, shippingEnabled) => {
  if (!isOn || !shippingEnabled) {
    return {};
  }
  const picked = pickShipsFromValues(values);
  return {
    [SHIPS_FROM_KEY]: cleanShipsFrom({
      country: picked[COUNTRY_FIELD],
      region: picked[REGION_FIELD],
    }),
  };
};

/**
 * Keep the seller's choice as the starting value of their next listing. A failed save only
 * means the next listing starts empty.
 *
 * @param {Object|null} shipsFrom from shipsFromUpdate
 */
export const saveShipsFromDefault = shipsFrom => (dispatch, getState, sdk) => {
  const storeUser = getState()?.user?.currentUser;
  const clean = cleanShipsFrom(shipsFrom);
  const before = storeUser?.attributes?.profile?.privateData?.[ACCOUNT_SHIPS_FROM_KEY];
  const same =
    !!before &&
    before.country === clean?.country &&
    (before.region || '') === (clean?.region || '');
  if (!storeUser?.id || !clean || same || !sdk?.currentUser?.updateProfile) {
    return Promise.resolve();
  }
  dispatch(
    setCurrentUser({
      ...storeUser,
      attributes: {
        ...storeUser.attributes,
        profile: {
          ...storeUser.attributes?.profile,
          privateData: {
            ...storeUser.attributes?.profile?.privateData,
            [ACCOUNT_SHIPS_FROM_KEY]: clean,
          },
        },
      },
    })
  );
  return sdk.currentUser
    .updateProfile({ privateData: { [ACCOUNT_SHIPS_FROM_KEY]: clean } })
    .catch(() => undefined);
};
