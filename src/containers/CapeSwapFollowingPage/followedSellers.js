// CapeSwap Follow a seller (switch FOLLOW_SELLERS): the Following page. Reads the public
// profile of each seller the member follows, for their name and picture.
import { types as sdkTypes } from '../../util/sdkLoader';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';

const { UUID } = sdkTypes;

export const SELLER_OK = 'ok';
// The seller's account is gone, banned or deleted: there is no page to link to
export const SELLER_GONE = 'gone';
// The profile could not be read right now
export const SELLER_FAILED = 'failed';

/**
 * Reads these sellers' public profiles and keeps them with the rest of the loaded data.
 *
 * @param {Array<string>} ids seller IDs
 * @param {Object?} config the app configuration (which profile fields are public)
 * @returns {Function} a thunk. It resolves to { [id]: 'ok'|'gone'|'failed' } and never rejects.
 */
export const loadFollowedSellers = (ids, config) => (dispatch, getState, sdk) =>
  Promise.all(
    (ids || []).map(id =>
      Promise.resolve()
        .then(() =>
          sdk.users.show({
            id: new UUID(id),
            include: ['profileImage'],
            'fields.image': ['variants.square-small', 'variants.square-small2x'],
          })
        )
        .then(response => {
          const { banned, deleted } = response?.data?.data?.attributes || {};
          if (banned || deleted) {
            return [id, SELLER_GONE];
          }
          dispatch(addMarketplaceEntities(response, { userFields: config?.user?.userFields }));
          return [id, SELLER_OK];
        })
        .catch(e => [id, e?.status === 404 ? SELLER_GONE : SELLER_FAILED])
    )
  ).then(pairs => pairs.reduce((all, [id, status]) => ({ ...all, [id]: status }), {}));
