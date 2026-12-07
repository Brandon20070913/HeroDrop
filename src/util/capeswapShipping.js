/**
 * CapeSwap shipping in the browser: the rate table and math shared with the server, and the
 * seller's last Shipping price helper choices (kept in profile privateData.capeswapShipping so
 * the next listing starts from them).
 */
import shippingSettings from '../config/configCapeSwapShipping';
import { estimateShipping, needsSignatureAndInsurance, boxById } from './capeswapShippingCore';
import { fetchCurrentUser } from '../ducks/user.duck';

export const SHIPPING_PRIVATE_KEY = 'capeswapShipping';

export { shippingSettings };

/**
 * The estimate for a box and weight, for an item at this price (a Money or null).
 */
export const shippingEstimate = ({ box, weightPounds, price }) =>
  estimateShipping(shippingSettings, {
    box,
    weightPounds,
    itemPriceUSD: price && price.currency === 'USD' ? price.amount / 100 : null,
  });

export const needsSignature = price =>
  needsSignatureAndInsurance(
    shippingSettings,
    price && price.currency === 'USD' ? price.amount / 100 : null
  );

/**
 * The seller's last box and weight, or null.
 */
export const rememberedShipping = user => {
  const saved = user?.attributes?.profile?.privateData?.[SHIPPING_PRIVATE_KEY];
  if (!saved || !boxById(shippingSettings, saved.box) || !(Number(saved.weightPounds) > 0)) {
    return null;
  }
  return { box: saved.box, weightPounds: Number(saved.weightPounds) };
};

/**
 * Remembers the box and weight the seller used, for their next listing.
 */
export const rememberShipping = ({ box, weightPounds }) => (dispatch, getState, sdk) =>
  sdk.currentUser
    .updateProfile({ privateData: { [SHIPPING_PRIVATE_KEY]: { box, weightPounds } } })
    .then(() => dispatch(fetchCurrentUser({ enforce: true })));
