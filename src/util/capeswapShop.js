/**
 * CapeSwap feature 17, Shop set up in 1 minute: what a seller's shop setup is, where it is kept,
 * and how it is saved.
 *
 *   profile.bio                              the shop bio (160 characters at most)
 *   profile.publicData.capeswapShop          { shipDays: 1|2|3, returns: true|false, setupAt }
 *                                            (buyers see these: Shipping and returns at a glance)
 *   profile.privateData.capeswapShopSetup    { doneAt, universes, categories } or { skippedAt }
 *
 * Nothing here touches payouts: the page only links to the payout setup page.
 */
import { fetchCurrentUser } from '../ducks/user.duck';

export const SHOP_PUBLIC_KEY = 'capeswapShop';
export const SHOP_PRIVATE_KEY = 'capeswapShopSetup';
export const MAX_BIO = 160;
export const SHIP_DAYS = [1, 2, 3];
export const FROM_NEW_LISTING = 'new-listing';

const profileOf = user => user?.attributes?.profile || {};

/**
 * The shop answers buyers may see, or null.
 *
 * @returns {{ shipDays, returns }|null}
 */
export const shopOf = user => {
  const shop = profileOf(user).publicData?.[SHOP_PUBLIC_KEY];
  if (!shop || typeof shop !== 'object') {
    return null;
  }
  return {
    shipDays: SHIP_DAYS.includes(shop.shipDays) ? shop.shipDays : null,
    returns: typeof shop.returns === 'boolean' ? shop.returns : null,
  };
};

/**
 * Should the "Set up your shop" banner show? Only for a signed-in user who neither set up nor
 * skipped it.
 */
export const needsShopSetup = user => {
  if (!user?.id) {
    return false;
  }
  const profile = profileOf(user);
  return !profile.publicData?.[SHOP_PUBLIC_KEY] && !profile.privateData?.[SHOP_PRIVATE_KEY];
};

/**
 * A plain bio from the answers, for when the AI is not available.
 *
 * @param {Object} params
 * @param {Array<string>} params.sells the names of what the seller sells
 * @param {number} params.shipDays
 * @param {Object} intl
 */
export const plainBio = ({ sells, shipDays }, intl) => {
  const list =
    typeof Intl !== 'undefined' && Intl.ListFormat
      ? new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(sells)
      : sells.join(', ');
  return intl
    .formatMessage({ id: 'HeroDrop.shopSetup.plainBio' }, { sells: list, days: shipDays })
    .slice(0, MAX_BIO);
};

/**
 * Saves the shop: the bio, what buyers see, and the answers kept private.
 */
export const saveShop = ({ bio, shipDays, returns, universes, categories }) => (
  dispatch,
  getState,
  sdk
) => {
  const now = new Date().toISOString();
  return sdk.currentUser
    .updateProfile({
      bio: `${bio || ''}`.trim().slice(0, MAX_BIO),
      publicData: { [SHOP_PUBLIC_KEY]: { shipDays, returns, setupAt: now } },
      privateData: { [SHOP_PRIVATE_KEY]: { doneAt: now, universes, categories } },
    })
    .then(() => dispatch(fetchCurrentUser({ enforce: true })));
};

/**
 * "Skip for now": the banner doesn't show again. The page stays open from the profile menu.
 */
export const skipShopSetup = () => (dispatch, getState, sdk) =>
  sdk.currentUser
    .updateProfile({
      privateData: { [SHOP_PRIVATE_KEY]: { skippedAt: new Date().toISOString() } },
    })
    .then(() => dispatch(fetchCurrentUser({ enforce: true })));
