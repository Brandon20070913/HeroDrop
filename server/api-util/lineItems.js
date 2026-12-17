const {
  calculateQuantityFromDates,
  calculateQuantityFromHours,
  calculateShippingFee,
  getProviderCommissionMaybe,
  getCustomerCommissionMaybe,
} = require('./lineItemHelpers');
const capeswapMoney = require('./capeswapMoney');
const configFirsts = require('../../src/config/configFirsts');
const { PROTECTOR_LINE_CODE, protectorOf } = require('../../src/util/capeswapFirstsCore');
const { isFirstOn } = require('./capeswapFirsts/switches');
const capeswapDealLines = require('./capeswapDeals/lines');
const { rewardsLineItems } = require('./capeswapNew12/rewardsLines');
const { types } = require('sharetribe-flex-sdk');
const { Money } = types;

/**
 * CapeSwap Add a Protector (13): the protector line, when the buyer ticked "+ $4.00 Pop
 * protector" (orderData.protector === true) and the listing offers one. The price comes from
 * the listing's saved data only. It goes to the seller in full: the CapeSwap fee is worked out
 * on the item line alone, and the Gold and grand opening discounts too.
 *
 * @param {Object} orderData
 * @param {Object} publicData the listing's public data
 * @param {number} quantity how many items are bought: one protector for each
 * @param {string} currency
 * @param {Object} [env] the server settings (FIRSTS_PROTECTOR_ENABLED), for tests
 * @returns {Array} the line, or nothing
 */
const getProtectorLineItemMaybe = (orderData, publicData, quantity, currency, env) => {
  if (orderData?.protector !== true || !isFirstOn('protector', env)) {
    return [];
  }
  const protector = protectorOf(publicData, {
    types: configFirsts.protectorTypes,
    maxCents: configFirsts.protectorMaxCents,
  });
  return protector && Number.isInteger(quantity) && quantity > 0
    ? [
        {
          code: PROTECTOR_LINE_CODE,
          unitPrice: new Money(protector.priceCents, currency),
          quantity,
          includeFor: ['customer', 'provider'],
        },
      ]
    : [];
};

/**
 * Get quantity and add extra line-items that are related to delivery method
 *
 * @param {Object} orderData should contain stockReservationQuantity and deliveryMethod
 * @param {*} publicData should contain shipping prices
 * @param {*} currency should point to the currency of listing's price.
 */
const getItemQuantityAndLineItems = (orderData, publicData, currency) => {
  // Check delivery method and shipping prices
  const quantity = orderData ? orderData.stockReservationQuantity : null;
  const deliveryMethod = orderData && orderData.deliveryMethod;
  const isShipping = deliveryMethod === 'shipping';
  const isPickup = deliveryMethod === 'pickup';
  const { shippingPriceInSubunitsOneItem, shippingPriceInSubunitsAdditionalItems } =
    publicData || {};

  // Calculate shipping fee if applicable
  const shippingFee = isShipping
    ? calculateShippingFee(
        shippingPriceInSubunitsOneItem,
        shippingPriceInSubunitsAdditionalItems,
        currency,
        quantity
      )
    : null;

  // Add line-item for given delivery method.
  // Note: by default, pickup considered as free and, therefore, we don't add pickup fee line-item
  const deliveryLineItem = !!shippingFee
    ? [
        {
          code: 'line-item/shipping-fee',
          unitPrice: shippingFee,
          quantity: 1,
          includeFor: ['customer', 'provider'],
        },
      ]
    : [];

  return { quantity, extraLineItems: deliveryLineItem };
};

const getOfferQuantityAndLineItems = orderData => {
  return { quantity: 1, extraLineItems: [] };
};

/**
 * Get quantity for digital items. The quantity is always 1, you can't have multiples of digital files.
 * @param {Object} orderData
 */
const getDigitalItemQuantityAndLineItems = orderData => {
  return { quantity: 1, extraLineItems: [] };
};

/**
 * Get quantity for fixed bookings with seats.
 * @param {Object} orderData
 * @param {number} [orderData.seats]
 */
const getFixedQuantityAndLineItems = orderData => {
  const { seats } = orderData || {};
  const hasSeats = !!seats;
  // If there are seats, the quantity is split to factors: units and seats.
  // E.g. 1 session x 2 seats (aka unit price is multiplied by 2)
  return hasSeats ? { units: 1, seats, extraLineItems: [] } : { quantity: 1, extraLineItems: [] };
};

/**
 * Get quantity for arbitrary units for time-based bookings.
 *
 * @param {Object} orderData
 * @param {string} orderData.bookingStart
 * @param {string} orderData.bookingEnd
 * @param {number} [orderData.seats]
 */
const getHourQuantityAndLineItems = orderData => {
  const { bookingStart, bookingEnd, seats } = orderData || {};
  const hasSeats = !!seats;
  const units =
    bookingStart && bookingEnd ? calculateQuantityFromHours(bookingStart, bookingEnd) : null;

  // If there are seats, the quantity is split to factors: units and seats.
  // E.g. 3 hours x 2 seats (aka unit price is multiplied by 6)
  return hasSeats ? { units, seats, extraLineItems: [] } : { quantity: units, extraLineItems: [] };
};

/**
 * Calculate quantity based on days or nights between given bookingDates.
 *
 * @param {Object} orderData
 * @param {string} orderData.bookingStart
 * @param {string} orderData.bookingEnd
 * @param {number} [orderData.seats]
 * @param {'line-item/day' | 'line-item/night'} code
 */
const getDateRangeQuantityAndLineItems = (orderData, code) => {
  const { bookingStart, bookingEnd, seats } = orderData;
  const hasSeats = !!seats;
  const units =
    bookingStart && bookingEnd ? calculateQuantityFromDates(bookingStart, bookingEnd, code) : null;

  // If there are seats, the quantity is split to factors: units and seats.
  // E.g. 3 nights x 4 seats (aka unit price is multiplied by 12)
  return hasSeats ? { units, seats, extraLineItems: [] } : { quantity: units, extraLineItems: [] };
};

/**
 * Returns collection of lineItems (max 50)
 *
 * All the line-items dedicated to _customer_ define the "payin total".
 * Similarly, the sum of all the line-items included for _provider_ create "payout total".
 * Platform gets the commission, which is the difference between payin and payout totals.
 *
 * Each line items has following fields:
 * - `code`: string, mandatory, indentifies line item type (e.g. \"line-item/cleaning-fee\"), maximum length 64 characters.
 * - `unitPrice`: money, mandatory
 * - `lineTotal`: money
 * - `quantity`: number
 * - `percentage`: number (e.g. 15.5 for 15.5%)
 * - `seats`: number
 * - `units`: number
 * - `includeFor`: array containing strings \"customer\" or \"provider\", default [\":customer\"  \":provider\" ]
 *
 * Line item must have either `quantity` or `percentage` or both `seats` and `units`.
 *
 * `includeFor` defines commissions. Customer commission is added by defining `includeFor` array `["customer"]` and provider commission by `["provider"]`.
 *
 * @param {Object} listing
 * @param {Object} orderData
 * @param {string} [orderData.priceVariantName] - The name of the price variant (potentially used with bookable unit types)
 * @param {Money} [orderData.offer] - The offer for the offer (if transition intent is "make-offer")
 * @param {Object} providerCommission
 * @param {Object} customerCommission
 * @param {Object} [options]
 * @param {boolean} [options.heroDropPromo] - CapeSwap: the grand opening applies to this order.
 *   Only the server may set this, and only after server/api-util/heroDropPromo.js has checked
 *   the code, the date and the buyer. It is never read from orderData, which comes from the browser.
 * @param {boolean} [options.goldBuyer] - CapeSwap: the buyer is a Gold member. Only the server
 *   may set this, from server/api-util/heroDropGold.js. Never read from orderData.
 * @param {Object} [options.moneySettings] - CapeSwap: the money settings (tests pass their own).
 *   Defaults to src/config/configMoney.js.
 * @param {Object} [options.env] - CapeSwap: the server settings that switch the 20 Firsts on
 *   and off (tests pass their own). Defaults to process.env.
 * @param {Object} [options.deals] - CapeSwap deals (22 features, Batch 3): what the server
 *   found out about sales, codes, bundles and the seller's fee
 *   (server/api-util/capeswapDeals/resolve.js). Only there while one of the four money
 *   features is switched on. Never read from orderData.
 * @param {number} [options.rewardsAvailableInCents] - CapeSwap Rewards (new 12, 12): the buyer
 *   asked to use their rewards, and this is the balance the server worked out
 *   (server/api-util/capeswapNew12/rewards.js). Only there while Rewards is switched on. Never
 *   read from orderData: the browser only asks.
 * @param {number} [options.offerPriceInCents] - CapeSwap offers (Build 6): the item's price for
 *   this order is an accepted offer, an offer being made, or the seller's private price for
 *   Hearts, in whole cents. Only the server may set this (server/api-util/capeswapOffers/),
 *   after it checked the amount. It is for one item: the quantity is 1. Never read from
 *   orderData. Without it nothing changes.
 * @returns {Array} lineItems
 */
exports.transactionLineItems = (
  listing,
  orderDataGiven,
  providerCommission,
  customerCommission,
  options
) => {
  const publicData = listing.attributes.publicData;
  // Note: the unitType needs to be one of the following:
  // day, night, hour, fixed, or item (these are related to payment processes)
  const { unitType, priceVariants, priceVariationsEnabled } = publicData;

  const isBookable = ['day', 'night', 'hour', 'fixed'].includes(unitType);
  const isNegotiationUnitType = ['offer', 'request'].includes(unitType);
  // CapeSwap offers (Build 6): the server's own amount for one item, or null
  const offerPriceInCents =
    unitType === 'item' &&
    Number.isInteger(options?.offerPriceInCents) &&
    options.offerPriceInCents > 0
      ? options.offerPriceInCents
      : null;
  const orderData =
    offerPriceInCents != null ? { ...orderDataGiven, stockReservationQuantity: 1 } : orderDataGiven;
  const priceAttribute = listing.attributes.price;
  const currency = priceAttribute?.currency || orderData.currency;

  const { priceVariantName, offer } = orderData || {};
  const priceVariantConfig = priceVariants
    ? priceVariants.find(pv => pv.name === priceVariantName)
    : null;
  const { priceInSubunits } = priceVariantConfig || {};
  const isPriceInSubunitsValid = Number.isInteger(priceInSubunits) && priceInSubunits >= 0;

  const unitPrice =
    offerPriceInCents != null
      ? new Money(offerPriceInCents, currency)
      : isBookable && priceVariationsEnabled && isPriceInSubunitsValid
      ? new Money(priceInSubunits, currency)
      : offer instanceof Money && isNegotiationUnitType
      ? offer
      : priceAttribute;

  /**
   * Pricing starts with order's base price:
   * Listing's price is related to a single unit. It needs to be multiplied by quantity
   *
   * Initial line-item needs therefore:
   * - code (based on unitType)
   * - unitPrice
   * - quantity
   * - includedFor
   */

  const code = `line-item/${unitType}`;

  // Here "extra line-items" means line-items that are tied to unit type
  // E.g. by default, "shipping-fee" is tied to 'item' aka buying products.
  const quantityAndExtraLineItems =
    unitType === 'item'
      ? getItemQuantityAndLineItems(orderData, publicData, currency)
      : unitType === 'file'
      ? getDigitalItemQuantityAndLineItems(orderData)
      : unitType === 'fixed'
      ? getFixedQuantityAndLineItems(orderData)
      : unitType === 'hour'
      ? getHourQuantityAndLineItems(orderData)
      : ['day', 'night'].includes(unitType)
      ? getDateRangeQuantityAndLineItems(orderData, code)
      : isNegotiationUnitType
      ? getOfferQuantityAndLineItems(orderData)
      : {};

  const { quantity, units, seats, extraLineItems } = quantityAndExtraLineItems;

  // Throw error if there is no quantity information given
  if (!quantity && !(units && seats)) {
    const missingFields = [];

    if (!quantity) missingFields.push('quantity');
    if (!units) missingFields.push('units');
    if (!seats) missingFields.push('seats');

    const message = `Error: orderData is missing the following information: ${missingFields.join(
      ', '
    )}. Quantity or either units & seats is required.`;

    const error = new Error(message);
    error.status = 400;
    error.statusText = message;
    error.data = {};
    throw error;
  }

  /**
   * If you want to use pre-defined component and translations for printing the lineItems base price for order,
   * you should use one of the codes:
   * line-item/night, line-item/day, line-item/hour or line-item/item.
   *
   * Pre-definded commission components expects line item code to be one of the following:
   * 'line-item/provider-commission', 'line-item/customer-commission'
   *
   * By default OrderBreakdown prints line items inside LineItemUnknownItemsMaybe if the lineItem code is not recognized. */

  const quantityOrSeats = !!units && !!seats ? { units, seats } : { quantity };
  const order = {
    code,
    unitPrice,
    ...quantityOrSeats,
    includeFor: ['customer', 'provider'],
  };

  // Let's keep the base price (order) as first line item and provider and customer commissions as last.
  // Note: the order matters only if OrderBreakdown component doesn't recognize line-item.
  // CapeSwap: buyers pay no CapeSwap fee. While the buyer fee in src/config/configMoney.js is
  // 0, Console's customer commission is left out here, so no buyer fee line is ever made.
  // (Without options.moneySettings, the functions below use configMoney.js.)
  const moneySettings = options?.moneySettings;
  const buyerCommission = capeswapMoney.customerCommissionToUse(customerCommission, moneySettings);

  // CapeSwap Add a Protector (13): only with "item" listings (bought, then shipped or picked up)
  const protectorLineMaybe =
    unitType === 'item'
      ? getProtectorLineItemMaybe(orderData, publicData, quantity, currency, options?.env)
      : [];

  const buyer = {
    isGold: options?.goldBuyer === true,
    grandOpening: options?.heroDropPromo === true,
  };

  // CapeSwap Rewards (new 12, 12): money off from the buyer's rewards, after every other
  // discount, out of CapeSwap's fee. Without options.rewardsAvailableInCents (Rewards off, or
  // not asked for) the lines are returned exactly as they were made.
  const withRewards = lines =>
    unitType === 'item' && Number.isInteger(options?.rewardsAvailableInCents)
      ? [...lines, ...rewardsLineItems(lines, currency, options.rewardsAvailableInCents)]
      : lines;

  // CapeSwap deals (22 features, Batch 3): while a money feature is on, the lines are made
  // with the seller's offers, the bundle's items and the seller's own fee. Still one discount
  // per order. With every money feature off, options.deals is not there and nothing changes.
  if (options?.deals && unitType === 'item') {
    return withRewards(
      capeswapDealLines.orderLineItems({
        listing,
        order,
        deliveryLines: extraLineItems,
        protectorLines: protectorLineMaybe,
        providerCommission,
        buyerCommission,
        currency,
        buyer,
        deals: options.deals,
        isShipping: orderData?.deliveryMethod === 'shipping',
        moneySettings,
      })
    );
  }

  const lineItems = [
    order,
    ...extraLineItems,
    ...protectorLineMaybe,
    ...getProviderCommissionMaybe(providerCommission, order, currency),
    ...getCustomerCommissionMaybe(buyerCommission, order, currency),
  ];

  // CapeSwap: one discount at most (Gold member savings or the grand opening, whichever saves
  // more), never more than CapeSwap's fee on this order. It lowers what the buyer pays only.
  const discountLines = capeswapMoney.discountLineItems(lineItems, currency, buyer, moneySettings);

  return withRewards([...lineItems, ...discountLines]);
};
