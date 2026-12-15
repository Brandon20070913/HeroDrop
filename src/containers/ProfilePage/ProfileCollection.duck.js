/**
 * CapeSwap: what the owner changes on their own profile page. Adding, changing and removing
 * collection items, the wishlist, the badge style, the weekly value snapshot, "Show values" and
 * "Sell this".
 *
 * Every write goes to the signed-in user's own account or their own listings, through the
 * normal Sharetribe calls the site already uses. Nothing here touches orders or payments.
 */
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { setCurrentUser } from '../../ducks/user.duck';
import { denormalisedResponseEntities } from '../../util/data';
import * as log from '../../util/log';
import { refreshCollectionValues as askServerToRefresh } from '../../util/api';
import {
  COLLECTION_KEYS,
  COLLECTION_LISTING_TYPE,
  COLLECTION_PRIVATE_KEYS,
  HISTORY_KEY,
  collectionItemParams,
  historyWithSnapshot,
  itemValueParams,
  saleDraftParams,
  shownValueChanges,
  snapshotOf,
} from '../../util/capeswapCollection';
import { showsValuesToVisitors } from '../../util/capeswapProfileView';
import { WISHLIST_KEY } from '../../util/capeswapWishlist';
import { BADGE_STYLE_KEY } from '../../util/heroDropBadges';

import {
  collectionImageParams,
  ownCollectionItemAdded,
  ownCollectionItemRemoved,
  queryOwnCollection,
  showUser,
} from './ProfilePage.duck';

// Sharetribe keeps a key with the value null; a new listing gets no empty keys at all
const withoutEmptyKeys = obj =>
  Object.entries(obj || {}).reduce((acc, [k, v]) => (v == null ? acc : { ...acc, [k]: v }), {});

const uploadPhotos = (sdk, files) =>
  files.reduce(
    (chain, file) =>
      chain.then(ids =>
        sdk.images.upload({ image: file }, { expand: true }).then(res => [...ids, res.data.data.id])
      ),
    Promise.resolve([])
  );

// Put a changed signed-in user back in the store, keeping what the page already had
const storeUserWith = (getState, savedUser, profileChange) => {
  const storeUser = getState().user.currentUser;
  if (!storeUser?.id) {
    return null;
  }
  const profile = storeUser.attributes.profile;
  return {
    ...storeUser,
    attributes: {
      ...storeUser.attributes,
      profile: {
        ...profile,
        publicData: { ...profile.publicData, ...(profileChange.publicData || {}) },
        privateData: { ...profile.privateData, ...(profileChange.privateData || {}) },
      },
    },
  };
};

const updateOwnProfile = (profileChange, errorLabel) => (dispatch, getState, sdk) =>
  Promise.resolve()
    .then(() => sdk.currentUser.updateProfile(profileChange, { expand: true }))
    .then(response => {
      const [savedUser] = denormalisedResponseEntities(response);
      const nextUser = storeUserWith(getState, savedUser, profileChange);
      if (nextUser) {
        dispatch(setCurrentUser(nextUser));
      }
      return savedUser;
    })
    .catch(e => {
      log.error(e, errorLabel);
      throw e;
    });

// ================ Collection items ================ //

/**
 * Add an item to the owner's collection.
 *
 * @param {Object} params
 * @param {Object} params.values title, category, condition, paidAmount, valueAmount (cents)
 * @param {Array<File>} params.files new photos
 * @param {Object} params.config the marketplace config
 */
export const createCollectionItem = ({ values, files = [], config }) => (
  dispatch,
  getState,
  sdk
) => {
  const showValues = showsValuesToVisitors(getState().user.currentUser);
  const params = collectionItemParams(values, { currency: config.currency, showValues });
  return uploadPhotos(sdk, files)
    .then(imageIds =>
      sdk.ownListings.create(
        {
          title: params.title,
          publicData: withoutEmptyKeys(params.publicData),
          privateData: withoutEmptyKeys(params.privateData),
          images: imageIds,
        },
        { expand: true, include: ['images'], ...collectionImageParams(config) }
      )
    )
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      const { id, type } = response.data.data;
      dispatch(ownCollectionItemAdded({ id, type }));
      return response.data.data;
    })
    .catch(e => {
      log.error(e, 'capeswap-collection-create-failed');
      throw e;
    });
};

/**
 * Change an item: its texts and values, and its photos (the ones kept, in order, then new ones).
 */
export const updateCollectionItem = ({ item, values, keptImageIds = [], files = [], config }) => (
  dispatch,
  getState,
  sdk
) => {
  const showValues = showsValuesToVisitors(getState().user.currentUser);
  const params = collectionItemParams(values, {
    currency: config.currency,
    showValues,
    existing: item,
  });
  return uploadPhotos(sdk, files)
    .then(newIds =>
      sdk.ownListings.update(
        {
          id: item.id,
          title: params.title,
          publicData: params.publicData,
          privateData: params.privateData,
          images: [...keptImageIds, ...newIds],
        },
        { expand: true, include: ['images'], ...collectionImageParams(config) }
      )
    )
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      return response.data.data;
    })
    .catch(e => {
      log.error(e, 'capeswap-collection-update-failed');
      throw e;
    });
};

/**
 * Take an item out of the collection. Sharetribe has no "delete" for listings, so the item is
 * closed: it disappears from the collection and can never be bought.
 */
export const removeCollectionItem = item => (dispatch, getState, sdk) =>
  sdk.ownListings
    .update(
      {
        id: item.id,
        publicData: {
          [COLLECTION_KEYS.shownValue]: null,
          [COLLECTION_KEYS.shownValueSource]: null,
        },
        privateData: { [COLLECTION_PRIVATE_KEYS.removedAt]: new Date().toISOString().slice(0, 10) },
      },
      { expand: true }
    )
    .catch(() => null)
    .then(() => sdk.ownListings.close({ id: item.id }, { expand: true }))
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      dispatch(ownCollectionItemRemoved(item.id.uuid));
    })
    .catch(e => {
      log.error(e, 'capeswap-collection-remove-failed');
      throw e;
    });

/**
 * Make the items' public `shownValue` match the owner's "Show values" switch. Runs after the
 * switch is saved, and on the owner's visit to their profile (in case a save was cut short).
 *
 * @param {Array<Object>} items the owner's collection items (with private data)
 * @param {boolean} showValues
 * @returns {Promise<number>} how many items were changed
 */
export const syncShownValues = (items, showValues) => (dispatch, getState, sdk) => {
  const changes = shownValueChanges(items, showValues);
  return changes
    .reduce(
      (chain, change) =>
        chain.then(() =>
          sdk.ownListings
            .update({ id: change.id, publicData: change.publicData }, { expand: true })
            .then(response => dispatch(addMarketplaceEntities(response)))
        ),
      Promise.resolve()
    )
    .then(() => changes.length)
    .catch(e => {
      log.error(e, 'capeswap-collection-shown-values-failed');
      return 0;
    });
};

/**
 * "Show values" was changed on the profile settings page: read the owner's items and make
 * their shown values match.
 */
export const syncShownValuesForOwnCollection = showValues => (dispatch, getState, sdk) =>
  sdk.ownListings
    .query({
      states: ['published'],
      pub_listingType: COLLECTION_LISTING_TYPE,
      perPage: 100,
    })
    .then(response => dispatch(syncShownValues(response.data.data, showValues)))
    .catch(e => {
      log.error(e, 'capeswap-collection-shown-values-failed');
      return 0;
    });

// ================ An item's value ================ //

/**
 * The owner sets an item's value: a new estimate, "Use this value" (the CapeSwap value), "Use my
 * estimate", or "Keep this item updated with CapeSwap value". The estimate is never changed
 * unless the owner typed a new one. Visitors' copy of the value follows the "Show values"
 * switch.
 *
 * @param {Object} params
 * @param {Object} params.item the item (with private data)
 * @param {Object} params.choice { estimate?, source?, keepUpdated? } (see itemValueParams)
 */
export const saveItemValue = ({ item, choice }) => (dispatch, getState, sdk) => {
  const showValues = showsValuesToVisitors(getState().user.currentUser);
  const change = itemValueParams(item, choice, { showValues, now: new Date() });
  return sdk.ownListings
    .update(
      { id: item.id, publicData: change.publicData, privateData: change.privateData },
      { expand: true }
    )
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      return response.data.data;
    })
    .catch(e => {
      log.error(e, 'capeswap-collection-value-failed');
      throw e;
    });
};

// ================ The weekly value snapshot ================ //

/**
 * Save this week's snapshot (total and price-change part) in the owner's private history, with
 * missed weeks carried forward. Used only when the server part is off; otherwise the server
 * saves it.
 *
 * @param {Array<Object>} items all the owner's items, also removed ones
 * @returns {Promise<boolean>} true when something was saved
 */
export const saveValueSnapshot = items => (dispatch, getState) => {
  const currentUser = getState().user.currentUser;
  const history = currentUser?.attributes?.profile?.privateData?.[HISTORY_KEY];
  const now = new Date();
  const next = historyWithSnapshot(history, snapshotOf(items, now), now);
  if (!next) {
    return Promise.resolve(false);
  }
  return dispatch(
    updateOwnProfile(
      { privateData: { [HISTORY_KEY]: next } },
      'capeswap-collection-snapshot-failed'
    )
  )
    .then(() => true)
    .catch(() => false);
};

// Read the owner's weekly history again after the server saved it
const reloadOwnHistory = () => (dispatch, getState, sdk) =>
  sdk.currentUser.show().then(response => {
    const [freshUser] = denormalisedResponseEntities(response);
    const history = freshUser?.attributes?.profile?.privateData?.[HISTORY_KEY];
    const nextUser = storeUserWith(getState, freshUser, {
      privateData: { [HISTORY_KEY]: history ?? null },
    });
    if (nextUser) {
      dispatch(setCurrentUser(nextUser));
    }
  });

/**
 * On the owner's visit: ask the server to bring the collection up to date (CapeSwap values,
 * items that sold, this week's snapshot), then read the owner's items and history again when
 * something changed. When the server part is off or does not answer, the page saves this week's
 * snapshot itself.
 *
 * @param {Object} config the marketplace config
 * @param {Array<Object>} items all the owner's items, also removed ones
 * @returns {Promise<string>} 'server', 'page' or 'none'
 */
export const refreshCollectionValues = (config, items) => dispatch =>
  askServerToRefresh()
    .then(answer => {
      if (answer?.on !== true) {
        throw new Error('server-part-off');
      }
      if (answer.changed > 0) {
        return Promise.all([
          dispatch(queryOwnCollection(config)),
          dispatch(reloadOwnHistory()).catch(() => null),
        ]).then(() => 'server');
      }
      return 'server';
    })
    .catch(e => {
      if (e?.error === 'login') {
        return 'none';
      }
      return dispatch(saveValueSnapshot(items)).then(saved => (saved ? 'page' : 'none'));
    });

// ================ Wishlist and badge style ================ //

export const saveWishlist = list =>
  updateOwnProfile({ privateData: { [WISHLIST_KEY]: list } }, 'capeswap-wishlist-save-failed');

/**
 * The seller picks one of the badge styles (its Console option ID, such as "keeper"). Saved in
 * their public data, so the badge shows the same drawing for everyone. The page shows the picker only to sellers who earned the badge.
 */
export const saveBadgeStyle = (style, userId, config) => dispatch =>
  dispatch(
    updateOwnProfile({ publicData: { [BADGE_STYLE_KEY]: style } }, 'capeswap-badge-style-failed')
  ).then(() => dispatch(showUser(userId, config)));

// ================ Sell this ================ //

/**
 * Start a sale listing from a collection item: a draft with the item's title, category and
 * condition. Photos are not copied: Sharetribe lets a photo belong to one listing only ("The
 * images must not already be used by other listings"), so the seller adds them in the editor,
 * where Snap and list takes over when it is on.
 *
 * @returns {Promise<Object>} the new draft
 */
export const startSaleFromCollectionItem = ({ item, config }) => (dispatch, getState, sdk) => {
  const listingType = config.listing?.listingTypes?.[0];
  const params = saleDraftParams(item, listingType);

  return sdk.ownListings
    .createDraft(params, { expand: true })
    .then(response => {
      const draft = response.data.data;
      // Remember the sale on the collection item, for its FOR SALE sticker
      return sdk.ownListings
        .update(
          { id: item.id, publicData: { [COLLECTION_KEYS.saleListingId]: draft.id.uuid } },
          { expand: true }
        )
        .then(res => dispatch(addMarketplaceEntities(res)))
        .catch(() => null)
        .then(() => draft);
    })
    .catch(e => {
      log.error(e, 'capeswap-collection-sell-failed');
      throw e;
    });
};
