// HeroDrop shopping cart: a list of items the buyer plans to buy.
//
// What is saved: a short list of listing IDs on the signed-in user's own account, in the user's
// private data under the name "cart". Nothing else is saved and no other key is written.
// The item added last is last in the list.
//
// The cart is only a list. Every item is still paid for one at a time through the normal
// checkout, and nothing is reserved until it is bought.
import configHeroDrop from '../config/configHeroDrop';
import {
  PURCHASE_PROCESS_NAME,
  isPurchaseProcess,
  resolveLatestProcessName,
} from '../transactions/transaction';
import { transitions as purchaseTransitions } from '../transactions/transactionProcessPurchase';

import { displayDeliveryPickup, displayDeliveryShipping } from './configHelpers';
import { cleanIdList } from './heroDropFavorites';
import {
  LINE_ITEM_ITEM,
  LISTING_STATE_CLOSED,
  LISTING_STATE_PUBLISHED,
  STOCK_INFINITE_MULTIPLE_ITEMS,
  STOCK_MULTIPLE_ITEMS,
} from './types';

// Sharetribe hands back at most 100 listings for one list of IDs.
const HARD_LIMIT = 100;
const DEFAULT_LIMIT = 50;
const wanted = Number(configHeroDrop.maxCartItems);
export const MAX_CART_ITEMS =
  Number.isInteger(wanted) && wanted > 0 ? Math.min(wanted, HARD_LIMIT) : DEFAULT_LIMIT;

/**
 * The listing IDs in a user's cart.
 *
 * @param {Object} currentUser the signed-in user, as the site loads it
 * @returns {Array<string>} listing IDs, oldest first
 */
export const cartIdsOf = currentUser =>
  cleanIdList(currentUser?.attributes?.profile?.privateData?.cart, MAX_CART_ITEMS);

// The item page's order form shows "Buy now" only for a plain purchase listing. These helpers
// read a listing the same way that form does (see OrderPanel.js and ProductOrderForm.js).
const isItemPurchase = listing => {
  const { unitType, transactionProcessAlias = '' } = listing?.attributes?.publicData || {};
  const processName = resolveLatestProcessName(`${transactionProcessAlias}`.split('/')[0]);
  return isPurchaseProcess(processName) && `line-item/${unitType}` === LINE_ITEM_ITEM;
};

const stockOf = listing => listing?.currentStock?.attributes?.quantity;

/**
 * Can a buyer no longer buy this listing? True when it has sold (no stock left), when the seller
 * closed it, or when it was deleted. The cart shows such an item as "Sold".
 *
 * @param {Object} listing the listing, loaded with its stock
 * @returns {boolean}
 */
export const isListingGone = listing => {
  const { state, deleted } = listing?.attributes || {};
  if (!listing?.id || deleted || state !== LISTING_STATE_PUBLISHED) {
    return true;
  }
  return isItemPurchase(listing) && stockOf(listing) === 0;
};

/**
 * Can this listing go into a cart at all? Only plain purchase listings can: the ones the item
 * page shows a "Buy now" button for.
 *
 * @param {Object} listing the listing, loaded with its stock
 * @returns {boolean}
 */
export const canBeAddedToCart = listing => {
  const { state, deleted } = listing?.attributes || {};
  return (
    !!listing?.id &&
    !deleted &&
    state === LISTING_STATE_PUBLISHED &&
    isItemPurchase(listing) &&
    stockOf(listing) > 0
  );
};

/**
 * What the item page's "Buy now" button would send to checkout for this listing, when the buyer
 * has nothing to choose on the item page. The cart's "Buy now" sends the same.
 *
 * Returns null when the buyer has to choose something first (how many, or shipping or pickup),
 * or when the item page would not show a working "Buy now" button for this listing. The cart
 * then sends the buyer to the item page.
 *
 * @param {Object} listing the listing, loaded with its stock
 * @param {Object} config the site's configuration (useConfiguration())
 * @returns {{quantity: string, deliveryMethod: string}|null}
 */
export const getDirectBuyValues = (listing, config) => {
  const { state, price, publicData } = listing?.attributes || {};
  const stock = stockOf(listing);
  const isBuyable =
    !!listing?.id &&
    state !== LISTING_STATE_CLOSED &&
    isItemPurchase(listing) &&
    typeof stock === 'number' &&
    stock > 0 &&
    !!price &&
    price.currency === config?.currency;
  if (!isBuyable) {
    return null;
  }

  const { listingType, pickupEnabled, shippingEnabled } = publicData || {};
  const listingTypes = config?.listing?.listingTypes || [];
  const listingTypeConfig = listingTypes.find(conf => conf.listingType === listingType);
  const displayShipping = displayDeliveryShipping(listingTypeConfig);
  const displayPickup = displayDeliveryPickup(listingTypeConfig);
  const canShip = !!shippingEnabled && displayShipping;
  const canPickUp = !!pickupEnabled && displayPickup;

  if ((displayShipping || displayPickup) && !canShip && !canPickUp) {
    // The item page shows an error in place of the form for a listing like this
    return null;
  }
  if (canShip && canPickUp) {
    // The buyer chooses between shipping and pickup on the item page
    return null;
  }
  const allowsMany = [STOCK_MULTIPLE_ITEMS, STOCK_INFINITE_MULTIPLE_ITEMS].includes(
    listingTypeConfig?.stockType
  );
  if (allowsMany && stock > 1) {
    // The buyer chooses how many on the item page
    return null;
  }

  return {
    quantity: '1',
    deliveryMethod: canShip ? 'shipping' : canPickUp ? 'pickup' : 'none',
  };
};

/**
 * Put the cart's listings in groups, one group per seller. The item added last comes first, and
 * the seller of that item is the first group.
 *
 * @param {Array<string>} cartIds the cart's listing IDs, oldest first
 * @param {Array<Object>} listings the listings that could be loaded, in any order
 * @returns {Array<{sellerId: string, seller: Object?, listings: Array<Object>}>}
 */
export const groupCartBySeller = (cartIds, listings) => {
  const byId = new Map((listings || []).map(l => [l?.id?.uuid, l]));
  const groups = [];
  [...(cartIds || [])].reverse().forEach(id => {
    const listing = byId.get(id);
    if (!listing) {
      return;
    }
    const sellerId = listing.author?.id?.uuid || '';
    let group = groups.find(g => g.sellerId === sellerId);
    if (!group) {
      group = { sellerId, seller: listing.author || null, listings: [] };
      groups.push(group);
    }
    group.listings.push(listing);
  });
  return groups;
};

/**
 * CapeSwap (fix #14 of the "50 fixes" job): what buying every item in one seller's group would
 * cost. Each item is still its own order with its own charge; this only adds them up. Items the
 * buyer can't buy (sold, closed, their own) are left out, and so is a group with mixed currencies.
 *
 * @param {Array<Object>} listings the group's listings
 * @param {Function} [canBuy] (listing) => boolean. Defaults to "not sold or closed".
 * @returns {Object|null} { count, itemsCents, shippingCents, shipsCount, currency }, or null
 *   when nothing in the group can be bought
 */
export const sellerGroupTotals = (
  listings,
  canBuy = l => !isListingGone(l),
  priceCentsOf = l => l.attributes.price.amount
) => {
  const buyable = (listings || []).filter(l => l?.attributes?.price && canBuy(l));
  if (buyable.length === 0) {
    return null;
  }
  const currency = buyable[0].attributes.price.currency;
  if (buyable.some(l => l.attributes.price.currency !== currency)) {
    return null;
  }
  return buyable.reduce(
    (totals, l) => {
      const { shippingEnabled, shippingPriceInSubunitsOneItem: shipping } =
        l.attributes.publicData || {};
      const ships = !!shippingEnabled && typeof shipping === 'number';
      return {
        ...totals,
        itemsCents: totals.itemsCents + priceCentsOf(l),
        shippingCents: totals.shippingCents + (ships ? shipping : 0),
        shipsCount: totals.shipsCount + (ships ? 1 : 0),
      };
    },
    { count: buyable.length, itemsCents: 0, shippingCents: 0, shipsCount: 0, currency }
  );
};

// An order page that is opened this long after the payment still counts as "just bought"
const JUST_BOUGHT_MS = 30 * 60 * 1000;

/**
 * The listing a buyer has just paid for, or null. Used to take a bought item out of the cart
 * when the buyer lands on the order page after checkout.
 *
 * @param {Object} transaction the order, as the order page loads it
 * @param {Object} currentUser the signed-in user
 * @param {Date} [now] the moment to compare with. Defaults to this moment.
 * @returns {string|null} the listing's ID
 */
export const justBoughtListingId = (transaction, currentUser, now = new Date()) => {
  const userId = currentUser?.id?.uuid;
  const listingId = transaction?.listing?.id?.uuid;
  const { processName, transitions = [] } = transaction?.attributes || {};
  const isBuyer = !!userId && transaction?.customer?.id?.uuid === userId;
  if (!isBuyer || !listingId || resolveLatestProcessName(processName) !== PURCHASE_PROCESS_NAME) {
    return null;
  }
  // An accepted offer is paid with its own step (CapeSwap offers, Build 6), or with the
  // buyer's saved card (Build 6B)
  const paid = transitions.find(t =>
    [
      purchaseTransitions.CONFIRM_PAYMENT,
      purchaseTransitions.CONFIRM_OFFER_PAYMENT,
      purchaseTransitions.AUTOPAY_OFFER,
      // Klarna at checkout (CHECKOUT_KLARNA)
      purchaseTransitions.CONFIRM_KLARNA_PAYMENT,
      purchaseTransitions.OPERATOR_CONFIRM_KLARNA_PAYMENT,
    ].includes(t.transition)
  );
  const paidAt = paid?.createdAt ? new Date(paid.createdAt).getTime() : NaN;
  const age = now.getTime() - paidAt;
  return age >= 0 && age <= JUST_BOUGHT_MS ? listingId : null;
};
