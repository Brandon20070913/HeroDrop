/**
 * CapeSwap Shop makeover (22 features, 16): a seller's banner photo, a one-line notice and up
 * to 4 listings pinned to the top of their shop.
 *
 * All three are the seller's own choices, so they are kept in the seller's public profile
 * data: publicData.capeswapShopLook = { notice, pinned: [listing ids], banner: { url, small,
 * social, holderId } }. (publicData.capeswapShop belongs to "Shop set up in 1 minute",
 * capeswapShop.js, which writes it whole, so the two never share a key.)
 *
 * The banner photo itself is kept by Sharetribe in a photo holder (capeswapPhotoHolder.js),
 * so no outside storage is needed.
 *
 * What a shop shows is checked again when it is read: the notice must pass the same rule as
 * chat messages (no phone numbers, emails, links or other ways to pay), the banner must be a
 * Sharetribe photo, and a pinned listing must be one of the seller's own.
 */
import configFeatures22 from '../config/configFeatures22';
import { fetchCurrentUser } from '../ducks/user.duck';
import { findOffsite } from './capeswapDealBlockerCore';
import { validListingTypeParams } from './capeswapCollection';
import { HOLDER_KEY, HOLDER_SHOP_BANNER, isOwnPhotoUrl } from './capeswapPhotoHolder';
import { denormalisedResponseEntities } from './data';
import * as log from './log';
import { createImageVariantConfig, types as sdkTypes } from './sdkLoader';

const { UUID } = sdkTypes;

export const SHOP_LOOK_KEY = 'capeswapShopLook';
export const SHOP_NOTICE_MAX = configFeatures22.shopNoticeMax;
export const SHOP_MAX_PINNED = configFeatures22.shopMaxPinned;

// The banner is 4 wide by 1 high. The link preview picture is the usual 1200 by 630.
export const BANNER_WIDTH = 1600;
export const BANNER_HEIGHT = 400;
const HOLDER_TITLE = 'CapeSwap shop banner';
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const bannerPhotoParams = {
  expand: true,
  include: ['images'],
  'fields.image': ['variants.shop-banner', 'variants.shop-banner-small', 'variants.shop-social'],
  ...createImageVariantConfig('shop-banner', BANNER_WIDTH, BANNER_HEIGHT / BANNER_WIDTH),
  ...createImageVariantConfig('shop-banner-small', 800, BANNER_HEIGHT / BANNER_WIDTH),
  ...createImageVariantConfig('shop-social', 1200, 630 / 1200),
};

/**
 * A notice as it is saved: one line, no spare spaces, at most 80 characters.
 */
export const cleanNotice = (text, max = SHOP_NOTICE_MAX) =>
  `${typeof text === 'string' ? text : ''}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();

/**
 * Does the notice try to move buyers off CapeSwap (a phone number, an email, a link, a social
 * name, another way to pay)? The same rule as chat messages.
 */
export const noticeHasContact = text => findOffsite(cleanNotice(text)).blocked === true;

/**
 * The pinned listing IDs as they are saved: real IDs, each once, at most 4.
 */
export const cleanPinned = (ids, max = SHOP_MAX_PINNED) => {
  const seen = [];
  (Array.isArray(ids) ? ids : []).forEach(id => {
    if (typeof id === 'string' && UUID_SHAPE.test(id) && !seen.includes(id)) {
      seen.push(id);
    }
  });
  return seen.slice(0, max);
};

const cleanBanner = banner => {
  if (!banner || !isOwnPhotoUrl(banner.url)) {
    return null;
  }
  return {
    url: banner.url,
    small: isOwnPhotoUrl(banner.small) ? banner.small : banner.url,
    social: isOwnPhotoUrl(banner.social) ? banner.social : null,
    holderId:
      typeof banner.holderId === 'string' && UUID_SHAPE.test(banner.holderId)
        ? banner.holderId
        : null,
  };
};

const savedLookOf = user => {
  const saved = user?.attributes?.profile?.publicData?.[SHOP_LOOK_KEY];
  return saved && typeof saved === 'object' ? saved : {};
};

/**
 * What a shop shows: { notice, pinned, banner }. A notice that breaks the rule is left out.
 *
 * @param {Object} user the shop's seller
 * @returns {{ notice: string, pinned: Array<string>, banner: Object|null }}
 */
export const shopLookOf = user => {
  const saved = savedLookOf(user);
  const notice = cleanNotice(saved.notice);
  return {
    notice: notice && !noticeHasContact(notice) ? notice : '',
    pinned: cleanPinned(saved.pinned),
    banner: cleanBanner(saved.banner),
  };
};

/**
 * A shop's listings with the pinned ones first, in the order the seller pinned them. Only the
 * seller's own listings that are in the list count: a pinned listing that sold is skipped.
 *
 * @param {Array<Object>} listings the shop's listings
 * @param {Array<string>} pinnedIds
 * @returns {{ listings: Array<Object>, pinnedIds: Array<string> }}
 */
export const withPinnedFirst = (listings, pinnedIds) => {
  const all = Array.isArray(listings) ? listings : [];
  const pinned = cleanPinned(pinnedIds)
    .map(id => all.find(l => l?.id?.uuid === id))
    .filter(Boolean);
  if (pinned.length === 0) {
    return { listings: all, pinnedIds: [] };
  }
  return {
    listings: [...pinned, ...all.filter(l => !pinned.includes(l))],
    pinnedIds: pinned.map(l => l.id.uuid),
  };
};

const writeLook = (sdk, dispatch, shop) =>
  sdk.currentUser
    .updateProfile({ publicData: { [SHOP_LOOK_KEY]: shop } })
    .then(() => dispatch(fetchCurrentUser({ enforce: true })));

/**
 * Saves the notice and the pinned listings. Resolves { ok } or { ok: false, error }.
 */
export const saveShopLook = ({ notice, pinned }) => (dispatch, getState, sdk) => {
  const cleaned = cleanNotice(notice);
  if (noticeHasContact(cleaned)) {
    return Promise.resolve({ ok: false, error: 'contact' });
  }
  const saved = savedLookOf(getState().user?.currentUser);
  return writeLook(sdk, dispatch, {
    ...saved,
    notice: cleaned,
    pinned: cleanPinned(pinned),
  })
    .then(() => ({ ok: true }))
    .catch(e => {
      log.error(e, 'capeswap-shop-save-failed', {});
      return { ok: false, error: 'failed' };
    });
};

/**
 * Saves a banner photo: Sharetribe keeps the photo in the seller's photo holder (a new one the
 * first time, the same one after that), and the shop remembers the photo's addresses.
 * Resolves { ok } or { ok: false, error }.
 *
 * @param {File} file a JPEG or PNG
 */
export const saveShopBanner = file => async (dispatch, getState, sdk) => {
  try {
    const saved = savedLookOf(getState().user?.currentUser);
    const uploaded = await sdk.images.upload({ image: file }, { expand: true });
    const imageId = uploaded.data.data.id;
    const holderId = cleanBanner(saved.banner)?.holderId;
    let response = null;
    if (holderId) {
      // The holder may be gone (deleted in Console): then a new one is made
      response = await sdk.ownListings
        .update({ id: new UUID(holderId), images: [imageId] }, bannerPhotoParams)
        .catch(() => null);
    }
    if (!response) {
      response = await sdk.ownListings.createDraft(
        {
          title: HOLDER_TITLE,
          images: [imageId],
          publicData: { [HOLDER_KEY]: HOLDER_SHOP_BANNER },
        },
        bannerPhotoParams
      );
    }
    const [holder] = denormalisedResponseEntities(response);
    const variants = holder?.images?.[0]?.attributes?.variants || {};
    const banner = cleanBanner({
      url: variants['shop-banner']?.url,
      small: variants['shop-banner-small']?.url,
      social: variants['shop-social']?.url,
      holderId: holder?.id?.uuid,
    });
    if (!banner) {
      throw new Error('capeswap-shop-banner-without-address');
    }
    await writeLook(sdk, dispatch, { ...saved, banner });
    return { ok: true };
  } catch (e) {
    log.error(e, 'capeswap-shop-banner-failed', {});
    return { ok: false, error: e?.status === 413 ? 'too-large' : 'failed' };
  }
};

/**
 * Takes the banner off the shop and throws its photo away.
 */
export const removeShopBanner = () => async (dispatch, getState, sdk) => {
  try {
    const saved = savedLookOf(getState().user?.currentUser);
    const holderId = cleanBanner(saved.banner)?.holderId;
    await writeLook(sdk, dispatch, { ...saved, banner: null });
    if (holderId) {
      await sdk.ownListings.discardDraft({ id: new UUID(holderId) }).catch(() => null);
    }
    return { ok: true };
  } catch (e) {
    log.error(e, 'capeswap-shop-banner-remove-failed', {});
    return { ok: false, error: 'failed' };
  }
};

/**
 * The seller's own listings that are for sale, to pick the pinned ones from.
 *
 * @returns {Function} a thunk that resolves to [{ id, title }] (or null when it failed)
 */
export const loadListingsToPin = config => (dispatch, getState, sdk) =>
  sdk.ownListings
    .query({
      states: ['published'],
      ...validListingTypeParams(config?.listing?.listingTypes),
      perPage: 100,
      'fields.listing': ['title', 'state'],
    })
    .then(response =>
      response.data.data.map(l => ({ id: l.id.uuid, title: l.attributes.title || '' }))
    )
    .catch(e => {
      log.error(e, 'capeswap-shop-listings-failed', {});
      return null;
    });
