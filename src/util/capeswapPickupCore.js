/**
 * CapeSwap Local pickup with a handoff code (22 features, 9): the parts the browser and the
 * server share. Plain CommonJS, so the server can read it too.
 *
 * Where a pickup listing keeps its place:
 *   - publicData.pickupArea: a city or neighborhood anyone may see ("Austin, TX")
 *   - privateData.pickupAddress: the address, which only the seller and this site's server
 *     can read. The buyer is shown it on the order page once the order is paid.
 */
var AREA_KEY = 'pickupArea';
var ADDRESS_KEY = 'pickupAddress';
var AREA_MIN = 2;
var ADDRESS_MIN = 5;

/**
 * Text a seller typed, with the spaces tidied and cut to the longest length allowed.
 */
function cleanPickupText(value, max) {
  return typeof value === 'string'
    ? value
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';
}

function isItemListingType(type) {
  var transactionType = (type && type.transactionType) || {};
  return transactionType.unitType === 'item' && transactionType.process === 'default-purchase';
}

/**
 * The site's settings with pickup offered on item listings. While the feature is off the
 * settings are returned as they are, so pickup follows the Console's own setting.
 *
 * @param {Object} config the merged app settings
 * @param {boolean} isOn is the feature on?
 * @returns {Object}
 */
function withLocalPickup(config, isOn) {
  var types = config && config.listing && config.listing.listingTypes;
  if (!isOn || !Array.isArray(types)) {
    return config;
  }
  return Object.assign({}, config, {
    listing: Object.assign({}, config.listing, {
      listingTypes: types.map(function(type) {
        return isItemListingType(type)
          ? Object.assign({}, type, {
              defaultListingFields: Object.assign({}, type.defaultListingFields, { pickup: true }),
            })
          : type;
      }),
    }),
  });
}

module.exports = {
  AREA_KEY: AREA_KEY,
  ADDRESS_KEY: ADDRESS_KEY,
  AREA_MIN: AREA_MIN,
  ADDRESS_MIN: ADDRESS_MIN,
  cleanPickupText: cleanPickupText,
  isItemListingType: isItemListingType,
  withLocalPickup: withLocalPickup,
};
