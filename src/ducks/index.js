/**
 * Import reducers from shared ducks modules (default export)
 * We are following Ducks module proposition:
 * https://github.com/erikras/ducks-modular-redux
 */

import auth from './auth.duck';
import cart from './cart.duck';
import capeswapBuying from './capeswapBuying.duck';
import capeswapCopyrightAgent from './capeswapCopyrightAgent.duck';
import capeswapFeatures22 from './capeswapFeatures22.duck';
import capeswapFirsts from './capeswapFirsts.duck';
import capeswapLabels from './capeswapLabels.duck';
import capeswapLaunchBasics from './capeswapLaunchBasics.duck';
import capeswapLaunchMode from './capeswapLaunchMode.duck';
import capeswapProtection from './capeswapProtection.duck';
import capeswapSealed from './capeswapSealed.duck';
import capeswapNew12 from './capeswapNew12.duck';
import capeswapSellTools from './capeswapSellTools.duck';
import capeswapSellerReliability from './capeswapSellerReliability.duck';
import emailVerification from './emailVerification.duck';
import favorites from './favorites.duck';
import guestCart from './guestCart.duck';
import routing from './routing.duck';
import ui from './ui.duck';
import hostedAssets from './hostedAssets.duck';
import featuredListings from './featuredListings.duck';
import marketplaceData from './marketplaceData.duck';
import paymentMethods from './paymentMethods.duck';
import stripe from './stripe.duck';
import stripeConnectAccount from './stripeConnectAccount.duck';
import user from './user.duck';

export {
  auth,
  cart,
  capeswapBuying,
  capeswapCopyrightAgent,
  capeswapFeatures22,
  capeswapFirsts,
  capeswapLabels,
  capeswapLaunchBasics,
  capeswapLaunchMode,
  capeswapProtection,
  capeswapSealed,
  capeswapNew12,
  capeswapSellTools,
  capeswapSellerReliability,
  emailVerification,
  favorites,
  guestCart,
  routing,
  ui,
  hostedAssets,
  featuredListings,
  marketplaceData,
  paymentMethods,
  stripe,
  stripeConnectAccount,
  user,
};
