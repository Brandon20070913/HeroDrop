// CapeSwap Shop sales and codes (22 features, 14): what the seller's settings save.
//
// A sale is saved on each listing it covers, in the listing's public data
// (capeswapSale: { percent, startsAt, endsAt }), so every page that shows a price can show the
// sale price without asking for anything else. "My whole shop" saves it on every listing the
// seller has for sale at that moment.
//
// Codes are saved in the seller's private data (capeswapShopCodes). Only the seller and the
// server can read them. How often a code was used is counted by the server, in metadata.
//
// Nothing here decides a price. At checkout the server reads the sale and the code again and
// works out the order's lines itself (server/api-util/capeswapDeals/).
import configFeatures22 from '../config/configFeatures22';
import { fetchCurrentUser } from '../ducks/user.duck';
import { validListingTypeParams } from './capeswapCollection';
import * as core from './capeswapDealsCore';
import { ownNoteOf } from './capeswapOwnNotes';
import { getPromo } from './heroDropPromo';
import * as log from './log';
import { types as sdkTypes } from './sdkLoader';

const { UUID } = sdkTypes;
const { SALE_KEY, SHOP_CODES_KEY, SHOP_CODE_USES_KEY } = core;

const PER_PAGE = 100;
// A shop with more listings for sale than this sets its sale on the first 500
const MAX_PAGES = 5;

const sameSale = (a, b) =>
  (!a && !b) ||
  (!!a && !!b && a.percent === b.percent && a.startsAt === b.startsAt && a.endsAt === b.endsAt);

/**
 * What is wrong with a sale a seller typed, or null.
 *
 * @param {Object} sale { percent, startsAt, endsAt }
 * @param {Date?} now
 * @returns {'percent'|'dates'|'tooLong'|'past'|null}
 */
export const saleProblem = (sale, now) => {
  const settings = configFeatures22;
  const { percent, startsAt, endsAt } = sale || {};
  const okPercent =
    Number.isInteger(percent) &&
    percent >= settings.saleMinPercent &&
    percent <= settings.saleMaxPercent;
  if (!okPercent) {
    return 'percent';
  }
  if (!core.isDay(startsAt) || !core.isDay(endsAt) || startsAt > endsAt) {
    return 'dates';
  }
  if (endsAt < core.today(now)) {
    return 'past';
  }
  return core.readSale(sale, settings) ? null : 'tooLong';
};

/**
 * What is wrong with a code a seller typed, or null.
 *
 * @param {Object} entry { code, percent, endsAt, limit }
 * @param {Array<Object>} saved the seller's codes so far
 * @param {Date?} now
 * @returns {'max'|'text'|'reserved'|'taken'|'percent'|'endPast'|'limit'|null}
 */
export const codeProblem = (entry, saved, now) => {
  const settings = configFeatures22;
  const code = core.normalizeCode(entry?.code);
  if ((saved || []).length >= settings.shopMaxCodes) {
    return 'max';
  }
  if (core.codeTextProblem(code, settings)) {
    return 'text';
  }
  if (code === getPromo().code) {
    return 'reserved';
  }
  if ((saved || []).some(c => c.code === code)) {
    return 'taken';
  }
  const { percent, endsAt, limit } = entry;
  const okPercent =
    Number.isInteger(percent) &&
    percent >= settings.saleMinPercent &&
    percent <= settings.saleMaxPercent;
  if (!okPercent) {
    return 'percent';
  }
  if (endsAt && (!core.isDay(endsAt) || endsAt < core.today(now))) {
    return 'endPast';
  }
  if (limit != null && !(Number.isInteger(limit) && limit >= 1 && limit <= 100000)) {
    return 'limit';
  }
  return core.readShopCode({ code, percent, endsAt: endsAt || null, limit }, settings)
    ? null
    : 'text';
};

/**
 * The seller's saved codes with the server's use counts.
 *
 * @param {Object} currentUser the signed-in user
 * @param {Date?} now
 * @returns {Array<Object>} [{ code, percent, endsAt, limit, uses, state: 'on'|'ended'|'usedUp' }]
 */
export const shopCodesOf = (currentUser, now) => {
  const profile = currentUser?.attributes?.profile || {};
  const saved = core.readShopCodes(profile.privateData?.[SHOP_CODES_KEY], configFeatures22);
  const counts = ownNoteOf(currentUser, SHOP_CODE_USES_KEY) || {};
  const day = core.today(now);
  return saved.map(c => {
    const uses = Number.isInteger(counts[c.code]) && counts[c.code] > 0 ? counts[c.code] : 0;
    const state =
      c.endsAt && c.endsAt < day ? 'ended' : c.limit !== null && uses >= c.limit ? 'usedUp' : 'on';
    return { ...c, uses, state };
  });
};

/**
 * The seller's listings that are for sale, with the sale each one has.
 *
 * @returns {Function} a thunk that resolves to [{ id, title, price, sale, state }], or null
 *   when they could not be loaded. sale is what is saved ({ percent, startsAt, endsAt } or
 *   null) and state is 'none', 'upcoming', 'on' or 'ended'.
 */
export const loadSaleListings = config => async (dispatch, getState, sdk) => {
  const listings = [];
  try {
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      // eslint-disable-next-line no-await-in-loop
      const response = await sdk.ownListings.query({
        states: ['published'],
        ...validListingTypeParams(config?.listing?.listingTypes),
        page,
        perPage: PER_PAGE,
        'fields.listing': ['title', 'price', 'state', `publicData.${SALE_KEY}`],
      });
      response.data.data.forEach(l => {
        const saved = l.attributes.publicData?.[SALE_KEY];
        listings.push({
          id: l.id.uuid,
          title: l.attributes.title || '',
          price: l.attributes.price || null,
          sale: core.readSale(saved, configFeatures22),
          // Something saved that is no sale by the rules: cleared at the next save
          hasLeftover: !!saved && !core.readSale(saved, configFeatures22),
          state: core.saleState(saved, configFeatures22),
        });
      });
      if (page >= (response.data.meta?.totalPages || 1)) {
        break;
      }
    }
    return listings;
  } catch (e) {
    log.error(e, 'capeswap-sale-listings-failed', {});
    return null;
  }
};

/**
 * Saves a sale on the chosen listings and takes any sale off the others. With sale null it
 * ends every sale. Listings that already have what they should have are left alone.
 *
 * @param {Object} params
 * @param {Object|null} params.sale { percent, startsAt, endsAt }, or null to end all sales
 * @param {Array<string>} params.chosenIds the listings the sale covers
 * @param {Array<Object>} params.listings what loadSaleListings gave
 * @param {Function?} params.onProgress called with (done, total) after each listing
 * @returns {Function} a thunk that resolves to { ok, saved, failed, sales } where sales maps
 *   each listing ID to the sale it has now
 */
export const saveSale = ({ sale, chosenIds, listings, onProgress }) => async (
  dispatch,
  getState,
  sdk
) => {
  const chosen = new Set(sale ? chosenIds : []);
  const todo = listings.filter(l => {
    const target = chosen.has(l.id) ? sale : null;
    return !sameSale(l.sale, target) || (!target && l.hasLeftover);
  });
  const sales = {};
  let saved = 0;
  let failed = 0;
  for (const l of todo) {
    const target = chosen.has(l.id) ? sale : null;
    try {
      // eslint-disable-next-line no-await-in-loop
      await sdk.ownListings.update(
        { id: new UUID(l.id), publicData: { [SALE_KEY]: target } },
        { expand: false }
      );
      sales[l.id] = target;
      saved += 1;
    } catch (e) {
      log.error(e, 'capeswap-sale-save-failed', { listingId: l.id });
      failed += 1;
    }
    if (onProgress) {
      onProgress(saved + failed, todo.length);
    }
  }
  return { ok: failed === 0, saved, failed, sales };
};

/**
 * Saves the seller's codes (the whole list). Resolves { ok } or { ok: false }.
 *
 * @param {Array<Object>} codes [{ code, percent, endsAt, limit }]
 * @returns {Function} a thunk
 */
export const saveShopCodes = codes => (dispatch, getState, sdk) =>
  Promise.resolve()
    .then(() =>
      sdk.currentUser.updateProfile({
        privateData: { [SHOP_CODES_KEY]: core.readShopCodes(codes, configFeatures22) },
      })
    )
    .then(() => dispatch(fetchCurrentUser({ enforce: true })))
    .then(() => ({ ok: true }))
    .catch(e => {
      log.error(e, 'capeswap-shop-codes-save-failed', {});
      return { ok: false };
    });
