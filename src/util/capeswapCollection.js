/**
 * CapeSwap: the collection on a seller's profile. Items a fan owns, with photos, that are not
 * for sale.
 *
 * How a collection item is stored
 * - Each item is a Sharetribe listing with its own listing type, COLLECTION_LISTING_TYPE. That
 *   type is not one of the listing types in Console, so the sell form, checkout and search do
 *   not know it. Photos work exactly like on any listing.
 * - It never has a price, a stock count or an order process, so it cannot be bought and no
 *   order (and so no chat) can start on it. The server could not work out a price for it.
 * - Every listing search on the site asks only for the Console listing types
 *   (validListingTypeParams), so collection items never show in search, Browse, the home page
 *   shelves or "For sale". A listing card that is handed one anyway draws nothing.
 * - What the owner paid, what it is worth, where that value comes from and how it changed are
 *   in the listing's private data, which only the owner (and the marketplace's own server) can
 *   read. A visitor sees an item's value only when the owner switched on "Show values on my
 *   shared collection": then the item's current value and its source are copied into its
 *   public data, and taken out again when the switch goes off.
 *
 * The rules for values (total, "Where the value is", the chip, the chart, CapeSwap value) are in
 * capeswapValueCore.js, shared with the server.
 */
import { types as sdkTypes } from './sdkLoader';
import * as core from './capeswapValueCore';
import trust from '../config/configCapeSwapTrust';

const fiveGradesOn = trust.switches.fiveGrades === true;

const { Money } = sdkTypes;

export const {
  VALUE_CURRENCY,
  ESTIMATE_SOURCE,
  CAPESWAP_SOURCE,
  CAPESWAP_VALUE_RULES,
  OTHER_CATEGORY,
  ITEM_STATE_SOLD,
  IDENTITY_KEYS,
  weekStart,
  cleanHistory,
  itemHistoryWithValue,
  valueSourceOf,
  currentValueOf,
  capeswapSuggestionOf,
  isSoldItem,
  isActiveItem,
  collectionTotal,
  itemsWithoutValue,
  valueByCategory,
  priceChangeOnDay,
  chipChange,
  snapshotOf,
  historyWithSnapshot,
  chartLine,
  identityOf,
  itemTrend,
  gainVsPaid,
  itemValueParams,
} = core;

// The listing type of a collection item. Never add a listing type with this ID in Console.
export const COLLECTION_LISTING_TYPE = core.COLLECTION_LISTING_TYPE;

// Public data keys of a collection item
export const COLLECTION_KEYS = core.ITEM_PUBLIC_KEYS;

// Private data keys of a collection item (only the owner can read them)
export const COLLECTION_PRIVATE_KEYS = core.ITEM_PRIVATE_KEYS;

// The owner's settings and history (user's public and private data)
export const SHOW_VALUES_KEY = core.OWNER_KEYS.showValues;
export const KEEP_ALL_UPDATED_KEY = core.OWNER_KEYS.keepAllUpdated;
export const HISTORY_KEY = core.OWNER_KEYS.history;

// Limits
export const MAX_COLLECTION_PHOTOS = 8;

// ================ Which listings are collection items ================ //

/**
 * @param {Object?} listing a listing as Sharetribe sends it
 * @returns {boolean} true for a collection item
 */
export const isCollectionItem = listing =>
  listing?.attributes?.publicData?.listingType === COLLECTION_LISTING_TYPE;

/**
 * The search filter that keeps every listing search to the listing types in Console, so
 * collection items never show up where things are for sale.
 *
 * @param {Array<Object>?} listingTypes config.listing.listingTypes
 * @returns {Object} { pub_listingType: [...] }, or {} when Console has no listing types
 */
export const validListingTypeParams = listingTypes => {
  const ids = (Array.isArray(listingTypes) ? listingTypes : [])
    .map(t => t?.listingType)
    .filter(id => typeof id === 'string' && id && id !== COLLECTION_LISTING_TYPE);
  return ids.length > 0 ? { pub_listingType: ids } : {};
};

// ================ Values ================ //

const isAmount = v =>
  !!v && Number.isInteger(v.amount) && v.amount >= 0 && typeof v.currency === 'string';

/**
 * What a visitor may see: only the value the owner chose to show, with its source.
 *
 * @param {Object} item a collection item as anyone can read it
 * @returns {{amount: number, currency: string, source: string}|null}
 */
export const shownValueOf = item => {
  const publicData = item?.attributes?.publicData || {};
  const shown = publicData[COLLECTION_KEYS.shownValue];
  const source = publicData[COLLECTION_KEYS.shownValueSource];
  return isAmount(shown)
    ? {
        amount: shown.amount,
        currency: shown.currency,
        source: source === CAPESWAP_SOURCE ? CAPESWAP_SOURCE : ESTIMATE_SOURCE,
      }
    : null;
};

/**
 * The value to draw on an item card: the owner sees the current value; a visitor sees the
 * shown value only while the owner shows values.
 *
 * @param {Object} item
 * @param {Object} view from profileView()
 * @returns {{amount: number, currency: string, source: string}|null}
 */
export const valueForViewer = (item, view) => {
  if (view?.isOwner) {
    return currentValueOf(item);
  }
  return view?.canSeeItemValues ? shownValueOf(item) : null;
};

export const toMoney = value => (isAmount(value) ? new Money(value.amount, value.currency) : null);

/**
 * A value as text, in the currency the visitor picked in the header (converted from US
 * dollars, and marked as converted), or in US dollars.
 *
 * @param {Object} intl React Intl
 * @param {number} cents US dollars, in cents
 * @param {Object?} options
 * @param {Object?} options.display { code, rate } from the currency picker, or null
 * @param {boolean?} options.whole whole units only ("$12,480"); otherwise cents only when there
 *   are some ("$12.50", "$12")
 * @returns {{text: string, converted: boolean}}
 */
export const formatValueAmount = (intl, cents, options = {}) => {
  const { display = null, whole = false } = options;
  const amount = Number.isFinite(cents) ? cents : 0;
  const rate = display?.rate;
  const code = display?.code;
  const canConvert =
    typeof code === 'string' &&
    /^[A-Z]{3}$/.test(code) &&
    code !== VALUE_CURRENCY &&
    typeof rate === 'number' &&
    Number.isFinite(rate) &&
    rate > 0;
  try {
    if (canConvert) {
      return {
        text: intl.formatNumber(Math.round((amount / 100) * rate), {
          style: 'currency',
          currency: code,
          currencyDisplay: 'symbol',
          maximumFractionDigits: 0,
          minimumFractionDigits: 0,
        }),
        converted: true,
      };
    }
  } catch (e) {
    // An unknown currency: US dollars below
  }
  const hasCents = !whole && amount % 100 !== 0;
  return {
    text: intl.formatNumber(whole ? Math.round(amount / 100) : amount / 100, {
      style: 'currency',
      currency: VALUE_CURRENCY,
      currencyDisplay: 'symbol',
      maximumFractionDigits: hasCents ? 2 : 0,
      minimumFractionDigits: hasCents ? 2 : 0,
    }),
    converted: false,
  };
};

// ================ Stickers ================ //

// The mockup's HOT and PRICE DROP stickers need data CapeSwap does not have (views, price
// history of sale listings), so they are not used: no made-up labels.
export const STICKER_FOR_SALE = 'forSale';
export const STICKER_WANTED = 'wanted';

/**
 * The sticker on a collection item: FOR SALE when the owner listed it and the listing is open.
 *
 * @param {Object} item
 * @param {Array<string>} openSaleListingIds IDs of the owner's listings that are for sale now
 * @returns {string|null}
 */
export const collectionItemSticker = (item, openSaleListingIds = []) => {
  const saleId = item?.attributes?.publicData?.[COLLECTION_KEYS.saleListingId];
  return saleId && openSaleListingIds.includes(saleId) ? STICKER_FOR_SALE : null;
};

// ================ Writing ================ //

const amountOrNull = (amount, currency) =>
  Number.isInteger(amount) && amount >= 0 ? { amount, currency } : null;

const cleanIdentity = identity =>
  IDENTITY_KEYS.reduce((acc, key) => {
    const value = typeof identity?.[key] === 'string' ? identity[key].trim().slice(0, 80) : '';
    return value ? { ...acc, [key]: value } : acc;
  }, {});

/**
 * What to send to Sharetribe for a new or changed collection item.
 *
 * @param {Object} values from the form: title, category, condition, grade, identity
 *   ({ brand, line, itemNumber, edition }), paidAmount and valueAmount (cents)
 * @param {Object} options
 * @param {string} options.currency the marketplace currency
 * @param {boolean} options.showValues the owner's "Show values" switch
 * @param {Object?} options.existing the item before the change
 * @param {Date?} options.now
 * @returns {Object} title, publicData, privateData
 */
export const collectionItemParams = (values, options) => {
  const { currency, showValues = false, existing = null, now = new Date() } = options;
  const { title, category, condition, grade, identity, paidAmount, valueAmount } = values || {};
  const oldEstimate = existing?.attributes?.privateData?.[COLLECTION_PRIVATE_KEYS.estimatedValue];
  const newEstimate = Number.isInteger(valueAmount) && valueAmount >= 0 ? valueAmount : null;
  const estimateChanged = (oldEstimate?.amount ?? null) !== newEstimate;
  // A new estimate typed in the form becomes the item's value; otherwise the source stays
  const valueChange = itemValueParams(
    existing || {},
    estimateChanged && existing
      ? { estimate: newEstimate, source: ESTIMATE_SOURCE, keepUpdated: false }
      : { estimate: newEstimate },
    { showValues, now }
  );
  const cleanedIdentity = cleanIdentity(identity);
  return {
    title: (title || '').trim(),
    publicData: {
      listingType: COLLECTION_LISTING_TYPE,
      [COLLECTION_KEYS.category]: category || null,
      [COLLECTION_KEYS.condition]: condition || null,
      [COLLECTION_KEYS.grade]: condition === 'graded' && grade ? grade : null,
      ...valueChange.publicData,
    },
    privateData: {
      ...valueChange.privateData,
      [COLLECTION_PRIVATE_KEYS.paidPrice]: amountOrNull(paidAmount, currency),
      [COLLECTION_PRIVATE_KEYS.itemIdentity]:
        Object.keys(cleanedIdentity).length > 0 ? cleanedIdentity : null,
    },
  };
};

/**
 * Which items need their public value changed so it matches the owner's switch: on, every
 * current value is shown with its source; off, none is.
 *
 * @param {Array<Object>} items the owner's collection items (with private data)
 * @param {boolean} showValues
 * @returns {Array<{id: Object, publicData: Object}>}
 */
export const shownValueChanges = (items, showValues) =>
  (items || [])
    .filter(isActiveItem)
    .map(item => {
      const wanted = core.shownValueParams(currentValueOf(item), showValues);
      const publicData = item?.attributes?.publicData || {};
      const same = Object.keys(wanted).every(
        key => JSON.stringify(wanted[key]) === JSON.stringify(publicData[key] ?? null)
      );
      return same ? null : { id: item.id, publicData: wanted };
    })
    .filter(Boolean);

/**
 * The listing draft that "Sell this" starts: the same title, category, condition and item
 * details (brand, line, number, edition), so the sale can later count towards CapeSwap value.
 * Price, description and the rest are filled in by the seller (or by Snap and list).
 *
 * @param {Object} item the collection item
 * @param {Object} listingType the first listing type in Console (config.listing.listingTypes[0])
 * @returns {Object} params for sdk.ownListings.createDraft
 */
export const saleDraftParams = (item, listingType) => {
  const { title, publicData = {}, privateData = {} } = item?.attributes || {};
  const { listingType: typeId, transactionType = {} } = listingType || {};
  const category = publicData[COLLECTION_KEYS.category];
  const savedCondition = publicData[COLLECTION_KEYS.condition];
  // CapeSwap trust rebuild (2-1): "Graded" is no longer a listing condition. A graded
  // collection item starts its listing with no condition: the seller picks the grade and
  // types the grading company, score and certificate number.
  const condition =
    fiveGradesOn && savedCondition === trust.oldGradedCondition ? null : savedCondition;
  const grade = fiveGradesOn ? null : publicData[COLLECTION_KEYS.grade];
  const identity = cleanIdentity(privateData[COLLECTION_PRIVATE_KEYS.itemIdentity]);
  return {
    title,
    publicData: {
      listingType: typeId,
      transactionProcessAlias: transactionType.alias,
      unitType: transactionType.unitType,
      ...(category ? { categoryLevel1: category } : {}),
      ...(condition ? { condition } : {}),
      ...(condition === 'graded' && grade ? { grade } : {}),
    },
    privateData: {
      capeswapFromCollectionItem: item?.id?.uuid || null,
      ...(Object.keys(identity).length > 0
        ? { [COLLECTION_PRIVATE_KEYS.itemIdentity]: identity }
        : {}),
    },
  };
};

// ================ Money typed into a form ================ //

// The most a value can be: $10,000,000
const MAX_AMOUNT = 1000000000;

/**
 * Read an amount typed by the owner: "1,250", "$1250.50" or "1250". Empty is "no amount".
 *
 * @param {string?} text
 * @returns {{cents: number|null, valid: boolean}}
 */
export const parseAmount = text => {
  const cleaned = (text || '').replace(/[\s$,]/g, '');
  if (cleaned === '') {
    return { cents: null, valid: true };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { cents: null, valid: false };
  }
  const [whole, part = ''] = cleaned.split('.');
  const cents = Number(whole) * 100 + Number(part.padEnd(2, '0'));
  return cents <= MAX_AMOUNT ? { cents, valid: true } : { cents: null, valid: false };
};

/**
 * An amount in cents as the owner would type it: 125050 -> "1250.50", 125000 -> "1250".
 */
export const amountToText = amount => {
  if (!Number.isInteger(amount?.amount)) {
    return '';
  }
  const whole = Math.floor(amount.amount / 100);
  const cents = amount.amount % 100;
  return cents === 0 ? `${whole}` : `${whole}.${String(cents).padStart(2, '0')}`;
};
