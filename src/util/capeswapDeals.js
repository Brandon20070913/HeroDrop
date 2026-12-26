// CapeSwap deals (22 features, Batch 3): what the pages need from the shared rules
// (util/capeswapDealsCore.js) with the site's own settings filled in.
import { useSelector } from 'react-redux';
import configFeatures22 from '../config/configFeatures22';
import configMoney from '../config/configMoney';
import * as core from './capeswapDealsCore';
import { useFeature22 } from './capeswapFeatures22';
import { ownNoteOf } from './capeswapOwnNotes';
import {
  LINE_ITEM_BUNDLE_DISCOUNT,
  LINE_ITEM_CREATOR_CODE,
  LINE_ITEM_GRAND_OPENING_DISCOUNT,
  LINE_ITEM_SHOP_CODE,
  LINE_ITEM_SHOP_SALE,
  BUNDLE_ITEM_LINE_PREFIX,
} from './types';

export const dealSettings = configFeatures22;
export const {
  SALE_KEY,
  BUNDLE_KEY,
  SHOP_CODES_KEY,
  SHOP_CODE_USES_KEY,
  FEE_BREAK_KEY,
  DEAL_KEY,
  BUNDLE_ITEMS_KEY,
} = core;

// The lines a typed code can put on an order: the grand opening's, a seller's, a creator's
export const CODE_LINES = [
  LINE_ITEM_GRAND_OPENING_DISCOUNT,
  LINE_ITEM_SHOP_CODE,
  LINE_ITEM_CREATOR_CODE,
];
// The lines a seller pays for: they show on the seller's side of an order too
export const SELLER_OFFER_LINES = [
  LINE_ITEM_SHOP_SALE,
  LINE_ITEM_SHOP_CODE,
  LINE_ITEM_BUNDLE_DISCOUNT,
];

export const isBundleItemCode = code => `${code || ''}`.indexOf(BUNDLE_ITEM_LINE_PREFIX) === 0;

/**
 * The listing ID in a bundle item's line.
 */
export const bundleItemIdOf = code =>
  isBundleItemCode(code) ? code.slice(BUNDLE_ITEM_LINE_PREFIX.length) : null;

/**
 * A listing's running sale: { percent, priceCents (the sale price), endsAt }, or null.
 *
 * @param {Object} listing with attributes.price and attributes.publicData
 * @param {Date?} now defaults to this moment
 * @returns {Object|null}
 */
export const runningSaleOf = (listing, now) => {
  const { price, publicData } = listing?.attributes || {};
  const percent = core.activeSalePercent(publicData, configFeatures22, now);
  if (!(percent > 0) || !Number.isInteger(price?.amount)) {
    return null;
  }
  return {
    percent,
    priceCents: core.priceAfterPercent(price.amount, percent),
    endsAt: publicData[SALE_KEY].endsAt,
  };
};

/**
 * A seller's bundle settings from their public profile: { percent, extraShippingCents }, or
 * null when they offer none.
 *
 * @param {Object} user a user or the signed-in user
 * @returns {Object|null}
 */
export const bundleOf = user =>
  core.readBundle(user?.attributes?.profile?.publicData, configFeatures22);

/**
 * The day a seller's lower fee runs to, or null when they have none running.
 *
 * @param {Object} user the signed-in user (metadata is only the server's to write)
 * @param {Date?} now
 * @returns {{ percent: number, until: string }|null}
 */
export const feeBreakOf = (user, now) => {
  const metadata = user?.attributes?.profile?.metadata;
  const percent = core.feeBreakPercent(metadata, configFeatures22, now);
  return percent === null ? null : { percent, until: metadata[FEE_BREAK_KEY].until };
};

/**
 * User friction Q5 and Q6: the seller fee a seller pays right now, like the server works it out:
 * their invite reward's percent while it runs and the invite reward is switched on, the usual
 * percent otherwise.
 *
 * @param {Object?} user a seller (a listing's author or the signed-in user)
 * @param {boolean} invitesOn is the invite reward switched on (useFeature22('sellerInvites'))
 * @param {Date?} now
 * @returns {number} percent
 */
export const sellerFeePercentOf = (user, invitesOn, now) => {
  const feeBreak = invitesOn ? feeBreakOf(user, now) : null;
  return core.feePercentToUse(configMoney.sellerFeePercent, feeBreak?.percent);
};

/**
 * User friction Q5: the seller fee the signed-in seller pays right now, worked out like the
 * server does (server/api-util/capeswapDeals/resolve.js): their invite reward's percent while it
 * runs and the invite reward is switched on, the usual percent otherwise.
 *
 * @param {Date?} now
 * @returns {{ percent: number, until: string|null }} until: the reward's last moment, or null
 *   when the usual fee applies
 */
export const useOwnSellerFee = now => {
  const currentUser = useSelector(state => state.user?.currentUser);
  const invitesOn = useFeature22('sellerInvites');
  const percent = sellerFeePercentOf(currentUser, invitesOn, now);
  const feeBreak = invitesOn ? feeBreakOf(currentUser, now) : null;
  return {
    percent,
    until: feeBreak && percent < configMoney.sellerFeePercent ? feeBreak.until : null,
  };
};

// In a creator's private data (server/api-util/capeswapDeals/creatorStore.js)
const CREATOR_KEY = 'capeswapCreator';
const count = value => (Number.isInteger(value) && value >= 0 ? value : 0);

/**
 * A creator's codes and numbers, as the server saved them on the creator's own account.
 *
 * @param {Object} user the signed-in user
 * @returns {{ codes: Array<string>, uses: number, pending: number, creditCents: number }}
 */
export const creatorNumbersOf = user => {
  const saved = ownNoteOf(user, CREATOR_KEY);
  return {
    codes: Array.isArray(saved?.codes) ? saved.codes.filter(c => typeof c === 'string') : [],
    uses: count(saved?.uses),
    pending: count(saved?.pending),
    creditCents: count(saved?.creditCents),
  };
};

export const {
  readSale,
  saleState,
  readShopCodes,
  readShopCode,
  codeTextProblem,
  normalizeCode,
  bundleShippingCents,
  percentOff,
  priceAfterPercent,
  today,
  isDay,
} = core;
