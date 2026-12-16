/**
 * CapeSwap shipping in the browser: the rate table and math shared with the server, and the
 * seller's last Shipping price helper choices (kept in profile privateData.capeswapShipping so
 * the next listing starts from them).
 */
import shippingSettings from '../config/configCapeSwapShipping';
import {
  estimateShipping,
  needsSignatureAndInsurance,
  boxById,
  smallestBoxFitting,
} from './capeswapShippingCore';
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
 * The smallest box of the rate table a box of these sides fits in, or null.
 */
export const boxFitting = sides => smallestBoxFitting(shippingSettings, sides);

const OWN_SIDES = ['lengthIn', 'widthIn', 'heightIn'];

/**
 * The seller's last box and weight, or null. box is a box id, or 'custom' with the seller's
 * own lengthIn, widthIn and heightIn.
 */
export const rememberedShipping = user => {
  const saved = user?.attributes?.profile?.privateData?.[SHIPPING_PRIVATE_KEY];
  const ownBox = saved?.box === 'custom' && OWN_SIDES.every(k => Number(saved[k]) > 0);
  if (
    !saved ||
    !(ownBox || boxById(shippingSettings, saved.box)) ||
    !(Number(saved.weightPounds) > 0)
  ) {
    return null;
  }
  return {
    box: saved.box,
    weightPounds: Number(saved.weightPounds),
    ...(ownBox ? OWN_SIDES.reduce((all, k) => ({ ...all, [k]: Number(saved[k]) }), {}) : {}),
  };
};

/**
 * Remembers the box and weight the seller used, for their next listing (with their own box
 * size when box is 'custom').
 */
export const rememberShipping = ({ box, weightPounds, lengthIn, widthIn, heightIn }) => (
  dispatch,
  getState,
  sdk
) =>
  sdk.currentUser
    .updateProfile({
      privateData: {
        [SHIPPING_PRIVATE_KEY]:
          box === 'custom'
            ? { box, weightPounds, lengthIn, widthIn, heightIn }
            : { box, weightPounds },
      },
    })
    .then(() => dispatch(fetchCurrentUser({ enforce: true })));
